import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { UsuarioActual } from '../../auth/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { recalcularPoliza, sincronizarBloqueoAdeudo, type ResultadoPoliza } from './poliza';
import {
  creditosDe,
  montoDePoliza,
  puedeDarDeBaja,
  rechazosDeSeccion,
  ventanaDeAltas,
  type ContextoInscripcion,
  type InscritaParaRegla,
  type SeccionParaRegla,
} from './reglas-inscripcion';
import { precioPorCredito } from './poliza';

type Tx = Prisma.TransactionClient;

/** Quién hace el movimiento: el alumno en línea o control escolar en ventanilla (salta cita y ventana, no el resto). */
export type Origen = 'ALUMNO' | 'CONTROL_ESCOLAR';

/**
 * Bloque 5: la inscripción del universitario. `proyeccion` arma lo que ve en la pantalla (cita, bloqueos, materias
 * de su plan con sus secciones y por qué sí o por qué no); `inscribir` y `baja` validan otra vez dentro de la
 * transacción, con el candado de la sección, para que dos alumnos no se lleven el último lugar.
 */
@Injectable()
export class InscripcionUniversidadService {
  constructor(private readonly prisma: PrismaService) {}

  /** El periodo que se muestra: el pedido, o el que tiene la inscripción abierta o más próxima. */
  private async periodoActual(tx: Tx | PrismaService, tenantId: string, periodoId?: string, ahora = new Date()) {
    if (periodoId) {
      const p = await tx.periodoLectivo.findFirst({ where: { id: periodoId, tenantId } });
      if (!p) throw new NotFoundException('Periodo no encontrado');
      return p;
    }
    return (
      (await tx.periodoLectivo.findFirst({
        where: { tenantId, inscripcionAbre: { lte: ahora }, altasBajasCierra: { gte: ahora } },
        orderBy: { inscripcionAbre: 'desc' },
      })) ??
      (await tx.periodoLectivo.findFirst({ where: { tenantId, inscripcionAbre: { gt: ahora } }, orderBy: { inscripcionAbre: 'asc' } })) ??
      (await tx.periodoLectivo.findFirst({ where: { tenantId }, orderBy: { inicia: 'desc' } }))
    );
  }

  private async alumno(tx: Tx | PrismaService, tenantId: string, alumnoId: string) {
    const a = await tx.alumno.findFirst({
      where: { id: alumnoId, tenantId, activo: true },
      select: {
        id: true,
        nivel: true,
        planEstudiosId: true,
        persona: { select: { nombre: true } },
        grupo: { select: { programaId: true } },
      },
    });
    if (!a) throw new NotFoundException('Alumno no encontrado');
    if (a.nivel !== 'UNIVERSIDAD') {
      throw new ForbiddenException('La inscripción en línea es de universidad; en tu nivel te inscribe tu grupo.');
    }
    return a;
  }

  /** El plan del alumno: el suyo, o el vigente de la carrera de su grupo. */
  private async planDe(tx: Tx | PrismaService, tenantId: string, a: { planEstudiosId: string | null; grupo: { programaId: string | null } | null }) {
    const plan = a.planEstudiosId
      ? await tx.planEstudios.findFirst({ where: { id: a.planEstudiosId, tenantId }, select: { id: true, clave: true, nombre: true } })
      : a.grupo?.programaId
        ? await tx.planEstudios.findFirst({
            where: { tenantId, programaId: a.grupo.programaId, vigente: true },
            orderBy: { creadoEn: 'desc' },
            select: { id: true, clave: true, nombre: true },
          })
        : null;
    if (!plan) return null;
    const materias = await tx.materiaDelPlan.findMany({
      where: { planId: plan.id },
      select: {
        materiaId: true,
        semestre: true,
        creditos: true,
        obligatoria: true,
        materia: { select: { nombre: true, clave: true } },
        prerrequisitos: { select: { requiereMateriaId: true, requiere: { select: { nombre: true } } } },
      },
      orderBy: [{ semestre: 'asc' }],
    });
    return { ...plan, materias };
  }

  /** Todo lo que hace falta para decidir, leído en `tx` (dentro de la transacción al inscribir). */
  private async contexto(tx: Tx | PrismaService, tenantId: string, alumnoId: string, periodoId: string, ahora: Date) {
    const a = await this.alumno(tx, tenantId, alumnoId);
    const [periodo, cita, bloqueos, plan, actas, inscritas] = await Promise.all([
      tx.periodoLectivo.findFirst({ where: { id: periodoId, tenantId } }),
      tx.citaInscripcion.findUnique({ where: { periodoId_alumnoId: { periodoId, alumnoId } } }),
      tx.bloqueoAlumno.findMany({
        where: { tenantId, alumnoId, liberadoEn: null },
        select: { id: true, motivo: true, descripcion: true, automatico: true },
      }),
      this.planDe(tx, tenantId, a),
      tx.inscripcionSeccion.findMany({
        where: { alumnoId, acreditada: true },
        select: { curso: { select: { materiaId: true } } },
      }),
      tx.inscripcionSeccion.findMany({
        where: { alumnoId, estado: 'INSCRITO', curso: { periodoId, estado: { not: 'CANCELADA' } } },
        select: {
          cursoId: true,
          curso: {
            select: {
              materiaId: true,
              nombre: true,
              nrc: true,
              creditos: true,
              horario: { select: { dia: true, inicio: true, fin: true, aula: true } },
              docente: { select: { nombre: true } },
            },
          },
        },
      }),
    ]);
    if (!periodo) throw new NotFoundException('Periodo no encontrado');
    const planMap = plan
      ? new Map(plan.materias.map((m) => [m.materiaId, { creditos: m.creditos, prerrequisitos: m.prerrequisitos.map((p) => p.requiereMateriaId) }]))
      : null;
    const ctx: ContextoInscripcion = {
      ahora,
      periodo,
      cita: cita ? { abre: cita.abre, cierra: cita.cierra } : null,
      bloqueos,
      plan: planMap,
      acreditadas: new Set(actas.map((x) => x.curso.materiaId).filter((x): x is string => Boolean(x))),
      inscritas: inscritas.map<InscritaParaRegla>((i) => ({
        cursoId: i.cursoId,
        materiaId: i.curso.materiaId,
        nombre: i.curso.nombre,
        nrc: i.curso.nrc,
        creditos: creditosDe(i.curso, planMap),
        horario: i.curso.horario,
      })),
    };
    return { alumno: a, periodo, plan, ctx, inscritas, bloqueos, cita };
  }

  /** Lo que ve el alumno (o control escolar por él) en «Inscripción». */
  async proyeccion(tenantId: string, alumnoId: string, periodoId?: string, ahora = new Date()) {
    const periodo = await this.periodoActual(this.prisma, tenantId, periodoId, ahora);
    if (!periodo) return { periodo: null, mensaje: 'Todavía no hay periodo de inscripción.' };
    // El estado de cuenta manda: el bloqueo por adeudo se revisa al abrir la pantalla.
    await this.prisma.$transaction((tx) => sincronizarBloqueoAdeudo(tx, tenantId, alumnoId, ahora));
    const { alumno, plan, ctx, inscritas, bloqueos, cita } = await this.contexto(this.prisma, tenantId, alumnoId, periodo.id, ahora);
    const secciones = await this.prisma.curso.findMany({
      where: { tenantId, periodoId: periodo.id, estado: 'PUBLICADA' },
      select: {
        id: true,
        nombre: true,
        nrc: true,
        estado: true,
        creditos: true,
        cupoMax: true,
        materiaId: true,
        docente: { select: { nombre: true } },
        horario: { select: { dia: true, inicio: true, fin: true, aula: true }, orderBy: [{ dia: 'asc' }, { inicio: 'asc' }] },
        _count: { select: { inscripciones: { where: { estado: 'INSCRITO' } } } },
      },
      orderBy: [{ nombre: 'asc' }, { nrc: 'asc' }],
    });
    const ventana = ventanaDeAltas(ctx);
    const deSeccion = (s: (typeof secciones)[number]) => {
      const regla: SeccionParaRegla = { ...s, inscritos: s._count.inscripciones };
      const rechazos = rechazosDeSeccion(regla, ctx, { soloSeccion: true });
      return {
        id: s.id,
        nrc: s.nrc,
        nombre: s.nombre,
        docente: s.docente?.nombre ?? null,
        creditos: creditosDe(s, ctx.plan),
        cupoMax: s.cupoMax,
        inscritos: s._count.inscripciones,
        lugares: s.cupoMax == null ? null : Math.max(0, s.cupoMax - s._count.inscripciones),
        horario: s.horario,
        inscrita: ctx.inscritas.some((i) => i.cursoId === s.id),
        rechazos,
        puede: !ventana && !bloqueos.length && rechazos.length === 0,
      };
    };
    const porMateria = new Map<string, ReturnType<typeof deSeccion>[]>();
    for (const s of secciones) {
      if (!s.materiaId) continue;
      porMateria.set(s.materiaId, [...(porMateria.get(s.materiaId) ?? []), deSeccion(s)]);
    }
    const creditos = ctx.inscritas.reduce((n, i) => n + i.creditos, 0);
    const { precio } = await this.prisma.$transaction((tx) => precioPorCredito(tx, tenantId, alumnoId, periodo.cicloId));
    const materias = (plan?.materias ?? []).map((m) => ({
      materiaId: m.materiaId,
      nombre: m.materia.nombre,
      clave: m.materia.clave,
      semestre: m.semestre,
      creditos: m.creditos,
      obligatoria: m.obligatoria,
      acreditada: ctx.acreditadas.has(m.materiaId),
      prerrequisitos: m.prerrequisitos.map((p) => ({
        materiaId: p.requiereMateriaId,
        nombre: p.requiere.nombre,
        acreditada: ctx.acreditadas.has(p.requiereMateriaId),
      })),
      secciones: porMateria.get(m.materiaId) ?? [],
    }));
    return {
      alumno: { id: alumno.id, nombre: alumno.persona.nombre },
      periodo: {
        id: periodo.id,
        nombre: periodo.nombre,
        clave: periodo.clave,
        inscripcionAbre: periodo.inscripcionAbre,
        inscripcionCierra: periodo.inscripcionCierra,
        altasBajasCierra: periodo.altasBajasCierra,
        creditosMax: periodo.creditosMax,
      },
      plan: plan ? { id: plan.id, clave: plan.clave, nombre: plan.nombre } : null,
      cita: cita ? { abre: cita.abre, cierra: cita.cierra } : null,
      ventana: ventana ? { abierta: false, motivo: ventana.motivo, mensaje: ventana.mensaje } : { abierta: true, motivo: null, mensaje: null },
      bajasAbiertas: !puedeDarDeBaja(ctx),
      bloqueos: bloqueos.map((b) => ({ id: b.id, motivo: b.motivo, descripcion: b.descripcion, automatico: b.automatico })),
      inscritas: inscritas.map((i) => ({
        cursoId: i.cursoId,
        nombre: i.curso.nombre,
        nrc: i.curso.nrc,
        creditos: creditosDe(i.curso, ctx.plan),
        docente: i.curso.docente?.nombre ?? null,
        horario: i.curso.horario,
      })),
      creditos,
      poliza: { precioCreditoCentavos: precio, estimadoCentavos: montoDePoliza(creditos, precio) },
      materias,
    };
  }

  /**
   * Inscribe al alumno en una sección. Dentro de la transacción: candado de la sección (el último lugar es de uno
   * solo), candado del alumno (dos pestañas no meten dos secciones que chocan), reglas otra vez y póliza.
   */
  async inscribir(tenantId: string, alumnoId: string, cursoId: string, origen: Origen, actor: UsuarioActual, ahora = new Date()) {
    const curso = await this.prisma.curso.findFirst({ where: { id: cursoId, tenantId }, select: { periodoId: true } });
    if (!curso?.periodoId) throw new NotFoundException('Sección no encontrada');
    const periodoId = curso.periodoId;
    // El bloqueo por adeudo se sincroniza en su propia transacción: si la alta se rechaza (por ese mismo bloqueo),
    // el registro del bloqueo no se va con el rollback.
    await this.prisma.$transaction((tx) => sincronizarBloqueoAdeudo(tx, tenantId, alumnoId, ahora));
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`inscripcion-alumno:${alumnoId}`}))`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`inscripcion-seccion:${cursoId}`}))`;
        const { ctx } = await this.contexto(tx, tenantId, alumnoId, periodoId, ahora);
        const s = await tx.curso.findFirst({
          where: { id: cursoId, tenantId },
          select: {
            id: true,
            materiaId: true,
            nombre: true,
            nrc: true,
            estado: true,
            creditos: true,
            cupoMax: true,
            horario: { select: { dia: true, inicio: true, fin: true } },
            _count: { select: { inscripciones: { where: { estado: 'INSCRITO' } } } },
          },
        });
        if (!s) throw new NotFoundException('Sección no encontrada');
        let rechazos = rechazosDeSeccion({ ...s, inscritos: s._count.inscripciones }, ctx);
        // En ventanilla control escolar salta la cita y la ventana (inscripción extemporánea), nunca lo demás.
        if (origen === 'CONTROL_ESCOLAR') {
          rechazos = rechazos.filter((r) => !['SIN_CITA', 'CITA_NO_ABRE', 'CITA_CERRADA', 'FUERA_DE_VENTANA'].includes(r.motivo));
        }
        if (rechazos.length) {
          throw new ConflictException({ message: rechazos[0]!.mensaje, rechazos });
        }
        await tx.inscripcionSeccion.upsert({
          where: { alumnoId_cursoId: { alumnoId, cursoId } },
          create: { tenantId, alumnoId, cursoId, origen, estado: 'INSCRITO', inscritoEn: ahora },
          update: { estado: 'INSCRITO', origen, bajaEn: null, inscritoEn: ahora },
        });
        const poliza = await recalcularPoliza(tx, tenantId, alumnoId, periodoId, { ahora, actorId: actor.id });
        return { inscrita: true, poliza: resumenPoliza(poliza) };
      },
      { timeout: 30_000 },
    );
  }

  /** Suelta una sección dentro de la ventana de altas y bajas; la fila queda en BAJA y la póliza se rehace. */
  async baja(tenantId: string, alumnoId: string, cursoId: string, origen: Origen, actor: UsuarioActual, ahora = new Date()) {
    const fila = await this.prisma.inscripcionSeccion.findFirst({
      where: { tenantId, alumnoId, cursoId, estado: 'INSCRITO' },
      select: { id: true, curso: { select: { periodoId: true, periodoLectivo: true } } },
    });
    if (!fila?.curso.periodoId || !fila.curso.periodoLectivo) throw new NotFoundException('No estás en esa sección.');
    const periodo = fila.curso.periodoLectivo;
    if (origen === 'ALUMNO') {
      const r = puedeDarDeBaja({ ahora, periodo });
      if (r) throw new BadRequestException(r.mensaje);
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`inscripcion-alumno:${alumnoId}`}))`;
      await tx.inscripcionSeccion.update({ where: { id: fila.id }, data: { estado: 'BAJA', bajaEn: ahora } });
      const poliza = await recalcularPoliza(tx, tenantId, alumnoId, periodo.id, { ahora, actorId: actor.id });
      return { baja: true, poliza: resumenPoliza(poliza) };
    });
  }

  /** La póliza tal como quedó (sin recalcular) para el estado de cuenta. */
  async poliza(tenantId: string, alumnoId: string, periodoId: string) {
    return this.prisma.$transaction((tx) => recalcularPoliza(tx, tenantId, alumnoId, periodoId, { ahora: new Date(8.64e15) }));
  }
}

function resumenPoliza(p: ResultadoPoliza) {
  return {
    creditos: p.creditos,
    precioCreditoCentavos: p.precioCreditoCentavos,
    totalCentavos: p.totalCentavos,
    pendienteCentavos: p.pendienteCentavos,
    saldoAFavorCentavos: p.saldoAFavorCentavos,
  };
}
