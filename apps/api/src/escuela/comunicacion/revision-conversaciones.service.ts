import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  LIMITES_REPORTE,
  MENSAJE_DIRECCION_SIN_ALCANCE,
  MENSAJE_FUERA_DE_ALCANCE,
  conversacionEnAlcance,
  revisaConversacionesReportadas,
  type AlcanceDireccion,
  type AlumnoDeLaFamilia,
} from '@escuela/dominio';
import { BitacoraService } from '../../auditoria/bitacora.service';
import type { UsuarioActual } from '../../auth/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { alcanceDeLaDireccion } from '../alcance-direccion';
import { VinculosMensajeriaService } from './vinculos.service';

const POR_PAGINA = 30;
/** Cuántos reportes se leen para filtrarlos por alcance antes de paginar. Si se llega al tope, la respuesta lo dice. */
const TOPE_REPORTES = 500;
/** Cuántos mensajes se le entregan a quien revisa. */
const TOPE_MENSAJES = 5000;

interface ReporteFila {
  id: string;
  conversacionId: string;
  origen: string;
  lado: string | null;
  reportadoPorId: string | null;
  descripcion: string;
  estado: string;
  creadoEn: Date;
}

/**
 * La dirección revisa una conversación **solo** ante un reporte (el botón «Reportar» de cualquiera de los dos
 * lados) o una alerta, y cada vez que la abre queda una fila en `RevisionConversacion` y una entrada en la
 * bitácora con quién, cuándo y cuál conversación (decisión de Adam por tarjeta, 05-12-2026 19:59 UTC).
 *
 * Quién revisa: `DIRECTOR`, `RECTOR` (que entra «como» dirección) y, desde el 06-12-2026 (decisión de Adam),
 * `ADMIN`, que ve todo el plantel con la misma huella. Una dirección con nivel o carrera solo abre las conversaciones
 * donde algún alumno de la familia, o algún grupo del maestro, cae en su recorte; sin asignación, ninguna.
 *
 * Un reporte atendido ya no abre la conversación: el acceso dura lo que dura el motivo.
 */
@Injectable()
export class RevisionConversacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vinculos: VinculosMensajeriaService,
    private readonly bitacora: BitacoraService,
  ) {}

  private exigirRevisor(quien: UsuarioActual) {
    if (!revisaConversacionesReportadas(quien)) {
      throw new ForbiddenException('Solo administración, dirección y rectoría revisan conversaciones reportadas.');
    }
  }

  /** Lo que hace falta para decidir el alcance de cada conversación: sus alumnos y los grupos de su maestro. */
  private async datosDeAlcance(tenantId: string, convs: Array<{ id: string; docenteId: string; tutorId: string }>) {
    const tutorIds = [...new Set(convs.map((c) => c.tutorId))];
    const docenteIds = [...new Set(convs.map((c) => c.docenteId))];
    const relaciones = tutorIds.length
      ? await this.prisma.relacionTutorAlumno.findMany({
          where: { tutorId: { in: tutorIds } },
          select: { tutorId: true, alumnoId: true },
        })
      : [];
    // Cualquier alumno de la familia, activo o no: una baja reciente no deja la conversación sin dueño.
    const alumnos = relaciones.length
      ? await this.prisma.alumno.findMany({
          where: { tenantId, id: { in: [...new Set(relaciones.map((r) => r.alumnoId))] } },
          select: { id: true, grupoId: true, nivel: true },
        })
      : [];
    const pares = await this.vinculos.paresDocenteGrupo(tenantId, { docenteIds });
    const grupoIds = [...new Set([...alumnos.map((a) => a.grupoId), ...pares.map((p) => p.grupoId)].filter((g): g is string => !!g))];
    const grupos = grupoIds.length
      ? await this.prisma.grupoEscolar.findMany({
          where: { tenantId, id: { in: grupoIds } },
          select: { id: true, nivel: true, programaId: true },
        })
      : [];
    const grupo = new Map(grupos.map((g) => [g.id, g]));
    const familia = (c: { tutorId: string }): AlumnoDeLaFamilia[] =>
      relaciones
        .filter((r) => r.tutorId === c.tutorId)
        .flatMap((r) => {
          const a = alumnos.find((x) => x.id === r.alumnoId);
          if (!a) return [];
          return [{ grupoId: a.grupoId, nivel: a.nivel, programaId: (a.grupoId && grupo.get(a.grupoId)?.programaId) || null }];
        });
    const maestro = (c: { docenteId: string }): AlumnoDeLaFamilia[] =>
      pares
        .filter((p) => p.docenteId === c.docenteId)
        .flatMap((p) => {
          const g = grupo.get(p.grupoId);
          return g ? [{ grupoId: g.id, nivel: g.nivel, programaId: g.programaId }] : [];
        });
    return { familia, maestro };
  }

  private async dentroDelAlcance(
    tenantId: string,
    quien: UsuarioActual,
    alcance: AlcanceDireccion,
    convs: Array<{ id: string; docenteId: string; tutorId: string }>,
  ): Promise<Set<string>> {
    if (alcance.tipo === 'TODO') return new Set(convs.map((c) => c.id));
    if (alcance.tipo === 'SIN_ASIGNAR' || convs.length === 0) return new Set();
    const d = await this.datosDeAlcance(tenantId, convs);
    return new Set(
      convs
        .filter((c) =>
          conversacionEnAlcance(quien, alcance, { alumnosDeLaFamilia: d.familia(c), gruposDelMaestro: d.maestro(c) }),
        )
        .map((c) => c.id),
    );
  }

  /** La lista de reportes, solo los de conversaciones que caen en el recorte de quien pregunta. */
  async lista(
    tenantId: string,
    quien: UsuarioActual,
    filtro: { estado?: 'ABIERTO' | 'ATENDIDO'; pagina?: number } = {},
  ) {
    this.exigirRevisor(quien);
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'SIN_ASIGNAR') throw new ForbiddenException(MENSAJE_DIRECCION_SIN_ALCANCE);
    const pagina = filtro.pagina ?? 1;

    const reportes: ReporteFila[] = await this.prisma.reporteConversacion.findMany({
      where: { tenantId, estado: filtro.estado ?? 'ABIERTO' },
      orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
      take: TOPE_REPORTES,
      select: {
        id: true,
        conversacionId: true,
        origen: true,
        lado: true,
        reportadoPorId: true,
        descripcion: true,
        estado: true,
        creadoEn: true,
      },
    });
    const convs = reportes.length
      ? await this.prisma.conversacion.findMany({
          where: { tenantId, id: { in: [...new Set(reportes.map((r) => r.conversacionId))] } },
          select: { id: true, docenteId: true, tutorId: true },
        })
      : [];
    const dentro = await this.dentroDelAlcance(tenantId, quien, alcance, convs);
    const visibles = reportes.filter((r) => dentro.has(r.conversacionId));
    const pag = visibles.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

    const convDe = new Map(convs.map((c) => [c.id, c]));
    const docenteIds = [...new Set(pag.map((r) => convDe.get(r.conversacionId)?.docenteId).filter((x): x is string => !!x))];
    const tutorIds = [...new Set(pag.map((r) => convDe.get(r.conversacionId)?.tutorId).filter((x): x is string => !!x))];
    const quienIds = [...new Set(pag.map((r) => r.reportadoPorId).filter((x): x is string => !!x))];
    const [usuarios, tutores, revisiones] = pag.length
      ? await Promise.all([
          this.prisma.usuario.findMany({
            where: { tenantId, id: { in: [...docenteIds, ...quienIds] } },
            select: { id: true, nombre: true },
          }),
          this.prisma.tutor.findMany({ where: { tenantId, id: { in: tutorIds } }, select: { id: true, nombre: true } }),
          this.prisma.revisionConversacion.groupBy({
            by: ['reporteId'],
            where: { tenantId, reporteId: { in: pag.map((r) => r.id) } },
            _count: { _all: true },
          }),
        ])
      : [[], [], []];
    const nombreUsuario = new Map(usuarios.map((u) => [u.id, u.nombre]));
    const nombreTutor = new Map(tutores.map((t) => [t.id, t.nombre]));

    return {
      total: visibles.length,
      pagina,
      porPagina: POR_PAGINA,
      recortado: reportes.length >= TOPE_REPORTES,
      items: pag.map((r) => {
        const c = convDe.get(r.conversacionId);
        return {
          id: r.id,
          conversacionId: r.conversacionId,
          origen: r.origen,
          reportadoPor: {
            nombre: r.reportadoPorId ? (nombreUsuario.get(r.reportadoPorId) ?? 'Cuenta eliminada') : 'Alerta automática',
            lado: r.lado,
          },
          descripcion: r.descripcion,
          creadoEn: r.creadoEn,
          estado: r.estado,
          docente: { id: c?.docenteId ?? '', nombre: (c && nombreUsuario.get(c.docenteId)) ?? 'Maestro' },
          familia: { id: c?.tutorId ?? '', nombre: (c && nombreTutor.get(c.tutorId)) ?? 'Familia' },
          revisiones: revisiones.find((x) => x.reporteId === r.id)?._count._all ?? 0,
        };
      }),
    };
  }

  /** Un reporte de mi colegio, abierto y dentro de mi recorte; si no, el motivo en palabras de quien lo lee. */
  private async reporteQueMePuedoAbrir(tenantId: string, quien: UsuarioActual, id: string) {
    this.exigirRevisor(quien);
    const reporte = await this.prisma.reporteConversacion.findFirst({
      where: { id, tenantId },
      select: { id: true, conversacionId: true, origen: true, lado: true, estado: true, descripcion: true, creadoEn: true },
    });
    if (!reporte) throw new NotFoundException('Reporte no encontrado');
    const conv = await this.prisma.conversacion.findFirst({
      where: { id: reporte.conversacionId, tenantId },
      select: { id: true, docenteId: true, tutorId: true },
    });
    if (!conv) throw new NotFoundException('Reporte no encontrado');
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'SIN_ASIGNAR') throw new ForbiddenException(MENSAJE_DIRECCION_SIN_ALCANCE);
    const dentro = await this.dentroDelAlcance(tenantId, quien, alcance, [conv]);
    if (!dentro.has(conv.id)) throw new ForbiddenException(MENSAJE_FUERA_DE_ALCANCE);
    return { reporte, conv };
  }

  /**
   * Abre la conversación de un reporte. Devuelve TODOS los mensajes, también los que alguno de los lados ocultó, y
   * deja la huella (fila de revisión y bitácora) antes de entregarlos: sin huella no hay lectura.
   */
  async revisar(tenantId: string, quien: UsuarioActual, reporteId: string) {
    const inicio = Date.now();
    const { reporte, conv } = await this.reporteQueMePuedoAbrir(tenantId, quien, reporteId);
    if (reporte.estado !== 'ABIERTO') {
      throw new ForbiddenException('Este reporte ya se atendió: la conversación ya no se puede abrir.');
    }
    const filas = await this.prisma.mensaje.findMany({
      where: { tenantId, conversacionId: conv.id },
      orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
      take: TOPE_MENSAJES + 1,
      select: {
        id: true,
        lado: true,
        cuerpo: true,
        creadoEn: true,
        leidoEn: true,
        ocultoDocenteEn: true,
        ocultoTutorEn: true,
      },
    });
    const truncado = filas.length > TOPE_MENSAJES;
    const mensajes = filas.slice(0, TOPE_MENSAJES);

    const revision = await this.prisma.revisionConversacion.create({
      data: {
        tenantId,
        reporteId: reporte.id,
        conversacionId: conv.id,
        revisorId: quien.id,
        revisorNombre: quien.nombre?.trim() || quien.email,
        revisorRol: quien.rolReal ?? quien.rol,
        mensajesVistos: mensajes.length,
      },
      select: { id: true, creadoEn: true },
    });
    // Entrada propia con el id de la conversación (la del interceptor solo trae el id del reporte). Sin texto de mensajes.
    await this.bitacora.registrar({
      usuario: quien,
      tenantId: quien.tenantId,
      accion: 'conversaciones.revision',
      metodo: 'POST',
      ruta: `/api/tenants/${tenantId}/conversaciones-reportadas/${reporte.id}/revisar`,
      exito: true,
      codigo: 200,
      duracionMs: Date.now() - inicio,
      detalle: {
        reporteId: reporte.id,
        conversacionId: conv.id,
        revisionId: revision.id,
        docenteId: conv.docenteId,
        tutorId: conv.tutorId,
        mensajesVistos: mensajes.length,
      },
    });

    const [docente, tutor] = await Promise.all([
      this.prisma.usuario.findFirst({ where: { id: conv.docenteId, tenantId }, select: { id: true, nombre: true } }),
      this.prisma.tutor.findFirst({ where: { id: conv.tutorId, tenantId }, select: { id: true, nombre: true } }),
    ]);
    return {
      reporte: {
        id: reporte.id,
        conversacionId: conv.id,
        origen: reporte.origen,
        lado: reporte.lado,
        descripcion: reporte.descripcion,
        creadoEn: reporte.creadoEn,
        estado: reporte.estado,
      },
      conversacion: {
        id: conv.id,
        docente: { id: conv.docenteId, nombre: docente?.nombre ?? 'Maestro' },
        familia: { id: conv.tutorId, nombre: tutor?.nombre ?? 'Familia' },
      },
      mensajes: mensajes.map((m) => ({
        id: m.id,
        lado: m.lado,
        cuerpo: m.cuerpo,
        creadoEn: m.creadoEn,
        leidoEn: m.leidoEn,
        ocultoPorDocente: !!m.ocultoDocenteEn,
        ocultoPorFamilia: !!m.ocultoTutorEn,
      })),
      truncado,
      revision: { id: revision.id, creadoEn: revision.creadoEn },
    };
  }

  /** Cierra un reporte: ya se atendió y la conversación deja de abrirse. Cerrar dos veces no cambia nada. */
  async cerrar(tenantId: string, quien: UsuarioActual, reporteId: string, dto: { descripcion?: string }) {
    const { reporte } = await this.reporteQueMePuedoAbrir(tenantId, quien, reporteId);
    if (reporte.estado === 'ATENDIDO') return { id: reporte.id, estado: 'ATENDIDO' as const };
    const resolucion = (dto.descripcion ?? '').trim().slice(0, LIMITES_REPORTE.descripcion) || null;
    await this.prisma.reporteConversacion.updateMany({
      where: { id: reporte.id, tenantId, estado: 'ABIERTO' },
      data: { estado: 'ATENDIDO', atendidoEn: new Date(), atendidoPorId: quien.id, resolucion },
    });
    return { id: reporte.id, estado: 'ATENDIDO' as const };
  }
}
