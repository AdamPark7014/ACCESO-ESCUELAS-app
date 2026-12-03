import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { TenantGuard } from './guards/tenant.guard';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { CorreoEnviador } from '../escuela/mensajeria/correo';
import { AccesoService } from './acceso.service';
import { InvitacionesController } from './invitaciones.controller';
import { SoporteService } from './soporte.service';

@Global()
@Module({
  imports: [
    ConfigModule,
    UsuariosModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET', 'cambia-esto-en-produccion'),
        signOptions: { expiresIn: config.get<string>('JWT_EXPIRA_EN', '8h') },
      }),
    }),
  ],
  controllers: [AuthController, InvitacionesController],
  providers: [AuthService, AccesoService, SoporteService, CorreoEnviador, JwtAuthGuard, RolesGuard, TenantGuard],
  exports: [AuthService, AccesoService, SoporteService, JwtAuthGuard, RolesGuard, TenantGuard],
})
export class AuthModule {}
