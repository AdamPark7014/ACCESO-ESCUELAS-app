import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HctService } from './services/hct.service';
import { SincronizacionService } from './services/sincronizacion.service';
import { EventosService } from './services/eventos.service';
import { VisitasService } from './services/visitas.service';
import { PlataformaController } from './controllers/plataforma.controller';
import { AccesosController } from './controllers/accesos.controller';
import { VisitasController } from './controllers/visitas.controller';
import { VideoController } from './controllers/video.controller';
import { WebhookController } from './controllers/webhook.controller';

@Module({
  imports: [ConfigModule],
  controllers: [
    PlataformaController,
    AccesosController,
    VisitasController,
    VideoController,
    WebhookController,
  ],
  providers: [HctService, SincronizacionService, EventosService, VisitasService],
  exports: [HctService, SincronizacionService, EventosService, VisitasService],
})
export class HikvisionModule {}
