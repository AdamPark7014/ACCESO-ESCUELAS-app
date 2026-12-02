import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CorreoEnviador } from '../escuela/mensajeria/correo';
import { SIN_BLOQUEO } from './bloqueo';
import type { UsuarioActual } from './tipos';

type TipoToken = 'INVITACION' | 'RECUPERACION';

/** Cuánto vive cada enlace. Recuperar es corto: lo pide alguien que ya está esperando. */
export const VIGENCIA_MS: Readonly<Record<TipoToken, number>> = Object.freeze({
  INVITACION: 72 * 60 * 60 * 1000,
  RECUPERACION: 30 * 60 * 1000,
});

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * CUENTAS-F1 — invitaciones y recuperación de contraseña con enlaces de un
 * solo uso. Hoy el ADMIN tecleaba la contraseña de cada persona; con miles de
 * alumnos y familias eso no escala y la contraseña viaja por canales ajenos.
 *
 * Reglas:
 *  · Solo se guarda el SHA-256 del token; el token en claro solo va en el correo.
 *  · Pedir recuperación siempre contesta lo mismo, exista o no el correo.
 *  · Usar un enlace invalida los demás pendientes de ese usuario.
 *  · Fijar la contraseña NO enciende una cuenta apagada: la cuenta de un alumno
 *    se enciende desde su ficha, con la firma del tutor.
 */
@Injectable()
export class AccesoService {
  private readonly logger = new Logger(AccesoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly correo: CorreoEnviador,
    private readonly config: ConfigService,
  ) {}

  private enlace(token: string, tipo: TipoToken): string {
    const base = (this.config.get<string>('PUBLIC_WEB_URL') ?? '').replace(/\/+$/, '');
    const ruta = tipo === 'INVITACION' ? 'bienvenida' : 'restablecer';
    return `${base}/${ruta}?token=${token}`;
  }

  private async emitir(usuarioId: string, tipo: TipoToken) {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.tokenAcceso.create({
      data: {
        usuarioId,
        tipo,
        hashToken: hashToken(token),
        expiraEn: new Date(Date.now() + VIGENCIA_MS[tipo]),
      },
    });
    return token;
  }

  /** Respuesta idéntica para correos que existen y que no: no se confirma quién tiene cuenta. */
  async solicitarRecuperacion(email: string) {
    const correo = (email ?? '').toLowerCase().trim();
    const usuario = correo
      ? await this.prisma.usuario.findUnique({
          where: { email: correo },
          select: { id: true, email: true, nombre: true, activo: true },
        })
      : null;
    if (usuario?.activo) {
      const token = await this.emitir(usuario.id, 'RECUPERACION');
      const r = await this.correo.enviarTransaccional(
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
      );
      if (!r.ok) this.logger.warn(`No salió el correo de recuperación: ${r.error ?? 'sin detalle'}`);
    }
    return { ok: true };
  }

  /** Dirección invita a alguien de su plantel a fijar su contraseña. */
  async invitar(quien: UsuarioActual, tenantId: string, usuarioId: string) {
    const destino = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, tenantId },
      select: { id: true, email: true, nombre: true, rol: true },
    });
    if (!destino) throw new NotFoundException('Usuario no encontrado en este plantel.');
    if (destino.rol === 'SUPER_ADMIN') throw new ForbiddenException('No se invita a un superadministrador.');
    if (quien.rol === 'DIRECTOR' && destino.rol === 'ADMIN') {
      throw new ForbiddenException('Dirección no invita a administración.');
    }
    const token = await this.emitir(destino.id, 'INVITACION');
    const r = await this.correo.enviarTransaccional(
      destino.email,
      'Tu cuenta en la plataforma del colegio',
      [
        `Hola ${destino.nombre}:`,
        '',
        'El colegio te dio de alta. Abre este enlace en los próximos 3 días para elegir tu contraseña:',
        this.enlace(token, 'INVITACION'),
      ].join('\n'),
    );
    return { enviado: r.ok && !r.skipped, motivo: r.ok ? (r.skipped ? 'modo bitácora' : null) : r.error };
  }

  /** Canjea un enlace (invitación o recuperación) y fija la contraseña. */
  async fijarPassword(token: string, password: string) {
    if (!password || password.length < 10 || password.length > 128) {
      throw new BadRequestException('La contraseña debe tener entre 10 y 128 caracteres.');
    }
    const fila = token
      ? await this.prisma.tokenAcceso.findUnique({
          where: { hashToken: hashToken(token) },
          include: { usuario: { select: { id: true, activo: true } } },
        })
      : null;
    const ahora = new Date();
    if (!fila || fila.usadoEn || fila.expiraEn.getTime() <= ahora.getTime()) {
      throw new BadRequestException('El enlace ya no es válido. Pide uno nuevo.');
    }
    if (fila.tipo === 'RECUPERACION' && !fila.usuario.activo) {
      throw new BadRequestException('El enlace ya no es válido. Pide uno nuevo.');
    }
    const passwordHash = await bcrypt.hash(password, 10);
    await this.prisma.$transaction([
      this.prisma.usuario.update({
        where: { id: fila.usuarioId },
        data: { passwordHash, ...SIN_BLOQUEO, sesionesValidasDesde: ahora },
      }),
      this.prisma.tokenAcceso.updateMany({
        where: { usuarioId: fila.usuarioId, usadoEn: null },
        data: { usadoEn: ahora },
      }),
    ]);
    return { ok: true, cuentaActiva: fila.usuario.activo };
  }
}
