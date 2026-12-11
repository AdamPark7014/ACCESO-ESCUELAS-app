import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { NivelEscolar, PlanCobro, Prisma } from '@prisma/client';
import type { UsuarioActual } from '../auth/tipos';
import { BitacoraService } from '../auditoria/bitacora.service';
import { PrismaService } from '../prisma/prisma.service';
import { descuentoDeBeca, type TipoBeca } from './dominio/colegiaturas';
import {
  calendarioDelPlan,
  cargosQueTocan,
  descripcionDelCargo,
  ejemploFamilia,
  planBase,
  validarPlan,
  type PlanCobroDatos,
} from '@escuela/dominio';
import { fechaEnZona, ventanaDelDia, zonaEscolar } from './dominio/zona-escolar';
import { dondeCicloVigente, ORDEN_CICLO_VIGENTE } from './ciclo-vigente';

type Tx = Prisma.TransactionClient;

const ROLES = ['SUPER_ADMIN', 'ADMIN', 'DIRECTOR'];
const NOMBRE_NIVEL: Record<string, string> = {
  PREESCOLAR: 'Preescolar',
  PRIMARIA: 'Primaria',
  SECUNDARIA: 'Secundaria',
  PREPARATORIA: 'Preparatoria',
  UNIVERSIDAD: 'Universidad',
};
/** El mismo motivo que pone la baja y que el reingreso busca para reabrir. */
export const MOTIVO_BAJA = 'Baja del alumno';
const MOTIVO_BECA_COMPLETA = 'Beca del 100 %';
const MOTIVO_CAMBIO_NIVEL = 'Cambio de nivel';

/** «2026-09-10» vence al terminar ese día en el colegio. */
function venceAlTerminar(fecha: string): Date {
  return new Date(ventanaDelDia(fecha, zonaEscolar()).fin.getTime() - 1000);
}

export function datosDelPlan(p: PlanCobro): PlanCobroDatos {
  return {
    inscripcionCentavos: p.inscripcionCentavos,
    inscripcionVence: p.inscripcionVenceEn ? fechaEnZona(p.inscripcionVenceEn, zonaEscolar()) : null,
    colegiaturas: p.colegiaturas,
    colegiaturaCentavos: p.colegiaturaCentavos,
    diaVencimiento: p.diaVencimiento,
    mesInicio: p.mesInicio,
    recargoModo: p.recargoModo,
    recargoValor: p.recargoValor,
    recargoDiasGracia: p.recargoDiasGracia,
    prontoPagoBps: p.prontoPagoBps,
    prontoPagoDias: p.prontoPagoDias,
  };
}

/**
 * Cargos futuros que se pueden cancelar o reabrir: pendientes (o cancelados por la baja) que no tienen un pago en
 * línea abierto, porque su monto ya se le mostró a la pasarela.
 */
function sinPagoAbierto(ahora: Date): Prisma.CargoFamiliaWhereInput {
  return {
    lineas: { none: { pago: { estado: 'PENDIENTE', OR: [{ expiraEn: { gt: ahora } }, { expiraEn: null }] } } },
  };
}

/**
 * Crea el plan base (sin montos) de cada nivel en el ciclo, si no existe. Lo usan el alta de la consola y el paso
 * «Cobro» del asistente. El recargo arranca con el del colegio.
 */
export async function crearPlanesBase(
  tx: Tx,
  tenantId: string,
  ciclo: { id: string; inicia: Date },
  niveles: NivelEscolar[],
  recargo?: Pick<PlanCobroDatos, 'recargoModo' | 'recargoValor' | 'recargoDiasGracia'>,
) {
  const config = recargo ? null : await tx.configCobroColegio.findUnique({ where: { tenantId } });
  const mes = Number(fechaEnZona(ciclo.inicia, zonaEscolar()).slice(5, 7));
  const cicloId = ciclo.id;
  // Un ciclo que empieza en agosto cobra desde septiembre; uno que empieza a mitad de mes, desde el siguiente.
  const base = planBase(
    mes === 12 ? 1 : mes + 1,
    recargo ?? {
      recargoModo: config?.recargoModo ?? 'NINGUNO',
      recargoValor: config?.recargoValor ?? 0,
      recargoDiasGracia: config?.recargoDiasGracia ?? 0,
    },
  );
  const r = await tx.planCobro.createMany({
    data: [...new Set(niveles)].map((nivel) => ({
      tenantId,
      cicloId,
      nivel,
      ...aColumnas(base),
    })),
    skipDuplicates: true,
  });
  return r.count;
}

function aColumnas(p: PlanCobroDatos) {
  return {
    inscripcionCentavos: p.inscripcionCentavos,
    inscripcionVenceEn: p.inscripcionVence ? venceAlTerminar(p.inscripcionVence) : null,
    colegiaturas: p.colegiaturas,
    colegiaturaCentavos: p.colegiaturaCentavos,
    diaVencimiento: p.diaVencimiento,
    mesInicio: p.mesInicio,
    recargoModo: p.recargoModo,
    recargoValor: p.recargoValor,
    recargoDiasGracia: p.recargoDiasGracia,
    prontoPagoBps: p.prontoPagoBps,
    prontoPagoDias: p.prontoPagoDias,
  };
}

/** Los dos conceptos del catálogo que usa el plan; se crean la primera vez y siguen el monto del plan. */
async function conceptosDelPlan(tx: Tx, plan: PlanCobro) {
  const nivel = NOMBRE_NIVEL[plan.nivel] ?? plan.nivel;
  const asegurar = async (
    id: string | null,
    tipo: 'INSCRIPCION' | 'COLEGIATURA',
    nombre: string,
    monto: number,
  ): Promise<string> => {
    const existe = id ? await tx.conceptoCobro.findFirst({ where: { id, tenantId: plan.tenantId } }) : null;
    if (existe) {
      if (existe.montoCentavos !== monto || !existe.activo) {
        await tx.conceptoCobro.update({ where: { id: existe.id }, data: { montoCentavos: monto, activo: true } });
      }
      return existe.id;
    }
    const nuevo = await tx.conceptoCobro.create({
      data: { tenantId: plan.tenantId, nombre, tipo, montoCentavos: monto, nivel: plan.nivel },
      select: { id: true },
    });
    return nuevo.id;
  };
  const inscripcion = await asegurar(plan.conceptoInscripcionId, 'INSCRIPCION', `Inscripción ${nivel}`, plan.inscripcionCentavos);
  const colegiatura = await asegurar(plan.conceptoColegiaturaId, 'COLEGIATURA', `Colegiatura ${nivel}`, plan.colegiaturaCentavos);
  if (inscripcion !== plan.conceptoInscripcionId || colegiatura !== plan.conceptoColegiaturaId) {
    await tx.planCobro.update({
      where: { id: plan.id },
      data: { conceptoInscripcionId: inscripcion, conceptoColegiaturaId: colegiatura },
    });
  }
  return { INSCRIPCION: inscripcion, COLEGIATURA: colegiatura };
}

export interface ResumenGeneracion {
  creados: number;
  alumnos: number;
  porNivel: Array<{ nivel: NivelEscolar; alumnos: number; cargos: number; totalCentavos: number }>;
  /** Alumnos sin plan con montos en su nivel (no se les generó nada). */
  sinPlan: number;
}

/**
 * El disparador de la inscripción: genera los cargos del ciclo vigente que le faltan a cada alumno según el plan
 * de su nivel. Idempotente (la llave única de `CargoFamilia` y la lectura previa): llamarlo dos veces, o al cambiar
 * de grupo dentro del mismo nivel, no cambia nada. Solo alumnos activos con grupo del ciclo vigente.
 *
 * Si el alumno cambió de nivel, sus cargos futuros pendientes del plan del otro nivel se cancelan antes, para no
 * cobrar dos colegiaturas el mismo mes. Con `simular` no escribe nada y devuelve lo que crearía (vista previa).
 *
 * Corre dentro de la transacción de quien llama, con el candado de cobro del plantel.
 */
export async function generarCargosDeInscripcion(
  tx: Tx,
  tenantId: string,
  alumnoIds: string[] | 'TODOS',
  opciones: { ahora?: Date; actorId?: string | null; simular?: boolean } = {},
): Promise<ResumenGeneracion> {
  const vacio: ResumenGeneracion = { creados: 0, alumnos: 0, porNivel: [], sinPlan: 0 };
  if (alumnoIds !== 'TODOS' && alumnoIds.length === 0) return vacio;
  // Un ciclo vigente por calendario: cada alumno se cobra con el plan del ciclo de su grupo.
  const ciclos = await tx.cicloEscolar.findMany({
    where: dondeCicloVigente(tenantId),
    orderBy: ORDEN_CICLO_VIGENTE,
    select: { id: true, nombre: true, inicia: true },
  });
  let total = vacio;
  for (const ciclo of ciclos) {
    const r = await generarEnCiclo(tx, tenantId, ciclo, alumnoIds, opciones);
    total = {
      creados: total.creados + r.creados,
      alumnos: total.alumnos + r.alumnos,
      porNivel: [...total.porNivel, ...r.porNivel],
      sinPlan: total.sinPlan + r.sinPlan,
    };
  }
  return total;
}

async function generarEnCiclo(
  tx: Tx,
  tenantId: string,
  ciclo: { id: string; nombre: string; inicia: Date },
  alumnoIds: string[] | 'TODOS',
  opciones: { ahora?: Date; actorId?: string | null; simular?: boolean },
): Promise<ResumenGeneracion> {
  const ahora = opciones.ahora ?? new Date();
  const vacio: ResumenGeneracion = { creados: 0, alumnos: 0, porNivel: [], sinPlan: 0 };
  if (!opciones.simular) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cobro:${tenantId}`}))`;
  }
  const alumnos = await tx.alumno.findMany({
    where: {
      tenantId,
      activo: true,
      grupo: { cicloId: ciclo.id },
      ...(alumnoIds === 'TODOS' ? {} : { id: { in: alumnoIds } }),
    },
    select: { id: true, nivel: true },
  });
  if (!alumnos.length) return vacio;
  const planes = await tx.planCobro.findMany({ where: { tenantId, cicloId: ciclo.id } });
  const planDe = new Map(planes.map((p) => [p.nivel, p]));
  const hoy = fechaEnZona(ahora, zonaEscolar());
  const cicloInicia = fechaEnZona(ciclo.inicia, zonaEscolar());
  const ids = alumnos.map((a) => a.id);

  // Cambio de nivel: lo futuro y pendiente del plan de otro nivel ya no le toca.
  if (!opciones.simular) {
    for (const plan of planes) {
      const deOtroNivel = alumnos.filter((a) => a.nivel !== plan.nivel).map((a) => a.id);
      if (!deOtroNivel.length) continue;
      await tx.cargoFamilia.updateMany({
        where: {
          tenantId,
          alumnoId: { in: deOtroNivel },
          planCobroId: plan.id,
          estado: 'PENDIENTE',
          venceEn: { gt: ahora },
          ...sinPagoAbierto(ahora),
        },
        data: { estado: 'CANCELADO', motivoCondonacion: MOTIVO_CAMBIO_NIVEL },
      });
    }
  }

  const becas = await tx.beca.findMany({ where: { tenantId, activa: true, alumnoId: { in: ids } } });
  const becasDe = new Map<string, typeof becas>();
  for (const b of becas) becasDe.set(b.alumnoId, [...(becasDe.get(b.alumnoId) ?? []), b]);
  const mejorDescuento = (alumnoId: string, tipo: string, monto: number, vence: Date) => {
    let mejor: { id: string; descuento: number } | null = null;
    for (const b of becasDe.get(alumnoId) ?? []) {
      if (!b.tipos.includes(tipo as never)) continue;
      if (b.desde > vence || (b.hasta && b.hasta < vence)) continue;
      const d = descuentoDeBeca(monto, b.tipo as TipoBeca, b.valor);
      if (!mejor || d > mejor.descuento) mejor = { id: b.id, descuento: d };
    }
    return mejor;
  };

  const resumen = new Map<NivelEscolar, { alumnos: Set<string>; cargos: number; totalCentavos: number }>();
  const filas: Prisma.CargoFamiliaCreateManyInput[] = [];
  let sinPlan = 0;
  for (const nivel of new Set(alumnos.map((a) => a.nivel))) {
    const plan = planDe.get(nivel);
    const delNivel = alumnos.filter((a) => a.nivel === nivel);
    const tocan = plan ? cargosQueTocan(calendarioDelPlan(datosDelPlan(plan), cicloInicia), hoy) : [];
    if (!plan || !tocan.length) {
      sinPlan += delNivel.length;
      continue;
    }
    // En la simulación no se crean conceptos: si no existen, ningún alumno tiene esos cargos todavía.
    const conceptos = opciones.simular
      ? { INSCRIPCION: plan.conceptoInscripcionId, COLEGIATURA: plan.conceptoColegiaturaId }
      : await conceptosDelPlan(tx, plan);
    const conceptoIds = [conceptos.INSCRIPCION, conceptos.COLEGIATURA].filter((x): x is string => Boolean(x));
    const existentes = conceptoIds.length
      ? await tx.cargoFamilia.findMany({
          where: {
            tenantId,
            cicloId: ciclo.id,
            alumnoId: { in: delNivel.map((a) => a.id) },
            conceptoId: { in: conceptoIds },
          },
          select: { alumnoId: true, conceptoId: true, periodo: true },
        })
      : [];
    const ya = new Set(existentes.map((c) => `${c.alumnoId}|${c.conceptoId}|${c.periodo}`));
    for (const a of delNivel) {
      for (const c of tocan) {
        const conceptoId = conceptos[c.tipo];
        if (conceptoId && ya.has(`${a.id}|${conceptoId}|${c.periodo}`)) continue;
        const venceEn = venceAlTerminar(c.vence);
        const beca = mejorDescuento(a.id, c.tipo, c.montoCentavos, venceEn);
        filas.push({
          tenantId,
          alumnoId: a.id,
          conceptoId: conceptoId ?? '',
          cicloId: ciclo.id,
          descripcion: descripcionDelCargo(c, ciclo.nombre),
          periodo: c.periodo,
          montoCentavos: c.montoCentavos,
          descuentoCentavos: beca?.descuento ?? 0,
          becaId: beca?.id ?? null,
          venceEn,
          planCobroId: plan.id,
          creadoPorId: opciones.actorId ?? null,
          ...(beca && beca.descuento >= c.montoCentavos
            ? { estado: 'CONDONADO' as const, motivoCondonacion: MOTIVO_BECA_COMPLETA }
            : {}),
        });
        const r = resumen.get(nivel) ?? { alumnos: new Set<string>(), cargos: 0, totalCentavos: 0 };
        r.alumnos.add(a.id);
        r.cargos++;
        r.totalCentavos += c.montoCentavos - (beca?.descuento ?? 0);
        resumen.set(nivel, r);
      }
    }
  }
  let creados = filas.length;
  if (!opciones.simular && filas.length) {
    creados = (await tx.cargoFamilia.createMany({ data: filas, skipDuplicates: true })).count;
  }
  return {
    creados,
    alumnos: new Set(filas.map((f) => f.alumnoId)).size,
    porNivel: [...resumen].map(([nivel, r]) => ({
      nivel,
      alumnos: r.alumnos.size,
      cargos: r.cargos,
      totalCentavos: r.totalCentavos,
    })),
    sinPlan,
  };
}

/**
 * La baja: se cancelan los cargos futuros pendientes (vencen después de hoy) y se quedan los vencidos, que la
 * familia sigue debiendo. Un cargo con un pago en línea abierto no se toca.
 */
export async function cancelarCargosPorBaja(tx: Tx, tenantId: string, alumnoId: string, ahora = new Date()) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cobro:${tenantId}`}))`;
  const r = await tx.cargoFamilia.updateMany({
    where: { tenantId, alumnoId, estado: 'PENDIENTE', venceEn: { gt: ahora }, ...sinPagoAbierto(ahora) },
    data: { estado: 'CANCELADO', motivoCondonacion: MOTIVO_BAJA },
  });
  return r.count;
}

/** El reingreso: lo que la baja canceló y todavía no vence vuelve a pendiente; lo demás lo genera el plan. */
export async function reabrirCargosPorReingreso(tx: Tx, tenantId: string, alumnoId: string, ahora = new Date()) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cobro:${tenantId}`}))`;
  const r = await tx.cargoFamilia.updateMany({
    where: { tenantId, alumnoId, estado: 'CANCELADO', motivoCondonacion: MOTIVO_BAJA, venceEn: { gt: ahora } },
    data: { estado: 'PENDIENTE', motivoCondonacion: null },
  });
  return r.count;
}

/**
 * Planes de cobro por nivel (pantalla del paso «Cobro» y de cobranza) y «Generar cargos que faltan».
 */
@Injectable()
export class PlanCobroService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bitacora: BitacoraService,
  ) {}

  private exigir(actor: UsuarioActual) {
    if (!ROLES.includes(actor.rol)) {
      throw new ForbiddenException('El plan de cobro lo maneja administración o dirección.');
    }
  }

  /** Los ciclos vigentes del plantel, uno por calendario, el escolar primero. */
  private async ciclosVigentes(tenantId: string) {
    const ciclos = await this.prisma.cicloEscolar.findMany({
      where: dondeCicloVigente(tenantId),
      orderBy: ORDEN_CICLO_VIGENTE,
      select: { id: true, nombre: true, inicia: true, calendario: true },
    });
    if (!ciclos.length) throw new NotFoundException('No hay ciclo vigente: créalo en «Ciclos y grupos».');
    return ciclos;
  }

  /**
   * Los planes de los ciclos vigentes (uno por calendario), uno por nivel con grupos (el plan base se crea si
   * falta), con su calendario de vencimientos, el ejemplo de una familia con 2 hijos y cuántos alumnos activos tiene
   * el nivel. Universidad sale con el ciclo de su calendario; `ciclo` es el principal, para quien solo lee uno.
   */
  async planes(tenantId: string, actor: UsuarioActual) {
    this.exigir(actor);
    const ciclos = await this.ciclosVigentes(tenantId);
    const porCiclo = await Promise.all(ciclos.map((c) => this.planesDelCiclo(tenantId, c)));
    const orden = Object.keys(NOMBRE_NIVEL);
    return {
      ciclo: porCiclo[0].ciclo,
      ciclos: porCiclo.map((p) => p.ciclo),
      planes: porCiclo.flatMap((p) => p.planes).sort((a, b) => orden.indexOf(a.nivel) - orden.indexOf(b.nivel)),
    };
  }

  private async planesDelCiclo(tenantId: string, ciclo: { id: string; nombre: string; inicia: Date; calendario: string }) {
    const niveles = await this.prisma.grupoEscolar.findMany({
      where: { tenantId, cicloId: ciclo.id, archivadoEn: null },
      distinct: ['nivel'],
      select: { nivel: true },
    });
    if (niveles.length) {
      await this.prisma.$transaction((tx) => crearPlanesBase(tx, tenantId, ciclo, niveles.map((n) => n.nivel)));
    }
    const [planes, alumnos] = await Promise.all([
      this.prisma.planCobro.findMany({ where: { tenantId, cicloId: ciclo.id } }),
      this.prisma.alumno.groupBy({
        by: ['nivel'],
        where: { tenantId, activo: true, grupo: { cicloId: ciclo.id } },
        _count: { _all: true },
      }),
    ]);
    const cicloInicia = fechaEnZona(ciclo.inicia, zonaEscolar());
    return {
      ciclo: { id: ciclo.id, nombre: ciclo.nombre, inicia: cicloInicia, calendario: ciclo.calendario },
      planes: planes.map((p) => {
        const datos = datosDelPlan(p);
        return {
          id: p.id,
          nivel: p.nivel,
          cicloNombre: ciclo.nombre,
          ...datos,
          alumnosActivos: alumnos.find((a) => a.nivel === p.nivel)?._count._all ?? 0,
          calendario: calendarioDelPlan(datos, cicloInicia),
          ejemplo: ejemploFamilia(datos, 2),
        };
      }),
    };
  }

  /** Guarda el plan de un nivel. Los cargos ya generados no cambian: el monto nuevo aplica a los que se generen. */
  async guardar(tenantId: string, actor: UsuarioActual, planId: string, dto: Record<string, unknown>) {
    this.exigir(actor);
    const plan = await this.prisma.planCobro.findFirst({ where: { id: planId, tenantId } });
    if (!plan) throw new NotFoundException('Plan no encontrado');
    const r = validarPlan(dto ?? {}, datosDelPlan(plan));
    if (!r.ok) throw new BadRequestException(r.error);
    await this.prisma.planCobro.update({ where: { id: plan.id }, data: aColumnas(r.valor) });
    await this.registrar(tenantId, actor, 'plan-cobro.guardar', { planId, nivel: plan.nivel });
    return (await this.planes(tenantId, actor)).planes.find((p) => p.id === plan.id);
  }

  /**
   * «Generar cargos que faltan» para los alumnos que ya existían antes del plan. Sin `confirmar`, solo la vista
   * previa (cuántos cargos y cuánto por nivel); con `confirmar`, los crea en una transacción.
   */
  async faltantes(tenantId: string, actor: UsuarioActual, confirmar: boolean, ahora = new Date()) {
    this.exigir(actor);
    await this.ciclosVigentes(tenantId);
    if (!confirmar) {
      const r = await this.prisma.$transaction((tx) =>
        generarCargosDeInscripcion(tx, tenantId, 'TODOS', { ahora, simular: true }),
      );
      return { confirmado: false, ...r };
    }
    const r = await this.prisma.$transaction(
      (tx) => generarCargosDeInscripcion(tx, tenantId, 'TODOS', { ahora, actorId: actor.id }),
      { timeout: 60_000 },
    );
    await this.registrar(tenantId, actor, 'plan-cobro.faltantes', { creados: r.creados, alumnos: r.alumnos });
    return { confirmado: true, ...r };
  }

  private async registrar(tenantId: string, actor: UsuarioActual, accion: string, detalle: unknown) {
    await this.bitacora
      .registrar({
        usuario: actor,
        tenantId: actor.tenantId ?? tenantId,
        accion,
        metodo: 'SERVICIO',
        ruta: `/api/tenants/${tenantId}/colegiaturas/planes`,
        exito: true,
        codigo: 200,
        duracionMs: 0,
        detalle,
      })
      .catch(() => undefined);
  }
}
