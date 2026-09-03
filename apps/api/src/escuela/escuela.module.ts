import { Module } from '@nestjs/common';
import { HikvisionModule } from '../hikvision/hikvision.module';
import { AlumnosService } from './alumnos.service';
import { AsistenciaService } from './asistencia.service';
import { CobranzaService } from './cobranza.service';
import { ConsentimientoService } from './consentimiento.service';
import { EnrolamientoService } from './enrolamiento.service';
import { EscuelaController } from './escuela.controller';
import { LmsService } from './lms.service';

@Module({
  imports: [HikvisionModule],
  controllers: [EscuelaController],
  providers: [
    AlumnosService,
    AsistenciaService,
    CobranzaService,
    ConsentimientoService,
    EnrolamientoService,
    LmsService,
  ],
})
export class EscuelaModule {}
