/** Fila de calificación lista para congelar en una boleta. */
export interface CalificacionParaSnapshot {
  cursoId: string;
  cursoNombre: string;
  valor: number;
  comentario?: string;
}

/** Snapshot de boleta. No afirma formato SEP. */
export interface EntradaSnapshotBoleta {
  cursoId: string;
  cursoNombre: string;
  valor: number;
  comentario: string;
}

export function armarSnapshot(
  calificaciones: CalificacionParaSnapshot[],
): EntradaSnapshotBoleta[] {
  return calificaciones.map((c) => ({
    cursoId: c.cursoId,
    cursoNombre: c.cursoNombre,
    valor: c.valor,
    comentario: c.comentario ?? '',
  }));
}

/** El tutor solo ve boletas ya publicadas. */
export function boletasVisiblesParaTutor<T extends { publicada: boolean }>(
  boletas: T[],
): T[] {
  return boletas.filter((b) => b.publicada);
}

// ══════════════════════════════════════════════════════════════════════════
// S3-ACADEMICO — la escala, los periodos y el promedio que se deriva solo.
// ══════════════════════════════════════════════════════════════════════════

/**
 * La escala del plantel, ahora también del lado del servidor.
 *
 * HAY DOS VERDADES SOBRE LA ESCALA Y ESTE ARCHIVO SE QUEDA CON LA DEL
 * REPOSITORIO, NO CON LA DEL LIBRO:
 *
 * - La SEP y el uso común mexicano son 5 a 10, con 6 de mínima aprobatoria.
 * - `apps/web/lib/api.ts` declara 0 a 100 con 60 aprobatoria, y las 1 534
 *   calificaciones sembradas van de 56 a 100.
 *
 * Cambiar aquí a 5-10 dejaría fuera de rango a las 1 534 filas que ya existen
 * y a las tres pantallas que las pintan. Así que estos valores son un espejo
 * exacto de `apps/web/lib/api.ts`: mover la escala es decisión de dirección,
 * no de un servicio, y cuando se tome hay que moverla en los dos lados el
 * mismo día. Lo que sí cambia hoy es que el API deja de aceptar cualquier
 * número: antes no validaba rango y el 8 de un docente convivía con un 85 en
 * la misma boleta sin que nada avisara.
 */
export const CALIFICACION_MINIMA = 0;
export const CALIFICACION_MAXIMA = 100;
/** Debajo de esto la boleta lo marca como materia a recuperar. */
export const CALIFICACION_APROBATORIA = 60;

export function esAprobatoria(valor: number): boolean {
  return valor >= CALIFICACION_APROBATORIA;
}

/** Un decimal, como se lee en una boleta. */
export function redondearCalificacion(valor: number): number {
  return Math.round(valor * 10) / 10;
}

export type LecturaCalificacion =
  | { ok: true; valor: number }
  | { ok: false; codigo: 'NO_ES_NUMERO' | 'FUERA_DE_ESCALA'; mensaje: string };

/** Puerta única del servidor para un número que va a acabar en una boleta. */
export function validarCalificacion(valor: unknown): LecturaCalificacion {
  const n =
    typeof valor === 'string' ? Number(valor.trim().replace(',', '.')) : Number(valor);
  if (!Number.isFinite(n)) {
    return { ok: false, codigo: 'NO_ES_NUMERO', mensaje: 'La calificación no es un número.' };
  }
  if (n < CALIFICACION_MINIMA || n > CALIFICACION_MAXIMA) {
    return {
      ok: false,
      codigo: 'FUERA_DE_ESCALA',
      mensaje: `Fuera de la escala del colegio, que va de ${CALIFICACION_MINIMA} a ${CALIFICACION_MAXIMA}.`,
    };
  }
  return { ok: true, valor: n };
}

// -- Pesos de los periodos -------------------------------------------------

/**
 * `PeriodoEvaluacion.peso` es `Decimal(4,3)`: tres decimales y ni uno más.
 *
 * Tres trimestres iguales se guardan como 0.333 y suman 0.999. Exigir el 1
 * clavado volvería imposible el caso más común que existe, así que la
 * tolerancia es exactamente el error máximo que puede meter la precisión de
 * la columna: medio milésimo por periodo.
 */
export const DECIMALES_PESO = 3;

export function toleranciaPesos(cantidadPeriodos: number): number {
  return Math.max(cantidadPeriodos, 1) * 0.0005 + 1e-9;
}

export interface PesoDePeriodo {
  id: string;
  nombre: string;
  peso: number;
}

export interface VeredictoPesos {
  periodos: number;
  suma: number;
  cuadra: boolean;
  /** Lo que falta (positivo) o lo que sobra (negativo) para llegar a 1. */
  faltante: number;
  tolerancia: number;
  /** Pesos fuera de [0,1]. Eso nunca es redondeo: es un dato mal capturado. */
  invalidos: PesoDePeriodo[];
}

/**
 * Diagnóstico de la ponderación de un ciclo.
 *
 * NO decide nada por su cuenta, a propósito. Quién lo usa:
 * - el alta y la edición de un periodo lo devuelven como aviso, porque exigir
 *   la suma en cada escritura haría imposible dar de alta el primer trimestre
 *   de tres;
 * - `promedioFinalPonderado` sí lo exige, porque ahí un número mal ponderado
 *   ya no es un aviso: es una boleta que miente.
 */
export function veredictoPesos(periodos: readonly PesoDePeriodo[]): VeredictoPesos {
  const suma = periodos.reduce((t, p) => t + (Number.isFinite(p.peso) ? p.peso : 0), 0);
  const tolerancia = toleranciaPesos(periodos.length);
  return {
    periodos: periodos.length,
    suma: Math.round(suma * 1e6) / 1e6,
    cuadra: periodos.length > 0 && Math.abs(1 - suma) <= tolerancia,
    faltante: Math.round((1 - suma) * 1e6) / 1e6,
    tolerancia,
    invalidos: periodos.filter(
      (p) => !Number.isFinite(p.peso) || p.peso < 0 || p.peso > 1,
    ) as PesoDePeriodo[],
  };
}

/**
 * Reparto equitativo que suma 1 EXACTO con tres decimales.
 *
 * El sobrante se va al último periodo (0.333 / 0.333 / 0.334) en vez de
 * repartirse: así el resultado es determinista y mañana se vuelve a calcular
 * igual.
 */
export function pesosEquitativos(cantidadPeriodos: number): number[] {
  if (cantidadPeriodos <= 0) return [];
  const escala = 10 ** DECIMALES_PESO;
  const base = Math.floor(escala / cantidadPeriodos);
  const pesos = Array.from({ length: cantidadPeriodos }, () => base / escala);
  pesos[cantidadPeriodos - 1] = (escala - base * (cantidadPeriodos - 1)) / escala;
  return pesos;
}

// -- Promedios derivados ---------------------------------------------------

/**
 * Promedio de un periodo: la media simple de las materias capturadas.
 *
 * Simple y no ponderada porque hoy no existe `TipoEvaluacion` con peso por
 * materia (§3.2 del plan). Cuando exista, este es el único sitio que cambia.
 * `null` cuando no hay nada capturado, que no es lo mismo que un cero.
 */
export function promedioDePeriodo(entradas: readonly { valor: number }[]): number | null {
  const validos = entradas.filter((e) => Number.isFinite(e.valor));
  if (validos.length === 0) return null;
  return redondearCalificacion(validos.reduce((t, e) => t + e.valor, 0) / validos.length);
}

export interface TramoDelCiclo {
  periodoId: string;
  nombre: string;
  peso: number;
  promedio: number | null;
}

export type PromedioFinal =
  | { ok: true; promedio: number; aprobado: boolean; tramos: number }
  | {
      ok: false;
      codigo: 'SIN_PERIODOS' | 'PESOS_NO_SUMAN_UNO' | 'PERIODOS_SIN_PROMEDIO';
      mensaje: string;
      detalle: unknown;
    };

/**
 * La calificación final del ciclo. O el motivo por el que todavía no existe.
 *
 * Se niega en dos casos, y en los dos porque devolver un número sería peor:
 *
 * 1. Los pesos no suman 1. Si el colegio dio de alta dos de sus tres
 *    trimestres, promediar lo capturado daría un final calculado sobre dos
 *    tercios del ciclo sin que nadie se entere. Aquí no se normaliza en
 *    silencio: normalizar convierte «al director se le olvidó el tercer
 *    trimestre» en «los dos que puso valen la mitad cada uno», que es una
 *    boleta equivocada y sin ninguna señal.
 * 2. Falta el promedio de algún periodo. El ciclo no ha terminado; para eso
 *    está `promedioParcialPonderado`, que sí dice sobre cuánto va.
 */
export function promedioFinalPonderado(tramos: readonly TramoDelCiclo[]): PromedioFinal {
  if (tramos.length === 0) {
    return {
      ok: false,
      codigo: 'SIN_PERIODOS',
      mensaje: 'El ciclo no tiene periodos de evaluación dados de alta.',
      detalle: null,
    };
  }

  const veredicto = veredictoPesos(
    tramos.map((t) => ({ id: t.periodoId, nombre: t.nombre, peso: t.peso })),
  );
  if (!veredicto.cuadra) {
    return {
      ok: false,
      codigo: 'PESOS_NO_SUMAN_UNO',
      mensaje: `Los pesos de los periodos suman ${veredicto.suma}, no 1. Sin eso la calificación final no significa nada.`,
      detalle: veredicto,
    };
  }

  const huecos = tramos.filter((t) => t.promedio === null);
  if (huecos.length > 0) {
    return {
      ok: false,
      codigo: 'PERIODOS_SIN_PROMEDIO',
      mensaje: 'Faltan calificaciones de algún periodo; el ciclo no ha cerrado.',
      detalle: huecos.map((h) => ({ periodoId: h.periodoId, nombre: h.nombre })),
    };
  }

  const promedio = redondearCalificacion(
    tramos.reduce((t, tramo) => t + tramo.peso * (tramo.promedio as number), 0),
  );
  return { ok: true, promedio, aprobado: esAprobatoria(promedio), tramos: tramos.length };
}

export interface PromedioParcial {
  promedio: number | null;
  /** Suma de pesos de los periodos que sí tienen calificaciones. */
  pesoCubierto: number;
  tramosConsiderados: number;
  /** Nunca es la calificación final: sirve para «cómo va» a media marcha. */
  esParcial: true;
}

/**
 * «Cómo va» a mitad del ciclo: promedio de lo capturado, reponderado sobre el
 * peso que sí está cubierto. Se llama parcial y devuelve `pesoCubierto` para
 * que ninguna pantalla lo pueda confundir con la final.
 */
export function promedioParcialPonderado(
  tramos: readonly TramoDelCiclo[],
): PromedioParcial {
  const conDatos = tramos.filter(
    (t) => t.promedio !== null && Number.isFinite(t.peso) && t.peso > 0,
  );
  const pesoCubierto = Math.round(conDatos.reduce((t, x) => t + x.peso, 0) * 1e6) / 1e6;
  if (conDatos.length === 0 || pesoCubierto <= 0) {
    return { promedio: null, pesoCubierto: 0, tramosConsiderados: 0, esParcial: true };
  }
  const suma = conDatos.reduce((t, x) => t + x.peso * (x.promedio as number), 0);
  return {
    promedio: redondearCalificacion(suma / pesoCubierto),
    pesoCubierto,
    tramosConsiderados: conDatos.length,
    esParcial: true,
  };
}

// -- La clave del periodo --------------------------------------------------

/**
 * `PeriodoEvaluacion.nombre` ES la clave del periodo.
 *
 * `Calificacion.periodo` y `Boleta.periodo` son cadenas libres y no hay
 * columna donde guardar un mapeo. En vez de inventar una tabla de
 * equivalencias, el nombre del periodo se vuelve la cadena canónica: dar de
 * alta un periodo es dar de alta la cadena con la que se captura. Así
 * «2do bimestre», «Bimestre 2» y «B2» dejan de poder coexistir, porque el
 * servidor solo acepta la que está en el catálogo.
 *
 * La forma `AAAA-T1` no es un capricho: es la que ya reconoce
 * `apps/web/app/boletas/_piezas/escala.ts` y pinta como «Trimestre 1 · 2026».
 */
const FORMA_CANONICA = /^(\d{4})-([TBS])(\d{1,2})$/;

export type TipoPeriodo = 'T' | 'B' | 'S';

export function claveDePeriodo(anio: number, tipo: TipoPeriodo, numero: number): string {
  return `${anio}-${tipo}${numero}`;
}

export function esClavePeriodoCanonica(nombre: string): boolean {
  return FORMA_CANONICA.test(nombre.trim());
}

/** Trocea el ciclo en `cantidad` tramos consecutivos y sin huecos. */
export function tramosDelCiclo(
  inicia: Date,
  termina: Date,
  cantidad: number,
): { inicia: Date; termina: Date }[] {
  if (cantidad <= 0) return [];
  const ini = inicia.getTime();
  const fin = termina.getTime();
  const paso = (fin - ini) / cantidad;
  return Array.from({ length: cantidad }, (_, i) => ({
    inicia: new Date(Math.round(ini + paso * i)),
    termina: new Date(Math.round(i === cantidad - 1 ? fin : ini + paso * (i + 1))),
  }));
}

export type VeredictoCaptura =
  | { ok: true }
  | { ok: false; codigo: 'PERIODO_DESCONOCIDO' | 'PERIODO_CERRADO'; mensaje: string };

/**
 * ¿Se puede capturar en este periodo?
 *
 * Con `cerradoEn` puesto ya no: el periodo se cerró y las boletas salieron.
 * Reabrirlo es una decisión de dirección, no un efecto colateral de que un
 * docente teclee un número tarde.
 */
export function puedeCapturarseEn(
  periodo: { nombre: string; cerradoEn: Date | null } | null | undefined,
): VeredictoCaptura {
  if (!periodo) {
    return {
      ok: false,
      codigo: 'PERIODO_DESCONOCIDO',
      mensaje:
        'Ese periodo no está en el catálogo del ciclo. Dalo de alta antes de capturar calificaciones.',
    };
  }
  if (periodo.cerradoEn) {
    return {
      ok: false,
      codigo: 'PERIODO_CERRADO',
      mensaje: `El periodo ${periodo.nombre} está cerrado. Dirección tiene que reabrirlo para capturar.`,
    };
  }
  return { ok: true };
}
