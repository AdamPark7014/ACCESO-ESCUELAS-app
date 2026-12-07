import { Body, Controller, ForbiddenException, Get, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AccesoService } from './acceso.service';
import { AuthService } from './auth.service';
import { SoporteService } from './soporte.service';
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
    private readonly soporte: SoporteService,
  ) {}

  // CUENTAS-F1 — recuperar y fijar contraseña con enlace de un solo uso.
  @Auditar('auth.recuperar-solicitud')
  @Publico()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('recuperar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Manda un enlace para restablecer la contraseña (misma respuesta exista o no)' })
  recuperar(@Body() body: { email?: string }) {
    return this.acceso.solicitarRecuperacion(String(body?.email ?? ''));
  }

  // Lo pregunta /bienvenida y /restablecer al abrirse: no hace escribir una contraseña a quien ya no puede fijarla.
  @NoAuditar()
  @Publico()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('enlace/comprobar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Dice si un enlace de invitación o recuperación todavía sirve (misma respuesta para todo lo que no sirve)' })
  comprobarEnlace(@Body() body: { token?: string }) {
    return this.acceso.comprobarEnlace(String(body?.token ?? ''));
  }

  @Auditar('auth.fijar-password')
  @Publico()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('fijar-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Canjea un enlace de invitación o recuperación y fija la contraseña' })
  fijarPassword(@Body() body: { token?: string; password?: string }) {
    return this.acceso.fijarPassword(String(body?.token ?? ''), String(body?.password ?? ''));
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

  // «Entrar con un clic» desde la consola central. Lo audita SoporteService
  // (bitácora del plantel con el correo de quien entra).
  @NoAuditar()
  @Publico()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('soporte/canjear')
  @HttpCode(200)
  @ApiOperation({ summary: 'Canjea el enlace de soporte de la consola por una sesión en ese plantel' })
  canjearSoporte(@Body() body: { token?: string }, @Req() req: Request) {
    return this.soporte.canjear(String(body?.token ?? ''), {
      ip: ((req.headers['x-forwarded-for'] as string)?.split(',')[0] ?? req.ip)?.trim(),
      userAgent: req.headers['user-agent'],
    });
  }

  // CUENTAS-F1 — verificación en dos pasos.
  // Con `respaldo` el segundo paso es un código de respaldo (de un solo uso); con `codigo`, el de la app.
  @NoAuditar()
  @Publico()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('2fa/verificar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Segundo paso del login: canjea el desafío con el código de la app o con un código de respaldo' })
  verificar2fa(
    @Body() body: { desafio?: string; codigo?: string; respaldo?: string },
    @Req() req: Request,
  ) {
    const contexto = {
      ip: ((req.headers['x-forwarded-for'] as string)?.split(',')[0] ?? req.ip)?.trim(),
      userAgent: req.headers['user-agent'],
    };
    if (body?.respaldo !== undefined) {
      return this.auth.verificarRespaldo(String(body?.desafio ?? ''), String(body.respaldo), contexto);
    }
    return this.auth.verificar2fa(String(body?.desafio ?? ''), String(body?.codigo ?? ''), contexto);
  }

  @Get('2fa/estado')
  @ApiOperation({ summary: 'Cómo está mi verificación en dos pasos (activa, códigos de respaldo que quedan, si mi rol la exige)' })
  estado2fa(@Usuario() usuario: UsuarioActual) {
    return this.auth.estado2fa(usuario.id);
  }

  @Auditar('auth.2fa-iniciar')
  @Post('2fa/iniciar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Genera el secreto y la URI del QR (todavía inactivo)' })
  iniciar2fa(@Usuario() usuario: UsuarioActual) {
    this.auth.exigirFueraDeSoporte(usuario);
    return this.auth.iniciar2fa(usuario.id);
  }

  @Auditar('auth.2fa-confirmar')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('2fa/confirmar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Activa la verificación en dos pasos con un código de la app; entrega los 10 códigos de respaldo y un token nuevo' })
  confirmar2fa(@Usuario() usuario: UsuarioActual, @Body() body: { codigo?: string }) {
    this.auth.exigirFueraDeSoporte(usuario);
    return this.auth.confirmar2fa(usuario.id, body?.codigo ?? '');
  }

  @Auditar('auth.2fa-respaldo-regenerar')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('2fa/respaldo/regenerar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Genera 10 códigos de respaldo nuevos (los anteriores dejan de servir); exige un código vigente de la app' })
  regenerarRespaldo(@Usuario() usuario: UsuarioActual, @Body() body: { codigo?: string }) {
    this.auth.exigirFueraDeSoporte(usuario);
    return this.auth.regenerarRespaldo(usuario.id, body?.codigo ?? '');
  }

  @Auditar('auth.2fa-desactivar')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('2fa/desactivar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Apaga la verificación en dos pasos (exige un código vigente)' })
  desactivar2fa(@Usuario() usuario: UsuarioActual, @Body() body: { codigo?: string }) {
    this.auth.exigirFueraDeSoporte(usuario);
    return this.auth.desactivar2fa(usuario.id, body?.codigo ?? '');
  }

  @Get('yo')
  @ApiOperation({ summary: 'Quién soy según mi token (y si sigo activo)' })
  async yo(@Usuario() usuario: UsuarioActual) {
    // El alumno lleva su nivel: la web decide con él si le enseña «Colegiaturas»
    // (solo el universitario paga lo suyo; en K-12 paga la familia).
    if (usuario.rol === 'ALUMNO' && usuario.alumnoId) {
      return { ...usuario, nivelAlumno: await this.auth.nivelDelAlumno(usuario.alumnoId) };
    }
    // La dirección lleva su alcance (`TODO`, `RECORTADO` o `SIN_ASIGNAR`): con nivel o carrera lee en Cobranza solo
    // los adeudos de su recorte y no cobra, condona ni ve Colegiaturas; la web decide con él qué le ofrece.
    // Si el plantel tiene un nivel de oferta libre (universidad): sin él, la web no enseña Oferta, Planes ni Citas.
    const ofertaLibre = usuario.tenantId ? await this.auth.tenantConOfertaLibre(usuario.tenantId) : false;
    const direccionAlcance = await this.auth.alcanceDeDireccion(usuario);
    if (direccionAlcance) return { ...usuario, ofertaLibre, direccionAlcance };
    return { ...usuario, ofertaLibre };
  }

  @Auditar('auth.cambiar-password')
  @Post('cambiar-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cambia mi propia contraseña (exige la actual)' })
  async cambiarPassword(@Usuario() usuario: UsuarioActual, @Body() dto: CambiarPasswordDto) {
    // Una sesión de soporte es el SUPER_ADMIN anclado a un plantel por el token de la consola (`enSoporte`): el token
    // nuevo saldría sin ese ancla y sin su duración corta, así que ahí no se cambia la contraseña.
    if (usuario.enSoporte) {
      throw new ForbiddenException('Desde una sesión de soporte no se cambia la contraseña: hazlo entrando a la consola.');
    }
    await this.usuarios.cambiarPasswordPropia(usuario, dto.passwordActual, dto.passwordNueva);
    // Cambiar la contraseña cierra las demás sesiones; esta sigue con un token nuevo.
    return { ok: true, accessToken: await this.auth.renovarSesion(usuario.id) };
  }
}
