/**
 * Roles de nuestra plataforma (no de HCT).
 *
 * Se declara aquí —no se importa de `@prisma/client`— para que `tsc` tipifique
 * sin exigir `prisma generate` (el client generado no se versiona en la plantilla).
 * Debe coincidir con el enum `RolUsuario` de `prisma/schema.prisma`.
 */
export const ROLES_USUARIO = [
  'SUPER_ADMIN',
  'ADMIN',
  'DIRECTOR',
  'DOCENTE',
  'TUTOR',
  'OPERADOR',
  'RECEPCION',
  'ALUMNO',
  'PREFECTO',
  'ORIENTADOR',
  'CONTROL_ESCOLAR',
  'CAJA',
  'RECTOR',
  'DIRECTOR_ACADEMICO',
] as const;
export type RolUsuario = (typeof ROLES_USUARIO)[number];

/**
 * Cuentas de familia: no son personal del colegio. Una TUTOR cuelga del
 * expediente de un adulto (Familias) y una ALUMNO de la ficha del menor; por eso
 * no se crean desde Usuarios y «Sin estrenar» del personal no las cuenta.
 */
export const ROLES_DE_FAMILIA: readonly RolUsuario[] = ['TUTOR', 'ALUMNO'];

/** Personal del colegio: todo lo que no es familia ni alumno (ni la plataforma). */
export const esPersonal = (rol: RolUsuario): boolean =>
  !ROLES_DE_FAMILIA.includes(rol) && rol !== 'SUPER_ADMIN';

/** Los roles que se dan de alta desde Usuarios (el personal que el colegio contrata). */
export const ROLES_DEL_PERSONAL: readonly RolUsuario[] = ROLES_USUARIO.filter(esPersonal);
