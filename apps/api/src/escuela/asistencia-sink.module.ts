import { Global, Module } from '@nestjs/common';
import { ASISTENCIA_SINK } from '../hikvision/asistencia-sink';
import { AsistenciaProyeccionService } from './asistencia-proyeccion.service';
import { JornadaService } from './jornada.service';
import { SmsStubEnviador } from './mensajeria/sms-stub';
import { WhatsAppCloudEnviador } from './mensajeria/whatsapp-cloud';
import { NotificacionesService } from './notificaciones.service';

/**
 * Módulo hoja @Global: expone ASISTENCIA_SINK sin importar HikvisionModule,
 * así EventosService puede inyectarlo con @Optional() sin ciclo Escuela↔Hikvision.
 *
 * JornadaService vive aquí y no en EscuelaModule porque la proyección lo
 * necesita para clasificar cada paso, y la proyección corre desde el sondeo
 * de Hikvision, que no importa EscuelaModule. Al exportarse desde un módulo
 * @Global, JornadaController lo inyecta sin que EscuelaModule lo provea.
 */
@Global()
@Module({
  providers: [
    WhatsAppCloudEnviador,
    SmsStubEnviador,
    NotificacionesService,
    JornadaService,
    AsistenciaProyeccionService,
    { provide: ASISTENCIA_SINK, useExisting: AsistenciaProyeccionService },
  ],
  exports: [
    ASISTENCIA_SINK,
    AsistenciaProyeccionService,
    NotificacionesService,
    JornadaService,
    WhatsAppCloudEnviador,
    SmsStubEnviador,
  ],
})
export class AsistenciaSinkModule {}
