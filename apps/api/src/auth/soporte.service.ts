import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'crypto';
import { BitacoraService } from '../auditoria/bitacora.service';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from './tipos';

/** El enlace vale 5 minutos y una sola vez. */
export const MINUTOS_ENLACE_SOPORTE = 5;
/** La sesión de soporte dura poco: es para revisar algo, no para quedarse. */
export const DURACION_SESION_SOPORTE = '2h';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url');

/**
 * «Entrar con un clic» desde la consola central (capacidad `soporte`).
 *
 * La consola pide un enlace firmado (`POST /control/v1/soporte/:tenantId`). El
 * enlace lleva un token de un solo uso que vence en 5 minutos; aquí solo se
 * guarda su SHA-256 (como las invitaciones). Al canjearlo se emite una sesión
 * del SUPER_ADMIN de la consola anclada a ESE plantel (`sop.t`), que el guard
 * respeta, y queda en la bitácora del plantel con el correo de quien entró.
 */
@Injectable()
export class SoporteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly bitacora: BitacoraService,
  ) {}

  async emitir(actorId: string, tenantId: string, quien: string, baseWeb: string, ahora = new Date()) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!tenant) throw new NotFoundException('Esa escuela no existe.');
    const correo = String(quien ?? '').trim().slice(0, 200);
    // El tenant y quien viajan dentro del token; el hash cubre todo, así que no se pueden cambiar.
    const token = `${b64(JSON.stringify({ t: tenantId, q: correo }))}.${randomBytes(24).toString('base64url')}`;
    const venceEn = new Date(ahora.getTime() + MINUTOS_ENLACE_SOPORTE * 60_000);
    await this.prisma.tokenAcceso.create({
      data: { usuarioId: actorId, tipo: 'SOPORTE', hashToken: hash(token), expiraEn: venceEn },
    });
    return { url: `${baseWeb.replace(/\/+$/, '')}/soporte#token=${token}`, venceEn: venceEn.toISOString() };
  }

  async canjear(token: string, contexto: { ip?: string; userAgent?: string } = {}, ahora = new Date()) {
    const t = String(token ?? '').trim();
    if (!t || t.length > 2000) throw new UnauthorizedException('El enlace no es válido.');
    // Atómico: dos clics al mismo enlace no abren dos sesiones.
    const fila = await this.prisma.tokenAcceso.findUnique({ where: { hashToken: hash(t) } });
    if (!fila || fila.tipo !== 'SOPORTE') throw new UnauthorizedException('El enlace no es válido.');
    const tomado = await this.prisma.tokenAcceso.updateMany({
      where: { id: fila.id, usadoEn: null, expiraEn: { gt: ahora } },
      data: { usadoEn: ahora },
    });
    if (tomado.count !== 1) throw new UnauthorizedException('El enlace ya se usó o venció. Pide otro desde la consola.');

    let datos: { t?: string; q?: string };
    try {
      datos = JSON.parse(Buffer.from(t.split('.')[0], 'base64url').toString('utf8'));
    } catch {
      throw new UnauthorizedException('El enlace no es válido.');
    }
    const usuario = await this.prisma.usuario.findUnique({ where: { id: fila.usuarioId } });
    const tenant = datos.t
      ? await this.prisma.tenant.findUnique({ where: { id: datos.t }, select: { id: true } })
      : null;
    if (!usuario || !usuario.activo || usuario.rol !== 'SUPER_ADMIN' || !tenant) {
      throw new UnauthorizedException('El enlace no es válido.');
    }

    const payload: JwtPayload = {
      sub: usuario.id,
      email: usuario.email,
      rol: usuario.rol,
      tid: tenant.id,
      sop: { t: tenant.id, q: datos.q ?? '' },
    };
    await this.bitacora.registrar({
      usuario: { id: usuario.id, email: usuario.email, nombre: usuario.nombre, rol: usuario.rol, tenantId: tenant.id },
      tenantId: tenant.id,
      accion: 'consola.soporte',
      metodo: 'POST',
      ruta: '/api/auth/soporte/canjear',
      exito: true,
      codigo: 200,
      duracionMs: 0,
      detalle: { quien: datos.q ?? '' },
      ...contexto,
    });
    return {
      accessToken: await this.jwt.signAsync(payload, { expiresIn: DURACION_SESION_SOPORTE }),
      usuario: {
        id: usuario.id,
        email: usuario.email,
        nombre: usuario.nombre,
        rol: usuario.rol,
        tenantId: tenant.id,
        tutorId: null,
        alumnoId: null,
      },
      soporte: { quien: datos.q ?? '' },
    };
  }
}
