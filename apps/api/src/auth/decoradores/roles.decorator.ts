import { SetMetadata } from '@nestjs/common';
import type { RolUsuario } from '../roles';

export const CLAVE_ROLES = 'rolesPermitidos';

/** Restringe la ruta a ciertos roles. SUPER_ADMIN siempre pasa. */
export const Roles = (...roles: RolUsuario[]) => SetMetadata(CLAVE_ROLES, roles);
