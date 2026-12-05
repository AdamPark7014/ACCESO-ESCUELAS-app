import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { BitacoraService } from '../auditoria/bitacora.service';
import { exigirCuentaEnAlcance } from '../escuela/alcance-direccion';
import { CorreoEnviador } from '../escuela/mensajeria/correo';
import { SIN_BLOQUEO } from './bloqueo';
import {
  ESPERA_ENTRE_INVITACIONES_MS,
  ESPERA_ENTRE_LOTES_MS,
  TOPE_INVITACIONES_POR_LOTE,
} from './enlaces';
import { ROLES_DE_FAMILIA, ROLES_DEL_PERSONAL, type RolUsuario } from './roles';
import type { UsuarioActual } from './tipos';

type TipoToken = 'INVITACION' | 'RECUPERACION';

/** Cuánto vive cada enlace. Recuperar es corto: lo pide alguien que ya está esperando. */
export const VIGENCIA_MS: Readonly<Record<TipoToken, number>> = Object.freeze({
  INVITACION: 72 * 60 * 60 * 1000,
  RECUPERACION: 30 * 60 * 1000,
});

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Lo que se contesta a quien pide recuperar, exista o no la cuenta. */
export const RESPUESTA_RECUPERAR = Object.freeze({ ok: true });

interface DestinoDeInvitacion {
  id: string;
  email: string;
  nombre: string;
  rol: string;
  tenantId: string | null;
  activo: boolean;
}

export interface ResultadoInvitacion {
  /** Salió un correo de verdad. */
  enviado: boolean;
  /** Quedó registrada pero el modo es «bitácora» (local): no salió nada. */
  registrada: boolean;
  motivo: string | null;
}

export interface ResultadoLote {
  /** Cuentas que cumplían (activas, sin estrenar, del ámbito) antes del tope. */
  elegibles: number;
  /** Invitaciones que salieron o quedaron registradas en modo bitácora. */
  enviadas: number;
  /** Del total enviado, las que solo quedaron registradas (modo bitácora). */
  registradas: number;
  /** Cuentas a las que se les mandó una hace menos de un minuto. */
  omitidasRecientes: number;
  /** Las que el proveedor de correo rechazó. */
  fallidas: number;
  /** Elegibles que no entraron por el tope de la tanda: se mandan en otra pasada. */
  restantes: number;
}

/**
 * CUENTAS-F1 — invitaciones y recuperación de contraseña con enlaces de un
 * solo uso. Hoy el ADMIN tecleaba la contraseña de cada persona; con miles de
 * alumnos y familias eso no escala y la contraseña viaja por canales ajenos.
 *
 * Reglas:
 *  · Solo se guarda el SHA-256 del token; el token en claro solo va en el correo.
 *  · Pedir recuperación siempre contesta lo mismo, exista o no el correo.
 *  · Un solo enlace vivo de cada tipo por cuenta: mandar otro invalida el anterior.
 *  · Usar un enlace invalida los demás pendientes de ese usuario, y cambiar la
 *    contraseña por cualquier otra vía también (`enlaces.ts`).
 *  · Fijar la contraseña NO enciende una cuenta apagada: la cuenta de un alumno
 *    se enciende desde su ficha, con la firma del tutor.
 */
@Injectable()
export class AccesoService implements OnModuleDestroy {
  private readonly logger = new Logger(AccesoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly correo: CorreoEnviador,
    private readonly config: ConfigService,
    private readonly bitacora: BitacoraService,
  ) {}

  /**
   * El token va en el fragmento (`#token=`), no en la consulta: el fragmento
   * no viaja al servidor ni en el Referer, así que no acaba en logs.
   * Sin `PUBLIC_WEB_URL` en producción no se emiten enlaces rotos.
   */
  private enlace(token: string, tipo: TipoToken): string {
    const base = (this.config.get<string>('PUBLIC_WEB_URL') ?? '').replace(/\/+$/, '');
    if (!base && this.config.get<string>('NODE_ENV') === 'production') {
      throw new ServiceUnavailableException('Falta PUBLIC_WEB_URL: no se pueden armar enlaces.');
    }
    const ruta = tipo === 'INVITACION' ? 'bienvenida' : 'restablecer';
    return `${base}/${ruta}#token=${token}`;
  }

  private async anotar(
    accion: string,
    usuario: {
      id: string;
      email: string;
      rol: string;
      tenantId: string | null;
    },
    exito = true,
  ) {
    await this.bitacora.registrar({
      usuario: {
        id: usuario.id,
        email: usuario.email,
        rol: usuario.rol as never,
        tenantId: usuario.tenantId,
      },
      tenantId: usuario.tenantId,
      accion,
      metodo: 'POST',
      ruta: '/api/auth',
      exito,
      codigo: exito ? 200 : 400,
      duracionMs: 0,
    });
  }

  /** Crea el enlace y cierra los que quedaban vivos de ese tipo: solo el último sirve. */
  private async emitir(usuarioId: string, tipo: TipoToken) {
    const token = randomBytes(32).toString('base64url');
    const ahora = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.tokenAcceso.updateMany({
        where: { usuarioId, tipo, usadoEn: null },
        data: { usadoEn: ahora },
      });
      await tx.tokenAcceso.create({
        data: {
          usuarioId,
          tipo,
          hashToken: hashToken(token),
          expiraEn: new Date(ahora.getTime() + VIGENCIA_MS[tipo]),
        },
      });
    });
    return token;
  }

  /**
   * Respuesta idéntica para correos que existen y que no: no se confirma quién tiene cuenta, ni por el texto ni por
   * lo que tarda. Por eso la respuesta sale justo después de una sola lectura (la misma exista o no) y todo lo demás
   * —el límite por cuenta, el enlace, la bitácora y el correo— se hace aparte, sin que quien pide lo espere.
   */
  async solicitarRecuperacion(email: string) {
    const correo = (email ?? '').toLowerCase().trim();
    const usuario = correo
      ? await this.prisma.usuario.findUnique({
          where: { email: correo },
          select: {
            id: true,
            email: true,
            nombre: true,
            activo: true,
            rol: true,
            tenantId: true,
          },
        })
      : null;
    if (usuario?.activo) {
      const trabajo = this.mandarRecuperacion(usuario)
        .catch((e: unknown) => this.logger.warn(`Error al preparar la recuperación: ${String(e)}`))
        .finally(() => this.pendientes.delete(trabajo));
      this.pendientes.add(trabajo);
    }
    return { ...RESPUESTA_RECUPERAR };
  }

  /** Trabajos de recuperación que aún corren (las pruebas y el apagado ordenado esperan a que terminen). */
  private readonly pendientes = new Set<Promise<unknown>>();

  async esperarPendientes(plazoMs = 8_000): Promise<void> {
    // Con tope: un despliegue no se cuelga por un proveedor de correo que no contesta (Docker mata a los 10 s).
    const limite = Date.now() + plazoMs;
    while (this.pendientes.size > 0 && Date.now() < limite) {
      let reloj: NodeJS.Timeout | undefined;
      await Promise.race([
        Promise.allSettled([...this.pendientes]),
        new Promise<void>((alcanzado) => {
          reloj = setTimeout(alcanzado, Math.max(0, limite - Date.now()));
        }),
      ]);
      clearTimeout(reloj);
    }
  }

  /** Un despliegue en pleno envío no deja el enlace emitido sin correo (el límite de 5 min bloquearía el reintento). */
  async onModuleDestroy(): Promise<void> {
    await this.esperarPendientes();
  }

  private async mandarRecuperacion(usuario: {
    id: string;
    email: string;
    nombre: string;
    rol: string;
    tenantId: string | null;
  }) {
    // Un enlace cada 5 minutos por cuenta: sin esto se agota la cuota de
    // correo del plantel y se inunda el buzón de la persona.
    const reciente = await this.prisma.tokenAcceso.findFirst({
      where: {
        usuarioId: usuario.id,
        tipo: 'RECUPERACION',
        creadoEn: { gt: new Date(Date.now() - 5 * 60_000) },
      },
      select: { id: true },
    });
    if (reciente) return;
    const token = await this.emitir(usuario.id, 'RECUPERACION');
    await this.anotar('auth.recuperar-enviado', usuario);
    const r = await this.correo
      .enviarTransaccional(
        usuario.email,
        'Restablece tu contraseña',
        [
          `Hola ${usuario.nombre}:`,
          '',
          'Alguien pidió restablecer la contraseña de tu cuenta. Si fuiste tú, abre este enlace en los próximos 30 minutos:',
          this.enlace(token, 'RECUPERACION'),
          '',
          'Si no lo pediste, ignora este correo: tu contraseña sigue igual.',
        ].join('\n'),
      )
      .catch((e: unknown) => ({ ok: false, error: String(e) }));
    if (!r.ok) this.logger.warn(`No salió el correo de recuperación: ${r.error ?? 'sin detalle'}`);
  }

  /**
   * Arma y manda la invitación. Quien llama ya revisó permisos y que la cuenta
   * esté activa; aquí solo se emite el enlace, se manda el correo y, si se pide,
   * queda en la bitácora con quién invitó a quién.
   */
  private async mandarInvitacion(
    actor: UsuarioActual,
    destino: DestinoDeInvitacion,
    anotar: boolean,
  ): Promise<ResultadoInvitacion> {
    const token = await this.emitir(destino.id, 'INVITACION');
    const r = await this.correo.enviarTransaccional(
      destino.email,
      'Tu cuenta en la plataforma del colegio',
      [
        `Hola ${destino.nombre}:`,
        '',
        'El colegio te dio de alta. Abre este enlace en los próximos 3 días para elegir tu contraseña:',
        this.enlace(token, 'INVITACION'),
        '',
        'El enlace sirve una sola vez. Si no esperabas este correo, ignóralo.',
      ].join('\n'),
    );
    if (anotar) {
      await this.bitacora.registrar({
        usuario: actor,
        tenantId: destino.tenantId,
        accion: 'auth.invitacion-enviada',
        metodo: 'POST',
        ruta: '/api/auth/invitacion',
        exito: r.ok,
        codigo: r.ok ? 200 : 502,
        duracionMs: 0,
        detalle: {
          usuarioId: destino.id,
          rol: destino.rol,
          modo: r.ok && r.skipped ? 'bitacora' : 'correo',
          ...(r.ok ? {} : { error: r.error }),
        },
      });
    }
    return {
      enviado: r.ok && !r.skipped,
      registrada: r.ok && Boolean(r.skipped),
      motivo: r.ok ? (r.skipped ? 'modo bitácora' : null) : (r.error ?? 'No salió el correo.'),
    };
  }

  /** ¿Se le mandó una invitación a esta cuenta hace menos de un minuto? */
  private async invitadaHaceUnMomento(usuarioId: string): Promise<boolean> {
    const reciente = await this.prisma.tokenAcceso.findFirst({
      where: {
        usuarioId,
        tipo: 'INVITACION',
        creadoEn: { gt: new Date(Date.now() - ESPERA_ENTRE_INVITACIONES_MS) },
      },
      select: { id: true },
    });
    return reciente !== null;
  }

  /** Dirección invita a alguien de su plantel a fijar su contraseña (también sirve para reenviarla). */
  async invitar(quien: UsuarioActual, tenantId: string, usuarioId: string): Promise<ResultadoInvitacion> {
    const destino = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, tenantId },
      select: {
        id: true,
        email: true,
        nombre: true,
        rol: true,
        tenantId: true,
        activo: true,
        tutorId: true,
        alumnoId: true,
      },
    });
    if (!destino) throw new NotFoundException('Usuario no encontrado en este plantel.');
    if (destino.rol === 'SUPER_ADMIN')
      throw new ForbiddenException('No se invita a un superadministrador.');
    if (quien.rol === 'DIRECTOR' && destino.rol === 'ADMIN') {
      throw new ForbiddenException('Dirección no invita a administración.');
    }
    // Una dirección con nivel o carrera solo invita a las familias, los alumnos y los maestros de su recorte
    // (decisión a, 05-12-2026). Va antes de los demás estados: no se sondea una cuenta que no le toca.
    await exigirCuentaEnAlcance(this.prisma, tenantId, quien, destino);
    // Fijar la contraseña no enciende una cuenta apagada: invitarla sería mandar un enlace que no abre nada.
    if (!destino.activo) {
      throw new BadRequestException(
        'La cuenta está desactivada. Actívala antes de mandarle una invitación.',
      );
    }
    if (await this.invitadaHaceUnMomento(destino.id)) {
      throw new HttpException(
        'Ya se le mandó una invitación hace un momento. Espera un minuto antes de reenviarla.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return this.mandarInvitacion(quien, destino, true);
  }

  /**
   * Reenvío en lote a quien nunca ha entrado: el colegio que acaba de dar de alta
   * a su personal (o a sus familias) no manda 200 correos de uno en uno.
   *
   * · Exige `confirmar: true`: un POST suelto no dispara 200 correos.
   * · Solo cuentas activas y sin estrenar; nunca la propia ni un superadministrador.
   * · `ambito` separa al personal del colegio de las familias, que se invitan aparte.
   * · Un tope por tanda (`TOPE_INVITACIONES_POR_LOTE`): si hay más, el resto se
   *   cuenta en `restantes` y se manda en otra pasada. Quien ya recibió una invitación
   *   en la última hora no se repite (`omitidasRecientes`): así la siguiente pasada
   *   avanza sobre las que faltan y no vuelve a escoger las mismas 200.
   * · Queda UNA entrada en la bitácora con las cifras, no una por persona.
   */
  async invitarVarios(
    quien: UsuarioActual,
    tenantId: string,
    dto: { ambito?: string; usuarioIds?: string[]; confirmar?: boolean },
  ): Promise<ResultadoLote> {
    if (dto?.confirmar !== true) {
      throw new BadRequestException(
        'Confirma el envío: es un correo para cada cuenta que nunca ha entrado.',
      );
    }
    if (dto.ambito !== 'personal' && dto.ambito !== 'familias') {
      throw new BadRequestException('El ámbito es «personal» o «familias».');
    }
    const roles: readonly RolUsuario[] =
      dto.ambito === 'personal' ? ROLES_DEL_PERSONAL : ROLES_DE_FAMILIA;
    const ids = Array.isArray(dto.usuarioIds)
      ? dto.usuarioIds.map(String).filter(Boolean).slice(0, 2_000)
      : undefined;

    const base = {
      tenantId,
      activo: true,
      ultimoAcceso: null,
      rol: { in: [...roles] as never },
      id: { not: quien.id, ...(ids ? { in: ids } : {}) },
    };
    // A quien ya recibió una invitación hace poco no se le vuelve a mandar en este lote: así cada pulsación
    // avanza sobre las que faltan en vez de repetir las primeras (ver `ESPERA_ENTRE_LOTES_MS`).
    const corte = new Date(Date.now() - ESPERA_ENTRE_LOTES_MS);
    const reciente = { tipo: 'INVITACION' as const, creadoEn: { gt: corte } };
    const donde = { ...base, tokensAcceso: { none: reciente } };
    const [elegibles, yaInvitadas, tanda] = await Promise.all([
      this.prisma.usuario.count({ where: donde }),
      this.prisma.usuario.count({ where: { ...base, tokensAcceso: { some: reciente } } }),
      this.prisma.usuario.findMany({
        where: donde,
        select: { id: true, email: true, nombre: true, rol: true, tenantId: true, activo: true },
        orderBy: { creadoEn: 'asc' },
        take: TOPE_INVITACIONES_POR_LOTE,
      }),
    ]);

    const r: ResultadoLote = {
      elegibles,
      enviadas: 0,
      registradas: 0,
      omitidasRecientes: yaInvitadas,
      fallidas: 0,
      restantes: Math.max(0, elegibles - tanda.length),
    };
    // De cinco en cinco: el proveedor aguanta, y 200 correos no son 200 conexiones a la vez.
    for (let i = 0; i < tanda.length; i += 5) {
      await Promise.all(
        tanda.slice(i, i + 5).map(async (destino) => {
          try {
            if (await this.invitadaHaceUnMomento(destino.id)) {
              r.omitidasRecientes += 1;
              return;
            }
            const res = await this.mandarInvitacion(quien, destino, false);
            if (res.enviado || res.registrada) {
              r.enviadas += 1;
              if (res.registrada) r.registradas += 1;
            } else {
              r.fallidas += 1;
            }
          } catch (e) {
            r.fallidas += 1;
            this.logger.warn(`Invitación en lote: ${String(e).slice(0, 200)}`);
          }
        }),
      );
    }

    await this.bitacora.registrar({
      usuario: quien,
      tenantId,
      accion: 'auth.invitacion-lote',
      metodo: 'POST',
      ruta: '/api/auth/invitacion-lote',
      exito: r.fallidas === 0,
      codigo: 200,
      duracionMs: 0,
      detalle: { ambito: dto.ambito, ...r, acotadoPorIds: Boolean(ids) },
    });
    return r;
  }

  /**
   * ¿Este enlace todavía sirve? Lo pregunta `/bienvenida` y `/restablecer` al
   * abrirse para no hacer escribir una contraseña a quien ya no puede fijarla.
   * Todo lo que no sirve (no existe, usado, vencido, cuenta apagada) contesta lo
   * mismo: no se confirma nada a quien adivina enlaces.
   */
  async comprobarEnlace(token: string): Promise<{
    valido: boolean;
    tipo?: TipoToken;
    nombre?: string;
    correo?: string;
  }> {
    const fila = token
      ? await this.prisma.tokenAcceso.findUnique({
          where: { hashToken: hashToken(String(token)) },
          include: { usuario: { select: { nombre: true, email: true, activo: true } } },
        })
      : null;
    // El enlace de soporte (consola central) entra por su propia puerta: aquí no fija contraseñas ni se anuncia.
    if (
      !fila ||
      fila.tipo === 'SOPORTE' ||
      fila.usadoEn ||
      fila.expiraEn.getTime() <= Date.now() ||
      !fila.usuario.activo
    ) {
      return { valido: false };
    }
    return {
      valido: true,
      tipo: fila.tipo as TipoToken,
      nombre: fila.usuario.nombre,
      correo: enmascarar(fila.usuario.email),
    };
  }

  /** Canjea un enlace (invitación o recuperación) y fija la contraseña. */
  async fijarPassword(token: string, password: string) {
    if (typeof password !== 'string' || password.length < 10 || password.length > 128) {
      throw new BadRequestException('La contraseña debe tener entre 10 y 128 caracteres.');
    }
    const fila = token
      ? await this.prisma.tokenAcceso.findUnique({
          where: { hashToken: hashToken(String(token)) },
          include: {
            usuario: {
              select: {
                id: true,
                activo: true,
                email: true,
                rol: true,
                tenantId: true,
              },
            },
          },
        })
      : null;
    const ahora = new Date();
    if (!fila || fila.tipo === 'SOPORTE' || fila.usadoEn || fila.expiraEn.getTime() <= ahora.getTime()) {
      throw new BadRequestException('El enlace ya no es válido. Pide uno nuevo.');
    }
    if (fila.tipo === 'RECUPERACION' && !fila.usuario.activo) {
      throw new BadRequestException('El enlace ya no es válido. Pide uno nuevo.');
    }
    // El correo como contraseña es lo primero que prueba cualquiera.
    if (password.toLowerCase() === fila.usuario.email.toLowerCase()) {
      throw new BadRequestException('La contraseña no puede ser tu correo.');
    }
    const passwordHash = await bcrypt.hash(String(password), 10);
    await this.prisma.$transaction(async (tx) => {
      // Canje atómico: de dos canjes simultáneos del mismo enlace, gana uno.
      const tomado = await tx.tokenAcceso.updateMany({
        where: { id: fila.id, usadoEn: null, expiraEn: { gt: ahora } },
        data: { usadoEn: ahora },
      });
      if (tomado.count !== 1) {
        throw new BadRequestException('El enlace ya no es válido. Pide uno nuevo.');
      }
      await tx.usuario.update({
        where: { id: fila.usuarioId },
        data: { passwordHash, ...SIN_BLOQUEO, sesionesValidasDesde: ahora },
      });
      await tx.tokenAcceso.updateMany({
        where: { usuarioId: fila.usuarioId, usadoEn: null },
        data: { usadoEn: ahora },
      });
    });
    await this.anotar(
      fila.tipo === 'INVITACION' ? 'auth.invitacion-aceptada' : 'auth.password-restablecida',
      fila.usuario,
    );
    return { ok: true, cuentaActiva: fila.usuario.activo };
  }
}

/** «ana@colegio.mx» → «a**@colegio.mx». Basta para que reconozca su cuenta sin entregar el correo. */
export function enmascarar(correo: string): string {
  const arroba = correo.indexOf('@');
  if (arroba <= 0) return '***';
  return `${correo[0]}${'*'.repeat(Math.min(arroba - 1, 6))}${correo.slice(arroba)}`;
}
