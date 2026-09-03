import { Global, Module } from '@nestjs/common';
import { ASISTENCIA_SINK } from '../hikvision/asistencia-sink';
import { AsistenciaProyeccionService } from './asistencia-proyeccion.service';
import { SmsStubEnviador } from './mensajeria/sms-stub';
import { WhatsAppCloudEnviador } from './mensajeria/whatsapp-cloud';
import { NotificacionesService } from './notificaciones.service';

/**
 * Módulo hoja @Global: expone ASISTENCIA_SINK sin importar HikvisionModule,
 * así EventosService puede inyectarlo con @Optional() sin ciclo Escuela↔Hikvision.
 */
@Global()
@Module({
  providers: [
    WhatsAppCloudEnviador,
    SmsStubEnviador,
    NotificacionesService,
    AsistenciaProyeccionService,
    { provide: ASISTENCIA_SINK, useExisting: AsistenciaProyeccionService },
  ],
  exports: [
    ASISTENCIA_SINK,
    AsistenciaProyeccionService,
    NotificacionesService,
    WhatsAppCloudEnviador,
    SmsStubEnviador,
  ],
})
export class AsistenciaSinkModule {}
