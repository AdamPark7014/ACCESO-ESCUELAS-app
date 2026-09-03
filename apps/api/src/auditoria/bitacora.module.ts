import { Global, Module } from '@nestjs/common';
import { BitacoraService } from './bitacora.service';
import { BitacoraController } from './bitacora.controller';
import { BitacoraInterceptor } from './bitacora.interceptor';

@Global()
@Module({
  controllers: [BitacoraController],
  providers: [BitacoraService, BitacoraInterceptor],
  exports: [BitacoraService, BitacoraInterceptor],
})
export class BitacoraModule {}
