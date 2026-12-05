import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { BitacoraService } from '../auditoria/bitacora.service';
import { SIN_BLOQUEO, estaBloqueado, registrarFallo } from './bloqueo';
import { cifrar, descifrar, nuevoSecreto, uriOtpauth, verificarCodigo } from './totp';
import { direccionConAlcance, type TipoAlcanceDireccion } from '@escuela/dominio';
import { alcanceDeLaDireccion } from '../escuela/alcance-direccion';
import type { JwtPayload, UsuarioActual } from './tipos';

export const SECRETO_INSEGURO = 'cambia-esto-en-produccion';

/**
 * Hash real de costo 10 para comparar cuando el correo no existe. El señuelo
 * anterior medía 65 caracteres y bcryptjs lo rechazaba al instante: 0.4 ms
 * contra 48 ms delataban qué correos tienen cuenta (auditoría 02-12-2026).
 */
const HASH_SENUELO = bcrypt.hashSync('señuelo-que-no-es-contraseña-de-nadie', 10);

/** Roles a los que la plataforma pide verificación en dos pasos (decisión del plan de cuentas). */
// Quien maneja dinero, expedientes o todo el plantel debe tener segundo paso.
export const ROLES_CON_2FA = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'DIRECTOR',
  'RECTOR',
  'DIRECTOR_ACADEMICO',
  'CONTROL_ESCOLAR',
  'CAJA',
]);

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
   * Un token nuevo para quien ya está dentro. Lo usa el cambio de contraseña
   * propio: cierra las otras sesiones (`sesionesValidasDesde`) y esta sigue viva
   * porque estrena token en el mismo golpe.
   */
  async renovarSesion(usuarioId: string): Promise<string> {
    const u = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: usuarioId },
      select: { id: true, email: true, rol: true, tenantId: true, tutorId: true, alumnoId: true },
    });
    const payload: JwtPayload = {
      sub: u.id,
      email: u.email,
      rol: u.rol,
      tid: u.tenantId,
      tutorId: u.tutorId,
      alumnoId: u.alumnoId,
    };
    return this.jwt.signAsync(payload);
  }

  /**
   * Qué parte del plantel ve esta cuenta, solo si es una dirección de verdad (`undefined` para cualquier otra:
   * administración, rectoría y los papeles que entran «como» dirección ven todo y no lo preguntan). La web lo
   * usa para no ofrecerle a una dirección con nivel o carrera lo que `PlantelEnteroGuard` le niega.
   */
  async alcanceDeDireccion(usuario: UsuarioActual): Promise<TipoAlcanceDireccion | undefined> {
    if (!direccionConAlcance(usuario)) return undefined;
    if (!usuario.tenantId) return 'SIN_ASIGNAR';
    return (await alcanceDeLaDireccion(this.prisma, usuario.tenantId, usuario)).tipo;
  }

  /** El nivel del alumno de una cuenta ALUMNO, o null si ya no está activo. */
  async nivelDelAlumno(alumnoId: string): Promise<string | null> {
    const a = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, activo: true },
      select: { nivel: true },
    });
    return a?.nivel ?? null;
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
      include: { tenant: { select: { activo: true } } },
    });
    // Escuela suspendida desde la consola: su gente no entra (SUPER_ADMIN no tiene escuela).
    const escuelaSuspendida = Boolean(
      usuario?.tenantId && usuario.tenant && !usuario.tenant.activo,
    );

    // Mismo error y mismo costo para usuario inexistente y contraseña mala:
    // si no, el tiempo de respuesta delata qué correos están dados de alta.
    const hash = usuario?.passwordHash ?? HASH_SENUELO;
    const coincide = await bcrypt.compare(password, hash);
    const ahora = new Date();
    // CUENTAS-F1 — bloqueo por intentos: con la cuenta cerrada ni la contraseña
    // buena entra, y el mensaje es el mismo para no confirmar que la cuenta existe.
    const bloqueada = usuario ? estaBloqueado(usuario, ahora) : false;

    if (!usuario || !coincide || !usuario.activo || bloqueada || escuelaSuspendida) {
      if (usuario && !coincide && !bloqueada) {
        await registrarFallo(this.prisma as never, usuario.id, ahora);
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

    // CUENTAS-F1 — con 2FA la contraseña sola no basta: se entrega un desafío
    // de 5 minutos que no sirve como sesión y se canjea con el código.
    if (usuario.totpActivo) {
      return {
        requiere2fa: true as const,
        desafio: await this.jwt.signAsync({ sub: usuario.id, tipo: '2fa' }, { expiresIn: '5m' }),
      };
    }
    return this.emitirSesion(usuario, ahora, contexto);
  }

  /** Segundo paso del login con 2FA. Los códigos malos cuentan para el bloqueo. */
  async verificar2fa(
    desafio: string,
    codigo: string,
    contexto?: { ip?: string; userAgent?: string },
  ) {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(desafio);
    } catch {
      throw new UnauthorizedException('El desafío venció. Vuelve a entrar.');
    }
    if (payload.tipo !== '2fa') throw new UnauthorizedException('Desafío inválido');
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
    });
    const ahora = new Date();
    if (
      !usuario ||
      !usuario.activo ||
      !usuario.totpActivo ||
      !usuario.totpSecreto ||
      estaBloqueado(usuario, ahora)
    ) {
      throw new UnauthorizedException('Credenciales inválidas');
    }
    const secreto = descifrar(
      usuario.totpSecreto,
      this.config.get<string>('JWT_SECRET', SECRETO_INSEGURO),
    );
    if (!verificarCodigo(secreto, codigo)) {
      await registrarFallo(this.prisma as never, usuario.id, ahora);
      await this.bitacora.registrar({
        tenantId: usuario.tenantId,
        accion: 'auth.2fa-fallido',
        metodo: 'POST',
        ruta: '/api/auth/2fa/verificar',
        exito: false,
        codigo: 401,
        duracionMs: 0,
        detalle: { email: usuario.email },
        ...contexto,
      });
      throw new UnauthorizedException('Código incorrecto');
    }
    return this.emitirSesion(usuario, ahora, contexto);
  }

  private async emitirSesion(
    usuario: {
      id: string;
      email: string;
      nombre: string;
      rol: JwtPayload['rol'];
      tenantId: string | null;
      tutorId: string | null;
      alumnoId: string | null;
      totpActivo?: boolean;
    },
    ahora: Date,
    contexto?: { ip?: string; userAgent?: string },
  ) {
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
      // Dirección debería tener 2FA; la web lo pide si falta (ROLES_CON_2FA).
      debeActivar2fa: ROLES_CON_2FA.has(usuario.rol) && !usuario.totpActivo,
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

    // Un desafío de 2FA no es una sesión.
    if (payload.tipo) throw new UnauthorizedException('Token inválido o expirado');

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
      include: { alumno: { select: { activo: true } }, tenant: { select: { activo: true } } },
    });
    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException('La cuenta ya no está activa');
    }
    // Suspender una escuela desde la consola corta las sesiones abiertas en el siguiente request.
    if (usuario.tenantId && usuario.tenant && !usuario.tenant.activo) {
      throw new UnauthorizedException('La escuela está suspendida. Comunícate con la plataforma.');
    }
    // Cambiar la contraseña o activar 2FA cierra las sesiones abiertas antes.
    if (
      usuario.sesionesValidasDesde &&
      (payload.iat ?? 0) * 1000 < usuario.sesionesValidasDesde.getTime() - 1000
    ) {
      throw new UnauthorizedException('La sesión se cerró. Vuelve a entrar.');
    }
    // CUENTAS-F1 — la baja del alumno corta su sesión aunque nadie apague la cuenta.
    if (usuario.rol === 'ALUMNO' && !usuario.alumno?.activo) {
      throw new UnauthorizedException('La cuenta ya no está activa');
    }

    // Identidad y alcance salen de la DB, no del JWT: desactivar o desvincular
    // tutorId surte efecto en el siguiente request aunque el token aún viva.
    // Sesión de soporte (consola central): el SUPER_ADMIN trabaja anclado a ESE plantel.
    const tenantId =
      payload.sop && usuario.rol === 'SUPER_ADMIN' ? payload.sop.t : usuario.tenantId;
    return {
      id: usuario.id,
      email: usuario.email,
      nombre: usuario.nombre,
      rol: usuario.rol,
      tenantId,
      tutorId: usuario.tutorId,
      alumnoId: usuario.alumnoId,
    };
  }

  // ── Alta y baja de 2FA (con sesión) ──────────────────────────────────────

  private secretoJwt() {
    return this.config.get<string>('JWT_SECRET', SECRETO_INSEGURO);
  }

  /** Genera un secreto nuevo (todavía inactivo) y devuelve la URI para el QR. */
  async iniciar2fa(usuarioId: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
    });
    if (!usuario) throw new UnauthorizedException();
    if (usuario.totpActivo)
      throw new BadRequestException('La verificación en dos pasos ya está activa.');
    const secreto = nuevoSecreto();
    await this.prisma.usuario.update({
      where: { id: usuarioId },
      data: { totpSecreto: cifrar(secreto, this.secretoJwt()) },
    });
    return { secreto, otpauth: uriOtpauth(secreto, usuario.email) };
  }

  /** Activa 2FA si el código de la app coincide; cierra las demás sesiones. */
  async confirmar2fa(usuarioId: string, codigo: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
    });
    if (!usuario?.totpSecreto || usuario.totpActivo) {
      throw new BadRequestException('Primero inicia la verificación en dos pasos.');
    }
    if (!verificarCodigo(descifrar(usuario.totpSecreto, this.secretoJwt()), codigo)) {
      throw new BadRequestException(
        'El código no coincide. Revisa la hora del teléfono y vuelve a intentar.',
      );
    }
    await this.prisma.usuario.update({
      where: { id: usuarioId },
      data: { totpActivo: true, sesionesValidasDesde: new Date() },
    });
    return { activo: true };
  }

  /** Apagar 2FA exige un código vigente: con la sesión robada sola no se apaga. */
  async desactivar2fa(usuarioId: string, codigo: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
    });
    if (!usuario?.totpActivo || !usuario.totpSecreto) {
      throw new BadRequestException('La verificación en dos pasos no está activa.');
    }
    if (!verificarCodigo(descifrar(usuario.totpSecreto, this.secretoJwt()), codigo)) {
      throw new BadRequestException('Código incorrecto.');
    }
    await this.prisma.usuario.update({
      where: { id: usuarioId },
      data: { totpActivo: false, totpSecreto: null },
    });
    return { activo: false };
  }

  static async hashear(password: string): Promise<string> {
    return bcrypt.hash(password, 10);
  }
}
