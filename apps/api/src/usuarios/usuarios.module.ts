import { Module } from '@nestjs/common';
import { UsuariosService } from './usuarios.service';
import { UsuariosController } from './usuarios.controller';
import { DosPasosAdminService } from './dos-pasos-admin.service';

@Module({
  controllers: [UsuariosController],
  providers: [UsuariosService, DosPasosAdminService],
  exports: [UsuariosService],
})
export class UsuariosModule {}
