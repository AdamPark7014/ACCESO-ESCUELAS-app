import { createHash } from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { HctService } from '../hikvision/services/hct.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AVISO_NO_CUMPLIMIENTO_LFPDPPP,
  relojArco,
  soloFecha,
  sumarDiasHabiles,
  DIAS_RESPUESTA_ARCO,
} from './dominio/arco';

const TIPOS = ['ACCESO', 'RECTIFICACION', 'CANCELACION', 'OPOSICION'] as const;
type TipoArco = (typeof TIPOS)[number];

const STAFF_RESUELVE = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

@Injectable()
export class PrivacidadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hct: HctService,
  ) {}

  avisosLegales() {
    return { aviso: AVISO_NO_CUMPLIMIENTO_LFPDPPP };
  }

  async listar(tenantId: string, usuario: UsuarioActual) {
    const where =
      usuario.rol === 'TUTOR'
        ? { tenantId, tutorId: this.exigirTutorId(usuario) }
        : { tenantId };

    const filas = await this.prisma.solicitudArco.findMany({
      where,
      include: {
        constancia: true,
        alumno: { include: { persona: { select: { nombre: true } } } },
        tutor: { select: { id: true, nombre: true, email: true } },
      },
      orderBy: { recibidaEn: 'desc' },
    });

    const ahora = new Date();
    return filas.map((s) => ({
      ...s,
      reloj: relojArco({
        recibidaEn: s.recibidaEn,
        ahora,
        respondidaEn: s.respondidaEn,
        prorrogaUsada: s.prorrogaUsada,
        concedida: s.estado === 'CONCEDIDA' || s.estado === 'EJECUTADA',
        ejecutadaEn: s.ejecutadaEn,
      }),
      aviso: AVISO_NO_CUMPLIMIENTO_LFPDPPP,
    }));
  }

  /**
   * Recibir ≠ conceder. TUTOR presenta por sus hijos; ADMIN/DIRECTOR también
   * pueden registrar (ventanilla).
   */
  async presentar(
    tenantId: string,
    usuario: UsuarioActual,
    body: { alumnoId: string; tipo: TipoArco; tutorId?: string },
  ) {
    if (!TIPOS.includes(body.tipo)) {
      throw new BadRequestException(`tipo ARCO inválido: ${body.tipo}`);
    }

    const tutorId = await this.resolverTutorParaPresentar(
      tenantId,
      usuario,
      body.alumnoId,
      body.tutorId,
    );

    const creada = await this.prisma.solicitudArco.create({
      data: {
        tenantId,
        alumnoId: body.alumnoId,
        tutorId,
        tipo: body.tipo,
        estado: 'RECIBIDA',
      },
    });

    return {
      ...creada,
      reloj: relojArco({ recibidaEn: creada.recibidaEn, ahora: new Date() }),
      aviso: AVISO_NO_CUMPLIMIENTO_LFPDPPP,
    };
  }

  async marcarEnTramite(tenantId: string, usuario: UsuarioActual, id: string) {
    this.exigirResuelve(usuario);
    const s = await this.cargar(tenantId, id);
    if (s.estado !== 'RECIBIDA') {
      throw new BadRequestException('Solo se tramita una solicitud RECIBIDA');
    }
    return this.prisma.solicitudArco.update({
      where: { id },
      data: { estado: 'EN_TRAMITE' },
    });
  }

  async prorrogar(tenantId: string, usuario: UsuarioActual, id: string) {
    this.exigirResuelve(usuario);
    const s = await this.cargar(tenantId, id);
    if (s.respondidaEn) {
      throw new BadRequestException('La solicitud ya fue respondida');
    }
    if (s.prorrogaUsada) {
      throw new BadRequestException('La prórroga ya se usó (art. 31: una sola vez)');
    }
    const original = sumarDiasHabiles(s.recibidaEn, DIAS_RESPUESTA_ARCO);
    if (soloFecha(new Date()) > original) {
      throw new BadRequestException(
        'La prórroga debe avisarse dentro del plazo original de 20 días hábiles',
      );
    }
    return this.prisma.solicitudArco.update({
      where: { id },
      data: { prorrogaUsada: true, estado: s.estado === 'RECIBIDA' ? 'EN_TRAMITE' : s.estado },
    });
  }

  async resolver(
    tenantId: string,
    usuario: UsuarioActual,
    id: string,
    body: { concedida: boolean; motivo?: string },
  ) {
    this.exigirResuelve(usuario);
    const s = await this.cargar(tenantId, id);
    if (s.respondidaEn || s.estado === 'CONCEDIDA' || s.estado === 'NEGADA' || s.estado === 'EJECUTADA') {
      throw new BadRequestException('La solicitud ya fue respondida');
    }
    return this.prisma.solicitudArco.update({
      where: { id },
      data: {
        estado: body.concedida ? 'CONCEDIDA' : 'NEGADA',
        respondidaEn: new Date(),
        motivoResolucion: body.motivo ?? null,
      },
    });
  }

  /**
   * Cancelación: borra Alumno+Persona locales y consentimientos; intenta borrar
   * en HCT; conserva Bitácora y ConstanciaCancelacion (conteos + huella).
   * Nunca hay photoData que exportar.
   */
  async ejecutarCancelacion(tenantId: string, usuario: UsuarioActual, id: string) {
    this.exigirResuelve(usuario);
    const s = await this.cargar(tenantId, id);
    if (s.tipo !== 'CANCELACION') {
      throw new BadRequestException('Solo aplica a solicitudes de CANCELACION');
    }
    if (s.estado !== 'CONCEDIDA') {
      throw new BadRequestException('Solo se ejecuta una solicitud CONCEDIDA');
    }
    if (s.ejecutadaEn) {
      throw new BadRequestException('Ya fue ejecutada');
    }
    if (!s.alumnoId) {
      throw new BadRequestException('La solicitud ya no tiene alumno vinculado');
    }

    const alumno = await this.prisma.alumno.findFirst({
      where: { id: s.alumnoId, tenantId },
      include: { persona: true },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');

    const consentimientos = await this.prisma.consentimiento.count({
      where: { alumnoId: alumno.id },
    });
    const asistencias = await this.prisma.asistenciaMarcaje.count({
      where: { alumnoId: alumno.id },
    });
    const cargos = await this.prisma.cargoPlataforma.count({
      where: { alumnoId: alumno.id },
    });
    const niveles = await this.prisma.nivelAccesoAsignacion.count({
      where: { alumnoId: alumno.id },
    });

    const hctPersonId = alumno.persona.hctPersonId;
    let hctBorrado = false;
    let hctError: string | null = null;
    if (hctPersonId) {
      try {
        await this.hct.api.borrarPersona(hctPersonId);
        hctBorrado = true;
      } catch (e) {
        hctError = (e as Error).message;
      }
    }

    const inventario = {
      alumno: 1,
      persona: 1,
      consentimientos,
      asistencias,
      cargos,
      nivelesAcceso: niveles,
      hctPersona: hctBorrado ? 1 : 0,
      /** Siempre 0: este producto no persiste plantillas ni photoData. */
      photoData: 0,
      plantillasFaciales: 0,
    };

    const idsHuella = [
      alumno.id,
      alumno.personaId,
      hctPersonId ?? '',
      `consentimientos:${consentimientos}`,
      `asistencias:${asistencias}`,
      `cargos:${cargos}`,
    ].filter(Boolean);
    const huellaSha256 = createHash('sha256')
      .update(['ACCESO-ESCUELAS-ARCO-BORRADO-V1', ...idsHuella.sort()].join('|'))
      .digest('hex');

    await this.prisma.$transaction(async (tx) => {
      await tx.constanciaCancelacion.create({
        data: {
          solicitudId: s.id,
          huellaSha256,
          inventario,
        },
      });
      // Cascadas Prisma borran consentimientos, relaciones, etc. Bitácora no toca alumno.
      await tx.alumno.delete({ where: { id: alumno.id } });
      await tx.persona.delete({ where: { id: alumno.personaId } });
      await tx.solicitudArco.update({
        where: { id: s.id },
        data: {
          estado: 'EJECUTADA',
          ejecutadaEn: new Date(),
          alumnoId: null,
        },
      });
    });

    return {
      solicitudId: s.id,
      estado: 'EJECUTADA',
      inventario,
      huellaSha256,
      hctBorrado,
      hctError,
      conservado: {
        bitacora: 'intacta (no se borra por cancelación ARCO)',
        constanciaCancelacion: 'creada (conteos + huella, sin contenido)',
      },
      aviso: AVISO_NO_CUMPLIMIENTO_LFPDPPP,
    };
  }

  /** Ejecuta según tipo: cancelación borra; resto solo marca EJECUTADA. */
  async ejecutar(tenantId: string, usuario: UsuarioActual, id: string) {
    const s = await this.cargar(tenantId, id);
    if (s.tipo === 'CANCELACION') {
      return this.ejecutarCancelacion(tenantId, usuario, id);
    }
    this.exigirResuelve(usuario);
    if (s.estado !== 'CONCEDIDA') {
      throw new BadRequestException('Solo se ejecuta una solicitud CONCEDIDA');
    }
    if (s.ejecutadaEn) {
      throw new BadRequestException('Ya fue ejecutada');
    }
    return this.prisma.solicitudArco.update({
      where: { id },
      data: { estado: 'EJECUTADA', ejecutadaEn: new Date() },
    });
  }

  private async cargar(tenantId: string, id: string) {
    const s = await this.prisma.solicitudArco.findFirst({ where: { id, tenantId } });
    if (!s) throw new NotFoundException('Solicitud ARCO no encontrada');
    return s;
  }

  private exigirTutorId(usuario: UsuarioActual): string {
    if (!usuario.tutorId) {
      throw new ForbiddenException('Tu cuenta de tutor no está vinculada a una familia');
    }
    return usuario.tutorId;
  }

  private async resolverTutorParaPresentar(
    tenantId: string,
    usuario: UsuarioActual,
    alumnoId: string,
    tutorIdBody?: string,
  ): Promise<string> {
    if (usuario.rol === 'TUTOR') {
      const tid = this.exigirTutorId(usuario);
      if (tutorIdBody && tutorIdBody !== tid) {
        throw new ForbiddenException('No puedes presentar ARCO por otra familia');
      }
      await this.exigirAlumnoDelTutor(tenantId, tid, alumnoId);
      return tid;
    }
    if (STAFF_RESUELVE.has(usuario.rol)) {
      if (tutorIdBody) {
        await this.exigirAlumnoDelTutor(tenantId, tutorIdBody, alumnoId);
        return tutorIdBody;
      }
      const rel = await this.prisma.relacionTutorAlumno.findFirst({
        where: { alumnoId, alumno: { tenantId } },
        orderBy: { puedeConsentir: 'desc' },
      });
      if (!rel) {
        throw new BadRequestException('El alumno no tiene tutor vinculado');
      }
      return rel.tutorId;
    }
    throw new ForbiddenException('No puedes presentar solicitudes ARCO');
  }

  private exigirResuelve(usuario: UsuarioActual) {
    if (!STAFF_RESUELVE.has(usuario.rol)) {
      throw new ForbiddenException('Solo ADMIN/DIRECTOR resuelven o ejecutan ARCO');
    }
  }

  private async exigirAlumnoDelTutor(tenantId: string, tutorId: string, alumnoId: string) {
    const rel = await this.prisma.relacionTutorAlumno.findFirst({
      where: { tutorId, alumnoId, alumno: { tenantId } },
    });
    if (!rel) {
      throw new ForbiddenException('Ese alumno no pertenece al tutor indicado');
    }
  }
}
