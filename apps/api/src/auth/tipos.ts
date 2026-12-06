import type { RolUsuario } from './roles';

/** Lo que viaja dentro del JWT. Nada sensible: solo identidad y alcance. */
export interface JwtPayload {
  sub: string;
  email: string;
  rol: RolUsuario;
  /** null solo para SUPER_ADMIN */
  tid: string | null;
  /** Expediente de familia si el rol es TUTOR (se revalida en DB). */
  tutorId?: string | null;
  /** Ficha del alumno si el rol es ALUMNO (se revalida en DB). */
  alumnoId?: string | null;
  /** Solo en el desafío de 2FA: ese token NO es una sesión. */
  tipo?: '2fa';
  /** Sesión de soporte abierta desde la consola central: plantel y correo de quien entra. */
  sop?: { t: string; q: string };
  /** Emitido en (segundos). Lo pone jsonwebtoken. */
  iat?: number;
}

/** Lo que queda colgado en `request.usuario` tras pasar el guard. */
export interface UsuarioActual {
  id: string;
  email: string;
  /** Siempre viene de DB en validarToken / login. */
  nombre?: string;
  rol: RolUsuario;
  tenantId: string | null;
  /** Expediente de familia; null/undefined si no hay vínculo. */
  tutorId?: string | null;
  /** Ficha del alumno con cuenta propia; null/undefined si no es ALUMNO. */
  alumnoId?: string | null;
  /**
   * El rol de la cuenta cuando entra a una ruta «como» otro rol por su ámbito
   * (p. ej. CAJA como DIRECTOR en caja). `rol` es el efectivo en esa ruta.
   */
  rolReal?: RolUsuario;
  /**
   * Solo lo pone `ControlService` tras verificar la firma Ed25519 de la consola
   * central. Nunca sale de un token ni de una petición HTTP: el guard arma
   * `UsuarioActual` en el servidor y no copia este campo.
   */
  firmadoPorConsola?: true;
  /**
   * Sesión de soporte de la consola central (SUPER_ADMIN anclado a un plantel): solo la pone `validarToken` cuando el
   * token trae `sop`. Un SUPER_ADMIN que por un dato raro tenga plantel en la base NO es una sesión de soporte.
   */
  enSoporte?: true;
  /**
   * Solo si `DOS_PASOS_OBLIGATORIO` está encendida y la cuenta es de un rol de `ROLES_CON_2FA` sin verificación en dos
   * pasos. Lo pone `validarToken` leyendo la base; `JwtAuthGuard` cierra con 403 todo menos el alta, y `GET auth/yo`
   * lo devuelve para que la web lleve a la persona a activarla.
   */
  debeActivar2fa?: true;
}
