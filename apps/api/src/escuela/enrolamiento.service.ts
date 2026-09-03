import { Injectable, NotFoundException } from '@nestjs/common';
import { HctService } from '../hikvision/services/hct.service';
import { PrismaService } from '../prisma/prisma.service';
import { ConsentimientoService } from './consentimiento.service';

/**
 * Único lugar que puede pedir a HCT un alta con foto.
 * Si no hay consentimiento escrito del tutor, ni siquiera se llama a HCT.
 * El QR de persona se pide a HCT y se devuelve una vez — nunca a Prisma.
 */
@Injectable()
export class EnrolamientoService {
  constructor(
    private readonly consentimiento: ConsentimientoService,
    private readonly hct: HctService,
    private readonly prisma: PrismaService,
  ) {}

  async enrolarRostro(params: {
    tenantId: string;
    alumnoId: string;
    personInfo: Record<string, unknown>;
    photoData?: string;
    photoUrl?: string;
    accessLevelList?: unknown[];
  }) {
    await this.consentimiento.exigirEnrolamiento(params.tenantId, params.alumnoId);

    const alumno = await this.prisma.alumno.findFirst({
      where: { id: params.alumnoId, tenantId: params.tenantId },
      select: { personaId: true },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');

    // person/v1/persons/quick/add — no inventar campos. photoData es Base64;
    // HCT comprime si pasa de ~200K. Nunca persistimos photoData aquí.
    const out = await this.hct.api.altaRapidaPersona({
      personInfo: params.personInfo,
      photoData: params.photoData,
      photoUrl: params.photoUrl,
      accessLevelList: params.accessLevelList,
    });

    const personId =
      out && typeof out === 'object' && 'personId' in out
        ? (out as { personId?: unknown }).personId
        : undefined;
    if (typeof personId === 'string' && personId.length > 0) {
      // Solo el ID remoto; nunca plantilla ni photoData.
      await this.prisma.persona.update({
        where: { id: alumno.personaId },
        data: { hctPersonId: personId },
      });
    }

    return out;
  }

  /**
   * POST /api/hccgw/person/v1/persons/qrcode — solo respuesta en tránsito.
   * No escribe el código en Prisma (ni plantillas ni photoData).
   */
  async qrDeAlumno(tenantId: string, alumnoId: string) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
      include: { persona: true },
    });
    if (!alumno?.persona?.hctPersonId) {
      throw new NotFoundException('Alumno sin persona HCT');
    }
    const data = await this.hct.api.qrDePersona(alumno.persona.hctPersonId);
    const code = data.qrCodeData ?? data.code;
    return {
      alumnoId,
      personId: alumno.persona.hctPersonId,
      code,
      // Aviso al cliente: dinámico ~60 s según README §5.8.17
      noPersistir: true as const,
    };
  }
}
