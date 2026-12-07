import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Prisma } from '@prisma/client';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { AvisosAcademicosService } from './avisos/avisos-academicos.service';
import { DocentesService } from './docentes.service';
import {
  consecuenciaDeMover,
  estadoDeUnidad,
  insertarEn,
  planDePlantilla,
  validarUnidadesDePlantilla,
  type UnidadDePlantilla,
} from './dominio/unidades';
import { zonaEscolar } from './dominio/zona-escolar';

/**
 * Tanda 2 (07-12-2026) — constructor de curso por unidades, publicación por unidad y plantilla de la
 * coordinación. Las reglas puras viven en `dominio/unidades.ts`.
 *
 * Permisos: escribir sobre un curso exige darlo hoy o ser dirección (`DocentesService.puedeConCurso`, el
 * mismo candado que tareas y materiales). Las plantillas las escribe dirección; las lee quien arma un curso.
 */

const ROLES_DIRECCION = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

export type TipoElemento = 'TAREA' | 'MATERIAL';

export interface ElementoDeUnidad {
  tipo: TipoElemento;
  id: string;
  titulo: string;
  /** TAREA, CUESTIONARIO, EXAMEN o MATERIAL: lo que pinta el ícono. */
  clase: 'TAREA' | 'CUESTIONARIO' | 'MATERIAL';
  venceEn: string | null;
  abreEn: string | null;
  orden: number;
  preguntas: number | null;
  /** Material: archivo («PDF») o liga. */
  formato: string | null;
  nivelIA: string | null;
}

const MATERIAL_CAMPOS = {
  id: true,
  titulo: true,
  url: true,
  tipoArchivo: true,
  nombreArchivo: true,
  orden: true,
  unidadId: true,
  tareaId: true,
  creadoEn: true,
} as const;

function formatoDeMaterial(m: { url: string; tipoArchivo: string | null; nombreArchivo: string | null }): string {
  if (!m.tipoArchivo && m.url) return 'Liga';
  const t = (m.tipoArchivo ?? '').toLowerCase();
  if (t.includes('pdf')) return 'PDF';
  if (t.startsWith('image/')) return 'Imagen';
  if (t.includes('word') || t.includes('document')) return 'Word';
  if (t.includes('sheet') || t.includes('excel')) return 'Excel';
  if (t.includes('presentation') || t.includes('powerpoint')) return 'Presentación';
  const ext = m.nombreArchivo?.split('.').pop();
  return ext ? ext.toUpperCase() : 'Archivo';
}

@Injectable()
export class UnidadesService {
  private readonly logger = new Logger(UnidadesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
    @Optional() private readonly avisos?: AvisosAcademicosService,
  ) {}

  /* ── Permisos ───────────────────────────────────────────────────────────── */

  private async exigirCurso(tenantId: string, cursoId: string, quien: UsuarioActual) {
    const curso = await this.prisma.curso.findFirst({ where: { id: cursoId, tenantId }, select: { id: true } });
    if (!curso) throw new NotFoundException('Curso no encontrado');
    if (!(await this.docentes.puedeConCurso(tenantId, cursoId, quien))) {
      throw new ForbiddenException({
        error: 'CURSO_FUERA_DE_VIGENCIA',
        message: 'Solo puedes armar los cursos que das actualmente.',
      });
    }
  }

  private async unidadDelPlantel(tenantId: string, unidadId: string) {
    const u = await this.prisma.unidadCurso.findFirst({ where: { id: unidadId, tenantId } });
    if (!u) throw new NotFoundException('Unidad no encontrada');
    return u;
  }

  private async exigirUnidad(tenantId: string, unidadId: string, quien: UsuarioActual) {
    const u = await this.unidadDelPlantel(tenantId, unidadId);
    await this.exigirCurso(tenantId, u.cursoId, quien);
    return u;
  }

  private exigirDireccion(quien: UsuarioActual) {
    if (!ROLES_DIRECCION.has(quien.rol)) {
      throw new ForbiddenException('Las plantillas de curso las define la coordinación o la dirección.');
    }
  }

  /* ── Lectura: el constructor ────────────────────────────────────────────── */

  /** Todo lo que pinta el constructor: unidades en orden con sus elementos, y lo que no tiene unidad. */
  async armado(tenantId: string, cursoId: string, quien: UsuarioActual, ahora = new Date()) {
    await this.exigirCurso(tenantId, cursoId, quien);
    const curso = await this.prisma.curso.findFirst({
      where: { id: cursoId, tenantId },
      select: {
        id: true,
        nombre: true,
        grupoId: true,
        grupo: { select: { id: true, nombre: true } },
        materia: { select: { id: true, nombre: true } },
        plantilla: { select: { id: true, nombre: true } },
        unidades: { orderBy: [{ orden: 'asc' }, { creadoEn: 'asc' }] },
        tareas: {
          select: {
            id: true,
            titulo: true,
            venceEn: true,
            abreEn: true,
            orden: true,
            unidadId: true,
            nivelIA: true,
            cuestionario: { select: { _count: { select: { preguntas: true } } } },
          },
        },
        materiales: { select: MATERIAL_CAMPOS },
      },
    });
    if (!curso) throw new NotFoundException('Curso no encontrado');
    const alumnos = await this.prisma.alumno.count({ where: { tenantId, grupoId: curso.grupoId, activo: true } });

    const elementos: (ElementoDeUnidad & { unidadId: string | null; creado: number })[] = [
      ...curso.tareas.map((t) => ({
        tipo: 'TAREA' as const,
        id: t.id,
        titulo: t.titulo,
        clase: t.cuestionario ? ('CUESTIONARIO' as const) : ('TAREA' as const),
        venceEn: t.venceEn?.toISOString() ?? null,
        abreEn: t.abreEn?.toISOString() ?? null,
        orden: t.orden,
        preguntas: t.cuestionario?._count.preguntas ?? null,
        formato: null,
        nivelIA: t.nivelIA,
        unidadId: t.unidadId,
        creado: t.venceEn?.getTime() ?? Number.MAX_SAFE_INTEGER,
      })),
      // Material ligado a una tarea viaja con ella (se ve dentro de la tarea), no como elemento suelto.
      ...curso.materiales
        .filter((m) => !m.tareaId)
        .map((m) => ({
          tipo: 'MATERIAL' as const,
          id: m.id,
          titulo: m.titulo,
          clase: 'MATERIAL' as const,
          venceEn: null,
          abreEn: null,
          orden: m.orden,
          preguntas: null,
          formato: formatoDeMaterial(m),
          nivelIA: null,
          unidadId: m.unidadId,
          creado: m.creadoEn.getTime(),
        })),
    ];
    const ordenar = (a: { orden: number; creado: number; titulo: string }, b: typeof a) =>
      a.orden - b.orden || a.creado - b.creado || a.titulo.localeCompare(b.titulo, 'es');
    const limpiar = ({ unidadId: _u, creado: _c, ...e }: (typeof elementos)[number]): ElementoDeUnidad => e;

    return {
      curso: {
        id: curso.id,
        nombre: curso.nombre,
        grupo: curso.grupo,
        materia: curso.materia,
        plantilla: curso.plantilla,
      },
      alumnos,
      zona: zonaEscolar(),
      unidades: curso.unidades.map((u) => ({
        id: u.id,
        titulo: u.titulo,
        orden: u.orden,
        iniciaEn: u.iniciaEn?.toISOString() ?? null,
        terminaEn: u.terminaEn?.toISOString() ?? null,
        pesoPct: u.pesoPct,
        publicaEn: u.publicaEn?.toISOString() ?? null,
        estado: estadoDeUnidad(u, ahora),
        elementos: elementos.filter((e) => e.unidadId === u.id).sort(ordenar).map(limpiar),
      })),
      sinUnidad: elementos.filter((e) => !e.unidadId || !curso.unidades.some((u) => u.id === e.unidadId)).sort(ordenar).map(limpiar),
    };
  }

  /* ── Unidades ───────────────────────────────────────────────────────────── */

  private fecha(v: unknown, campo: string): Date | null | undefined {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    const d = new Date(String(v));
    if (Number.isNaN(d.getTime())) throw new BadRequestException(`La fecha de ${campo} no es válida.`);
    return d;
  }

  private validarRango(inicia: Date | null | undefined, termina: Date | null | undefined) {
    if (inicia && termina && inicia.getTime() > termina.getTime()) {
      throw new BadRequestException('La unidad tiene que empezar antes de terminar.');
    }
  }

  async crearUnidad(
    tenantId: string,
    cursoId: string,
    quien: UsuarioActual,
    dto: { titulo?: string; iniciaEn?: string | null; terminaEn?: string | null; pesoPct?: number | null },
  ) {
    await this.exigirCurso(tenantId, cursoId, quien);
    const titulo = String(dto.titulo ?? '').trim().slice(0, 120);
    if (!titulo) throw new BadRequestException('Ponle nombre a la unidad.');
    const iniciaEn = this.fecha(dto.iniciaEn, 'inicio') ?? null;
    const terminaEn = this.fecha(dto.terminaEn, 'fin') ?? null;
    this.validarRango(iniciaEn, terminaEn);
    const ultima = await this.prisma.unidadCurso.aggregate({ where: { cursoId }, _max: { orden: true } });
    return this.prisma.unidadCurso.create({
      data: {
        tenantId,
        cursoId,
        titulo,
        iniciaEn,
        terminaEn,
        pesoPct: this.peso(dto.pesoPct) ?? null,
        orden: (ultima._max.orden ?? -1) + 1,
      },
    });
  }

  private peso(v: unknown): number | null | undefined {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new BadRequestException('El porcentaje va de 0 a 100.');
    return Math.round(n * 10) / 10;
  }

  async editarUnidad(
    tenantId: string,
    unidadId: string,
    quien: UsuarioActual,
    dto: { titulo?: string; iniciaEn?: string | null; terminaEn?: string | null; pesoPct?: number | null },
  ) {
    const u = await this.exigirUnidad(tenantId, unidadId, quien);
    const data: Prisma.UnidadCursoUpdateInput = {};
    if (dto.titulo !== undefined) {
      const t = String(dto.titulo).trim().slice(0, 120);
      if (!t) throw new BadRequestException('Ponle nombre a la unidad.');
      data.titulo = t;
    }
    const iniciaEn = this.fecha(dto.iniciaEn, 'inicio');
    const terminaEn = this.fecha(dto.terminaEn, 'fin');
    if (iniciaEn !== undefined) data.iniciaEn = iniciaEn;
    if (terminaEn !== undefined) data.terminaEn = terminaEn;
    this.validarRango(iniciaEn !== undefined ? iniciaEn : u.iniciaEn, terminaEn !== undefined ? terminaEn : u.terminaEn);
    const p = this.peso(dto.pesoPct);
    if (p !== undefined) data.pesoPct = p;
    return this.prisma.unidadCurso.update({ where: { id: unidadId }, data });
  }

  /** Borrar una unidad no borra lo que tenía: sus tareas y materiales pasan a «Sin unidad». */
  async borrarUnidad(tenantId: string, unidadId: string, quien: UsuarioActual) {
    const u = await this.exigirUnidad(tenantId, unidadId, quien);
    const [tareas, materiales] = await this.prisma.$transaction([
      this.prisma.tarea.updateMany({ where: { unidadId }, data: { unidadId: null } }),
      this.prisma.materialCurso.updateMany({ where: { unidadId }, data: { unidadId: null } }),
      this.prisma.unidadCurso.delete({ where: { id: unidadId } }),
    ]);
    return { borrada: u.id, movidos: tareas.count + materiales.count };
  }

  async ordenarUnidades(tenantId: string, cursoId: string, quien: UsuarioActual, ids: unknown) {
    await this.exigirCurso(tenantId, cursoId, quien);
    if (!Array.isArray(ids)) throw new BadRequestException('Manda la lista de unidades en orden.');
    const actuales = await this.prisma.unidadCurso.findMany({ where: { cursoId }, select: { id: true } });
    const conjunto = new Set(actuales.map((u) => u.id));
    const pedidas = ids.map(String);
    if (pedidas.length !== conjunto.size || pedidas.some((id) => !conjunto.has(id)) || new Set(pedidas).size !== pedidas.length) {
      throw new BadRequestException('La lista no coincide con las unidades del curso. Recarga la página.');
    }
    await this.prisma.$transaction(
      pedidas.map((id, orden) => this.prisma.unidadCurso.update({ where: { id }, data: { orden } })),
    );
    return { ok: true };
  }

  /* ── Mover un elemento (arrastrar y soltar, menú «Mover a…» o teclado) ──── */

  /**
   * Lleva una tarea o un material a una unidad (o a «Sin unidad») en una posición. Si es tarea y su fecha
   * cae fuera de la unidad destino, se ajusta al último día de la unidad, salvo `ajustarFecha: false`.
   * Devuelve lo que pasó para que la web lo diga.
   */
  async mover(
    tenantId: string,
    cursoId: string,
    quien: UsuarioActual,
    dto: { tipo?: string; id?: string; unidadId?: string | null; indice?: number; ajustarFecha?: boolean },
    ahora = new Date(),
  ) {
    await this.exigirCurso(tenantId, cursoId, quien);
    const tipo = dto.tipo === 'MATERIAL' ? 'MATERIAL' : dto.tipo === 'TAREA' ? 'TAREA' : null;
    if (!tipo || !dto.id) throw new BadRequestException('Falta qué mover.');
    const unidadDestinoId = dto.unidadId ? String(dto.unidadId) : null;
    const destino = unidadDestinoId
      ? await this.prisma.unidadCurso.findFirst({ where: { id: unidadDestinoId, cursoId, tenantId } })
      : null;
    if (unidadDestinoId && !destino) throw new BadRequestException('Esa unidad no es de este curso.');

    let nuevaFecha: Date | null = null;
    let visibilidad: 'IGUAL' | 'SE_OCULTA' | 'SE_MUESTRA' = 'IGUAL';
    let tituloElemento = '';

    if (tipo === 'TAREA') {
      const tarea = await this.prisma.tarea.findFirst({
        where: { id: dto.id, cursoId },
        select: { id: true, titulo: true, venceEn: true, abreEn: true, cierraEn: true, unidadId: true, unidad: { select: { publicaEn: true } } },
      });
      if (!tarea) throw new NotFoundException('Tarea no encontrada en este curso');
      tituloElemento = tarea.titulo;
      const c = consecuenciaDeMover(tarea, tarea.unidad, destino, ahora, zonaEscolar());
      visibilidad = c.visibilidad;
      if (c.nuevaFecha && dto.ajustarFecha !== false) {
        const abre = tarea.abreEn?.getTime();
        if (!(abre && abre >= c.nuevaFecha.getTime())) nuevaFecha = c.nuevaFecha;
      }
    } else {
      const m = await this.prisma.materialCurso.findFirst({
        where: { id: dto.id, cursoId },
        select: { id: true, titulo: true, unidadId: true, unidad: { select: { publicaEn: true } } },
      });
      if (!m) throw new NotFoundException('Material no encontrado en este curso');
      tituloElemento = m.titulo;
      visibilidad = consecuenciaDeMover({ venceEn: null, unidadId: m.unidadId }, m.unidad, destino, ahora, zonaEscolar()).visibilidad;
    }

    // Orden mezclado (tareas y materiales comparten la lista de la unidad).
    const [tareas, materiales] = await Promise.all([
      this.prisma.tarea.findMany({ where: { cursoId, unidadId: unidadDestinoId }, select: { id: true, orden: true, titulo: true } }),
      this.prisma.materialCurso.findMany({
        where: { cursoId, unidadId: unidadDestinoId, tareaId: null },
        select: { id: true, orden: true, titulo: true },
      }),
    ]);
    const lista = [
      ...tareas.map((t) => ({ clave: `TAREA:${t.id}`, orden: t.orden, titulo: t.titulo })),
      ...materiales.map((m) => ({ clave: `MATERIAL:${m.id}`, orden: m.orden, titulo: m.titulo })),
    ]
      .sort((a, b) => a.orden - b.orden || a.titulo.localeCompare(b.titulo, 'es'))
      .map((x) => x.clave);
    const nueva = insertarEn(lista, `${tipo}:${dto.id}`, Number(dto.indice ?? lista.length));

    await this.prisma.$transaction(
      nueva.map((clave, orden) => {
        const [t, id] = clave.split(':') as [TipoElemento, string];
        const esMovido = clave === `${tipo}:${dto.id}`;
        if (t === 'TAREA') {
          return this.prisma.tarea.update({
            where: { id },
            data: { orden, ...(esMovido ? { unidadId: unidadDestinoId, ...(nuevaFecha ? { venceEn: nuevaFecha } : {}) } : {}) },
          });
        }
        return this.prisma.materialCurso.update({
          where: { id },
          data: { orden, ...(esMovido ? { unidadId: unidadDestinoId } : {}) },
        });
      }),
    );

    // Sale de una unidad sin publicar a una publicada (o a «Sin unidad»): la familia la ve desde ya, se avisa.
    let avisados = 0;
    if (tipo === 'TAREA' && visibilidad === 'SE_MUESTRA' && this.avisos) {
      const r = await this.avisos.tareaNueva(dto.id);
      avisados = (r as { encolados?: number })?.encolados ?? 0;
    }
    return {
      ok: true,
      titulo: tituloElemento,
      unidadId: unidadDestinoId,
      nuevaFecha: nuevaFecha?.toISOString() ?? null,
      visibilidad,
      avisados,
    };
  }

  /* ── Publicar ───────────────────────────────────────────────────────────── */

  /**
   * Publica la unidad ahora o la programa para `cuando`. Al publicarse se avisa de sus tareas una sola vez
   * (`avisadaEn`). Las programadas las avisa `avisarProgramadas` cuando llega su hora.
   */
  async publicar(tenantId: string, unidadId: string, quien: UsuarioActual, cuando?: string | null, ahora = new Date()) {
    const u = await this.exigirUnidad(tenantId, unidadId, quien);
    const fecha = cuando ? new Date(cuando) : ahora;
    if (Number.isNaN(fecha.getTime())) throw new BadRequestException('La fecha de publicación no es válida.');
    const publicaEn = fecha.getTime() < ahora.getTime() ? ahora : fecha;
    const actualizada = await this.prisma.unidadCurso.update({ where: { id: u.id }, data: { publicaEn } });
    const avisos = publicaEn.getTime() <= ahora.getTime() ? await this.avisarUnidad(u.id, ahora) : 0;
    const alumnos = await this.alumnosDelCurso(tenantId, u.cursoId);
    return { unidad: { ...actualizada, estado: estadoDeUnidad(actualizada, ahora) }, alumnos, avisos };
  }

  /** Regresa la unidad a borrador. Lo que la familia ya vio deja de verse; no se borra nada. */
  async despublicar(tenantId: string, unidadId: string, quien: UsuarioActual) {
    const u = await this.exigirUnidad(tenantId, unidadId, quien);
    const r = await this.prisma.unidadCurso.update({ where: { id: u.id }, data: { publicaEn: null, avisadaEn: null } });
    return { unidad: { ...r, estado: 'BORRADOR' as const } };
  }

  private alumnosDelCurso(tenantId: string, cursoId: string) {
    return this.prisma.alumno.count({ where: { tenantId, activo: true, grupo: { cursos: { some: { id: cursoId } } } } });
  }

  /** Avisa de las tareas de una unidad recién publicada. Una vez por unidad. */
  private async avisarUnidad(unidadId: string, ahora: Date): Promise<number> {
    // Se marca primero (condicional) para que dos procesos no avisen dos veces.
    const marcada = await this.prisma.unidadCurso.updateMany({
      where: { id: unidadId, avisadaEn: null },
      data: { avisadaEn: ahora },
    });
    if (marcada.count === 0 || !this.avisos) return 0;
    const tareas = await this.prisma.tarea.findMany({ where: { unidadId }, select: { id: true } });
    let encolados = 0;
    for (const t of tareas) {
      const r = await this.avisos.tareaNueva(t.id, ahora);
      encolados += (r as { encolados?: number })?.encolados ?? 0;
    }
    return encolados;
  }

  /** Cada 10 minutos: las unidades programadas cuya hora ya llegó mandan sus avisos. */
  @Cron('*/10 * * * *')
  async avisarProgramadas(ahora = new Date()) {
    try {
      const listas = await this.prisma.unidadCurso.findMany({
        where: { avisadaEn: null, publicaEn: { lte: ahora } },
        select: { id: true },
        take: 200,
      });
      for (const u of listas) await this.avisarUnidad(u.id, ahora);
      return listas.length;
    } catch (err) {
      this.logger.warn(`No se pudieron avisar las unidades programadas: ${String(err)}`);
      return 0;
    }
  }

  /* ── Mover la fecha desde el calendario ─────────────────────────────────── */

  /** Antes de soltar en otro día: a quién afecta. */
  async previaDeFecha(tenantId: string, tareaId: string, quien: UsuarioActual) {
    const tarea = await this.prisma.tarea.findFirst({
      where: { id: tareaId, curso: { tenantId } },
      select: { id: true, titulo: true, venceEn: true, cursoId: true, curso: { select: { grupoId: true } } },
    });
    if (!tarea) throw new NotFoundException('Tarea no encontrada');
    await this.exigirCurso(tenantId, tarea.cursoId, quien);
    const [alumnos, entregaron, prorrogas] = await Promise.all([
      this.prisma.alumno.count({ where: { tenantId, grupoId: tarea.curso.grupoId, activo: true } }),
      this.prisma.entrega.count({ where: { tareaId, creadaPorExencion: false } }),
      this.prisma.excepcionTarea.count({ where: { tareaId, venceEn: { not: null } } }),
    ]);
    return { tareaId, titulo: tarea.titulo, venceEn: tarea.venceEn?.toISOString() ?? null, alumnos, entregaron, prorrogas };
  }

  /**
   * Soltar la tarea en otro día del calendario: cambia la fecha de entrega conservando la hora, y avisa a alumnos
   * y familias si se pide. No toca las prórrogas individuales (siguen valiendo). Si la tarea cierra antes del día
   * nuevo, se rechaza: el cierre se cambia en «Reglas» a propósito, no por arrastrar.
   */
  async cambiarFecha(
    tenantId: string,
    tareaId: string,
    quien: UsuarioActual,
    dto: { venceEn?: string; avisar?: boolean },
    ahora = new Date(),
  ) {
    const tarea = await this.prisma.tarea.findFirst({
      where: { id: tareaId, curso: { tenantId } },
      select: { id: true, titulo: true, venceEn: true, abreEn: true, cierraEn: true, cursoId: true },
    });
    if (!tarea) throw new NotFoundException('Tarea no encontrada');
    await this.exigirCurso(tenantId, tarea.cursoId, quien);
    const nueva = this.fecha(dto.venceEn, 'entrega');
    if (!nueva) throw new BadRequestException('Indica la nueva fecha de entrega.');
    if (tarea.abreEn && nueva.getTime() < tarea.abreEn.getTime()) {
      throw new BadRequestException('La nueva fecha queda antes de que la tarea abra.');
    }
    if (tarea.cierraEn && nueva.getTime() > tarea.cierraEn.getTime()) {
      throw new BadRequestException('La tarea cierra antes de ese día. Cambia el cierre en «Reglas» si quieres moverla más.');
    }
    const r = await this.prisma.tarea.update({ where: { id: tarea.id }, data: { venceEn: nueva }, select: { venceEn: true } });
    let avisados = 0;
    if (dto.avisar !== false && this.avisos) {
      const a = await this.avisos.fechaCambiada(tarea.id, ahora);
      avisados = (a as { encolados?: number })?.encolados ?? 0;
    }
    return { tareaId: tarea.id, titulo: tarea.titulo, antes: tarea.venceEn?.toISOString() ?? null, venceEn: r.venceEn?.toISOString() ?? null, avisados };
  }

  /* ── Plantillas de la coordinación ──────────────────────────────────────── */

  plantillas(tenantId: string, materiaId?: string) {
    return this.prisma.plantillaCurso.findMany({
      where: { tenantId, ...(materiaId ? { OR: [{ materiaId }, { materiaId: null }] } : {}) },
      include: { materia: { select: { id: true, nombre: true } }, _count: { select: { cursos: true } } },
      orderBy: { nombre: 'asc' },
    });
  }

  async crearPlantilla(
    tenantId: string,
    quien: UsuarioActual,
    dto: { nombre?: string; materiaId?: string | null; unidades?: unknown },
  ) {
    this.exigirDireccion(quien);
    const nombre = String(dto.nombre ?? '').trim().slice(0, 120);
    if (!nombre) throw new BadRequestException('Ponle nombre a la plantilla.');
    const v = validarUnidadesDePlantilla(dto.unidades);
    if (!v.ok) throw new BadRequestException(v.error);
    if (dto.materiaId) {
      const m = await this.prisma.materia.findFirst({ where: { id: dto.materiaId, tenantId }, select: { id: true } });
      if (!m) throw new BadRequestException('Esa materia no es de esta escuela.');
    }
    try {
      return await this.prisma.plantillaCurso.create({
        data: {
          tenantId,
          nombre,
          materiaId: dto.materiaId || null,
          unidades: v.unidades as unknown as Prisma.InputJsonValue,
          creadoPorId: quien.id,
        },
      });
    } catch (e) {
      if ((e as { code?: string })?.code === 'P2002') throw new BadRequestException('Ya hay una plantilla con ese nombre.');
      throw e;
    }
  }

  async editarPlantilla(
    tenantId: string,
    plantillaId: string,
    quien: UsuarioActual,
    dto: { nombre?: string; unidades?: unknown },
  ) {
    this.exigirDireccion(quien);
    const p = await this.prisma.plantillaCurso.findFirst({ where: { id: plantillaId, tenantId } });
    if (!p) throw new NotFoundException('Plantilla no encontrada');
    const data: Prisma.PlantillaCursoUpdateInput = {};
    if (dto.nombre !== undefined) {
      const n = String(dto.nombre).trim().slice(0, 120);
      if (!n) throw new BadRequestException('Ponle nombre a la plantilla.');
      data.nombre = n;
    }
    if (dto.unidades !== undefined) {
      const v = validarUnidadesDePlantilla(dto.unidades);
      if (!v.ok) throw new BadRequestException(v.error);
      data.unidades = v.unidades as unknown as Prisma.InputJsonValue;
    }
    return this.prisma.plantillaCurso.update({ where: { id: p.id }, data });
  }

  async borrarPlantilla(tenantId: string, plantillaId: string, quien: UsuarioActual) {
    this.exigirDireccion(quien);
    const p = await this.prisma.plantillaCurso.findFirst({ where: { id: plantillaId, tenantId }, select: { id: true } });
    if (!p) throw new NotFoundException('Plantilla no encontrada');
    // Los cursos que la usaban se quedan con sus unidades; solo pierden la referencia.
    await this.prisma.plantillaCurso.delete({ where: { id: p.id } });
    return { borrada: p.id };
  }

  /** Aplica una plantilla al curso: renombra y da % por posición, crea las que faltan, no borra nada. */
  async aplicarPlantilla(tenantId: string, cursoId: string, quien: UsuarioActual, plantillaId: string) {
    await this.exigirCurso(tenantId, cursoId, quien);
    const p = await this.prisma.plantillaCurso.findFirst({ where: { id: plantillaId, tenantId } });
    if (!p) throw new NotFoundException('Plantilla no encontrada');
    const v = validarUnidadesDePlantilla(p.unidades);
    if (!v.ok) throw new BadRequestException(`La plantilla está mal formada: ${v.error}`);
    const existentes = await this.prisma.unidadCurso.findMany({
      where: { cursoId },
      orderBy: [{ orden: 'asc' }, { creadoEn: 'asc' }],
      select: { id: true, titulo: true, pesoPct: true },
    });
    const plan = planDePlantilla(existentes, v.unidades);
    await this.prisma.$transaction([
      ...plan.actualizar.map((a) =>
        this.prisma.unidadCurso.update({ where: { id: a.id }, data: { titulo: a.titulo, pesoPct: a.pesoPct, orden: a.orden } }),
      ),
      ...plan.crear.map((c) =>
        this.prisma.unidadCurso.create({ data: { tenantId, cursoId, titulo: c.titulo, pesoPct: c.pesoPct, orden: c.orden } }),
      ),
      this.prisma.curso.update({ where: { id: cursoId }, data: { plantillaId: p.id } }),
    ]);
    return { creadas: plan.crear.length, actualizadas: plan.actualizar.length };
  }

  /** Dirección guarda el orden de unidades de un curso como plantilla para los demás grupos. */
  async guardarComoPlantilla(tenantId: string, cursoId: string, quien: UsuarioActual, nombre?: string) {
    this.exigirDireccion(quien);
    await this.exigirCurso(tenantId, cursoId, quien);
    const curso = await this.prisma.curso.findFirst({
      where: { id: cursoId, tenantId },
      select: { materiaId: true, unidades: { orderBy: { orden: 'asc' }, select: { titulo: true, pesoPct: true } } },
    });
    if (!curso || curso.unidades.length === 0) throw new BadRequestException('El curso no tiene unidades que guardar.');
    const unidades: UnidadDePlantilla[] = curso.unidades.map((u) => ({ titulo: u.titulo, pesoPct: u.pesoPct, semanas: null }));
    return this.crearPlantilla(tenantId, quien, { nombre, materiaId: curso.materiaId, unidades });
  }
}
