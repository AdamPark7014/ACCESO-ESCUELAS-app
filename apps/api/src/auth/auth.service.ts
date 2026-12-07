import {
  BadRequestException,
  ForbiddenException,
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
import {
  huellaDeCodigoRespaldo,
  normalizarCodigoRespaldo,
  nuevosCodigosRespaldo,
} from './codigos-respaldo';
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

/**
 * Roles OBLIGADOS a la verificación en dos pasos (con `DOS_PASOS_OBLIGATORIO` encendida). **Único lugar donde se
 * decide**: cambiar la lista aquí cambia la obligación en la API, en la web (`obligatorio` de `estado2fa`) y en las
 * apps (`debeActivar2fa` del login). Los roles que no están aquí la tienen opcional en «Mi cuenta» (con
 * `DOS_PASOS_PARA_TODOS` encendida, ver `estado2fa`).
 *
 * Decisión de Adam, 06-12-2026 19:46 UTC («1 si»): obligatoria para quien maneja dinero, expedientes o todo el
 * plantel. Adam todavía puede ajustar la lista en una tarjeta.
 */
export const ROLES_CON_2FA = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'DIRECTOR',
  'RECTOR',
  'DIRECTOR_ACADEMICO',
  'CONTROL_ESCOLAR',
  'CAJA',
]);

/**
 * La bandera `DOS_PASOS_OBLIGATORIO`. APAGADA por omisión: sin ella nadie está obligado a activar nada y
 * `debeActivar2fa` no se manda; quien activó su verificación por gusto sigue pasando por el desafío.
 */
export function banderaEncendida(valor: unknown): boolean {
  return ['1', 'true', 'si', 'sí', 'on', 'yes'].includes(String(valor ?? '').trim().toLowerCase());
}

const MENSAJE_BLOQUEO = 'La cuenta está bloqueada unos minutos por intentos fallidos.';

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

  /** ¿El plantel tiene algún nivel organizado por oferta libre (universidad: periodos, secciones, citas)? */
  async tenantConOfertaLibre(tenantId: string): Promise<boolean> {
    const n = await this.prisma.nivelDeEscuela.count({ where: { tenantId, organizacion: 'OFERTA_LIBRE' } });
    return n > 0;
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

  /** El desafío del login con 2FA y la cuenta a la que pertenece, o 401 si venció, no es suyo o la cuenta está cerrada. */
  private async abrirDesafio(desafio: string) {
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
    return { usuario, ahora };
  }

  /** Segundo paso del login con 2FA. Los códigos malos cuentan para el bloqueo. */
  async verificar2fa(
    desafio: string,
    codigo: string,
    contexto?: { ip?: string; userAgent?: string },
  ) {
    const { usuario, ahora } = await this.abrirDesafio(desafio);
    const secreto = descifrar(usuario.totpSecreto!, this.secretoJwt());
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

  /**
   * Segundo paso con un código de respaldo (el teléfono no está). Cada código sirve una vez: se «gasta» con un
   * `updateMany` condicionado a `usadoEn: null`, así que dos peticiones a la vez con el mismo código no entran las dos.
   * Un código malo o ya usado cuenta para el mismo bloqueo que un código de la app.
   */
  async verificarRespaldo(
    desafio: string,
    respaldo: string,
    contexto?: { ip?: string; userAgent?: string },
  ) {
    const { usuario, ahora } = await this.abrirDesafio(desafio);
    const normalizado = normalizarCodigoRespaldo(respaldo);
    let gastado = false;
    if (normalizado) {
      const r = await this.prisma.codigoRespaldoDosPasos.updateMany({
        where: {
          usuarioId: usuario.id,
          huella: huellaDeCodigoRespaldo(normalizado, this.secretoJwt()),
          usadoEn: null,
        },
        data: { usadoEn: ahora },
      });
      gastado = r.count === 1;
    }
    if (!gastado) {
      await registrarFallo(this.prisma as never, usuario.id, ahora);
      await this.bitacora.registrar({
        tenantId: usuario.tenantId,
        accion: 'auth.2fa-respaldo-fallido',
        metodo: 'POST',
        ruta: '/api/auth/2fa/verificar',
        exito: false,
        codigo: 401,
        duracionMs: 0,
        detalle: { email: usuario.email },
        ...contexto,
      });
      throw new UnauthorizedException('Código de respaldo incorrecto o ya usado');
    }
    const restantes = await this.prisma.codigoRespaldoDosPasos.count({
      where: { usuarioId: usuario.id, usadoEn: null },
    });
    await this.bitacora.registrar({
      tenantId: usuario.tenantId,
      accion: 'auth.2fa-respaldo-usado',
      metodo: 'POST',
      ruta: '/api/auth/2fa/verificar',
      exito: true,
      codigo: 200,
      duracionMs: 0,
      detalle: { email: usuario.email, restantes },
      ...contexto,
    });
    return { ...(await this.emitirSesion(usuario, ahora, contexto)), respaldoRestantes: restantes };
  }

  /**
   * ¿Esta cuenta debe activar la verificación en dos pasos antes de seguir? Solo con la bandera
   * `DOS_PASOS_OBLIGATORIO` encendida (apagada por omisión), para los roles de `ROLES_CON_2FA` que aún no la tienen.
   */
  exigeDosPasos(rol: string, totpActivo: boolean): boolean {
    return this.dosPasosObligatorio() && ROLES_CON_2FA.has(rol) && !totpActivo;
  }

  private dosPasosObligatorio(): boolean {
    return banderaEncendida(this.config.get<string>('DOS_PASOS_OBLIGATORIO', ''));
  }

  /** `DOS_PASOS_PARA_TODOS`: ofrecerla como opcional a todos los roles. Apagada hasta publicar las apps de 4c37fd2. */
  private dosPasosParaTodos(): boolean {
    return banderaEncendida(this.config.get<string>('DOS_PASOS_PARA_TODOS', ''));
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
      // Solo con DOS_PASOS_OBLIGATORIO encendida y para los roles de ROLES_CON_2FA sin verificación: la web lleva a
      // la persona al alta guiada y `JwtAuthGuard` cierra el resto de la API hasta que la termine.
      debeActivar2fa: this.exigeDosPasos(usuario.rol, Boolean(usuario.totpActivo)),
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
    // La sesión de soporte de la consola ya pidió su propio 2FA y la firma de la consola: ahí no se vuelve a exigir.
    const pendiente2fa = !payload.sop && this.exigeDosPasos(usuario.rol, usuario.totpActivo);
    // La sesión de soporte la marca el token de la consola (`sop`), no el hecho de que la cuenta tenga plantel en la base.
    const enSoporte = Boolean(payload.sop) && usuario.rol === 'SUPER_ADMIN';
    return {
      id: usuario.id,
      email: usuario.email,
      nombre: usuario.nombre,
      rol: usuario.rol,
      tenantId,
      tutorId: usuario.tutorId,
      alumnoId: usuario.alumnoId,
      ...(enSoporte ? { enSoporte: true as const } : {}),
      ...(pendiente2fa ? { debeActivar2fa: true as const } : {}),
    };
  }

  // ── Alta y baja de 2FA (con sesión) ──────────────────────────────────────

  private secretoJwt() {
    return this.config.get<string>('JWT_SECRET', SECRETO_INSEGURO);
  }

  /**
   * Cambiar el 2FA cierra las demás sesiones y estrena token (como cambiar la contraseña); la sesión de soporte de la
   * consola es el SUPER_ADMIN anclado a un plantel y ese token nuevo saldría sin el ancla ni su duración corta.
   */
  exigirFueraDeSoporte(usuario: UsuarioActual) {
    if (usuario.enSoporte) {
      throw new ForbiddenException(
        'Desde una sesión de soporte no se cambia la verificación en dos pasos: hazlo entrando a la consola.',
      );
    }
  }

  /**
   * Un código de la app, comprobado con el freno de intentos de la cuenta (el mismo del login): con la cuenta
   * bloqueada ni el código bueno pasa, y cada código malo suma. `mensajeSiFalla` es lo que se le dice a la persona.
   */
  private async exigirCodigoDeLaApp(
    usuario: { id: string; totpSecreto: string | null; intentosFallidos: number; bloqueadoHasta: Date | null },
    codigo: string,
    mensajeSiFalla: string,
  ) {
    const ahora = new Date();
    if (estaBloqueado(usuario, ahora)) throw new ForbiddenException(MENSAJE_BLOQUEO);
    const bueno =
      Boolean(usuario.totpSecreto) &&
      verificarCodigo(descifrar(usuario.totpSecreto as string, this.secretoJwt()), codigo);
    if (!bueno) {
      await registrarFallo(this.prisma as never, usuario.id, ahora);
      throw new BadRequestException(mensajeSiFalla);
    }
  }

  /**
   * 10 códigos de respaldo nuevos: en claro (se entregan una sola vez) y las dos escrituras que dejan SOLO sus huellas en la
   * base, listas para ir en una misma transacción (con el alta, para que nunca quede activa sin códigos).
   */
  private prepararCodigosRespaldo(usuarioId: string) {
    const codigos = nuevosCodigosRespaldo();
    const operaciones = [
      this.prisma.codigoRespaldoDosPasos.deleteMany({ where: { usuarioId } }),
      this.prisma.codigoRespaldoDosPasos.createMany({
        data: codigos.map((c) => ({
          usuarioId,
          huella: huellaDeCodigoRespaldo(normalizarCodigoRespaldo(c) as string, this.secretoJwt()),
        })),
      }),
    ];
    return { codigos, operaciones };
  }

  /** Reemplaza todos los códigos de respaldo de la cuenta por 10 nuevos y los devuelve en claro, una sola vez. */
  private async sustituirCodigosRespaldo(usuarioId: string): Promise<string[]> {
    const { codigos, operaciones } = this.prepararCodigosRespaldo(usuarioId);
    await this.prisma.$transaction(operaciones);
    return codigos;
  }

  /** Cómo está la verificación de esta cuenta: lo que enseña «Mi cuenta» y el alta guiada. */
  async estado2fa(usuarioId: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { rol: true, totpActivo: true },
    });
    if (!usuario) throw new UnauthorizedException();
    const respaldoRestantes = usuario.totpActivo
      ? await this.prisma.codigoRespaldoDosPasos.count({ where: { usuarioId, usadoEn: null } })
      : 0;
    return {
      activo: usuario.totpActivo,
      respaldoRestantes,
      // «Tu colegio lo pide para tu cuenta»: la web lo dice y no ofrece «ahora no».
      obligatorio: this.dosPasosObligatorio() && ROLES_CON_2FA.has(usuario.rol),
      // Opcional para todos los demás roles (decisión de Adam, 06-12-2026). Desde 4c37fd2 las apps Android e iOS piden
      // el segundo paso al entrar, pero una versión VIEJA de la app no lo sabe pedir: quien la activara quedaría fuera
      // del teléfono. Por eso «Mi cuenta» solo se la ofrece a los demás roles con `DOS_PASOS_PARA_TODOS` encendida, que
      // se enciende cuando las apps nuevas estén publicadas (docs/RUNBOOK-PILOTO.md). Quien ya la tiene la sigue viendo.
      disponible: ROLES_CON_2FA.has(usuario.rol) || usuario.totpActivo || this.dosPasosParaTodos(),
    };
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

  /**
   * Activa 2FA si el código de la app coincide; cierra las demás sesiones y estrena token para ESTA (sin eso el alta
   * dejaba a quien la hacía fuera en la siguiente petición). Genera los 10 códigos de respaldo y los entrega una sola vez.
   */
  async confirmar2fa(usuarioId: string, codigo: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
    });
    if (!usuario?.totpSecreto || usuario.totpActivo) {
      throw new BadRequestException('Primero inicia la verificación en dos pasos.');
    }
    await this.exigirCodigoDeLaApp(
      usuario,
      codigo,
      'El código no coincide. Revisa la hora del teléfono y vuelve a intentar.',
    );
    // Activar y guardar las huellas de los códigos van en UNA transacción: si algo falla no queda la verificación activa
    // sin códigos de respaldo y con la sesión cerrada. `totpActivo: false` en el `where` hace que de dos peticiones
    // simultáneas con el mismo código (doble toque) solo la primera active y la segunda no pise los códigos de la primera.
    const { codigos: codigosRespaldo, operaciones } = this.prepararCodigosRespaldo(usuarioId);
    try {
      await this.prisma.$transaction([
        this.prisma.usuario.update({
          where: { id: usuarioId, totpActivo: false },
          data: { totpActivo: true, sesionesValidasDesde: new Date() },
        }),
        ...operaciones,
      ]);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2025') {
        throw new BadRequestException('La verificación en dos pasos ya está activa.');
      }
      throw e;
    }
    return { activo: true, codigosRespaldo, accessToken: await this.renovarSesion(usuarioId) };
  }

  /** Códigos de respaldo nuevos (los anteriores dejan de servir). Pide el código vigente de la app. */
  async regenerarRespaldo(usuarioId: string, codigo: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
    });
    if (!usuario?.totpActivo || !usuario.totpSecreto) {
      throw new BadRequestException('La verificación en dos pasos no está activa.');
    }
    await this.exigirCodigoDeLaApp(usuario, codigo, 'Código incorrecto.');
    return { codigosRespaldo: await this.sustituirCodigosRespaldo(usuarioId) };
  }

  /** Apagar 2FA exige un código vigente: con la sesión robada sola no se apaga. */
  async desactivar2fa(usuarioId: string, codigo: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
    });
    if (!usuario?.totpActivo || !usuario.totpSecreto) {
      throw new BadRequestException('La verificación en dos pasos no está activa.');
    }
    await this.exigirCodigoDeLaApp(usuario, codigo, 'Código incorrecto.');
    await this.prisma.$transaction([
      this.prisma.usuario.update({
        where: { id: usuarioId },
        data: { totpActivo: false, totpSecreto: null },
      }),
      this.prisma.codigoRespaldoDosPasos.deleteMany({ where: { usuarioId } }),
    ]);
    return { activo: false };
  }

  static async hashear(password: string): Promise<string> {
    return bcrypt.hash(password, 10);
  }
}
