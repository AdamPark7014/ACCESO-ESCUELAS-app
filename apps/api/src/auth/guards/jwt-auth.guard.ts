import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from '../auth.service';
import { CLAVE_PUBLICO } from '../decoradores/publico.decorator';

/**
 * Lo único que puede hacer una cuenta a la que se le exige la verificación en dos pasos y aún no la tiene
 * (`DOS_PASOS_OBLIGATORIO` encendida): preguntar quién es, ver cómo está su verificación y darla de alta.
 * Todo lo demás da 403 `DOS_PASOS_REQUERIDO`. El prefijo `/api` es opcional para que la prueba y un proxy sin él coincidan.
 */
const RUTAS_DEL_ALTA: ReadonlyArray<{ metodo: string; ruta: RegExp }> = [
  { metodo: 'GET', ruta: /^(?:\/api)?\/auth\/yo\/?$/ },
  { metodo: 'GET', ruta: /^(?:\/api)?\/auth\/2fa\/estado\/?$/ },
  { metodo: 'POST', ruta: /^(?:\/api)?\/auth\/2fa\/(?:iniciar|confirmar)\/?$/ },
];

export function esRutaDelAltaDeDosPasos(metodo: string | undefined, url: string | undefined): boolean {
  const ruta = (url ?? '').split('?')[0];
  return RUTAS_DEL_ALTA.some((r) => r.metodo === (metodo ?? '').toUpperCase() && r.ruta.test(ruta));
}

/**
 * Guard global: por defecto TODO exige token. Para abrir una ruta hay que
 * marcarla con @Publico() explícitamente.
 *
 * Al revés (guard opt-in) un olvido deja un endpoint abierto — y en esta API
 * un endpoint abierto abre puertas de verdad.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const esPublico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (esPublico) return true;

    const req = ctx.switchToHttp().getRequest();
    const cabecera: string | undefined = req.headers?.authorization;

    if (!cabecera?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Falta el encabezado Authorization: Bearer <token>');
    }

    const usuario = await this.auth.validarToken(cabecera.slice(7).trim());
    // Se cuelga antes de decidir: el rechazo que graba `AccesoDenegadoFilter` lleva así al actor y su plantel.
    req.usuario = usuario;
    // La obligatoriedad vive aquí y no solo en la web: una pantalla que se salta no es un candado.
    if (usuario.debeActivar2fa && !esRutaDelAltaDeDosPasos(req.method, req.originalUrl ?? req.url)) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        code: 'DOS_PASOS_REQUERIDO',
        message: 'Tu cuenta debe activar la verificación en dos pasos antes de seguir.',
      });
    }
    return true;
  }
}
