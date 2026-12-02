import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { EntregasService } from './entregas.service';

/**
 * Corre antes del interceptor de multer (en Nest los guards van antes que los
 * interceptores): si la tarea está cerrada, sin intentos o no es del grupo del
 * alumno, se responde sin haber leído ni un byte del archivo.
 *
 * El tutor indica a su hijo en la consulta (`?alumnoId=`), porque el cuerpo
 * multipart todavía no se ha leído en este punto.
 */
@Injectable()
export class PuedeEnviarGuard implements CanActivate {
  constructor(private readonly entregas: EntregasService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<{
      params: Record<string, string>;
      query: Record<string, unknown>;
      usuario?: UsuarioActual;
    }>();
    if (!req.usuario) return false;
    const alumnoId = typeof req.query.alumnoId === 'string' ? req.query.alumnoId : undefined;
    return this.entregas.prevalidar(req.params.tenantId, req.usuario, req.params.tareaId, alumnoId);
  }
}
