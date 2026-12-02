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
] as const;
export type RolUsuario = (typeof ROLES_USUARIO)[number];
