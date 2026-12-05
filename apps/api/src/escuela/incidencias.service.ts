import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { DocentesService } from './docentes.service';
import {
  alcanceDeLaDireccion,
  alcanceParaListar,
  alumnoDentro,
  dondeAlumno,
  exigirAlumnoEnAlcance,
  negarFueraDeAlcance,
} from './alcance-direccion';
import {
  avisoParaFamilia,
  normalizarIncidencia,
  permisosSobreIncidencia,
  esIncidenciaDisciplinaria,
  puedeVerIncidencia,
  siguienteEstado,
  type EstadoIncidencia,
  type LectorIncidencia,
} from './dominio/incidencia';
import { zonaEscolar } from './dominio/zona-escolar';
import { NotificacionesService } from './notificaciones.service';
import { PortalFamiliaService } from './portal-familia.service';

const DISCIPLINA = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);
const ESTADOS: EstadoIncidencia[] = ['ABIERTA', 'EN_SEGUIMIENTO', 'CERRADA'];

const DETALLE = {
  alumno: {
    select: {
      id: true,
      nivel: true,
      persona: { select: { nombre: true } },
      grupo: { select: { id: true, nombre: true, programaId: true } },
    },
  },
  reportadaPor: { select: { id: true, nombre: true } },
  cerradaPor: { select: { id: true, nombre: true } },
  seguimientos: {
    orderBy: { creadoEn: 'asc' as const },
    include: { autor: { select: { id: true, nombre: true } } },
  },
} satisfies Prisma.IncidenciaInclude;

type IncidenciaConDetalle = Prisma.IncidenciaGetPayload<{ include: typeof DETALLE }>;

/**
 * Conducta e incidencias. Quién ve cuál y cómo se mueven lo decide
 * `dominio/incidencia.ts`; aquí se resuelve el vínculo real (grupos vigentes
 * del maestro, hijos del tutor) y se escribe.
 */
@Injectable()
export class IncidenciasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
    private readonly familia: PortalFamiliaService,
    private readonly notificaciones: NotificacionesService,
  ) {}

  private async lectorDe(tenantId: string, quien: UsuarioActual): Promise<LectorIncidencia> {
    // Orientación entra «como» dirección por su ámbito: ve todo pero escribe solo en lo suyo (05-12-2026, c).
    if (DISCIPLINA.has(quien.rol)) {
      return quien.rolReal === 'ORIENTADOR' ? { tipo: 'ORIENTACION', usuarioId: quien.id } : { tipo: 'DISCIPLINA' };
    }
    if (quien.rol === 'DOCENTE') return { tipo: 'DOCENTE', usuarioId: quien.id };
    if (quien.rol === 'TUTOR') {
      const tutorId = this.familia.resolverTutorId(quien);
      const rel = await this.prisma.relacionTutorAlumno.findMany({
        where: { tutorId, alumno: { tenantId } },
        select: { alumnoId: true },
      });
      return { tipo: 'TUTOR', alumnoIds: rel.map((r) => r.alumnoId) };
    }
    throw new ForbiddenException('Las incidencias las consultan dirección, prefectura, orientación, el maestro que reporta y la familia.');
  }

  /** Lo que se le enseña a cada quien. La familia no ve quién de la escuela escribió las notas internas. */
  private vista(i: IncidenciaConDetalle, lector: LectorIncidencia) {
    const familia = lector.tipo === 'TUTOR';
    return {
      id: i.id,
      alumno: { id: i.alumno.id, nombre: i.alumno.persona.nombre, grupo: i.alumno.grupo?.nombre ?? null },
      tipo: i.tipo,
      gravedad: i.gravedad,
      ocurrioEn: i.ocurrioEn.toISOString(),
      lugar: i.lugar,
      descripcion: i.descripcion,
      medidas: i.medidas,
      estado: i.estado,
      // A la familia le habla la escuela, no un maestro con nombre y apellido.
      reportadaPor: familia ? null : (i.reportadaPor?.nombre ?? null),
      creadaEn: i.creadaEn.toISOString(),
      avisadaEn: i.avisadaEn?.toISOString() ?? null,
      enteradoEn: i.enteradoEn?.toISOString() ?? null,
      cerradaEn: i.cerradaEn?.toISOString() ?? null,
      cierre: i.cierre,
      // El seguimiento es trabajo interno de la escuela; la familia ve el cierre.
      seguimientos: familia
        ? []
        : i.seguimientos.map((s) => ({ id: s.id, texto: s.texto, autor: s.autor?.nombre ?? null, creadoEn: s.creadoEn.toISOString() })),
      puede: permisosSobreIncidencia(lector, i),
    };
  }

  private async exigir(tenantId: string, id: string, quien: UsuarioActual) {
    const lector = await this.lectorDe(tenantId, quien);
    const i = await this.prisma.incidencia.findFirst({ where: { id, tenantId }, include: DETALLE });
    // Lo que no puede ver no existe para él: un 404 no confirma que haya un reporte.
    if (!i || !puedeVerIncidencia(lector, i)) throw new NotFoundException('Incidencia no encontrada');
    // Dirección con nivel o carrera: el reporte de otro nivel tampoco existe para ella.
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (!alumnoDentro(alcance, i.alumno)) {
      if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
      throw new NotFoundException('Incidencia no encontrada');
    }
    return { i, lector };
  }

  async listar(tenantId: string, quien: UsuarioActual, filtro: { estado?: string; alumnoId?: string }) {
    const lector = await this.lectorDe(tenantId, quien);
    const where: Prisma.IncidenciaWhereInput = { tenantId };
    if (filtro.estado) {
      if (!ESTADOS.includes(filtro.estado as EstadoIncidencia)) throw new BadRequestException('Estado desconocido.');
      where.estado = filtro.estado as EstadoIncidencia;
    }
    if (filtro.alumnoId) where.alumnoId = filtro.alumnoId;
    // Dirección con nivel o carrera: solo los reportes de sus alumnos (sin asignar: 403 con qué hacer).
    const alcance = await alcanceParaListar(this.prisma, tenantId, quien);
    if (alcance.tipo !== 'TODO') where.alumno = dondeAlumno(alcance);
    if (lector.tipo === 'DOCENTE') where.reportadaPorId = lector.usuarioId;
    if (lector.tipo === 'TUTOR') {
      where.avisadaEn = { not: null };
      where.alumnoId = filtro.alumnoId
        ? lector.alumnoIds.includes(filtro.alumnoId) ? filtro.alumnoId : '__ninguno__'
        : { in: [...lector.alumnoIds] };
    }
    const filas = await this.prisma.incidencia.findMany({
      where,
      include: DETALLE,
      orderBy: [{ ocurrioEn: 'desc' }],
      take: 200,
    });
    return filas.map((i) => this.vista(i, lector));
  }

  async detalle(tenantId: string, id: string, quien: UsuarioActual) {
    const { i, lector } = await this.exigir(tenantId, id, quien);
    return this.vista(i, lector);
  }

  async crear(tenantId: string, quien: UsuarioActual, cuerpo: unknown, ahora = new Date()) {
    const lector = await this.lectorDe(tenantId, quien);
    if (lector.tipo === 'TUTOR') throw new ForbiddenException('Las incidencias las levanta la escuela.');
    const n = normalizarIncidencia(cuerpo, ahora);
    if (!n.ok) throw new BadRequestException({ error: 'incidencia_invalida', errores: n.errores, message: n.errores[0] });
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: n.datos.alumnoId, tenantId },
      select: { id: true, grupoId: true, nivel: true, grupo: { select: { programaId: true } } },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado en este plantel');
    exigirAlumnoEnAlcance(await alcanceDeLaDireccion(this.prisma, tenantId, quien), alumno);
    if (lector.tipo === 'DOCENTE') {
      const grupos = await this.docentes.grupoIdsVigentes(tenantId, quien.id);
      if (!alumno.grupoId || !grupos.includes(alumno.grupoId)) {
        throw new ForbiddenException('Solo puedes reportar a alumnos de los grupos que das. Si viste algo en otro grupo, avisa a prefectura.');
      }
    }
    const creada = await this.prisma.incidencia.create({
      data: { ...n.datos, tenantId, reportadaPorId: quien.id },
      include: DETALLE,
    });
    return this.vista(creada, lector);
  }

  async seguimiento(tenantId: string, id: string, quien: UsuarioActual, texto: unknown) {
    const { i, lector } = await this.exigir(tenantId, id, quien);
    if (!this.vista(i, lector).puede.seguimiento && i.estado !== 'CERRADA') {
      throw new ForbiddenException(
        lector.tipo === 'ORIENTACION'
          ? 'Orientación da seguimiento a los casos que ella abrió; los demás los lleva quien los reportó o prefectura.'
          : 'El seguimiento lo llevan prefectura, dirección o quien lo reportó.',
      );
    }
    const t = typeof texto === 'string' ? texto.trim() : '';
    const paso = siguienteEstado(i.estado, 'SEGUIMIENTO', t);
    if (!paso.ok) throw (i.estado === 'CERRADA' ? new ConflictException(paso.error) : new BadRequestException(paso.error));
    // Condicionado al estado leído: si otro la cerró en medio, no se le cuelga una nota a una cerrada.
    const r = await this.prisma.incidencia.updateMany({
      where: { id, tenantId, estado: { not: 'CERRADA' } },
      data: { estado: paso.estado },
    });
    if (r.count === 0) throw new ConflictException('La incidencia ya está cerrada.');
    await this.prisma.seguimientoIncidencia.create({ data: { incidenciaId: id, autorId: quien.id, texto: t } });
    return this.detalle(tenantId, id, quien);
  }

  async cerrar(tenantId: string, id: string, quien: UsuarioActual, cierre: unknown, ahora = new Date()) {
    const { i, lector } = await this.exigir(tenantId, id, quien);
    if (!this.vista(i, lector).puede.cerrar && i.estado !== 'CERRADA') {
      if (lector.tipo === 'ORIENTACION') {
        throw new ForbiddenException(
          esIncidenciaDisciplinaria(i.tipo)
            ? 'Los casos de disciplina los cierran prefectura o dirección; orientación puede darles seguimiento.'
            : 'Orientación solo cierra los casos que ella misma abrió.',
        );
      }
      throw new ForbiddenException('La cierran prefectura o dirección.');
    }
    const t = typeof cierre === 'string' ? cierre.trim() : '';
    const paso = siguienteEstado(i.estado, 'CERRAR', t);
    if (!paso.ok) throw (i.estado === 'CERRADA' ? new ConflictException(paso.error) : new BadRequestException(paso.error));
    const r = await this.prisma.incidencia.updateMany({
      where: { id, tenantId, estado: { not: 'CERRADA' } },
      data: { estado: 'CERRADA', cierre: t, cerradaEn: ahora, cerradaPorId: quien.id },
    });
    if (r.count === 0) throw new ConflictException('La incidencia ya está cerrada.');
    return this.detalle(tenantId, id, quien);
  }

  /**
   * Le avisa a la familia: un aviso por tutor del alumno, sin la descripción.
   * Idempotente: avisar dos veces no manda dos avisos (claveUnica + `avisadaEn`).
   */
  async avisar(tenantId: string, id: string, quien: UsuarioActual, ahora = new Date()) {
    const { i, lector } = await this.exigir(tenantId, id, quien);
    if (lector.tipo !== 'DISCIPLINA') throw new ForbiddenException('A la familia le avisa prefectura o dirección.');
    const r = await this.prisma.incidencia.updateMany({
      where: { id, tenantId, avisadaEn: null },
      data: { avisadaEn: ahora },
    });
    if (r.count === 0) throw new ConflictException('A la familia ya se le avisó de esta incidencia.');
    const tutores = await this.prisma.relacionTutorAlumno.findMany({
      where: { alumnoId: i.alumnoId, alumno: { tenantId } },
      select: { tutorId: true },
    });
    const fecha = new Intl.DateTimeFormat('es-MX', { timeZone: zonaEscolar(), day: 'numeric', month: 'long' }).format(i.ocurrioEn);
    const { titulo, cuerpo } = avisoParaFamilia(i.alumno.persona.nombre, fecha);
    for (const t of tutores) {
      await this.notificaciones.encolar({
        tenantId,
        tutorId: t.tutorId,
        tipo: 'CONDUCTA',
        titulo,
        cuerpo,
        alumnoId: i.alumnoId,
        claveUnica: `incidencia:${i.id}:${t.tutorId}`,
      });
    }
    return { ...(await this.detalle(tenantId, id, quien)), tutoresAvisados: tutores.length };
  }

  async enterado(tenantId: string, id: string, quien: UsuarioActual, ahora = new Date()) {
    const { lector } = await this.exigir(tenantId, id, quien);
    if (lector.tipo !== 'TUTOR') throw new ForbiddenException('«Enterado» lo marca la familia.');
    const tutorId = this.familia.resolverTutorId(quien);
    // El primero que lo lee deja constancia; el segundo no la pisa.
    await this.prisma.incidencia.updateMany({
      where: { id, tenantId, enteradoEn: null },
      data: { enteradoEn: ahora, enteradoPorTutorId: tutorId },
    });
    return this.detalle(tenantId, id, quien);
  }
}
