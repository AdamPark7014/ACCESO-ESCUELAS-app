import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  type ConsentimientoVista,
  type Proposito,
  type Veredicto,
  puedeEnrolarRostro,
} from './dominio/consentimiento';

@Injectable()
export class ConsentimientoService {
  constructor(private readonly prisma: PrismaService) {}

  async avisoVigente(tenantId: string) {
    return this.prisma.avisoPrivacidad.findFirst({
      where: { tenantId, vigente: true },
      orderBy: { publicadoEn: 'desc' },
    });
  }

  async vistasDeAlumno(alumnoId: string): Promise<ConsentimientoVista[]> {
    const filas = await this.prisma.consentimiento.findMany({
      where: { alumnoId },
      include: { tutor: { include: { relaciones: { where: { alumnoId } } } } },
    });
    return filas.map((c) => ({
      proposito: c.proposito as Proposito,
      estado: c.estado,
      medio: c.medio,
      avisoHash: c.avisoHash,
      tutorPuedeConsentir: c.tutor.relaciones[0]?.puedeConsentir ?? false,
    }));
  }

  async veredictoFacial(tenantId: string, alumnoId: string): Promise<Veredicto> {
    const aviso = await this.avisoVigente(tenantId);
    const vistas = await this.vistasDeAlumno(alumnoId);
    return puedeEnrolarRostro(aviso ? { hash: aviso.hash } : null, vistas);
  }

  async exigirEnrolamiento(tenantId: string, alumnoId: string): Promise<void> {
    const v = await this.veredictoFacial(tenantId, alumnoId);
    if (!v.permitido) {
      throw new ForbiddenException({
        error: 'consentimiento_requerido',
        motivo: v.motivo,
        message: `No se enrola el rostro del menor: ${v.motivo}`,
      });
    }
  }

  async otorgar(params: {
    tenantId: string;
    alumnoId: string;
    tutorId: string;
    proposito: Proposito;
    medio: 'FIRMA_ELECTRONICA' | 'FIRMA_AUTOGRAFA' | 'PORTAL_TUTOR';
  }) {
    const aviso = await this.avisoVigente(params.tenantId);
    if (!aviso) throw new NotFoundException('No hay aviso de privacidad vigente');

    const relacion = await this.prisma.relacionTutorAlumno.findUnique({
      where: { tutorId_alumnoId: { tutorId: params.tutorId, alumnoId: params.alumnoId } },
    });
    if (!relacion?.puedeConsentir) {
      throw new ForbiddenException('Este tutor no puede consentir por el alumno');
    }

    const creado = await this.prisma.consentimiento.create({
      data: {
        tenantId: params.tenantId,
        alumnoId: params.alumnoId,
        tutorId: params.tutorId,
        avisoId: aviso.id,
        avisoHash: aviso.hash,
        proposito: params.proposito,
        medio: params.medio,
        estado: 'OTORGADO',
      },
    });

    if (params.proposito === 'FACIAL_BIOMETRICO') {
      const alumno = await this.prisma.alumno.findUnique({ where: { id: params.alumnoId } });
      if (alumno) {
        await this.prisma.persona.update({
          where: { id: alumno.personaId },
          data: { consintioBiometricos: true, consintioBiometricosEn: new Date() },
        });
      }
    }
    return creado;
  }

  async revocar(consentimientoId: string) {
    const c = await this.prisma.consentimiento.update({
      where: { id: consentimientoId },
      data: { estado: 'REVOCADO', revocadoEn: new Date() },
    });
    if (c.proposito === 'FACIAL_BIOMETRICO') {
      const alumno = await this.prisma.alumno.findUnique({ where: { id: c.alumnoId } });
      if (alumno) {
        await this.prisma.persona.update({
          where: { id: alumno.personaId },
          data: { consintioBiometricos: false },
        });
      }
    }
    return c;
  }
}
