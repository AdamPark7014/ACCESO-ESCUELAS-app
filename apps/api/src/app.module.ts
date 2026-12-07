import { AsistenteModule } from './asistente/asistente.controller';
import { ConsolaModule } from './consola/consola.controller';
import { ControlModule } from './control/control.controller';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { TenantGuard } from './auth/guards/tenant.guard';
import { BitacoraModule } from './auditoria/bitacora.module';
import { BitacoraInterceptor } from './auditoria/bitacora.interceptor';
import { UsuariosModule } from './usuarios/usuarios.module';
import { HikvisionModule } from './hikvision/hikvision.module';
import { AsistenciaSinkModule } from './escuela/asistencia-sink.module';
import { EscuelaModule } from './escuela/escuela.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../../.env', '.env'] }),
    ScheduleModule.forRoot(),
    // Protege TU API. No tiene nada que ver con los 5 req/s de Hikvision,
    // que se respetan dentro del cliente HCT.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    AuthModule,
    BitacoraModule,
    UsuariosModule,
    ConsolaModule,
    AsistenteModule,
    ControlModule,
    // Global sink antes de Hikvision para que EventosService reciba ASISTENCIA_SINK.
    AsistenciaSinkModule,
    HikvisionModule,
    EscuelaModule,
    HealthModule,
  ],
  providers: [
    // El orden importa: primero se autentica, luego se revisa el rol y al
    // final el tenant. Un guard de tenant sin usuario no sirve de nada.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: TenantGuard },
    // Los interceptores corren después de los guards, así que aquí ya hay
    // usuario en el request — y los 403 de los guards también quedan grabados.
    { provide: APP_INTERCEPTOR, useClass: BitacoraInterceptor },
  ],
})
export class AppModule {}
