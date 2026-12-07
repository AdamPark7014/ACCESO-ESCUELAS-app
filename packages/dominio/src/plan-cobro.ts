/**
 * Plan de cobro ligado a la inscripción (bloque 4, 07-12-2026). Puro.
 *
 * Ningún cargo se captura a mano: al inscribir a un alumno en un grupo nacen su inscripción y sus colegiaturas
 * según el plan de su nivel. Aquí vive el calendario que sale de un plan, qué cargos le tocan a quien entra a
 * medio ciclo, el descuento por pronto pago y el ejemplo que ve la escuela («una familia con 2 hijos paga…»).
 *
 * Todo en centavos enteros y fechas «AAAA-MM-DD» del colegio: la API las vuelve instantes al terminar ese día en el colegio.
 * Lo usan la API (genera los cargos) y la web (el calendario y el ejemplo mientras se edita el plan).
 */
import type { RecargoModo } from './enums';

/** $500,000.00 por cargo: más es un dedazo (igual que el catálogo). */
export const MAX_MONTO_PLAN = 50_000_000;

export interface PlanCobroDatos {
  inscripcionCentavos: number;
  /** «AAAA-MM-DD». Null = el día que empieza el ciclo. */
  inscripcionVence: string | null;
  colegiaturas: number;
  colegiaturaCentavos: number;
  diaVencimiento: number;
  mesInicio: number;
  recargoModo: RecargoModo;
  recargoValor: number;
  recargoDiasGracia: number;
  prontoPagoBps: number;
  prontoPagoDias: number;
}

export interface CargoDelPlan {
  tipo: 'INSCRIPCION' | 'COLEGIATURA';
  /** «2026-09» para las colegiaturas; vacío para la inscripción (cobro único del ciclo). */
  periodo: string;
  /** «AAAA-MM-DD». */
  vence: string;
  montoCentavos: number;
  /** 1..N para las colegiaturas, 0 para la inscripción. */
  numero: number;
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const dos = (n: number) => String(n).padStart(2, '0');
const esFecha = (t: unknown): t is string => typeof t === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(t);

/** El plan base del alta: sin montos (no genera nada hasta que la escuela ponga sus precios), 10 colegiaturas. */
export function planBase(mesInicio = 9, recargo?: Pick<PlanCobroDatos, 'recargoModo' | 'recargoValor' | 'recargoDiasGracia'>): PlanCobroDatos {
  return {
    inscripcionCentavos: 0,
    inscripcionVence: null,
    colegiaturas: 10,
    colegiaturaCentavos: 0,
    diaVencimiento: 10,
    mesInicio: Math.min(12, Math.max(1, Math.trunc(mesInicio) || 9)),
    recargoModo: recargo?.recargoModo ?? 'NINGUNO',
    recargoValor: recargo?.recargoValor ?? 0,
    recargoDiasGracia: recargo?.recargoDiasGracia ?? 0,
    prontoPagoBps: 0,
    prontoPagoDias: 0,
  };
}

const entero = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

/**
 * Valida lo que manda la pantalla. Devuelve el plan limpio o el primer error en palabras de la escuela.
 * Los campos que no vienen se quedan como en `actual`.
 */
export function validarPlan(
  dto: Record<string, unknown>,
  actual: PlanCobroDatos,
): { ok: true; valor: PlanCobroDatos } | { ok: false; error: string } {
  const v: PlanCobroDatos = { ...actual };
  const num = (campo: keyof PlanCobroDatos, min: number, max: number, error: string): string | null => {
    if (dto[campo] === undefined) return null;
    const n = entero(dto[campo]);
    if (!Number.isInteger(n) || n < min || n > max) return error;
    (v as unknown as Record<string, unknown>)[campo] = n;
    return null;
  };
  const errores = [
    num('inscripcionCentavos', 0, MAX_MONTO_PLAN, 'La inscripción va de $0 a $500,000.'),
    num('colegiaturaCentavos', 0, MAX_MONTO_PLAN, 'La colegiatura va de $0 a $500,000.'),
    num('colegiaturas', 1, 12, 'Las colegiaturas van de 1 a 12 (lo común: 10 o 12).'),
    num('diaVencimiento', 1, 28, 'El día de vencimiento va del 1 al 28, para que exista en todos los meses.'),
    num('mesInicio', 1, 12, 'El mes de la primera colegiatura va de 1 (enero) a 12 (diciembre).'),
    num('recargoDiasGracia', 0, 60, 'Los días de gracia van de 0 a 60.'),
    num('prontoPagoBps', 0, 5000, 'El descuento por pronto pago va de 0 % a 50 %.'),
    num('prontoPagoDias', 0, 60, 'Los días de anticipación del pronto pago van de 0 a 60.'),
  ].filter(Boolean);
  if (errores.length) return { ok: false, error: errores[0]! };
  if (dto.recargoModo !== undefined) {
    if (!['NINGUNO', 'FIJO', 'PORCENTAJE'].includes(String(dto.recargoModo))) {
      return { ok: false, error: 'El recargo es «Ninguno», «Fijo» o «Porcentaje».' };
    }
    v.recargoModo = dto.recargoModo as RecargoModo;
  }
  if (dto.recargoValor !== undefined) {
    const n = entero(dto.recargoValor);
    const max = v.recargoModo === 'PORCENTAJE' ? 5000 : MAX_MONTO_PLAN;
    if (!Number.isInteger(n) || n < 0 || n > max) {
      return {
        ok: false,
        error: v.recargoModo === 'PORCENTAJE' ? 'El recargo va de 0 % a 50 %.' : 'El recargo fijo va de $0 a $500,000.',
      };
    }
    v.recargoValor = n;
  }
  if (v.recargoModo === 'NINGUNO') v.recargoValor = 0;
  if (dto.inscripcionVence !== undefined) {
    if (dto.inscripcionVence === null || dto.inscripcionVence === '') v.inscripcionVence = null;
    else if (esFecha(dto.inscripcionVence)) v.inscripcionVence = dto.inscripcionVence;
    else return { ok: false, error: 'La fecha de la inscripción va como AAAA-MM-DD.' };
  }
  if (v.prontoPagoBps > 0 && v.prontoPagoDias === 0) {
    return { ok: false, error: 'Di con cuántos días de anticipación aplica el pronto pago.' };
  }
  return { ok: true, valor: v };
}

/**
 * El calendario del plan para un ciclo que empieza en `cicloInicia` («AAAA-MM-DD»). La primera colegiatura es la
 * del mes `mesInicio` en el año del inicio del ciclo, o en el siguiente si ese mes ya pasó (un ciclo que empieza en
 * agosto con colegiaturas desde enero las cobra el año que entra). Un monto 0 no genera ese cargo.
 */
export function calendarioDelPlan(plan: PlanCobroDatos, cicloInicia: string): CargoDelPlan[] {
  const [anioCiclo, mesCiclo] = cicloInicia.split('-').map(Number) as [number, number];
  const fuera: CargoDelPlan[] = [];
  if (plan.inscripcionCentavos > 0) {
    fuera.push({
      tipo: 'INSCRIPCION',
      periodo: '',
      vence: plan.inscripcionVence ?? cicloInicia,
      montoCentavos: plan.inscripcionCentavos,
      numero: 0,
    });
  }
  if (plan.colegiaturaCentavos > 0) {
    let anio = plan.mesInicio < mesCiclo ? anioCiclo + 1 : anioCiclo;
    let mes = plan.mesInicio;
    for (let i = 1; i <= plan.colegiaturas; i++) {
      fuera.push({
        tipo: 'COLEGIATURA',
        periodo: `${anio}-${dos(mes)}`,
        vence: `${anio}-${dos(mes)}-${dos(plan.diaVencimiento)}`,
        montoCentavos: plan.colegiaturaCentavos,
        numero: i,
      });
      mes++;
      if (mes > 12) {
        mes = 1;
        anio++;
      }
    }
  }
  return fuera;
}

/**
 * Lo que le toca a un alumno que se inscribe el día `hoy` («AAAA-MM-DD»): la inscripción siempre, y las
 * colegiaturas desde el mes en curso. Quien entra en enero no debe septiembre. Quien se inscribe antes de que
 * empiece el ciclo paga todas.
 */
export function cargosQueTocan(calendario: CargoDelPlan[], hoy: string): CargoDelPlan[] {
  const mesHoy = hoy.slice(0, 7);
  return calendario.filter((c) => c.tipo === 'INSCRIPCION' || c.periodo >= mesHoy);
}

/** Nombre del cargo: «Colegiatura septiembre 2026», «Inscripción 2026-2027». */
export function descripcionDelCargo(c: CargoDelPlan, ciclo: string): string {
  if (c.tipo === 'INSCRIPCION') return `Inscripción ${ciclo}`;
  const [anio, mes] = c.periodo.split('-').map(Number) as [number, number];
  return `Colegiatura ${MESES[mes - 1]} ${anio}`;
}

/**
 * Descuento por pronto pago: si se paga con `dias` o más de anticipación al vencimiento, `bps` del neto. Nunca
 * después de vencido ni sobre un cargo ya en cero.
 */
export function descuentoProntoPago(neto: number, venceEn: Date, ahora: Date, bps: number, dias: number): number {
  if (bps <= 0 || dias <= 0 || neto <= 0) return 0;
  const limite = venceEn.getTime() - dias * 86_400_000;
  if (ahora.getTime() > limite) return 0;
  return Math.min(neto, Math.round((neto * Math.min(5000, bps)) / 10_000));
}

export interface EjemploFamilia {
  hijos: number;
  inscripcionCentavos: number;
  colegiaturaMensualCentavos: number;
  colegiaturas: number;
  totalCicloCentavos: number;
  /** Lo que se ahorra en el ciclo si siempre paga con pronto pago. */
  ahorroProntoPagoCentavos: number;
}

/** «Una familia con 2 hijos en primaria paga…». Sin becas: es el precio de lista. */
export function ejemploFamilia(plan: PlanCobroDatos, hijos: number): EjemploFamilia {
  const n = Math.max(1, Math.trunc(hijos));
  const insc = plan.inscripcionCentavos * n;
  const mensual = plan.colegiaturaCentavos * n;
  const colegiaturas = plan.colegiaturaCentavos > 0 ? plan.colegiaturas : 0;
  const ahorroUna =
    plan.prontoPagoBps > 0 && plan.prontoPagoDias > 0
      ? Math.round((plan.colegiaturaCentavos * Math.min(5000, plan.prontoPagoBps)) / 10_000)
      : 0;
  return {
    hijos: n,
    inscripcionCentavos: insc,
    colegiaturaMensualCentavos: mensual,
    colegiaturas,
    totalCicloCentavos: insc + mensual * colegiaturas,
    ahorroProntoPagoCentavos: ahorroUna * n * colegiaturas,
  };
}
