import type { RolUsuario } from './roles';

/** Lo que viaja dentro del JWT. Nada sensible: solo identidad y alcance. */
export interface JwtPayload {
  sub: string;
  email: string;
  rol: RolUsuario;
  /** null solo para SUPER_ADMIN */
  tid: string | null;
}

/** Lo que queda colgado en `request.usuario` tras pasar el guard. */
export interface UsuarioActual {
  id: string;
  email: string;
  rol: RolUsuario;
  tenantId: string | null;
}
