/**
 * Caja: quién puede anular un cobro y cómo se arma el corte del día.
 *
 * Dominio puro, sin Prisma ni Nest: el servicio le pasa filas y fechas y aquí
 * se decide. Así las dos reglas que mueven dinero (quién anula, qué cuenta en
 * el corte) se prueban sin base de datos.
 */

/** Lo que pasa por la ventanilla del colegio. Lo demás entró por la pasarela. */
export const MEDIOS_DE_CAJA = ['EFECTIVO', 'TERMINAL', 'TRANSFERENCIA'] as const;
export const MEDIOS_EN_LINEA = ['STRIPE', 'MERCADOPAGO'] as const;
export type MedioDeCaja = (typeof MEDIOS_DE_CAJA)[number];
export type MedioEnLinea = (typeof MEDIOS_EN_LINEA)[number];
export type MedioPago = MedioDeCaja | MedioEnLinea;
/** El orden en que se enseñan en el corte: primero lo que está en el cajón. */
export const ORDEN_DE_MEDIOS: readonly MedioPago[] = [
  'EFECTIVO',
  'TERMINAL',
  'TRANSFERENCIA',
  'STRIPE',
  'MERCADOPAGO',
];

export function esMedioDeCaja(medio: string): medio is MedioDeCaja {
  return (MEDIOS_DE_CAJA as readonly string[]).includes(medio);
}

/** Mínimo de letras del motivo de una anulación: el mismo que pide condonar. */
export const MINIMO_MOTIVO_ANULACION = 8;

export interface PagoParaAnular {
  medio: string;
  estado: string;
  /** Quién lo cobró (en caja es la cajera; en línea, la familia). */
  usuarioId: string | null;
  pagadoEn: Date | null;
}

export interface QuienAnula {
  id: string;
  /** El rol de la cuenta, aunque entre «como» otro (caja entra como dirección). */
  rolReal: string;
}

export type PuedeAnular = { puede: true } | { puede: false; razon: string };

/**
 * ¿Puede esta persona anular este cobro?
 *
 * - Solo un cobro vigente de ventanilla. Uno en línea se devuelve desde la
 *   pasarela (Stripe o Mercado Pago), no se «borra» aquí.
 * - Administración, dirección y rectoría anulan cualquiera de esos.
 * - La caja solo anula lo SUYO y del MISMO DÍA: la cajera se equivoca y lo
 *   corrige antes de cerrar su corte; corregir el de ayer o el de una
 *   compañera es una decisión de quien supervisa. (Regla puesta por la
 *   coordinación; Adam decide si la quiere más abierta o más cerrada.)
 */
export function puedeAnularCobro(
  quien: QuienAnula,
  pago: PagoParaAnular,
  hoy: string,
  diaDe: (instante: Date) => string,
): PuedeAnular {
  if (pago.estado === 'ANULADO') return { puede: false, razon: 'Este cobro ya está anulado.' };
  if (pago.estado !== 'PAGADO') {
    return { puede: false, razon: 'Solo se anula un cobro ya registrado.' };
  }
  if (!esMedioDeCaja(pago.medio)) {
    return {
      puede: false,
      razon: 'Un pago en línea se devuelve desde la pasarela, no se anula en caja.',
    };
  }
  if (quien.rolReal !== 'CAJA') return { puede: true };
  if (pago.usuarioId !== quien.id) {
    return {
      puede: false,
      razon: 'La caja solo anula sus propios cobros. Pide a administración o dirección que lo anule.',
    };
  }
  if (!pago.pagadoEn || diaDe(pago.pagadoEn) !== hoy) {
    return {
      puede: false,
      razon: 'La caja solo anula cobros de hoy. Pide a administración o dirección que lo anule.',
    };
  }
  return { puede: true };
}

/* ── Corte del día ───────────────────────────────────────────────────── */

export interface PagoParaCorte {
  id: string;
  medio: MedioPago;
  estado: 'PAGADO' | 'ANULADO';
  montoCentavos: number;
  pagadoEn: Date | null;
  anuladoEn: Date | null;
  usuarioId: string | null;
}

export interface FilaPorMedio {
  medio: MedioPago;
  pagos: number;
  centavos: number;
  /** Lo que salió hoy por cobros de OTROS días que se anularon hoy. */
  devueltoCentavos: number;
  netoCentavos: number;
}

export interface FilaPorCajero {
  cajeroId: string | null;
  pagos: number;
  centavos: number;
  efectivoCentavos: number;
}

export interface CorteArmado<P extends PagoParaCorte> {
  /** Lo que cuenta como cobrado ese día (también lo que se anuló DESPUÉS: ese día sí entró). */
  cobrados: Array<P & { anuladoDespues: boolean }>;
  /** Lo anulado ese día, aparte. `deOtroDia`: se cobró antes y hoy se devolvió. */
  anulados: Array<P & { deOtroDia: boolean }>;
  porMedio: FilaPorMedio[];
  porCajero: FilaPorCajero[];
  totales: {
    pagos: number;
    cobradoCentavos: number;
    enCajaCentavos: number;
    enLineaCentavos: number;
    devueltoCentavos: number;
    netoCajaCentavos: number;
    anulados: { pagos: number; centavos: number };
  };
}

/**
 * El corte de un día, medido como una foto al terminar ese día.
 *
 * Un cobro anulado MÁS TARDE sigue contando en el día en que entró: si no, el
 * corte del lunes cambiaría el jueves y ya no serviría para auditar. La
 * anulación se ve en el corte del día en que se hizo, en «anulados», y si el
 * cobro era de otro día se descuenta del neto de ese medio (el dinero se
 * devolvió hoy).
 */
export function armarCorte<P extends PagoParaCorte>(
  pagos: readonly P[],
  ventana: { inicio: Date; fin: Date },
): CorteArmado<P> {
  const dentro = (d: Date | null) => !!d && d >= ventana.inicio && d < ventana.fin;
  const cobrados: CorteArmado<P>['cobrados'] = [];
  const anulados: CorteArmado<P>['anulados'] = [];
  for (const p of pagos) {
    const anuladoHoy = p.estado === 'ANULADO' && dentro(p.anuladoEn);
    if (anuladoHoy) anulados.push({ ...p, deOtroDia: !dentro(p.pagadoEn) });
    if (!dentro(p.pagadoEn)) continue;
    if (p.estado === 'PAGADO') cobrados.push({ ...p, anuladoDespues: false });
    else if (p.estado === 'ANULADO' && p.anuladoEn && p.anuladoEn >= ventana.fin) {
      cobrados.push({ ...p, anuladoDespues: true });
    }
  }
  const orden = (a: { pagadoEn: Date | null }, b: { pagadoEn: Date | null }) =>
    (a.pagadoEn?.getTime() ?? 0) - (b.pagadoEn?.getTime() ?? 0);
  cobrados.sort(orden);
  anulados.sort((a, b) => (a.anuladoEn?.getTime() ?? 0) - (b.anuladoEn?.getTime() ?? 0));

  const porMedio: FilaPorMedio[] = [];
  for (const medio of ORDEN_DE_MEDIOS) {
    const delMedio = cobrados.filter((p) => p.medio === medio);
    const centavos = delMedio.reduce((s, p) => s + p.montoCentavos, 0);
    const devueltoCentavos = anulados
      .filter((p) => p.medio === medio && p.deOtroDia)
      .reduce((s, p) => s + p.montoCentavos, 0);
    // Los de caja salen siempre (un renglón en cero también informa); los de línea, solo si hubo.
    if (!esMedioDeCaja(medio) && delMedio.length === 0) continue;
    porMedio.push({
      medio,
      pagos: delMedio.length,
      centavos,
      devueltoCentavos,
      netoCentavos: centavos - devueltoCentavos,
    });
  }

  const cajeros = new Map<string | null, FilaPorCajero>();
  for (const p of cobrados) {
    if (!esMedioDeCaja(p.medio)) continue;
    const fila = cajeros.get(p.usuarioId) ?? {
      cajeroId: p.usuarioId,
      pagos: 0,
      centavos: 0,
      efectivoCentavos: 0,
    };
    fila.pagos += 1;
    fila.centavos += p.montoCentavos;
    if (p.medio === 'EFECTIVO') fila.efectivoCentavos += p.montoCentavos;
    cajeros.set(p.usuarioId, fila);
  }

  const enCajaCentavos = porMedio
    .filter((f) => esMedioDeCaja(f.medio))
    .reduce((s, f) => s + f.centavos, 0);
  const enLineaCentavos = porMedio
    .filter((f) => !esMedioDeCaja(f.medio))
    .reduce((s, f) => s + f.centavos, 0);
  const devueltoCentavos = porMedio
    .filter((f) => esMedioDeCaja(f.medio))
    .reduce((s, f) => s + f.devueltoCentavos, 0);
  return {
    cobrados,
    anulados,
    porMedio,
    porCajero: [...cajeros.values()].sort((a, b) => b.centavos - a.centavos),
    totales: {
      pagos: cobrados.length,
      cobradoCentavos: enCajaCentavos + enLineaCentavos,
      enCajaCentavos,
      enLineaCentavos,
      devueltoCentavos,
      netoCajaCentavos: enCajaCentavos - devueltoCentavos,
      anulados: {
        pagos: anulados.length,
        centavos: anulados.reduce((s, p) => s + p.montoCentavos, 0),
      },
    },
  };
}
