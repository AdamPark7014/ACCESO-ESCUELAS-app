import { Module } from '@nestjs/common';
import { HikvisionModule } from '../hikvision/hikvision.module';
import { AlumnosService } from './alumnos.service';
import { AsistenciaService } from './asistencia.service';
import { AsistenciaSinkModule } from './asistencia-sink.module';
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
// B1-JORNADA — JornadaService lo provee AsistenciaSinkModule (@Global).
import { JornadaController } from './jornada.controller';
import { LmsService } from './lms.service';
import { MarcaController } from './marca.controller';
import { MarcaService } from './marca.service';
import { NivelesService } from './niveles.service';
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
  imports: [HikvisionModule, AsistenciaSinkModule],
  controllers: [
    EscuelaController,
    AulaController,
    PortalFamiliaController,
    PagosController,
    PagosWebhookController,
    CalificacionesController,
    FamiliasController,
    MarcaController,
    ResumenController,
    PrivacidadController,
    JornadaController, // B1-JORNADA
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
    MarcaService,
    NivelesService,
    PortalFamiliaService,
    PagosService,
    ResumenService,
    PrivacidadService,
  ],
})
export class EscuelaModule {}
