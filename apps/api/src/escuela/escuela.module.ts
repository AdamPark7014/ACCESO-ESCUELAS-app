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
import { FamiliasController } from './familias.controller';
import { FamiliasService } from './familias.service';
import { EventosRetencionService } from './eventos-retencion.service';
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
import { PrivacidadController } from './privacidad.controller';
import { PrivacidadService } from './privacidad.service';
import { ResumenController } from './resumen.controller';
import { ResumenService } from './resumen.service';

@Module({
  imports: [HikvisionModule],
  controllers: [
    EscuelaController,
    AulaController,
    PortalFamiliaController,
    PagosController,
    PagosWebhookController,
    CalificacionesController,
    FamiliasController,
    ResumenController,
    PrivacidadController,
  ],
  providers: [
    AlumnosService,
    AsistenciaService,
    CalificacionesService,
    CobranzaService,
    ConsentimientoService,
    EnrolamientoService,
    FamiliasService,
    EventosRetencionService,
    LmsService,
    NivelesService,
    PortalFamiliaService,
    PagosService,
    ResumenService,
    WhatsAppCloudEnviador,
    SmsStubEnviador,
    NotificacionesService,
    PrivacidadService,
  ],
  exports: [NotificacionesService],
})
export class EscuelaModule {}
