import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import { ConsentimientoService } from './consentimiento.service';
import type { Proposito } from './dominio/consentimiento';
import { NotificacionesService } from './notificaciones.service';

@Injectable()
export class PortalFamiliaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly consentimiento: ConsentimientoService,
    private readonly avisos: NotificacionesService,
  ) {}

  /**
   * Resuelve el tutorId efectivo. TUTOR solo ve su expediente; staff puede
   * pasar `?tutorId=` para inspeccionar. Sin vínculo → 403.
   */
  resolverTutorId(usuario: UsuarioActual, tutorIdQuery?: string): string {
    if (usuario.rol === 'TUTOR') {
      if (!usuario.tutorId) {
        throw new ForbiddenException('Tu cuenta de tutor no está vinculada a una familia');
      }
      if (tutorIdQuery && tutorIdQuery !== usuario.tutorId) {
        throw new ForbiddenException('No puedes consultar otra familia');
      }
      return usuario.tutorId;
    }

    if (tutorIdQuery) return tutorIdQuery;

    if (usuario.tutorId) return usuario.tutorId;

    throw new ForbiddenException(
      'Indica tutorId en la consulta (solo ADMIN/DIRECTOR pueden listar por tutor)',
    );
  }

  async hijos(tenantId: string, usuario: UsuarioActual, tutorIdQuery?: string) {
    const tutorId = this.resolverTutorId(usuario, tutorIdQuery);
    await this.asegurarTutorEnTenant(tenantId, tutorId);

    return this.prisma.alumno.findMany({
      where: {
        tenantId,
        tutores: { some: { tutorId } },
      },
      include: {
        persona: { select: { id: true, nombre: true, hctPersonId: true } },
        grupo: { select: { id: true, nombre: true } },
        tutores: { where: { tutorId }, select: { parentesco: true, puedeConsentir: true } },
      },
      orderBy: { creadoEn: 'desc' },
    });
  }

  async listarConsentimientos(
    tenantId: string,
    usuario: UsuarioActual,
    opts: { alumnoId?: string; tutorIdQuery?: string },
  ) {
    const tutorId = this.resolverTutorId(usuario, opts.tutorIdQuery);
    await this.asegurarTutorEnTenant(tenantId, tutorId);

    if (opts.alumnoId) {
      await this.exigirAlumnoDelTutor(tenantId, tutorId, opts.alumnoId);
    }

    return this.prisma.consentimiento.findMany({
      where: {
        tenantId,
        tutorId,
        ...(opts.alumnoId ? { alumnoId: opts.alumnoId } : {}),
      },
      include: {
        alumno: { include: { persona: { select: { nombre: true } } } },
        aviso: { select: { version: true, hash: true } },
      },
      orderBy: { otorgadoEn: 'desc' },
    });
  }

  async otorgarConsentimiento(
    tenantId: string,
    usuario: UsuarioActual,
    body: {
      alumnoId: string;
      proposito: Proposito;
      medio?: 'FIRMA_ELECTRONICA' | 'FIRMA_AUTOGRAFA' | 'PORTAL_TUTOR';
      tutorId?: string;
    },
  ) {
    const tutorId = this.resolverTutorId(usuario, body.tutorId);
    await this.exigirAlumnoDelTutor(tenantId, tutorId, body.alumnoId);

    return this.consentimiento.otorgar({
      tenantId,
      alumnoId: body.alumnoId,
      tutorId,
      proposito: body.proposito,
      medio: body.medio ?? 'PORTAL_TUTOR',
    });
  }

  async revocarConsentimiento(tenantId: string, usuario: UsuarioActual, consentimientoId: string) {
    const c = await this.prisma.consentimiento.findFirst({
      where: { id: consentimientoId, tenantId },
    });
    if (!c) throw new NotFoundException('Consentimiento no encontrado');
    if (c.estado !== 'OTORGADO') {
      throw new ForbiddenException('Solo se revoca un consentimiento OTORGADO');
    }
    if (usuario.rol === 'TUTOR') {
      const tutorId = this.resolverTutorId(usuario);
      if (c.tutorId !== tutorId) {
        throw new ForbiddenException('No puedes revocar consentimientos de otra familia');
      }
    }
    return this.consentimiento.revocar(consentimientoId);
  }

  async notificaciones(tenantId: string, usuario: UsuarioActual, tutorIdQuery?: string) {
    const tutorId = this.resolverTutorId(usuario, tutorIdQuery);
    await this.asegurarTutorEnTenant(tenantId, tutorId);

    return this.avisos.listarDeTutor(tenantId, tutorId);
  }

  async marcarLeida(
    tenantId: string,
    usuario: UsuarioActual,
    notificacionId: string,
    tutorIdQuery?: string,
  ) {
    const tutorId = this.resolverTutorId(usuario, tutorIdQuery);
    return this.avisos.marcarLeida(tenantId, tutorId, notificacionId);
  }

  private async asegurarTutorEnTenant(tenantId: string, tutorId: string) {
    const tutor = await this.prisma.tutor.findFirst({ where: { id: tutorId, tenantId } });
    if (!tutor) throw new NotFoundException('Tutor no encontrado en este plantel');
  }

  /** Aislamiento: un tutor no ve ni consiente por hijos de otra familia. */
  async exigirAlumnoDelTutor(tenantId: string, tutorId: string, alumnoId: string) {
    const relacion = await this.prisma.relacionTutorAlumno.findUnique({
      where: { tutorId_alumnoId: { tutorId, alumnoId } },
      include: { alumno: true },
    });
    if (!relacion || relacion.alumno.tenantId !== tenantId) {
      throw new ForbiddenException('Ese alumno no pertenece a tu familia');
    }
    return relacion;
  }
}
