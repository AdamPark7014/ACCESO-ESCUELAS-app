/**
 * Colegiaturas, inscripciones y demás cobros del colegio a las familias. Puro.
 *
 * Decisión de Adam (02-12-2026): la plataforma cobra en línea a nombre del
 * colegio (Stripe Connect con cargos directos en la cuenta del colegio y
 * Mercado Pago Marketplace) y se queda con una comisión pequeña (1 % por
 * omisión) en el mismo cobro. La comisión de la pasarela la paga la cuenta del
 * colegio, como cualquier comercio; la nuestra es aparte y configurable.
 *
 * Todo en centavos enteros. Ningún monto viene del navegador: se calcula aquí
 * con lo que está guardado.
 */

export type RecargoModo = 'NINGUNO' | 'FIJO' | 'PORCENTAJE';

export interface ReglaRecargo {
  modo: RecargoModo;
  /** FIJO: centavos. PORCENTAJE: puntos base (500 = 5 %). */
  valor: number;
  /** Días después del vencimiento sin recargo. */
  diasGracia: number;
  /** Si se cobra otra vez por cada mes de atraso (si no, una sola vez). */
  mensual: boolean;
  /** Tope del recargo acumulado, en puntos base del monto (0 = sin tope). */
  topeBps: number;
}

export interface CargoParaCobrar {
  montoCentavos: number;
  descuentoCentavos: number;
  venceEn: Date;
  aplicaRecargo: boolean;
}

export interface Desglose {
  baseCentavos: number;
  descuentoCentavos: number;
  recargoCentavos: number;
  totalCentavos: number;
  vencido: boolean;
  /** Meses de atraso que se cobran (0 si está en gracia o al corriente). */
  mesesRecargo: number;
}

const DIA = 86_400_000;

/** Meses completos (o empezados) de atraso después de la gracia. */
export function mesesDeAtraso(venceEn: Date, ahora: Date, diasGracia: number): number {
  const desde = venceEn.getTime() + Math.max(0, diasGracia) * DIA;
  if (ahora.getTime() <= desde) return 0;
  // Un mes = 30 días: lo que dice el reglamento típico y no depende del calendario.
  return Math.ceil((ahora.getTime() - desde) / (30 * DIA));
}

/** Lo que cuesta pagar este cargo hoy: base menos beca más recargo. */
export function desglosar(cargo: CargoParaCobrar, regla: ReglaRecargo, ahora: Date): Desglose {
  const base = Math.max(0, Math.trunc(cargo.montoCentavos));
  const descuento = Math.min(base, Math.max(0, Math.trunc(cargo.descuentoCentavos)));
  const neto = base - descuento;
  const vencido = ahora.getTime() > cargo.venceEn.getTime();
  let meses = 0;
  let recargo = 0;
  if (cargo.aplicaRecargo && regla.modo !== 'NINGUNO' && regla.valor > 0 && neto > 0) {
    meses = mesesDeAtraso(cargo.venceEn, ahora, regla.diasGracia);
    if (meses > 0) {
      const veces = regla.mensual ? meses : 1;
      const una =
        regla.modo === 'FIJO'
          ? Math.trunc(regla.valor)
          : Math.round((neto * Math.trunc(regla.valor)) / 10_000);
      recargo = una * veces;
      if (regla.topeBps > 0)
        recargo = Math.min(recargo, Math.round((neto * regla.topeBps) / 10_000));
      if (!regla.mensual) meses = 1;
    }
  }
  return {
    baseCentavos: base,
    descuentoCentavos: descuento,
    recargoCentavos: recargo,
    totalCentavos: neto + recargo,
    vencido,
    mesesRecargo: meses,
  };
}

export type TipoBeca = 'PORCENTAJE' | 'MONTO';

/** Descuento de una beca sobre un monto. PORCENTAJE en puntos base (5000 = 50 %). */
export function descuentoDeBeca(montoCentavos: number, tipo: TipoBeca, valor: number): number {
  const m = Math.max(0, Math.trunc(montoCentavos));
  if (tipo === 'PORCENTAJE')
    return Math.min(m, Math.round((m * Math.min(10_000, Math.max(0, valor))) / 10_000));
  return Math.min(m, Math.max(0, Math.trunc(valor)));
}

/**
 * La comisión de la plataforma sobre un cobro en línea. Redondeo hacia abajo:
 * a favor del colegio. Nunca más que el cobro.
 */
export function comisionCentavos(totalCentavos: number, bps: number, minimoCentavos = 0): number {
  const t = Math.max(0, Math.trunc(totalCentavos));
  if (t === 0 || bps <= 0) return 0;
  return Math.min(t, Math.max(Math.trunc(minimoCentavos), Math.floor((t * bps) / 10_000)));
}

/**
 * Parte un cargo en parcialidades iguales; los centavos que sobran van a la
 * primera, para que la suma sea exacta.
 */
export function partirEnParcialidades(
  montoCentavos: number,
  partes: number,
  primerVence: Date,
  cadaDias: number | 'MES',
): Array<{ parcialidad: number; montoCentavos: number; venceEn: Date }> {
  const n = Math.trunc(partes);
  if (!(n >= 2 && n <= 24)) throw new Error('De 2 a 24 parcialidades.');
  const m = Math.trunc(montoCentavos);
  const cada = Math.floor(m / n);
  const sobra = m - cada * n;
  return Array.from({ length: n }, (_, i) => {
    const vence = new Date(primerVence);
    if (cadaDias === 'MES') {
      // 31 de enero + 1 mes = 28/29 de febrero, no 3 de marzo.
      const dia = primerVence.getUTCDate();
      vence.setUTCDate(1);
      vence.setUTCMonth(primerVence.getUTCMonth() + i);
      const ultimo = new Date(
        Date.UTC(vence.getUTCFullYear(), vence.getUTCMonth() + 1, 0),
      ).getUTCDate();
      vence.setUTCDate(Math.min(dia, ultimo));
    } else vence.setTime(primerVence.getTime() + i * cadaDias * DIA);
    return { parcialidad: i + 1, montoCentavos: cada + (i === 0 ? sobra : 0), venceEn: vence };
  });
}

/** «R-000123»: folio de recibo legible, consecutivo por colegio. */
export function folioRecibo(n: number): string {
  return `R-${String(Math.max(0, Math.trunc(n))).padStart(6, '0')}`;
}

/** «2026-09» → válido. Periodos de cobro mensuales (vacío = cobro único). */
export function periodoValido(p: string): boolean {
  return p === '' || /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
}
