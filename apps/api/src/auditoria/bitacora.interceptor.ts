import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { catchError, tap, throwError } from 'rxjs';
import type { Observable } from 'rxjs';
import { HctError, HctSinCredenciales } from '@hik/client';
import { BitacoraService } from './bitacora.service';
import { cuerpoParaBitacora } from './redact';
import { CLAVE_AUDITAR, CLAVE_NO_AUDITAR } from './decoradores/auditar.decorator';
import type { UsuarioActual } from '../auth/tipos';

const MUTAN = ['POST', 'PUT', 'PATCH', 'DELETE'];

/**
 * El interceptor ve la excepción ANTES de que el filtro la convierta, así que
 * sin esto la bitácora anotaría 500 mientras el cliente recibió 503. Una
 * bitácora que no coincide con lo que pasó no sirve para nada.
 */
function codigoReal(err: any): number {
  if (err instanceof HctSinCredenciales) return 503;
  if (err instanceof HctError) return 502;
  return err?.status ?? err?.statusCode ?? 500;
}

/**
 * Registra cada operación que cambia algo, con quién la hizo y cómo terminó.
 *
 * Se registra el intento Y el resultado: un 403 de alguien intentando abrir
 * una puerta que no le toca es justo lo que quieres ver en la bitácora.
 */
@Injectable()
export class BitacoraInterceptor implements NestInterceptor {
  constructor(
    private readonly bitacora: BitacoraService,
    private readonly reflector: Reflector,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();

    const req = ctx.switchToHttp().getRequest();
    const res = ctx.switchToHttp().getResponse();

    const excluida = this.reflector.getAllAndOverride<boolean>(CLAVE_NO_AUDITAR, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    const marcada = this.reflector.getAllAndOverride<string | boolean>(CLAVE_AUDITAR, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);

    const debeAuditar = !excluida && (Boolean(marcada) || MUTAN.includes(req.method));
    if (!debeAuditar) return next.handle();

    const accion =
      typeof marcada === 'string'
        ? marcada
        : `${ctx.getClass().name.replace(/Controller$/, '').toLowerCase()}.${ctx.getHandler().name}`;

    const inicio = Date.now();
    const base = () => {
      const usuario: UsuarioActual | undefined = req.usuario;
      return {
        usuario,
        // Llave foránea: el tenant del actor. El solicitado va al detalle.
        tenantId: usuario?.tenantId ?? null,
        accion,
        metodo: req.method,
        ruta: req.originalUrl ?? req.url,
        duracionMs: Date.now() - inicio,
        detalle: {
          tenantSolicitado: req.params?.tenantId ?? null,
          params: req.params,
          query: req.query,
          body: cuerpoParaBitacora(req.method, req.originalUrl ?? req.url, req.body),
        },
        // Detrás de Traefik el IP real viene en X-Forwarded-For.
        ip: (req.headers?.['x-forwarded-for']?.split(',')[0] ?? req.ip)?.trim(),
        userAgent: req.headers?.['user-agent'],
      };
    };

    return next.handle().pipe(
      tap(() => {
        void this.bitacora.registrar({
          ...base(),
          exito: true,
          codigo: res.statusCode ?? 200,
        });
      }),
      catchError((err) => {
        void this.bitacora.registrar({
          ...base(),
          exito: false,
          codigo: codigoReal(err),
        });
        return throwError(() => err);
      }),
    );
  }
}
