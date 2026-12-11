import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { UsuarioActual } from '../../auth/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizarBloque } from '../dominio/horario';
import { recalcularPoliza } from './poliza';
import { asegurarCicloDeCalendario, dondeCicloVigente } from '../ciclo-vigente';

type Tx = Prisma.TransactionClient;

export interface PeriodoDto {
  cicloId?: string;
  nombre?: string;
  clave?: string;
  inicia?: string;
  termina?: string;
  inscripcionAbre?: string;
  inscripcionCierra?: string;
  altasBajasCierra?: string;
  creditosMax?: number;
}

export interface SeccionDto {
  materiaId?: string;
  nrc?: string | null;
  docenteUsuarioId?: string | null;
  cupoMin?: number | null;
  cupoMax?: number | null;
  creditos?: number | null;
  horario?: Array<{ dia: number; inicio: string; fin: string; aula?: string }>;
}

const SELECT_SECCION = {
  id: true,
  nombre: true,
  nrc: true,
  estado: true,
  creditos: true,
  cupoMin: true,
  cupoMax: true,
  periodoId: true,
  materiaId: true,
  materia: { select: { id: true, nombre: true, clave: true } },
  docente: { select: { id: true, nombre: true } },
  horario: { select: { dia: true, inicio: true, fin: true, aula: true }, orderBy: [{ dia: 'asc' }, { inicio: 'asc' }] },
  _count: { select: { inscripciones: { where: { estado: 'INSCRITO' } } } },
} satisfies Prisma.CursoSelect;

type FilaSeccion = Prisma.CursoGetPayload<{ select: typeof SELECT_SECCION }>;

export function aSeccion(c: FilaSeccion) {
  const { _count, ...resto } = c;
  return { ...resto, inscritos: _count.inscripciones };
}

const fecha = (v: unknown, campo: string): Date => {
  const d = new Date(String(v ?? ''));
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`Falta la fecha de ${campo}.`);
  return d;
};
const enteroOpcional = (v: unknown, campo: string, min: number, max: number): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new BadRequestException(`${campo} va de ${min} a ${max}.`);
  return n;
};

/**
 * Bloque 5: periodos lectivos y la oferta de secciones de cada uno. Una sección nace PROPUESTA, la parte académica
 * la APRUEBA y control escolar la PUBLICA (solo las publicadas se inscriben). Copiar del periodo anterior trae las
 * secciones como propuestas; cerrar las de bajo mínimo las CANCELA, da de baja a sus inscritos y rehace su póliza.
 */
@Injectable()
export class OfertaService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Periodos ────────────────────────────────────────────────────────────

  async periodos(tenantId: string) {
    const filas = await this.prisma.periodoLectivo.findMany({
      where: { tenantId },
      orderBy: { inicia: 'desc' },
      include: { ciclo: { select: { id: true, nombre: true } }, _count: { select: { secciones: true, citas: true } } },
    });
    const conteos = await this.prisma.curso.groupBy({
      by: ['periodoId', 'estado'],
      where: { tenantId, periodoId: { in: filas.map((f) => f.id) } },
      _count: { _all: true },
    });
    return filas.map(({ _count, ...p }) => ({
      ...p,
      secciones: _count.secciones,
      citas: _count.citas,
      porEstado: Object.fromEntries(conteos.filter((c) => c.periodoId === p.id).map((c) => [c.estado, c._count._all])),
    }));
  }

  private validarPeriodo(dto: PeriodoDto, actual?: Partial<Record<keyof PeriodoDto, unknown>>) {
    const v = { ...actual, ...Object.fromEntries(Object.entries(dto).filter(([, x]) => x !== undefined)) };
    const nombre = String(v.nombre ?? '').trim();
    const clave = String(v.clave ?? '').trim().toUpperCase();
    if (nombre.length < 3 || nombre.length > 60) throw new BadRequestException('El nombre va de 3 a 60 letras (ej. Primavera 2027).');
    if (!/^[A-Z0-9-]{3,12}$/.test(clave)) throw new BadRequestException('La clave va de 3 a 12 letras, números o guiones (ej. 2027-1).');
    const inicia = fecha(v.inicia, 'inicio de clases');
    const termina = fecha(v.termina, 'fin de clases');
    const inscripcionAbre = fecha(v.inscripcionAbre, 'apertura de inscripción');
    const inscripcionCierra = fecha(v.inscripcionCierra, 'cierre de inscripción');
    const altasBajasCierra = fecha(v.altasBajasCierra, 'cierre de altas y bajas');
    if (termina <= inicia) throw new BadRequestException('El periodo debe terminar después de empezar.');
    if (inscripcionCierra < inscripcionAbre) throw new BadRequestException('La inscripción debe cerrar después de abrir.');
    if (altasBajasCierra < inscripcionCierra) throw new BadRequestException('Las altas y bajas cierran el mismo día o después de la inscripción.');
    if (altasBajasCierra > termina) throw new BadRequestException('Las altas y bajas cierran antes de que termine el periodo.');
    const creditosMax = enteroOpcional(v.creditosMax, 'El tope de créditos', 1, 120) ?? 48;
    return { nombre, clave, inicia, termina, inscripcionAbre, inscripcionCierra, altasBajasCierra, creditosMax };
  }

  async crearPeriodo(tenantId: string, dto: PeriodoDto) {
    // Sin ciclo elegido, el vigente de universidad; si el colegio todavía no lo tiene, nace con las fechas del escolar.
    const ciclo = dto.cicloId
      ? await this.prisma.cicloEscolar.findFirst({ where: { tenantId, id: dto.cicloId }, select: { id: true } })
      : await this.prisma.$transaction((tx) => asegurarCicloDeCalendario(tx, tenantId, 'SUPERIOR'));
    if (!ciclo) throw new NotFoundException('No hay ciclo escolar: créalo en «Ciclos y grupos».');
    const v = this.validarPeriodo(dto);
    if (await this.prisma.periodoLectivo.findFirst({ where: { tenantId, clave: v.clave }, select: { id: true } })) {
      throw new ConflictException(`Ya hay un periodo con la clave ${v.clave}.`);
    }
    return this.prisma.periodoLectivo.create({ data: { tenantId, cicloId: ciclo.id, ...v } });
  }

  async editarPeriodo(tenantId: string, id: string, dto: PeriodoDto) {
    const actual = await this.exigirPeriodo(tenantId, id);
    const v = this.validarPeriodo(dto, actual as never);
    if (v.clave !== actual.clave) {
      const otra = await this.prisma.periodoLectivo.findFirst({ where: { tenantId, clave: v.clave, id: { not: id } } });
      if (otra) throw new ConflictException(`Ya hay un periodo con la clave ${v.clave}.`);
    }
    return this.prisma.periodoLectivo.update({ where: { id }, data: v });
  }

  async exigirPeriodo(tenantId: string, id: string) {
    const p = await this.prisma.periodoLectivo.findFirst({ where: { id, tenantId } });
    if (!p) throw new NotFoundException('Periodo no encontrado');
    return p;
  }

  // ── Secciones ───────────────────────────────────────────────────────────

  async secciones(tenantId: string, periodoId: string) {
    const periodo = await this.exigirPeriodo(tenantId, periodoId);
    const filas = await this.prisma.curso.findMany({
      where: { tenantId, periodoId },
      orderBy: [{ nombre: 'asc' }, { nrc: 'asc' }],
      select: SELECT_SECCION,
    });
    return { periodo, secciones: filas.map(aSeccion) };
  }

  private async exigirSeccion(tenantId: string, id: string) {
    const s = await this.prisma.curso.findFirst({
      where: { id, tenantId, periodoId: { not: null } },
      select: { ...SELECT_SECCION, periodoLectivo: { select: { id: true, clave: true } } },
    });
    if (!s) throw new NotFoundException('Sección no encontrada');
    return s;
  }

  private async validarSeccion(tenantId: string, periodoId: string, dto: SeccionDto, id?: string) {
    const materia = dto.materiaId
      ? await this.prisma.materia.findFirst({
          where: { id: dto.materiaId, tenantId },
          select: { id: true, nombre: true, enPlanes: { select: { creditos: true } } },
        })
      : null;
    if (dto.materiaId && !materia) throw new NotFoundException('Materia no encontrada');
    const nrc = dto.nrc === undefined ? undefined : dto.nrc === null || dto.nrc === '' ? null : String(dto.nrc).trim();
    if (nrc && !/^[0-9A-Z-]{3,10}$/i.test(nrc)) throw new BadRequestException('El NRC va de 3 a 10 números o letras.');
    if (nrc) {
      const otro = await this.prisma.curso.findFirst({
        where: { tenantId, periodoId, nrc, ...(id ? { id: { not: id } } : {}) },
        select: { id: true },
      });
      if (otro) throw new ConflictException(`El NRC ${nrc} ya lo tiene otra sección de este periodo.`);
    }
    if (dto.docenteUsuarioId) {
      const d = await this.prisma.usuario.findFirst({
        where: { id: dto.docenteUsuarioId, tenantId, activo: true },
        select: { id: true },
      });
      if (!d) throw new NotFoundException('Maestro no encontrado');
    }
    const cupoMin = dto.cupoMin === undefined ? undefined : enteroOpcional(dto.cupoMin, 'El cupo mínimo', 0, 500);
    const cupoMax = dto.cupoMax === undefined ? undefined : enteroOpcional(dto.cupoMax, 'El cupo máximo', 1, 500);
    if (cupoMin != null && cupoMax != null && cupoMin > cupoMax) {
      throw new BadRequestException('El cupo mínimo no puede pasar del máximo.');
    }
    const creditos =
      dto.creditos === undefined
        ? materia && !id
          ? (materia.enPlanes[0]?.creditos ?? null)
          : undefined
        : enteroOpcional(dto.creditos, 'Los créditos', 0, 30);
    const horario = dto.horario?.map((b) => {
      const r = normalizarBloque({ ...b, cursoId: 'x' });
      if (!r.ok) throw new BadRequestException(r.errores.join(' '));
      return { dia: r.datos.dia, inicio: r.datos.inicio, fin: r.datos.fin, aula: r.datos.aula };
    });
    return { materia, nrc, cupoMin, cupoMax, creditos, horario };
  }

  async crearSeccion(tenantId: string, periodoId: string, dto: SeccionDto) {
    await this.exigirPeriodo(tenantId, periodoId);
    if (!dto.materiaId) throw new BadRequestException('Elige la materia.');
    const v = await this.validarSeccion(tenantId, periodoId, dto);
    const curso = await this.prisma.$transaction(async (tx) => {
      const c = await tx.curso.create({
        data: {
          tenantId,
          periodoId,
          nombre: v.materia!.nombre,
          materiaId: v.materia!.id,
          nrc: v.nrc ?? null,
          cupoMin: v.cupoMin ?? null,
          cupoMax: v.cupoMax ?? null,
          creditos: v.creditos ?? null,
          estado: 'PROPUESTA',
          docenteUsuarioId: dto.docenteUsuarioId ?? null,
        },
        select: { id: true },
      });
      await this.ponerDocente(tx, tenantId, c.id, dto.docenteUsuarioId ?? null);
      if (v.horario?.length) {
        await tx.bloqueHorario.createMany({ data: v.horario.map((b) => ({ tenantId, cursoId: c.id, ...b })) });
      }
      return c;
    });
    return aSeccion(await this.exigirSeccion(tenantId, curso.id));
  }

  async editarSeccion(tenantId: string, id: string, dto: SeccionDto) {
    const actual = await this.exigirSeccion(tenantId, id);
    if (actual.estado === 'CANCELADA' || actual.estado === 'CERRADA') {
      throw new BadRequestException('Una sección cancelada o cerrada ya no se edita.');
    }
    const publicada = actual.estado === 'PUBLICADA';
    if (publicada && dto.materiaId && dto.materiaId !== actual.materiaId) {
      throw new BadRequestException('Una sección publicada no cambia de materia: cancélala y abre otra.');
    }
    if (publicada && dto.creditos !== undefined && dto.creditos !== actual.creditos && actual._count.inscripciones > 0) {
      throw new BadRequestException('Con alumnos inscritos los créditos ya no cambian: cambiarían su póliza.');
    }
    const v = await this.validarSeccion(tenantId, actual.periodoId!, dto, id);
    if (v.cupoMax != null && v.cupoMax < actual._count.inscripciones) {
      throw new BadRequestException(`Ya hay ${actual._count.inscripciones} inscritos: el cupo no puede bajar de ahí.`);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.curso.update({
        where: { id },
        data: {
          ...(v.materia ? { materiaId: v.materia.id, nombre: v.materia.nombre } : {}),
          ...(v.nrc !== undefined ? { nrc: v.nrc } : {}),
          ...(v.cupoMin !== undefined ? { cupoMin: v.cupoMin } : {}),
          ...(v.cupoMax !== undefined ? { cupoMax: v.cupoMax } : {}),
          ...(v.creditos !== undefined ? { creditos: v.creditos } : {}),
          ...(dto.docenteUsuarioId !== undefined ? { docenteUsuarioId: dto.docenteUsuarioId } : {}),
        },
      });
      if (dto.docenteUsuarioId !== undefined) await this.ponerDocente(tx, tenantId, id, dto.docenteUsuarioId);
      if (v.horario) {
        await tx.bloqueHorario.deleteMany({ where: { cursoId: id } });
        if (v.horario.length) {
          await tx.bloqueHorario.createMany({ data: v.horario.map((b) => ({ tenantId, cursoId: id, ...b })) });
        }
      }
    });
    return aSeccion(await this.exigirSeccion(tenantId, id));
  }

  /** El titular de la sección: uno solo vigente; el anterior queda con fecha de salida. */
  private async ponerDocente(tx: Tx, tenantId: string, cursoId: string, usuarioId: string | null) {
    await tx.docenteCurso.updateMany({
      where: { cursoId, papel: 'TITULAR', hasta: null, ...(usuarioId ? { usuarioId: { not: usuarioId } } : {}) },
      data: { hasta: new Date() },
    });
    if (!usuarioId) return;
    const ya = await tx.docenteCurso.findFirst({ where: { cursoId, usuarioId, hasta: null }, select: { id: true } });
    if (!ya) await tx.docenteCurso.create({ data: { tenantId, cursoId, usuarioId, papel: 'TITULAR' } });
  }

  async borrarSeccion(tenantId: string, id: string) {
    const s = await this.exigirSeccion(tenantId, id);
    if (s.estado !== 'PROPUESTA') throw new BadRequestException('Solo se borra una sección propuesta; las demás se cancelan.');
    const filas = await this.prisma.inscripcionSeccion.count({ where: { cursoId: id } });
    if (filas) throw new BadRequestException('La sección tiene historia de inscripción: cancélala.');
    await this.prisma.$transaction([
      this.prisma.docenteCurso.deleteMany({ where: { cursoId: id } }),
      this.prisma.curso.delete({ where: { id } }),
    ]);
    return { borrada: true };
  }

  // ── Estados ─────────────────────────────────────────────────────────────

  /**
   * Mueve secciones de un estado al siguiente: PROPUESTA → APROBADA (académico) o APROBADA → PUBLICADA (control
   * escolar). Sin `ids`, todas las del periodo que estén en el estado de origen. Publicar exige horario y cupo.
   */
  async avanzar(tenantId: string, periodoId: string, a: 'APROBADA' | 'PUBLICADA', ids?: string[]) {
    await this.exigirPeriodo(tenantId, periodoId);
    const desde = a === 'APROBADA' ? 'PROPUESTA' : 'APROBADA';
    const candidatas = await this.prisma.curso.findMany({
      where: { tenantId, periodoId, estado: desde, ...(ids?.length ? { id: { in: ids } } : {}) },
      select: { id: true, nombre: true, nrc: true, cupoMax: true, creditos: true, _count: { select: { horario: true } } },
    });
    const faltan =
      a === 'PUBLICADA'
        ? candidatas.filter((c) => !c._count.horario || c.cupoMax == null || c.creditos == null || !c.nrc)
        : [];
    if (faltan.length) {
      throw new BadRequestException(
        `Antes de publicar, ${faltan.length === 1 ? 'esta sección necesita' : 'estas secciones necesitan'} NRC, horario, cupo y créditos: ${faltan
          .slice(0, 5)
          .map((c) => c.nrc ?? c.nombre)
          .join(', ')}${faltan.length > 5 ? '…' : ''}.`,
      );
    }
    const r = await this.prisma.curso.updateMany({
      where: { id: { in: candidatas.map((c) => c.id) }, estado: desde },
      data: { estado: a },
    });
    return { movidas: r.count };
  }

  /** Copia las secciones de otro periodo como PROPUESTAS (materia, NRC, maestro, cupos, créditos y horario). */
  async copiar(tenantId: string, periodoId: string, desdeId: string, confirmar: boolean) {
    await this.exigirPeriodo(tenantId, periodoId);
    if (desdeId === periodoId) throw new BadRequestException('Elige otro periodo para copiar.');
    await this.exigirPeriodo(tenantId, desdeId);
    const origen = await this.prisma.curso.findMany({
      where: { tenantId, periodoId: desdeId, estado: { not: 'CANCELADA' } },
      select: {
        nombre: true,
        materiaId: true,
        nrc: true,
        cupoMin: true,
        cupoMax: true,
        creditos: true,
        docenteUsuarioId: true,
        horario: { select: { dia: true, inicio: true, fin: true, aula: true } },
      },
    });
    const yaEstan = await this.prisma.curso.findMany({
      where: { tenantId, periodoId },
      select: { nrc: true, materiaId: true, docenteUsuarioId: true },
    });
    const nrcs = new Set(yaEstan.map((c) => c.nrc).filter(Boolean));
    const nuevas = origen.filter((c) => !(c.nrc && nrcs.has(c.nrc)));
    if (!confirmar) return { confirmado: false, secciones: nuevas.length, repetidas: origen.length - nuevas.length };
    await this.prisma.$transaction(
      async (tx) => {
        for (const c of nuevas) {
          const { horario, ...datos } = c;
          const n = await tx.curso.create({ data: { tenantId, periodoId, ...datos, estado: 'PROPUESTA' }, select: { id: true } });
          await this.ponerDocente(tx, tenantId, n.id, c.docenteUsuarioId);
          if (horario.length) await tx.bloqueHorario.createMany({ data: horario.map((b) => ({ tenantId, cursoId: n.id, ...b })) });
        }
      },
      { timeout: 60_000 },
    );
    return { confirmado: true, secciones: nuevas.length, repetidas: origen.length - nuevas.length };
  }

  /**
   * Cierra las secciones publicadas que no llegaron a su cupo mínimo. Sin `confirmar`, la lista (y a cuántos
   * alumnos toca); con `confirmar`, las cancela, da de baja a sus inscritos y rehace la póliza de cada uno.
   */
  async cerrarBajoMinimo(tenantId: string, periodoId: string, confirmar: boolean, actor?: UsuarioActual, ahora = new Date()) {
    await this.exigirPeriodo(tenantId, periodoId);
    const publicadas = await this.prisma.curso.findMany({
      where: { tenantId, periodoId, estado: 'PUBLICADA', cupoMin: { gt: 0 } },
      select: SELECT_SECCION,
    });
    const bajo = publicadas.map(aSeccion).filter((s) => s.inscritos < (s.cupoMin ?? 0));
    const alumnos = bajo.reduce((n, s) => n + s.inscritos, 0);
    if (!confirmar) return { confirmado: false, secciones: bajo, alumnos };
    const afectados = await this.prisma.inscripcionSeccion.findMany({
      where: { cursoId: { in: bajo.map((s) => s.id) }, estado: 'INSCRITO' },
      select: { alumnoId: true },
      distinct: ['alumnoId'],
    });
    await this.prisma.$transaction(
      async (tx) => {
        await tx.curso.updateMany({ where: { id: { in: bajo.map((s) => s.id) } }, data: { estado: 'CANCELADA' } });
        await tx.inscripcionSeccion.updateMany({
          where: { cursoId: { in: bajo.map((s) => s.id) }, estado: 'INSCRITO' },
          data: { estado: 'BAJA', bajaEn: ahora },
        });
        for (const a of afectados) {
          await recalcularPoliza(tx, tenantId, a.alumnoId, periodoId, { ahora, actorId: actor?.id ?? null });
        }
      },
      { timeout: 120_000 },
    );
    return { confirmado: true, secciones: bajo, alumnos };
  }

  // ── Precio por crédito ──────────────────────────────────────────────────

  /** El precio por crédito del plan de cobro de universidad del ciclo vigente y el de cada carrera que lo cambia. */
  async precioCredito(tenantId: string) {
    const ciclo = await this.prisma.cicloEscolar.findFirst({
      where: dondeCicloVigente(tenantId, 'UNIVERSIDAD'),
      orderBy: { inicia: 'desc' },
      select: { id: true, nombre: true },
    });
    const plan = ciclo
      ? await this.prisma.planCobro.findFirst({
          where: { tenantId, cicloId: ciclo.id, nivel: 'UNIVERSIDAD' },
          select: { id: true, precioCreditoCentavos: true },
        })
      : null;
    const carreras = await this.prisma.programaAcademico.findMany({
      where: { tenantId, activo: true },
      select: { id: true, nombre: true, clave: true, precioCreditoCentavos: true },
      orderBy: { nombre: 'asc' },
    });
    return { ciclo, planCobroId: plan?.id ?? null, precioCreditoCentavos: plan?.precioCreditoCentavos ?? 0, carreras };
  }

  async guardarPrecioCredito(
    tenantId: string,
    dto: { precioCreditoCentavos?: number; carreras?: Array<{ id: string; precioCreditoCentavos: number | null }> },
  ) {
    const precio = enteroOpcional(dto.precioCreditoCentavos, 'El precio por crédito (centavos)', 0, 10_000_000);
    await this.prisma.$transaction(async (tx) => {
      const ciclo = await asegurarCicloDeCalendario(tx, tenantId, 'SUPERIOR');
      if (precio !== null) {
        const plan = await tx.planCobro.findFirst({ where: { tenantId, cicloId: ciclo.id, nivel: 'UNIVERSIDAD' }, select: { id: true } });
        if (plan) await tx.planCobro.update({ where: { id: plan.id }, data: { precioCreditoCentavos: precio } });
        else await tx.planCobro.create({ data: { tenantId, cicloId: ciclo.id, nivel: 'UNIVERSIDAD', precioCreditoCentavos: precio } });
      }
      for (const c of dto.carreras ?? []) {
        const p = enteroOpcional(c.precioCreditoCentavos, 'El precio por crédito de la carrera', 0, 10_000_000);
        const r = await tx.programaAcademico.updateMany({ where: { id: c.id, tenantId }, data: { precioCreditoCentavos: p } });
        if (!r.count) throw new NotFoundException('Carrera no encontrada');
      }
    });
    return this.precioCredito(tenantId);
  }
}
