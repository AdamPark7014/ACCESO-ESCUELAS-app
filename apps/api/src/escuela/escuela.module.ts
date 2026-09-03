import { Module } from '@nestjs/common';
import { HikvisionModule } from '../hikvision/hikvision.module';
import { AlumnosService } from './alumnos.service';
import { AsistenciaService } from './asistencia.service';
import { AulaController } from './aula.controller';
import { CalificacionesController } from './calificaciones.controller';
import { CalificacionesService } from './calificaciones.service';
import { CobranzaService } from './cobranza.service';
import { ConsentimientoService } from './consentimiento.service';
import { EnrolamientoService } from './enrolamiento.service';
import { EscuelaController } from './escuela.controller';
import { LmsService } from './lms.service';
import { SmsStubEnviador } from './mensajeria/sms-stub';
import { WhatsAppCloudEnviador } from './mensajeria/whatsapp-cloud';
import { NivelesService } from './niveles.service';
import { NotificacionesService } from './notificaciones.service';
import { PagosController } from './pagos.controller';
import { PagosWebhookController } from './pagos-webhook.controller';
import { PagosService } from './pagos.service';
import { PortalFamiliaController } from './portal-familia.controller';
import { PortalFamiliaService } from './portal-familia.service';

@Module({
  imports: [HikvisionModule],
  controllers: [
    EscuelaController,
    AulaController,
    PortalFamiliaController,
    PagosController,
    PagosWebhookController,
    CalificacionesController,
  ],
  providers: [
    AlumnosService,
    AsistenciaService,
    CalificacionesService,
    CobranzaService,
    ConsentimientoService,
    EnrolamientoService,
    LmsService,
    NivelesService,
    PortalFamiliaService,
    PagosService,
    WhatsAppCloudEnviador,
    SmsStubEnviador,
    NotificacionesService,
  ],
  exports: [NotificacionesService],
})
export class EscuelaModule {}
