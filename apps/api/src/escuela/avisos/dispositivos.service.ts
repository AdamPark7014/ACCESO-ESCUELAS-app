import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { DispositivoDestino } from '../mensajeria/puerto';
import type { RegistrarDispositivoDto } from './dispositivos.dto';

/** Los teléfonos a los que se les puede mandar una notificación. */
@Injectable()
export class DispositivosService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * La app lo llama cada vez que abre con sesión. El token es único en la plataforma: si otra cuenta entró antes en
   * ese teléfono, el renglón pasa a quien entró ahora y la anterior deja de recibir ahí.
   */
  async registrar(tenantId: string, usuarioId: string, dto: RegistrarDispositivoDto): Promise<{ ok: true }> {
    const datos = {
      tenantId,
      usuarioId,
      plataforma: dto.plataforma,
      modelo: dto.modelo ?? null,
      appVersion: dto.appVersion ?? null,
      activo: true,
      registradoEn: new Date(),
      retiradoEn: null,
      motivoRetiro: null,
    };
    await this.prisma.dispositivoPush.upsert({
      where: { token: dto.token },
      create: { token: dto.token, ...datos },
      update: datos,
    });
    return { ok: true };
  }

  /** Al cerrar sesión. Solo el dueño actual: el token de otro no se puede apagar. */
  async retirar(usuarioId: string, token: string): Promise<{ ok: true }> {
    await this.prisma.dispositivoPush.updateMany({
      where: { token, usuarioId, activo: true },
      data: { activo: false, retiradoEn: new Date(), motivoRetiro: 'cerró sesión' },
    });
    return { ok: true };
  }

  /**
   * Los teléfonos de cada tutor, por `tutorId`. No cuentan los de una cuenta apagada ni los registrados antes del
   * último cierre de sesiones (cambio de contraseña, 2FA): ese teléfono tiene que volver a entrar para recibir.
   */
  async deTutores(tutorIds: string[]): Promise<Map<string, DispositivoDestino[]>> {
    const porTutor = new Map<string, DispositivoDestino[]>();
    if (tutorIds.length === 0) return porTutor;
    const filas = await this.prisma.dispositivoPush.findMany({
      where: { activo: true, usuario: { activo: true, rol: 'TUTOR', tutorId: { in: tutorIds } } },
      select: {
        id: true,
        token: true,
        plataforma: true,
        registradoEn: true,
        usuario: { select: { tutorId: true, sesionesValidasDesde: true } },
      },
    });
    for (const f of filas) {
      const { tutorId, sesionesValidasDesde } = f.usuario;
      if (!tutorId || (sesionesValidasDesde && f.registradoEn < sesionesValidasDesde)) continue;
      const lista = porTutor.get(tutorId) ?? [];
      lista.push({ id: f.id, token: f.token, plataforma: f.plataforma });
      porTutor.set(tutorId, lista);
    }
    return porTutor;
  }

  async anotarUso(ids: string[], cuando: Date): Promise<void> {
    if (ids.length === 0) return;
    await this.prisma.dispositivoPush.updateMany({ where: { id: { in: ids } }, data: { ultimoUsoEn: cuando } });
  }

  async retirarMuertos(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.prisma.dispositivoPush.updateMany({
      where: { id: { in: [...ids] }, activo: true },
      data: { activo: false, retiradoEn: new Date(), motivoRetiro: 'el teléfono ya no tiene la app' },
    });
  }
}
