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
  choques,
  diaDeLaSemana,
  ESTADOS_CLASE,
  normalizarBloque,
  puedePasarLista,
  resumenPorMateria,
  type EstadoClase,
} from './dominio/horario';
import { hoyEnZona, ventanaDelDia, zonaEscolar } from './dominio/zona-escolar';
import { estadoEnPuerta, horaEnZona, sugerenciaDePase, entradaYSalida, type PasoDelDia } from './dominio/puerta-y-clase';
import { PortalFamiliaService } from './portal-familia.service';
import {
  alcanceDeLaDireccion,
  alcanceParaListar,
  dondeGrupo,
  exigirAlumnoEnAlcance,
  exigirCursoIdEnAlcance,
} from './alcance-direccion';
import { cursoIdsDe, inscritosEn } from './inscripcion-seccion';

const PLANTEL = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

function docentesVigentes(ahora: Date) {
  return {
    where: { desde: { lte: ahora }, OR: [{ hasta: null }, { hasta: { gt: ahora } }] },
    select: { usuarioId: true, usuario: { select: { nombre: true } } },
  } satisfies Prisma.Curso$docentesArgs;
}

/** Qué trae cada bloque: materia, grupo y sus maestros vigentes. */
function incluirBloque(ahora: Date) {
  return {
    curso: {
      select: {
        id: true,
        nombre: true,
        grupoId: true,
        grupo: { select: { id: true, nombre: true } },
        materia: { select: { nombre: true } },
        docentes: docentesVigentes(ahora),
      },
    },
  } satisfies Prisma.BloqueHorarioInclude;
}

@Injectable()
export class HorarioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
    private readonly familia: PortalFamiliaService,
  ) {}

  /** Bloque 3: las clases donde están inscritos los hijos del tutor o el alumno mismo. */
  private async cursosDeLaFamilia(tenantId: string, quien: UsuarioActual): Promise<string[]> {
    if (quien.rol === 'ALUMNO') return quien.alumnoId ? cursoIdsDe(this.prisma, tenantId, [quien.alumnoId]) : [];
    const tutorId = this.familia.resolverTutorId(quien);
    const rel = await this.prisma.relacionTutorAlumno.findMany({
      where: { tutorId, alumno: { tenantId } },
      select: { alumnoId: true },
    });
    return cursoIdsDe(
      this.prisma,
      tenantId,
      rel.map((r) => r.alumnoId),
    );
  }

  /** Los grupos cuyo horario puede ver quien pregunta (`null` = todos). */
  private async gruposVisibles(tenantId: string, quien: UsuarioActual): Promise<string[] | null> {
    if (PLANTEL.has(quien.rol)) {
      // Dirección con nivel o carrera: solo los grupos de lo suyo (sin asignar: ninguno).
      const alcance = await alcanceParaListar(this.prisma, tenantId, quien);
      if (alcance.tipo === 'TODO') return null;
      const grupos = await this.prisma.grupoEscolar.findMany({
        where: { tenantId, ...dondeGrupo(alcance) },
        select: { id: true },
      });
      return grupos.map((g) => g.id);
    }
    if (quien.rol === 'DOCENTE') return this.docentes.grupoIdsVigentes(tenantId, quien.id);
    if (quien.rol === 'TUTOR') {
      const tutorId = this.familia.resolverTutorId(quien);
      const rel = await this.prisma.relacionTutorAlumno.findMany({
        where: { tutorId, alumno: { tenantId } },
        select: { alumno: { select: { grupoId: true } } },
      });
      return [...new Set(rel.map((r) => r.alumno.grupoId).filter((g): g is string => !!g))];
    }
    if (quien.rol === 'ALUMNO' && quien.alumnoId) {
      const a = await this.prisma.alumno.findFirst({ where: { id: quien.alumnoId, tenantId }, select: { grupoId: true } });
      return a?.grupoId ? [a.grupoId] : [];
    }
    return [];
  }

  private vista(b: {
    id: string;
    dia: number;
    inicio: string;
    fin: string;
    aula: string;
    curso: {
      id: string;
      nombre: string;
      /** Bloque 3: null en una sección abierta (sin grupo). */
      grupo: { id: string; nombre: string } | null;
      materia: { nombre: string } | null;
      docentes: Array<{ usuarioId: string; usuario: { nombre: string } }>;
    };
  }) {
    return {
      id: b.id,
      dia: b.dia,
      inicio: b.inicio,
      fin: b.fin,
      aula: b.aula,
      curso: { id: b.curso.id, nombre: b.curso.materia?.nombre ?? b.curso.nombre },
      grupo: b.curso.grupo,
      docentes: b.curso.docentes.map((d) => d.usuario.nombre),
    };
  }

  /**
   * El horario. `grupoId` filtra; sin él, dirección ve el plantel, el maestro
   * los grupos donde da clase y la familia los de sus hijos. El maestro con
   * `mio=1` ve solo sus propias clases (su semana, no la de sus grupos).
   */
  async listar(tenantId: string, quien: UsuarioActual, f: { grupoId?: string; mio?: boolean }, ahora = new Date()) {
    const visibles = await this.gruposVisibles(tenantId, quien);
    if (f.grupoId && visibles && !visibles.includes(f.grupoId)) {
      throw new ForbiddenException('Ese grupo no es tuyo.');
    }
    const grupos = f.grupoId ? [f.grupoId] : visibles;
    const soloMios = f.mio && quien.rol === 'DOCENTE' ? await this.docentes.cursoIdsVigentes(tenantId, quien.id, ahora) : null;
    // Bloque 3: la familia y el alumno ven las clases en las que están inscritos, no todas las de su grupo.
    const suyas = !f.grupoId && (quien.rol === 'TUTOR' || quien.rol === 'ALUMNO') ? await this.cursosDeLaFamilia(tenantId, quien) : null;
    const filas = await this.prisma.bloqueHorario.findMany({
      where: {
        tenantId,
        ...(soloMios
          ? { cursoId: { in: soloMios } }
          : suyas
            ? { cursoId: { in: suyas } }
            : grupos
              ? { curso: { grupoId: { in: grupos } } }
              : {}),
      },
      include: incluirBloque(ahora),
      orderBy: [{ dia: 'asc' }, { inicio: 'asc' }],
    });
    return filas.map((b) => this.vista(b));
  }

  /**
   * Agrega un bloque. Los choques se revisan dentro de una transacción con
   * candado por plantel: dos personas armando el horario a la vez no pueden
   * meter dos clases en el mismo hueco.
   */
  async crear(tenantId: string, cuerpo: unknown, ahora = new Date(), quien?: UsuarioActual) {
    const n = normalizarBloque(cuerpo);
    if (!n.ok) throw new BadRequestException({ error: 'bloque_invalido', errores: n.errores, message: n.errores[0] });
    const curso = await this.prisma.curso.findFirst({
      where: { id: n.datos.cursoId, tenantId },
      select: { grupoId: true, docentes: docentesVigentes(ahora) },
    });
    if (!curso) throw new NotFoundException('Materia no encontrada en este plantel');
    // Una dirección con nivel o carrera solo arma el horario de SUS cursos (decisión a, 05-12-2026).
    if (quien) await exigirCursoIdEnAlcance(this.prisma, tenantId, quien, n.datos.cursoId);
    const docenteIds = curso.docentes.map((d) => d.usuarioId);

    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'horario:' + tenantId}))`;
      const mismosDia = await tx.bloqueHorario.findMany({
        where: { tenantId, dia: n.datos.dia },
        include: incluirBloque(ahora),
      });
      const c = choques(
        { dia: n.datos.dia, inicio: n.datos.inicio, fin: n.datos.fin, grupoId: curso.grupoId, docenteIds },
        mismosDia.map((b) => ({
          id: b.id,
          dia: b.dia,
          inicio: b.inicio,
          fin: b.fin,
          grupoId: b.curso.grupoId,
          docenteIds: b.curso.docentes.map((d) => d.usuarioId),
          materia: b.curso.materia?.nombre ?? b.curso.nombre,
        })),
      );
      if (c.length) throw new ConflictException({ error: 'choque_horario', errores: c, message: c[0] });
      const b = await tx.bloqueHorario.create({ data: { tenantId, ...n.datos } });
      return b.id;
    });
    const b = await this.prisma.bloqueHorario.findUniqueOrThrow({ where: { id }, include: incluirBloque(ahora) });
    return this.vista(b);
  }

  async borrar(tenantId: string, id: string, quien?: UsuarioActual) {
    if (quien) {
      const bloque = await this.prisma.bloqueHorario.findFirst({ where: { id, tenantId }, select: { cursoId: true } });
      if (bloque) await exigirCursoIdEnAlcance(this.prisma, tenantId, quien, bloque.cursoId);
    }
    const r = await this.prisma.bloqueHorario.deleteMany({ where: { id, tenantId } });
    if (r.count === 0) throw new NotFoundException('Bloque no encontrado');
    return { borrado: true };
  }

  private async exigirCursoParaPase(tenantId: string, cursoId: string, quien: UsuarioActual) {
    const curso = await this.prisma.curso.findFirst({
      where: { id: cursoId, tenantId },
      select: { id: true, nombre: true, grupoId: true, materia: { select: { nombre: true } } },
    });
    if (!curso) throw new NotFoundException('Materia no encontrada en este plantel');
    if (!(await this.docentes.puedeConCurso(tenantId, cursoId, quien))) {
      throw new ForbiddenException('El pase de esta materia lo toma quien la da, o dirección.');
    }
    return curso;
  }

  /** El pase de una clase: la lista del grupo con lo ya marcado ese día. */
  async pase(tenantId: string, cursoId: string, fecha: string, quien: UsuarioActual) {
    const curso = await this.exigirCursoParaPase(tenantId, cursoId, quien);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new BadRequestException('La fecha va como AAAA-MM-DD.');
    const [alumnos, marcas, bloques] = await Promise.all([
      this.prisma.alumno.findMany({
        // Bloque 3: la lista de la clase son sus inscritos.
        where: { tenantId, ...inscritosEn(cursoId), activo: true },
        select: { id: true, persona: { select: { nombre: true } } },
        orderBy: { persona: { nombre: 'asc' } },
      }),
      this.prisma.asistenciaClase.findMany({ where: { cursoId, fecha }, select: { alumnoId: true, estado: true } }),
      this.prisma.bloqueHorario.count({ where: { cursoId, dia: diaDeLaSemana(fecha) } }),
    ]);
    const porAlumno = new Map(marcas.map((m) => [m.alumnoId, m.estado]));
    const puerta = await this.puertaDeHoy(tenantId, fecha, alumnos.map((a) => a.id));
    return {
      curso: { id: curso.id, nombre: curso.materia?.nombre ?? curso.nombre },
      fecha,
      /** Si ese día la materia no está en el horario, la pantalla lo advierte (no lo prohíbe: hay reposiciones). */
      enHorario: bloques > 0,
      tomado: marcas.length > 0,
      /**
       * Pase en un toque (Tanda 1): solo hoy, y solo si el plantel tiene torniquete funcionando (hubo pasos).
       * Cada alumno trae `puerta` y `sugerido`; la pantalla ofrece «Todos presentes menos…» con los
       * `sugerido: FALTA` ya marcados. Nunca se guarda nada sin que el maestro lo confirme.
       */
      conPuerta: puerta !== null,
      alumnos: alumnos.map((a) => {
        const p = puerta?.get(a.id);
        return {
          id: a.id,
          nombre: a.persona.nombre,
          estado: porAlumno.get(a.id) ?? null,
          puerta: p?.estado ?? null,
          horaEntrada: p?.horaEntrada ?? null,
          horaSalida: p?.horaSalida ?? null,
          sugerido: p ? sugerenciaDePase(p.estado) : null,
        };
      }),
    };
  }

  /**
   * Lo que dijo el torniquete hoy de cada alumno, hasta este momento. `null` si la fecha no es hoy o si nadie del
   * grupo pasó la puerta (sin torniquete, o lector caído): entonces no se sugiere nada en vez de sugerir faltas.
   */
  private async puertaDeHoy(
    tenantId: string,
    fecha: string,
    alumnoIds: string[],
  ): Promise<Map<string, { estado: ReturnType<typeof estadoEnPuerta>; horaEntrada: string | null; horaSalida: string | null }> | null> {
    const zona = zonaEscolar();
    if (alumnoIds.length === 0 || fecha !== hoyEnZona({ zona })) return null;
    const dia = ventanaDelDia(fecha, zona);
    const marcajes = await this.prisma.asistenciaMarcaje.findMany({
      where: { tenantId, alumnoId: { in: alumnoIds }, ocurrioEn: { gte: dia.inicio, lt: dia.fin } },
      select: { alumnoId: true, ocurrioEn: true, sentido: true, exitoso: true },
    });
    if (!marcajes.some((m) => m.exitoso)) return null;
    const pasos = new Map<string, PasoDelDia[]>();
    for (const m of marcajes) {
      const lista = pasos.get(m.alumnoId) ?? [];
      lista.push({ ocurrioEn: m.ocurrioEn, sentido: m.sentido, exitoso: m.exitoso });
      pasos.set(m.alumnoId, lista);
    }
    const ahora = new Date();
    const out = new Map<string, { estado: ReturnType<typeof estadoEnPuerta>; horaEntrada: string | null; horaSalida: string | null }>();
    for (const id of alumnoIds) {
      const lista = pasos.get(id) ?? [];
      const { entrada, salida } = entradaYSalida(lista);
      out.set(id, {
        estado: estadoEnPuerta(lista, ahora),
        horaEntrada: entrada ? horaEnZona(entrada, zona) : null,
        horaSalida: salida ? horaEnZona(salida, zona) : null,
      });
    }
    return out;
  }

  /** Guarda el pase entero. Idempotente: volver a mandarlo corrige, no duplica. */
  async guardarPase(tenantId: string, cursoId: string, fecha: string, quien: UsuarioActual, cuerpo: unknown) {
    const curso = await this.exigirCursoParaPase(tenantId, cursoId, quien);
    const v = puedePasarLista(fecha, hoyEnZona(), quien.rol === 'DOCENTE');
    if (!v.ok) throw new BadRequestException(v.error);
    const marcas = (cuerpo as { marcas?: unknown } | null)?.marcas;
    if (!Array.isArray(marcas) || marcas.length === 0) throw new BadRequestException('Marca al menos a un alumno.');
    const limpias: Array<{ alumnoId: string; estado: EstadoClase }> = [];
    for (const m of marcas) {
      const x = (m ?? {}) as { alumnoId?: unknown; estado?: unknown };
      if (typeof x.alumnoId !== 'string' || !(ESTADOS_CLASE as readonly string[]).includes(String(x.estado))) {
        throw new BadRequestException('Cada marca lleva alumno y estado (presente, retardo, falta o justificada).');
      }
      limpias.push({ alumnoId: x.alumnoId, estado: x.estado as EstadoClase });
    }
    const delGrupo = await this.prisma.alumno.findMany({
      where: { tenantId, ...inscritosEn(curso.id), id: { in: limpias.map((l) => l.alumnoId) } },
      select: { id: true },
    });
    if (delGrupo.length !== new Set(limpias.map((l) => l.alumnoId)).size) {
      throw new BadRequestException('Hay alumnos que no son de este grupo.');
    }
    await this.prisma.$transaction(
      limpias.map((l) =>
        this.prisma.asistenciaClase.upsert({
          where: { cursoId_alumnoId_fecha: { cursoId, alumnoId: l.alumnoId, fecha } },
          create: { tenantId, cursoId, alumnoId: l.alumnoId, fecha, estado: l.estado, tomadaPorId: quien.id },
          update: { estado: l.estado, tomadaPorId: quien.id },
        }),
      ),
    );
    return this.pase(tenantId, cursoId, fecha, quien);
  }

  /** Faltas por materia de un alumno (últimos 120 días), para el expediente. */
  async resumenAlumno(tenantId: string, alumnoId: string, quien: UsuarioActual) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
      select: { id: true, grupoId: true, nivel: true, grupo: { select: { programaId: true } } },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado en este plantel');
    if (quien.rol === 'ALUMNO') {
      if (quien.alumnoId !== alumnoId) throw new ForbiddenException('Solo puedes ver tu propia asistencia.');
    } else if (quien.rol === 'TUTOR') {
      await this.familia.exigirAlumnoDelTutor(tenantId, this.familia.resolverTutorId(quien), alumnoId);
    } else if (!PLANTEL.has(quien.rol)) {
      const grupos = await this.docentes.grupoIdsVigentes(tenantId, quien.id);
      if (!alumno.grupoId || !grupos.includes(alumno.grupoId)) throw new ForbiddenException('Este alumno no está en tus grupos.');
    } else {
      exigirAlumnoEnAlcance(await alcanceDeLaDireccion(this.prisma, tenantId, quien), alumno);
    }
    const desde = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);
    const filas = await this.prisma.asistenciaClase.findMany({
      where: { tenantId, alumnoId, fecha: { gte: desde } },
      select: { cursoId: true, estado: true, curso: { select: { nombre: true, materia: { select: { nombre: true } } } } },
    });
    return resumenPorMateria(filas.map((f) => ({ cursoId: f.cursoId, materia: f.curso.materia?.nombre ?? f.curso.nombre, estado: f.estado })));
  }
}
