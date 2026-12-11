import { Injectable, NotFoundException } from '@nestjs/common';
import { HctService } from '../hikvision/services/hct.service';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ConsentimientoService } from './consentimiento.service';
import { dondeCicloVigente, ORDEN_CICLO_VIGENTE } from './ciclo-vigente';
import { dondeAlumnosDeCalendario } from './ciclo-vigente';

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
      select: {
        personaId: true,
        nivel: true,
        persona: { select: { hctPersonId: true, rostroCicloId: true } },
      },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');

    // El rostro caduca al cambiar de ciclo (ADR-0006): se sella con el ciclo
    // vigente al momento de enrolar, no con el que esté activo al leerlo. Es el ciclo del calendario de su nivel.
    const ciclo = await this.prisma.cicloEscolar.findFirst({
      where: dondeCicloVigente(params.tenantId, alumno.nivel),
      orderBy: ORDEN_CICLO_VIGENTE,
      select: { id: true },
    });

    // Idempotencia: si ya tiene personId del ciclo vigente, no mandamos otra
    // altaRapida a HCT (dos POSTs = dos personas en el cloud). Para volver a
    // enrolar en el mismo ciclo hay que limpiar rostroCicloId (ops) o esperar
    // al ciclo nuevo (ADR-0006).
    if (
      alumno.persona.hctPersonId &&
      alumno.persona.hctPersonId.length > 0 &&
      ciclo &&
      alumno.persona.rostroCicloId === ciclo.id
    ) {
      return { personId: alumno.persona.hctPersonId, yaEnrolado: true };
    }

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
      // Solo el ID remoto y la marca de ciclo; nunca plantilla ni photoData.
      await this.prisma.persona.update({
        where: { id: alumno.personaId },
        data: {
          hctPersonId: personId,
          activo: true, // una persona retirada por baja vuelve con el alta nueva
          rostroEnroladoEn: new Date(),
          rostroCicloId: ciclo?.id ?? null,
        },
      });
    }

    return out;
  }

  /**
   * Alumnos cuyo rostro quedó enrolado en un ciclo anterior (o sin marca de
   * ciclo, porque se enrolaron antes de que existiera este campo).
   *
   * Sin esto la degradación es silenciosa: el rostro de un niño de primaria
   * deja de reconocerse a media marcha del ciclo y la asistencia se llena de
   * faltas que nadie sabe explicar. La credencial alterna sigue funcionando
   * mientras tanto, así que esto es una lista de trabajo, no una alarma.
   */
  async pendientesDeReenrolamiento(tenantId: string, donde?: Prisma.AlumnoWhereInput) {
    const vigentes = await this.prisma.cicloEscolar.findMany({
      where: dondeCicloVigente(tenantId),
      orderBy: ORDEN_CICLO_VIGENTE,
      select: { id: true, nombre: true, calendario: true },
    });
    const ciclo = vigentes[0] ? { id: vigentes[0].id, nombre: vigentes[0].nombre } : null;
    if (!ciclo) return { ciclo: null, total: 0, alumnos: [] };
    // Cada alumno se compara con el ciclo vigente de su propio calendario.
    const porCalendario: Prisma.AlumnoWhereInput[] = vigentes.map((c) => ({
      ...dondeAlumnosDeCalendario(c.calendario),
      persona: { OR: [{ rostroCicloId: null }, { rostroCicloId: { not: c.id } }] },
    }));

    const filas = await this.prisma.alumno.findMany({
      where: {
        tenantId,
        activo: true,
        persona: {
          hctPersonId: { not: '' },
          consintioBiometricos: true,
        },
        AND: [{ OR: porCalendario }, ...(donde ? [donde] : [])],
      },
      select: {
        id: true,
        nivel: true,
        credencialAlterna: true,
        persona: { select: { nombre: true, rostroEnroladoEn: true } },
      },
      orderBy: { persona: { nombre: 'asc' } },
    });

    return {
      ciclo,
      total: filas.length,
      alumnos: filas.map((a) => ({
        id: a.id,
        nombre: a.persona?.nombre ?? '',
        nivel: a.nivel,
        credencialAlterna: a.credencialAlterna,
        rostroEnroladoEn: a.persona?.rostroEnroladoEn ?? null,
      })),
    };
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
