import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { mensajeAccesoAlumno, tipoDesdeSentido } from './mensajeria/plantilla-acceso';
import type { DestinoAviso, MensajeAviso, TipoAviso } from './mensajeria/puerto';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';
import { SmsStubEnviador } from './mensajeria/sms-stub';
import { WhatsAppCloudEnviador } from './mensajeria/whatsapp-cloud';

type RelacionAviso = {
  puedeConsentir: boolean;
  tutor: { id: string; telefono: string | null };
};

@Injectable()
export class NotificacionesService {
  private readonly logger = new Logger(NotificacionesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsapp: WhatsAppCloudEnviador,
    private readonly sms: SmsStubEnviador,
  ) {}

  listarDeTutor(tenantId: string, tutorId: string) {
    return this.prisma.notificacion.findMany({
      where: { tenantId, tutorId },
      orderBy: { creadoEn: 'desc' },
      take: 100,
    });
  }

  async marcarLeida(tenantId: string, tutorId: string, notificacionId: string) {
    const n = await this.prisma.notificacion.findFirst({
      where: { id: notificacionId, tenantId, tutorId },
    });
    if (!n) throw new NotFoundException('Notificación no encontrada');
    return this.prisma.notificacion.update({
      where: { id: n.id },
      data: { leidaEn: n.leidaEn ?? new Date() },
    });
  }

  async crear(params: {
    tenantId: string;
    tutorId: string;
    telefono?: string | null;
    tipo: TipoAviso;
    titulo: string;
    cuerpo: string;
  }) {
    const cuerpo = sanearCuerpoNotificacion(params.cuerpo);
    const titulo = sanearCuerpoNotificacion(params.titulo);
    const dest: DestinoAviso = { tutorId: params.tutorId, telefono: params.telefono ?? undefined };
    const msg: MensajeAviso = { titulo, cuerpo, tipo: params.tipo };

    const inapp = await this.prisma.notificacion.create({
      data: {
        tenantId: params.tenantId,
        tutorId: params.tutorId,
        canal: 'INAPP',
        tipo: params.tipo,
        titulo,
        cuerpo,
        enviadaEn: new Date(),
      },
    });

    await this.intentarWhatsApp(params.tenantId, dest, msg);
    await this.sms.enviar(dest, msg).catch((err: unknown) => {
      this.logger.warn(`SMS stub falló (se ignora): ${String(err)}`);
    });

    return inapp;
  }

  /** Avisos de bienvenida/recordatorio a todos los tutores del plantel. Sin claves HCT. */
  async sembrarRecordatoriosOnboarding(tenantId: string) {
    const tutores = await this.prisma.tutor.findMany({
      where: { tenantId },
      select: { id: true, telefono: true },
    });
    let enviados = 0;
    for (const t of tutores) {
      await this.crear({
        tenantId,
        tutorId: t.id,
        telefono: t.telefono,
        tipo: 'CONSENTIMIENTO',
        titulo: 'Recordatorio: portal familia',
        cuerpo:
          'Revisa el portal familia: consentimiento facial de tus hijos, avisos de acceso y cargos pendientes. Este mensaje no incluye credenciales de Hikvision.',
      });
      enviados++;
    }
    return { enviados };
  }

  async avisarAcceso(params: {
    tenantId: string;
    nombreAlumno: string;
    ocurrioEn: Date;
    sentido?: string | null;
    relaciones: RelacionAviso[];
  }) {
    const destinos = tutoresDestino(params.relaciones);
    const tipo = tipoDesdeSentido(params.sentido);
    const { titulo, cuerpo } = mensajeAccesoAlumno(params.nombreAlumno, params.ocurrioEn, tipo);

    for (const tutor of destinos) {
      try {
        await this.crear({
          tenantId: params.tenantId,
          tutorId: tutor.id,
          telefono: tutor.telefono,
          tipo,
          titulo,
          cuerpo,
        });
      } catch (err) {
        this.logger.warn(
          `No se pudo notificar al tutor ${tutor.id} (el marcaje ya quedó): ${String(err)}`,
        );
      }
    }
  }

  private async intentarWhatsApp(tenantId: string, dest: DestinoAviso, msg: MensajeAviso) {
    try {
      const r = await this.whatsapp.enviar(dest, msg);
      if (r.skipped) return;
      await this.prisma.notificacion.create({
        data: {
          tenantId,
          tutorId: dest.tutorId,
          canal: 'WHATSAPP',
          tipo: msg.tipo,
          titulo: msg.titulo,
          cuerpo: msg.cuerpo,
          enviadaEn: r.ok ? new Date() : null,
          error: r.ok ? null : (r.error ?? 'error WhatsApp').slice(0, 500),
        },
      });
    } catch (err) {
      await this.prisma.notificacion
        .create({
          data: {
            tenantId,
            tutorId: dest.tutorId,
            canal: 'WHATSAPP',
            tipo: msg.tipo,
            titulo: msg.titulo,
            cuerpo: msg.cuerpo,
            error: String(err).slice(0, 500),
          },
        })
        .catch((e: unknown) => {
          this.logger.warn(`No se guardó error WhatsApp: ${String(e)}`);
        });
    }
  }
}

export function tutoresDestino(relaciones: RelacionAviso[]): RelacionAviso['tutor'][] {
  const consentidores = relaciones.filter((r) => r.puedeConsentir);
  const lista = consentidores.length > 0 ? consentidores : relaciones;
  const vistos = new Set<string>();
  const out: RelacionAviso['tutor'][] = [];
  for (const r of lista) {
    if (vistos.has(r.tutor.id)) continue;
    vistos.add(r.tutor.id);
    out.push(r.tutor);
  }
  return out;
}
