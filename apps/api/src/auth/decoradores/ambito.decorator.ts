import { SetMetadata } from '@nestjs/common';
import type { Ambito as AmbitoAcceso } from '@escuela/dominio';

export const CLAVE_AMBITO = 'ambitoDeRuta';

/**
 * La parte del colegio a la que pertenece la ruta (o el controlador entero).
 * Con ella `RolesGuard` deja pasar a los papeles que actúan como otro rol
 * solo en su ámbito (prefectura en disciplina, caja en caja…). Una ruta sin
 * ámbito no admite equivalencias. Ver `EQUIVALENCIAS` en `@escuela/dominio`.
 */
export const Ambito = (...ambitos: AmbitoAcceso[]) => SetMetadata(CLAVE_AMBITO, ambitos);
