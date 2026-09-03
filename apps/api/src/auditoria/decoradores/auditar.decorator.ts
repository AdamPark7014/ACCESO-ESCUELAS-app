import { SetMetadata } from '@nestjs/common';

export const CLAVE_AUDITAR = 'auditar';
export const CLAVE_NO_AUDITAR = 'noAuditar';

/**
 * Nombra la acción en la bitácora y fuerza el registro aunque sea un GET.
 *
 * Por defecto se auditan todos los métodos que mutan (POST/PUT/PATCH/DELETE).
 * Los GET no, porque llenarían la tabla de ruido — salvo los que leen algo
 * sensible, como la clave Bluetooth.
 */
export const Auditar = (accion?: string) => SetMetadata(CLAVE_AUDITAR, accion ?? true);

/** Saca una ruta de la bitácora (login, health, webhook de alto volumen). */
export const NoAuditar = () => SetMetadata(CLAVE_NO_AUDITAR, true);
