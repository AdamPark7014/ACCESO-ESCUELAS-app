import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn } from 'class-validator';
import { CANALES_AVISO, type CanalAviso } from '../mensajeria/puerto';

/**
 * Cuerpo de `PUT /tenants/:tenantId/avisos/preferencias/:tipo`.
 *
 * El arreglo vacío está permitido a propósito: es como un tutor dice «no
 * quiero este aviso por ningún lado». No es un campo sin llenar.
 */
export class GuardarPreferenciaDto {
  @ApiProperty({
    isArray: true,
    enum: CANALES_AVISO,
    example: ['INAPP', 'CORREO'],
    description:
      'Canales aceptados, EN ORDEN de preferencia: se entrega por el primero ' +
      'que se pueda usar. PUSH (el celular) sale además, no en vez de otro. Vacío = baja voluntaria de ese tipo de aviso.',
  })
  @IsArray()
  @ArrayMaxSize(CANALES_AVISO.length)
  @IsIn(CANALES_AVISO as unknown as string[], { each: true })
  canales!: CanalAviso[];
}
