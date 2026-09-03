import { SetMetadata } from '@nestjs/common';

export const CLAVE_PUBLICO = 'esPublico';

/**
 * Marca una ruta como abierta. El guard de JWT es global: sin este decorador
 * TODO exige token. Es a propósito — que olvidar un guard cierre la puerta,
 * no que la abra.
 */
export const Publico = () => SetMetadata(CLAVE_PUBLICO, true);
