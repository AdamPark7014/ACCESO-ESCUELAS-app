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
import { promedioDeAlumno, revisarPesos, valorQueCuenta, type NotaLibro } from './dominio/libro';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';
import { ventanaDelDia, zonaEscolar } from './dominio/zona-escolar';
import { visiblePorUnidad } from './dominio/unidades';
import { cursosDe, inscritosEn } from './inscripcion-seccion';
import { dondeCicloVigente } from './ciclo-vigente';

/**
 * Las tareas de un periodo, por día del calendario del colegio: un examen que
 * vence el último día a las 23:59 en Puebla es de ese periodo aunque en UTC
 * ya sea el día siguiente (auditoría 02-12-2026). Las tareas sin fecha entran
 * en todos los periodos y solo cuentan si tienen calificación.
 */
export function filtroDePeriodo(periodo: { inicia: Date; termina: Date } | null) {
  if (!periodo) return {};
  const zona = zonaEscolar();
  return {
    OR: [
      {
        venceEn: {
          gte: ventanaDelDia(periodo.inicia, zona).inicio,
          lt: ventanaDelDia(periodo.termina, zona).fin,
        },
      },
      { venceEn: null },
    ],
  };
}

/**
 * Libro de calificaciones ponderado (P1 del informe de brechas).
 *
 * La calificación del periodo se sigue capturando por la ruta de siempre
 * (`calificaciones.controller`), que es la que alimenta la boleta: el libro la
 * SUGIERE con las categorías y el docente la confirma o la ajusta. Así hay un
 * solo escritor de la boleta.
 */
/**
 * Bloque 5: al universitario sin grupo solo le cuentan las secciones del ciclo de hoy; las de periodos anteriores
 * son su historia (kárdex). Con grupo no hay recorte: sus clases son las del grupo.
 */
function seccionesDelCiclo(grupoId: string | null, cicloId: string): Prisma.CursoWhereInput {
  return grupoId ? {} : { periodoLectivo: { is: { cicloId } } };
}

@Injectable()
export class LibroService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
  ) {}

  private async exigirCurso(tenantId: string, cursoId: string, quien: UsuarioActual) {
    const curso = await this.prisma.curso.findFirst({
      where: { id: cursoId, tenantId },
      select: {
        id: true,
        grupoId: true,
        grupo: { select: { cicloId: true } },
        periodoLectivo: { select: { cicloId: true } },
      },
    });
    if (!curso) throw new NotFoundException('Curso no encontrado');
    if (!(await this.docentes.puedeConCurso(tenantId, cursoId, quien))) {
      throw new ForbiddenException('El libro lo ve quien da el curso o dirección.');
    }
    return curso;
  }

  // ── Categorías ───────────────────────────────────────────────────────────

  async categorias(tenantId: string, cursoId: string, quien: UsuarioActual) {
    await this.exigirCurso(tenantId, cursoId, quien);
    return this.prisma.categoriaEvaluacion.findMany({
      where: { cursoId },
      orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
    });
  }

  async guardarCategoria(
    tenantId: string,
    cursoId: string,
    quien: UsuarioActual,
    dto: { id?: string; nombre?: string; peso?: number; orden?: number },
  ) {
    await this.exigirCurso(tenantId, cursoId, quien);
    const nombre = sanearCuerpoNotificacion(String(dto.nombre ?? ''))
      .trim()
      .slice(0, 60);
    if (!nombre) throw new BadRequestException('La categoría necesita un nombre.');
    const peso = Number(dto.peso);
    const otras = await this.prisma.categoriaEvaluacion.findMany({
      where: { cursoId, ...(dto.id ? { id: { not: dto.id } } : {}) },
      select: { peso: true },
    });
    const error = revisarPesos([...otras.map((o) => o.peso), peso]);
    if (error) throw new BadRequestException(error);
    const data = { nombre, peso, orden: Number.isInteger(dto.orden) ? Number(dto.orden) : 0 };
    try {
      if (dto.id) {
        const actual = await this.prisma.categoriaEvaluacion.findFirst({
          where: { id: dto.id, cursoId },
          select: { id: true },
        });
        if (!actual) throw new NotFoundException('Categoría no encontrada en este curso.');
        return await this.prisma.categoriaEvaluacion.update({ where: { id: dto.id }, data });
      }
      if (otras.length === 0) {
        // La primera categoría se queda con las tareas que ya había: si no,
        // todas pesarían 0 y el promedio del grupo (y el que ven las familias)
        // desaparecería hasta asignarlas una por una (auditoría 02-12-2026).
        return await this.prisma.$transaction(async (tx) => {
          const creada = await tx.categoriaEvaluacion.create({ data: { ...data, tenantId, cursoId } });
          await tx.tarea.updateMany({
            where: { cursoId, categoriaId: null },
            data: { categoriaId: creada.id },
          });
          return creada;
        });
      }
      return await this.prisma.categoriaEvaluacion.create({ data: { ...data, tenantId, cursoId } });
    } catch (e) {
      if ((e as { code?: string })?.code === 'P2002') {
        throw new ConflictException('Ya hay una categoría con ese nombre en el curso.');
      }
      throw e;
    }
  }

  async borrarCategoria(tenantId: string, cursoId: string, id: string, quien: UsuarioActual) {
    await this.exigirCurso(tenantId, cursoId, quien);
    // Borrarla con tareas dentro las sacaría del promedio sin que nadie lo note.
    const conTareas = await this.prisma.tarea.count({ where: { categoriaId: id, cursoId } });
    if (conTareas > 0) {
      throw new ConflictException(
        `La categoría tiene ${conTareas} tarea(s). Pásalas a otra categoría antes de borrarla.`,
      );
    }
    const r = await this.prisma.categoriaEvaluacion.deleteMany({ where: { id, cursoId } });
    if (r.count === 0) throw new NotFoundException('Categoría no encontrada en este curso.');
    return { borrada: true };
  }

  async asignarCategoria(
    tenantId: string,
    tareaId: string,
    categoriaId: string | null,
    quien: UsuarioActual,
  ) {
    const tarea = await this.prisma.tarea.findFirst({
      where: { id: tareaId, curso: { tenantId } },
      select: { id: true, cursoId: true },
    });
    if (!tarea) throw new NotFoundException('Tarea no encontrada');
    await this.exigirCurso(tenantId, tarea.cursoId, quien);
    if (categoriaId) {
      const cat = await this.prisma.categoriaEvaluacion.findFirst({
        where: { id: categoriaId, cursoId: tarea.cursoId },
        select: { id: true },
      });
      if (!cat) throw new BadRequestException('Esa categoría no es de este curso.');
    }
    return this.prisma.tarea.update({ where: { id: tareaId }, data: { categoriaId } });
  }

  async exentar(
    tenantId: string,
    tareaId: string,
    alumnoId: string,
    exenta: boolean,
    quien: UsuarioActual,
  ) {
    const tarea = await this.prisma.tarea.findFirst({
      where: { id: tareaId, curso: { tenantId } },
      select: { id: true, cursoId: true },
    });
    if (!tarea) throw new NotFoundException('Tarea no encontrada');
    await this.exigirCurso(tenantId, tarea.cursoId, quien);
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId, ...inscritosEn(tarea.cursoId) },
      select: { id: true },
    });
    if (!alumno) throw new NotFoundException('El alumno no es de este curso.');
    const previa = await this.prisma.entrega.findUnique({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      select: { id: true, creadaPorExencion: true, calificacion: true },
    });
    if (!exenta) {
      if (!previa) return { exenta: false };
      // Si la fila solo existía por la exención y no hay trabajo, se quita:
      // si no, el alumno aparecería como «entregó» sin haber entregado nada.
      const intentos = await this.prisma.intentoEntrega.count({ where: { tareaId, alumnoId } });
      if (previa.creadaPorExencion && intentos === 0 && previa.calificacion === null) {
        await this.prisma.entrega.delete({ where: { id: previa.id } });
        return { exenta: false };
      }
      return this.prisma.entrega.update({ where: { id: previa.id }, data: { exenta: false } });
    }
    if (previa) {
      return this.prisma.entrega.update({ where: { id: previa.id }, data: { exenta: true } });
    }
    return this.prisma.entrega.create({
      data: { tareaId, alumnoId, exenta: true, creadaPorExencion: true, registradaPorId: quien.id },
    });
  }

  // ── El libro ─────────────────────────────────────────────────────────────

  private async periodo(tenantId: string, cicloId: string, periodoId?: string, ahora = new Date()) {
    if (periodoId) {
      const p = await this.prisma.periodoEvaluacion.findFirst({
        where: { id: periodoId, tenantId, cicloId },
      });
      if (!p) throw new NotFoundException('Periodo no encontrado en el ciclo del curso.');
      return p;
    }
    // Sin periodo: el que contiene hoy, o el último que ya empezó.
    return (
      (await this.prisma.periodoEvaluacion.findFirst({
        where: { tenantId, cicloId, inicia: { lte: ahora }, termina: { gte: ahora } },
        // Con periodos traslapados, siempre el mismo: el que empezó más tarde.
        orderBy: { inicia: 'desc' },
      })) ??
      (await this.prisma.periodoEvaluacion.findFirst({
        where: { tenantId, cicloId, inicia: { lte: ahora } },
        orderBy: { inicia: 'desc' },
      }))
    );
  }

  /** Alumnos × tareas del periodo, promedio por categoría y calificación sugerida. */
  async libro(
    tenantId: string,
    cursoId: string,
    quien: UsuarioActual,
    periodoId?: string,
    ahora = new Date(),
  ) {
    const curso = await this.exigirCurso(tenantId, cursoId, quien);
    // El periodo de calificación sale del ciclo del grupo o, en una sección abierta, del ciclo de su periodo lectivo.
    const cicloDelCurso = curso.grupo?.cicloId ?? curso.periodoLectivo?.cicloId;
    if (!cicloDelCurso) throw new BadRequestException('Esta sección todavía no tiene periodo lectivo.');
    const periodo = await this.periodo(tenantId, cicloDelCurso, periodoId, ahora);
    const [categorias, tareas, alumnos] = await Promise.all([
      this.prisma.categoriaEvaluacion.findMany({
        where: { cursoId },
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      }),
      this.prisma.tarea.findMany({
        where: {
          cursoId,
          // Sin periodos configurados, entran todas; con periodo, las que vencen en él.
          ...filtroDePeriodo(periodo),
        },
        orderBy: [{ venceEn: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          titulo: true,
          venceEn: true,
          puntos: true,
          categoriaId: true,
          entregas: {
            select: { alumnoId: true, calificacion: true, exenta: true, creadaPorExencion: true },
          },
          excepciones: { select: { alumnoId: true, venceEn: true } },
          intentos: {
            orderBy: { numero: 'desc' },
            select: { alumnoId: true, estado: true },
          },
        },
      }),
      this.prisma.alumno.findMany({
        where: { tenantId, ...inscritosEn(cursoId), activo: true },
        select: { id: true, persona: { select: { nombre: true } } },
        orderBy: { persona: { nombre: 'asc' } },
      }),
    ]);

    const filas = alumnos.map((a) => {
      const notas = new Map<string, NotaLibro>();
      for (const t of tareas) {
        const e = t.entregas.find((x) => x.alumnoId === a.id);
        const ex = t.excepciones.find((x) => x.alumnoId === a.id);
        notas.set(t.id, {
          calificacion: e?.calificacion ?? null,
          exenta: e?.exenta ?? false,
          entregada: Boolean(e) && !e?.creadaPorExencion,
          venceEnPropio: ex?.venceEn ?? null,
        });
      }
      const p = promedioDeAlumno(categorias, tareas, notas, ahora);
      return {
        alumnoId: a.id,
        nombre: a.persona.nombre,
        // La celda trae lo que CUENTA (`valor`, con la prórroga de ese alumno)
        // y en qué estado está: la pantalla solo lo pinta. Antes la pantalla
        // ponía «0» con la fecha general y no con la prórroga (auditoría 02-12).
        celdas: tareas.map((t) => {
          const n = notas.get(t.id)!;
          const devuelta =
            (t.intentos ?? []).find((i) => i.alumnoId === a.id)?.estado === 'DEVUELTO';
          const valor = valorQueCuenta(t, n, ahora);
          const estado = n.exenta
            ? 'EXENTA'
            : devuelta
              ? 'DEVUELTA'
              : n.calificacion !== null
                ? 'CALIFICADA'
                : n.entregada
                  ? 'POR_CALIFICAR'
                  : valor === 0
                    ? 'SIN_ENTREGAR'
                    : n.venceEnPropio
                      ? 'CON_PRORROGA'
                      : 'PENDIENTE';
          return {
            tareaId: t.id,
            calificacion: n.calificacion,
            exenta: n.exenta,
            entregada: n.entregada,
            valor,
            estado,
          };
        }),
        porCategoria: p.porCategoria,
        sugerida: p.total,
      };
    });

    return {
      periodo: periodo
        ? {
            id: periodo.id,
            nombre: periodo.nombre,
            inicia: periodo.inicia,
            termina: periodo.termina,
          }
        : null,
      categorias,
      sumaPesos: Math.round(categorias.reduce((s, c) => s + c.peso, 0) * 100) / 100,
      // Con categorías, las tareas sin categoría no cuentan para el total: se avisa.
      sinCategoria: categorias.length > 0 ? tareas.filter((t) => !t.categoriaId).length : 0,
      tareas: tareas.map(({ entregas: _e, excepciones: _x, intentos: _i, ...t }) => t),
      alumnos: filas,
    };
  }

  /**
   * «Mis calificaciones» (A-03): por materia, cada tarea del periodo con lo que el alumno **sí puede ver**
   * y el promedio **en vivo** de la materia.
   *
   * El promedio sale de la **misma** función que el libro del maestro (`promedioDeAlumno`) y con las mismas
   * tareas que `promediosDeAlumno`, así que coincide con el de «Mis clases». **No es la calificación de la
   * boleta**: esa la captura el maestro por periodo (A-08, dos verdades) y no se toca aquí; la pantalla
   * lo dice con todas sus letras. Solo viaja lo publicado: `Entrega.calificacion` y `observacion` se
   * escriben al publicar, el borrador vive en otras columnas que esta consulta ni selecciona. Una tarea
   * que todavía no abre no sale en la lista (el alumno no la ve en el aula), aunque el promedio no la
   * distingue porque sin nota y sin vencer no cuenta.
   */
  async calificacionesDeAlumno(tenantId: string, alumnoId: string, ahora = new Date()) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId, activo: true },
      select: { grupoId: true, nivel: true, grupo: { select: { cicloId: true } } },
    });
    const cicloId = alumno ? await this.cicloDelAlumno(tenantId, alumno) : null;
    if (!alumno || !cicloId) return { periodo: null, cursos: [] };
    const periodo = await this.periodo(tenantId, cicloId, undefined, ahora);
    const cursos = await this.prisma.curso.findMany({
      // Bloque 3: sus clases son las de sus inscripciones.
      where: { tenantId, ...cursosDe(alumnoId), ...seccionesDelCiclo(alumno.grupoId, cicloId) },
      orderBy: { nombre: 'asc' },
      select: {
        id: true,
        nombre: true,
        materia: { select: { nombre: true } },
        categorias: true,
        tareas: {
          where: filtroDePeriodo(periodo),
          orderBy: [{ venceEn: { sort: 'desc', nulls: 'last' } }, { titulo: 'asc' }],
          select: {
            id: true,
            titulo: true,
            venceEn: true,
            abreEn: true,
            unidadId: true,
            unidad: { select: { publicaEn: true } },
            puntos: true,
            categoriaId: true,
            entregas: {
              where: { alumnoId },
              select: {
                calificacion: true,
                observacion: true,
                calificadaEn: true,
                exenta: true,
                creadaPorExencion: true,
              },
            },
            excepciones: { where: { alumnoId }, select: { venceEn: true } },
            intentos: {
              where: { alumnoId },
              orderBy: { numero: 'desc' },
              take: 1,
              select: { estado: true },
            },
          },
        },
      },
    });
    return {
      periodo: periodo ? { id: periodo.id, nombre: periodo.nombre } : null,
      cursos: cursos.map((c) => {
        const notas = new Map<string, NotaLibro>(
          c.tareas.map((t) => [
            t.id,
            {
              calificacion: t.entregas[0]?.calificacion ?? null,
              exenta: t.entregas[0]?.exenta ?? false,
              entregada: t.entregas.length > 0 && !t.entregas[0].creadaPorExencion,
              venceEnPropio: t.excepciones[0]?.venceEn ?? null,
            },
          ]),
        );
        const p = promedioDeAlumno(c.categorias, c.tareas, notas, ahora);
        const nombreDe = new Map(c.categorias.map((k) => [k.id, k.nombre]));
        return {
          cursoId: c.id,
          curso: c.materia?.nombre ?? c.nombre,
          total: p.total,
          porCategoria: p.porCategoria,
          tareas: c.tareas
            .filter((t) => (!t.abreEn || t.abreEn <= ahora) && visiblePorUnidad(t, ahora))
            .map((t) => {
              const n = notas.get(t.id)!;
              const valor = valorQueCuenta(t, n, ahora);
              const estado = n.exenta
                ? ('EXENTA' as const)
                : t.intentos[0]?.estado === 'DEVUELTO'
                  ? ('DEVUELTA' as const)
                  : n.calificacion !== null
                    ? ('CALIFICADA' as const)
                    : n.entregada
                      ? ('POR_CALIFICAR' as const)
                      : valor === 0
                        ? ('SIN_ENTREGAR' as const)
                        : n.venceEnPropio
                          ? ('CON_PRORROGA' as const)
                          : ('PENDIENTE' as const);
              return {
                tareaId: t.id,
                titulo: t.titulo,
                venceEn: t.venceEn,
                categoria: t.categoriaId ? (nombreDe.get(t.categoriaId) ?? null) : null,
                puntos: t.puntos,
                estado,
                calificacion: n.calificacion,
                // La retroalimentación solo cuenta si hay algo que ver: una nota o un comentario publicados.
                observacion: t.entregas[0]?.observacion ?? null,
                calificadaEn: t.entregas[0]?.calificadaEn ?? null,
                /** Lo que esta tarea aporta al promedio en vivo (null = todavía no cuenta). */
                valor,
              };
            }),
        };
      }),
    };
  }

  /**
   * El ciclo del que salen el periodo y las clases de un alumno: el de su grupo o, si no tiene (universitario de
   * oferta libre, bloque 5), el ciclo vigente del calendario de su nivel.
   */
  private async cicloDelAlumno(
    tenantId: string,
    alumno: { nivel: string; grupo: { cicloId: string } | null },
  ): Promise<string | null> {
    if (alumno.grupo) return alumno.grupo.cicloId;
    const vigente = await this.prisma.cicloEscolar.findFirst({
      where: dondeCicloVigente(tenantId, alumno.nivel),
      orderBy: { inicia: 'desc' },
      select: { id: true },
    });
    return vigente?.id ?? null;
  }

  /** El promedio de un alumno en cada uno de sus cursos (para él o su familia). */
  async promediosDeAlumno(tenantId: string, alumnoId: string, ahora = new Date()) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId, activo: true },
      select: { grupoId: true, nivel: true, grupo: { select: { cicloId: true } } },
    });
    const cicloId = alumno ? await this.cicloDelAlumno(tenantId, alumno) : null;
    if (!alumno || !cicloId) return { periodo: null, cursos: [] };
    const periodo = await this.periodo(tenantId, cicloId, undefined, ahora);
    const cursos = await this.prisma.curso.findMany({
      // Bloque 3: sus clases son las de sus inscripciones.
      where: { tenantId, ...cursosDe(alumnoId), ...seccionesDelCiclo(alumno.grupoId, cicloId) },
      orderBy: { nombre: 'asc' },
      select: {
        id: true,
        nombre: true,
        materia: { select: { nombre: true } },
        categorias: true,
        tareas: {
          where: filtroDePeriodo(periodo),
          select: {
            id: true,
            venceEn: true,
            puntos: true,
            categoriaId: true,
            entregas: {
              where: { alumnoId },
              select: { calificacion: true, exenta: true, creadaPorExencion: true },
            },
            excepciones: { where: { alumnoId }, select: { venceEn: true } },
          },
        },
      },
    });
    return {
      periodo: periodo ? { id: periodo.id, nombre: periodo.nombre } : null,
      cursos: cursos.map((c) => {
        const notas = new Map<string, NotaLibro>(
          c.tareas.map((t) => [
            t.id,
            {
              calificacion: t.entregas[0]?.calificacion ?? null,
              exenta: t.entregas[0]?.exenta ?? false,
              entregada: t.entregas.length > 0 && !t.entregas[0].creadaPorExencion,
              venceEnPropio: t.excepciones[0]?.venceEn ?? null,
            },
          ]),
        );
        const p = promedioDeAlumno(c.categorias, c.tareas, notas, ahora);
        return { cursoId: c.id, curso: c.materia?.nombre ?? c.nombre, ...p };
      }),
    };
  }
}
