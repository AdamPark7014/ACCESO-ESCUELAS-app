/**
 * Bloque 5: la póliza del periodo (créditos inscritos × precio por crédito, menos la beca) y el bloqueo por adeudo.
 * Son funciones de transacción: las llama la inscripción, la baja y el cierre de secciones, con el candado de cobro
 * del plantel, para que dos movimientos del mismo alumno no dejen la póliza a medias.
 */
import type { Prisma } from '@prisma/client';
import { descuentoDeBeca, type TipoBeca } from '../dominio/colegiaturas';
import { ventanaDelDia, fechaEnZona, zonaEscolar } from '../dominio/zona-escolar';
import { montoDePoliza } from './reglas-inscripcion';

type Tx = Prisma.TransactionClient;

export const NOMBRE_CONCEPTO_CREDITOS = 'Créditos Universidad';
const MOTIVO_SIN_CREDITOS = 'Sin créditos inscritos';
const MOTIVO_AJUSTE = 'Ajuste de créditos';

/** Créditos vigentes del alumno en el periodo (secciones INSCRITO no canceladas). */
export async function creditosInscritos(tx: Tx, alumnoId: string, periodoId: string): Promise<number> {
  const filas = await tx.inscripcionSeccion.findMany({
    where: { alumnoId, estado: 'INSCRITO', curso: { periodoId, estado: { not: 'CANCELADA' } } },
    select: { curso: { select: { creditos: true } } },
  });
  return filas.reduce((s, f) => s + (f.curso.creditos ?? 0), 0);
}

/** El precio por crédito que le toca: el de su carrera o el del plan de cobro de universidad del ciclo. */
export async function precioPorCredito(
  tx: Tx,
  tenantId: string,
  alumnoId: string,
  cicloId: string,
): Promise<{ precio: number; planCobroId: string | null }> {
  const alumno = await tx.alumno.findFirst({
    where: { id: alumnoId, tenantId },
    select: {
      planEstudios: { select: { programa: { select: { precioCreditoCentavos: true } } } },
      grupo: { select: { programa: { select: { precioCreditoCentavos: true } } } },
    },
  });
  const plan = await tx.planCobro.findFirst({
    where: { tenantId, cicloId, nivel: 'UNIVERSIDAD' },
    select: { id: true, precioCreditoCentavos: true },
  });
  const deCarrera =
    alumno?.planEstudios?.programa.precioCreditoCentavos ?? alumno?.grupo?.programa?.precioCreditoCentavos ?? null;
  return { precio: deCarrera ?? plan?.precioCreditoCentavos ?? 0, planCobroId: plan?.id ?? null };
}

async function conceptoCreditos(tx: Tx, tenantId: string, planCobroId: string | null): Promise<string> {
  if (planCobroId) {
    const plan = await tx.planCobro.findUnique({ where: { id: planCobroId }, select: { conceptoCreditosId: true } });
    if (plan?.conceptoCreditosId) {
      const c = await tx.conceptoCobro.findFirst({ where: { id: plan.conceptoCreditosId, tenantId }, select: { id: true } });
      if (c) return c.id;
    }
  }
  const existe = await tx.conceptoCobro.findFirst({
    where: { tenantId, nombre: NOMBRE_CONCEPTO_CREDITOS },
    select: { id: true },
  });
  const id =
    existe?.id ??
    (
      await tx.conceptoCobro.create({
        // COLEGIATURA para que la beca de colegiatura aplique igual que en K-12.
        data: { tenantId, nombre: NOMBRE_CONCEPTO_CREDITOS, tipo: 'COLEGIATURA', montoCentavos: 0, nivel: 'UNIVERSIDAD' },
        select: { id: true },
      })
    ).id;
  if (planCobroId) await tx.planCobro.update({ where: { id: planCobroId }, data: { conceptoCreditosId: id } });
  return id;
}

export interface ResultadoPoliza {
  creditos: number;
  precioCreditoCentavos: number;
  /** Bruto (créditos × precio). */
  totalCentavos: number;
  /** Lo que ya está pagado o condonado de la póliza de este periodo (bruto). */
  cubiertoCentavos: number;
  /** Lo que quedó pendiente después del recálculo (neto de beca). */
  pendienteCentavos: number;
  /** Si bajó de créditos después de pagar: lo que caja le debe devolver o abonar. */
  saldoAFavorCentavos: number;
  cargos: Array<{ id: string; periodo: string; montoCentavos: number; descuentoCentavos: number; estado: string }>;
  /** false si no hay precio por crédito (nada que cobrar) o ya cerraron las altas y bajas. */
  recalculada: boolean;
}

/**
 * Deja la póliza del periodo igual a los créditos inscritos hoy. Un cargo pendiente sin pago en línea abierto se
 * ajusta (o se cancela si ya no lleva créditos); si ya pagó y subió de créditos, nace un cargo por la diferencia;
 * si bajó, se informa el saldo a favor (no se toca lo pagado). Después del cierre de altas y bajas no cambia nada.
 */
export async function recalcularPoliza(
  tx: Tx,
  tenantId: string,
  alumnoId: string,
  periodoId: string,
  opciones: { ahora?: Date; actorId?: string | null } = {},
): Promise<ResultadoPoliza> {
  const ahora = opciones.ahora ?? new Date();
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cobro:${tenantId}`}))`;
  const periodo = await tx.periodoLectivo.findFirst({
    where: { id: periodoId, tenantId },
    select: { id: true, clave: true, nombre: true, cicloId: true, altasBajasCierra: true },
  });
  if (!periodo) throw new Error('Periodo no encontrado');
  const creditos = await creditosInscritos(tx, alumnoId, periodoId);
  const { precio, planCobroId } = await precioPorCredito(tx, tenantId, alumnoId, periodo.cicloId);
  const total = montoDePoliza(creditos, precio);

  const conceptoId = precio > 0 || creditos > 0 ? await conceptoCreditos(tx, tenantId, planCobroId) : null;
  const leer = () =>
    conceptoId
      ? tx.cargoFamilia.findMany({
          where: {
            tenantId,
            alumnoId,
            conceptoId,
            cicloId: periodo.cicloId,
            OR: [{ periodo: periodo.clave }, { periodo: { startsWith: `${periodo.clave}·` } }],
          },
          select: {
            id: true,
            periodo: true,
            montoCentavos: true,
            descuentoCentavos: true,
            estado: true,
            lineas: { select: { pago: { select: { estado: true, expiraEn: true } } } },
          },
          orderBy: { creadoEn: 'asc' },
        })
      : Promise.resolve([]);
  const cargos = await leer();
  const resultado = (recalculada: boolean, lista: typeof cargos): ResultadoPoliza => {
    const vivos = lista.filter((c) => c.estado !== 'CANCELADO');
    const cubierto = vivos.filter((c) => c.estado !== 'PENDIENTE').reduce((s, c) => s + c.montoCentavos, 0);
    const pendiente = vivos
      .filter((c) => c.estado === 'PENDIENTE')
      .reduce((s, c) => s + c.montoCentavos - c.descuentoCentavos, 0);
    const comprometido = vivos.reduce((s, c) => s + c.montoCentavos, 0);
    return {
      creditos,
      precioCreditoCentavos: precio,
      totalCentavos: total,
      cubiertoCentavos: cubierto,
      pendienteCentavos: pendiente,
      saldoAFavorCentavos: Math.max(0, comprometido - total),
      cargos: vivos.map((c) => ({
        id: c.id,
        periodo: c.periodo,
        montoCentavos: c.montoCentavos,
        descuentoCentavos: c.descuentoCentavos,
        estado: c.estado,
      })),
      recalculada,
    };
  };
  if (!conceptoId || ahora > periodo.altasBajasCierra) return resultado(false, cargos);

  const pagoAbierto = (c: (typeof cargos)[number]) =>
    c.lineas.some((l) => l.pago.estado === 'PENDIENTE' && (!l.pago.expiraEn || l.pago.expiraEn > ahora));
  const vivos = cargos.filter((c) => c.estado !== 'CANCELADO');
  const fijos = vivos.filter((c) => c.estado !== 'PENDIENTE' || pagoAbierto(c));
  const editables = vivos.filter((c) => c.estado === 'PENDIENTE' && !pagoAbierto(c));
  const restante = total - fijos.reduce((s, c) => s + c.montoCentavos, 0);

  const venceEn = new Date(ventanaDelDia(fechaEnZona(periodo.altasBajasCierra, zonaEscolar()), zonaEscolar()).fin.getTime() - 1000);
  const descuento = await descuentoDeBecaVigente(tx, tenantId, alumnoId, Math.max(restante, 0), venceEn);
  const [primero, ...sobran] = editables;
  for (const c of sobran) {
    await tx.cargoFamilia.update({ where: { id: c.id }, data: { estado: 'CANCELADO', motivoCondonacion: MOTIVO_AJUSTE } });
  }
  if (primero) {
    if (restante > 0) {
      await tx.cargoFamilia.update({
        where: { id: primero.id },
        data: {
          montoCentavos: restante,
          descuentoCentavos: descuento.descuento,
          becaId: descuento.becaId,
          descripcion: descripcion(periodo.nombre, creditos),
          venceEn,
        },
      });
    } else {
      await tx.cargoFamilia.update({
        where: { id: primero.id },
        data: { estado: 'CANCELADO', motivoCondonacion: MOTIVO_SIN_CREDITOS },
      });
    }
  } else if (restante > 0) {
    // Primer cargo con la clave del periodo; las diferencias después de pagar, «2027-1·2», «2027-1·3»…
    const usados = new Set(cargos.map((c) => c.periodo));
    let clave = periodo.clave;
    for (let n = 2; usados.has(clave); n++) clave = `${periodo.clave}·${n}`;
    await tx.cargoFamilia.create({
      data: {
        tenantId,
        alumnoId,
        conceptoId,
        cicloId: periodo.cicloId,
        descripcion: fijos.length ? `${MOTIVO_AJUSTE} · ${descripcion(periodo.nombre, creditos)}` : descripcion(periodo.nombre, creditos),
        periodo: clave,
        montoCentavos: restante,
        descuentoCentavos: descuento.descuento,
        becaId: descuento.becaId,
        venceEn,
        planCobroId,
        creadoPorId: opciones.actorId ?? null,
      },
    });
  }
  return resultado(true, await leer());
}

const descripcion = (periodo: string, creditos: number) =>
  `Póliza ${periodo} · ${creditos} ${creditos === 1 ? 'crédito' : 'créditos'}`;

async function descuentoDeBecaVigente(tx: Tx, tenantId: string, alumnoId: string, monto: number, vence: Date) {
  const becas = await tx.beca.findMany({ where: { tenantId, alumnoId, activa: true } });
  let mejor = { descuento: 0, becaId: null as string | null };
  for (const b of becas) {
    if (!b.tipos.includes('COLEGIATURA' as never)) continue;
    if (b.desde > vence || (b.hasta && b.hasta < vence)) continue;
    const d = Math.min(monto, descuentoDeBeca(monto, b.tipo as TipoBeca, b.valor));
    if (d > mejor.descuento) mejor = { descuento: d, becaId: b.id };
  }
  return mejor;
}

/**
 * El bloqueo por adeudo sigue al estado de cuenta: con algún cargo vencido sin pagar se pone (uno solo, automático)
 * y al quedar al corriente se libera. Devuelve si quedó bloqueado.
 */
export async function sincronizarBloqueoAdeudo(
  tx: Tx,
  tenantId: string,
  alumnoId: string,
  ahora = new Date(),
): Promise<boolean> {
  const vencidos = await tx.cargoFamilia.findMany({
    where: { tenantId, alumnoId, estado: 'PENDIENTE', venceEn: { lt: ahora } },
    select: { montoCentavos: true, descuentoCentavos: true },
  });
  const debe = vencidos.reduce((s, c) => s + c.montoCentavos - c.descuentoCentavos, 0);
  const activo = await tx.bloqueoAlumno.findFirst({
    where: { tenantId, alumnoId, motivo: 'ADEUDO', automatico: true, liberadoEn: null },
    select: { id: true, descripcion: true },
  });
  if (debe > 0) {
    const texto = `Tienes ${pesos(debe)} vencidos. Paga en línea o en caja; el bloqueo se quita solo al quedar al corriente.`;
    if (!activo) {
      await tx.bloqueoAlumno.create({
        data: { tenantId, alumnoId, motivo: 'ADEUDO', automatico: true, descripcion: texto },
      });
    } else if (activo.descripcion !== texto) {
      await tx.bloqueoAlumno.update({ where: { id: activo.id }, data: { descripcion: texto } });
    }
    return true;
  }
  if (activo) await tx.bloqueoAlumno.update({ where: { id: activo.id }, data: { liberadoEn: ahora } });
  return false;
}

export function pesos(centavos: number): string {
  return (centavos / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
}
