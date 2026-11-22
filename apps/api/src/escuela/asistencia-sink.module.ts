import { Global, Module } from '@nestjs/common';
import { ASISTENCIA_SINK } from '../hikvision/asistencia-sink';
import { AsistenciaProyeccionService } from './asistencia-proyeccion.service';
import { JornadaService } from './jornada.service';
import { SmsStubEnviador } from './mensajeria/sms-stub';
import { WhatsAppCloudEnviador } from './mensajeria/whatsapp-cloud';
import { NotificacionesService } from './notificaciones.service';
import { OrquestacionService } from './orquestacion/orquestacion.service';

/**
 * Módulo hoja @Global: expone ASISTENCIA_SINK sin importar HikvisionModule,
 * así EventosService puede inyectarlo con @Optional() sin ciclo Escuela↔Hikvision.
 *
 * JornadaService vive aquí y no en EscuelaModule porque la proyección lo
 * necesita para clasificar cada paso, y la proyección corre desde el sondeo
 * de Hikvision, que no importa EscuelaModule. Al exportarse desde un módulo
 * @Global, JornadaController lo inyecta sin que EscuelaModule lo provea.
 *
 * OrquestacionService (reglas de acceso del plantel) vive aquí por la misma
 * razón: la proyección le pide el dictamen de cada paso.
 */
@Global()
@Module({
  providers: [
    WhatsAppCloudEnviador,
    SmsStubEnviador,
    NotificacionesService,
    JornadaService,
    OrquestacionService,
    AsistenciaProyeccionService,
    { provide: ASISTENCIA_SINK, useExisting: AsistenciaProyeccionService },
  ],
  exports: [
    ASISTENCIA_SINK,
    AsistenciaProyeccionService,
    NotificacionesService,
    JornadaService,
    OrquestacionService,
    WhatsAppCloudEnviador,
    SmsStubEnviador,
  ],
})
export class AsistenciaSinkModule {}
