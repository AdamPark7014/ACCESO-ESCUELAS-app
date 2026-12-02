import { Injectable, Logger, UnauthorizedException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { BitacoraService } from '../auditoria/bitacora.service';
import { SIN_BLOQUEO, estaBloqueado, trasFallo } from './bloqueo';
import type { JwtPayload, UsuarioActual } from './tipos';

export const SECRETO_INSEGURO = 'cambia-esto-en-produccion';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly bitacora: BitacoraService,
  ) {}

  /**
   * El secreto de ejemplo firma tokens que cualquiera puede falsificar.
   * En producción eso no es un aviso: es un arranque abortado.
   */
  onModuleInit() {
    const secreto = this.config.get<string>('JWT_SECRET', '');
    const enProduccion = this.config.get<string>('NODE_ENV') === 'production';

    if (!secreto || secreto === SECRETO_INSEGURO) {
      const mensaje =
        'JWT_SECRET sigue en el valor de ejemplo. Cualquiera puede firmar tokens válidos.';
      if (enProduccion) throw new Error(`${mensaje} Abortando.`);
      this.logger.warn(`${mensaje} Cámbialo antes de desplegar.`);
    }
  }

  /**
   * El login se audita aquí y no en el interceptor porque en una ruta pública
   * `request.usuario` todavía no existe: el interceptor grabaría el evento sin
   * tenant y ningún ADMIN podría verlo. Los intentos FALLIDOS son el dato más
   * valioso de toda la bitácora — ahí se ve la fuerza bruta.
   */
  async login(email: string, password: string, contexto?: { ip?: string; userAgent?: string }) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { email: email.toLowerCase().trim() },
    });

    // Mismo error y mismo costo para usuario inexistente y contraseña mala:
    // si no, el tiempo de respuesta delata qué correos están dados de alta.
    const hash = usuario?.passwordHash ?? '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin';
    const coincide = await bcrypt.compare(password, hash);
    const ahora = new Date();
    // CUENTAS-F1 — bloqueo por intentos: con la cuenta cerrada ni la contraseña
    // buena entra, y el mensaje es el mismo para no confirmar que la cuenta existe.
    const bloqueada = usuario ? estaBloqueado(usuario, ahora) : false;

    if (!usuario || !coincide || !usuario.activo || bloqueada) {
      if (usuario && !coincide && !bloqueada) {
        await this.prisma.usuario.update({
          where: { id: usuario.id },
          data: trasFallo(usuario, ahora),
        });
      }
      await this.bitacora.registrar({
        tenantId: usuario?.tenantId ?? null,
        accion: 'auth.login-fallido',
        metodo: 'POST',
        ruta: '/api/auth/login',
        exito: false,
        codigo: 401,
        duracionMs: 0,
        detalle: {
          email: email.toLowerCase().trim(),
          motivo: !usuario
            ? 'usuario-inexistente'
            : bloqueada
              ? 'cuenta-bloqueada'
              : !coincide
                ? 'password-incorrecta'
                : 'cuenta-inactiva',
        },
        ...contexto,
      });
      throw new UnauthorizedException('Credenciales inválidas');
    }

    await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: { ultimoAcceso: ahora, ...SIN_BLOQUEO },
    });

    const payload: JwtPayload = {
      sub: usuario.id,
      email: usuario.email,
      rol: usuario.rol,
      tid: usuario.tenantId,
      tutorId: usuario.tutorId,
      alumnoId: usuario.alumnoId,
    };

    await this.bitacora.registrar({
      usuario: {
        id: usuario.id,
        email: usuario.email,
        nombre: usuario.nombre,
        rol: usuario.rol,
        tenantId: usuario.tenantId,
        tutorId: usuario.tutorId,
      },
      tenantId: usuario.tenantId,
      accion: 'auth.login',
      metodo: 'POST',
      ruta: '/api/auth/login',
      exito: true,
      codigo: 200,
      duracionMs: 0,
      ...contexto,
    });

    return {
      accessToken: await this.jwt.signAsync(payload),
      usuario: {
        id: usuario.id,
        email: usuario.email,
        nombre: usuario.nombre,
        rol: usuario.rol,
        tenantId: usuario.tenantId,
        tutorId: usuario.tutorId,
        alumnoId: usuario.alumnoId,
      },
    };
  }

  /**
   * Verifica el token y vuelve a leer al usuario de la base.
   *
   * Sí, es una consulta por request. Es a propósito: sin esto, desactivar a
   * alguien no surte efecto hasta que su token expire, y un despido no puede
   * esperar 8 horas.
   */
  async validarToken(token: string): Promise<UsuarioActual> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
      include: { alumno: { select: { activo: true } } },
    });
    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException('La cuenta ya no está activa');
    }
    // CUENTAS-F1 — la baja del alumno corta su sesión aunque nadie apague la cuenta.
    if (usuario.rol === 'ALUMNO' && !usuario.alumno?.activo) {
      throw new UnauthorizedException('La cuenta ya no está activa');
    }

    // Identidad y alcance salen de la DB, no del JWT: desactivar o desvincular
    // tutorId surte efecto en el siguiente request aunque el token aún viva.
    return {
      id: usuario.id,
      email: usuario.email,
      nombre: usuario.nombre,
      rol: usuario.rol,
      tenantId: usuario.tenantId,
      tutorId: usuario.tutorId,
      alumnoId: usuario.alumnoId,
    };
  }

  static async hashear(password: string): Promise<string> {
    return bcrypt.hash(password, 10);
  }
}
