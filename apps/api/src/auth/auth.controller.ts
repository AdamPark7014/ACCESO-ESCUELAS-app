import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AccesoService } from './acceso.service';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { Publico } from './decoradores/publico.decorator';
import { Usuario } from './decoradores/usuario.decorator';
import type { UsuarioActual } from './tipos';
import { UsuariosService } from '../usuarios/usuarios.service';
import { CambiarPasswordDto } from '../usuarios/dto/password.dto';
import { Auditar, NoAuditar } from '../auditoria/decoradores/auditar.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly usuarios: UsuariosService,
    private readonly acceso: AccesoService,
  ) {}

  // CUENTAS-F1 — recuperar y fijar contraseña con enlace de un solo uso.
  @Auditar('auth.recuperar-solicitud')
  @Publico()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('recuperar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Manda un enlace para restablecer la contraseña (misma respuesta exista o no)' })
  recuperar(@Body() body: { email?: string }) {
    return this.acceso.solicitarRecuperacion(body?.email ?? '');
  }

  @Auditar('auth.fijar-password')
  @Publico()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('fijar-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Canjea un enlace de invitación o recuperación y fija la contraseña' })
  fijarPassword(@Body() body: { token?: string; password?: string }) {
    return this.acceso.fijarPassword(body?.token ?? '', body?.password ?? '');
  }

  // Lo audita AuthService, que sí sabe a qué tenant pertenece quien entra.
  @NoAuditar()
  @Publico()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Devuelve un JWT. Mándalo como Authorization: Bearer <token>' })
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(dto.email, dto.password, {
      ip: ((req.headers['x-forwarded-for'] as string)?.split(',')[0] ?? req.ip)?.trim(),
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('yo')
  @ApiOperation({ summary: 'Quién soy según mi token (y si sigo activo)' })
  yo(@Usuario() usuario: UsuarioActual) {
    return usuario;
  }

  @Auditar('auth.cambiar-password')
  @Post('cambiar-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cambia mi propia contraseña (exige la actual)' })
  cambiarPassword(@Usuario() usuario: UsuarioActual, @Body() dto: CambiarPasswordDto) {
    return this.usuarios.cambiarPasswordPropia(usuario, dto.passwordActual, dto.passwordNueva);
  }
}
