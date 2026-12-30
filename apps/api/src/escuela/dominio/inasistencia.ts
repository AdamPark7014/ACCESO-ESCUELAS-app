/**
 * «Su hijo no llegó al colegio»: la decisión, y los tres candados que la
 * pueden detener.
 *
 * Es el aviso con más filo del sistema. El error caro no es callar cuando un
 * niño faltó — es gritar cuando sí llegó. Si el lector de la puerta muere,
 * NADIE tiene marcaje de entrada y un sistema ingenuo manda «su hijo no
 * llegó» a doscientas familias cuyos hijos están sentados en el aula. Eso no
 * se arregla con una disculpa: se pierde el contrato.
 *
 * De ahí que aquí haya dos capas separadas:
 *
 *  1. `evaluarInasistencias` decide quién está ausente — por la hora de SU
 *     nivel, en día hábil, activo y sin justificante.
 *  2. Encima, tres candados que pueden vetar el aviso completo: la salud de
 *     los lectores, la concentración de ausentes, y la idempotencia.
 *
 * Los tres dejan rastro. Un candado silencioso es indistinguible de un
 * sistema roto, y el colegio tiene que poder distinguirlos: «hoy no se avisó
 * porque el torniquete de primaria lleva dos días mudo» es información
 * accionable; el silencio no lo es.
 *
 * Dominio puro: recibe `ahora`, la jornada, el calendario y la salud de las
 * puertas. No consulta reloj, ni base de datos, ni Nest. Se prueba sin nada.
 */
import type { JornadaEscolar, NivelEscolar } from './acceso';
import type { SaludPuerta } from './salud-puertas';
import { horaLocalHhMm, minutosDeHhMm } from '../jornada.dominio';
import { inicioDelDiaEnZona } from './zona-escolar';

// ── Constantes con su porqué ────────────────────────────────────────────────

/**
 * Minutos DESPUÉS del cierre de la jornada del nivel antes de declarar la
 * ausencia. No es un número redondo elegido a ojo: sale de medir 3,623
 * entradas reales de este plantel en 18 días hábiles (agosto–septiembre 2026).
 *
 *   corte      falsos positivos en la muestra
 *   +30 min    226  (6.2 %)   ← 12 familias asustadas al día
 *   +45 min    147  (4.1 %)   ←  8 al día
 *   +60 min     88  (2.4 %)   ←  5 al día
 *   +90 min      0  (0 %)
 *
 * La llegada más tardía de toda la muestra fue a los 76 minutos del cierre.
 * 90 deja 14 minutos de margen sobre el peor caso observado y no hubo un solo
 * falso positivo. Bajar de ahí es cambiar avisos correctos por sustos, y el
 * susto cuesta muchísimo más que llegar quince minutos más tarde con la
 * verdad: a los 90 minutos el aviso todavía cae dentro de la primera mitad
 * de la mañana y la mamá sigue pudiendo hacer algo con él.
 *
 * En horas de reloj, con la jornada de fábrica:
 *   Secundaria y Preparatoria  cierra 07:15  →  corte 08:45
 *   Primaria                   cierra 08:00  →  corte 09:30
 *   Preescolar                 cierra 08:45  →  corte 10:15
 */
export const TOLERANCIA_MIN_POR_OMISION = 90;

/**
 * Si más de este porcentaje de un grupo aparece ausente, no se avisa a nadie
 * de ese grupo y se escala a dirección. Un grupo entero ausente es una
 * excursión, un puente que nadie cargó al calendario o un lector caído — no
 * cuarenta faltas simultáneas.
 *
 * El peor grupo en un día normal de este plantel llegó al 20 %. El día en que
 * de verdad algo falló (27-ago-2026) hubo un grupo al 65 %. 40 % deja el
 * doble de margen sobre lo normal y atrapa la anomalía.
 */
export const UMBRAL_GRUPO_PCT = 40;

/**
 * Lo mismo para el plantel completo, y más estricto: el absentismo diario de
 * este colegio va del 3.1 % al 8.2 %. El 27-ago fue 38.1 %. Un 25 % es tres
 * veces el peor día normal y aún así atrapa el fallo con holgura.
 *
 * Es la segunda línea de defensa y es independiente de la primera: mide el
 * RESULTADO (faltan demasiados) en vez del MECANISMO (un lector mudo). Un
 * fallo que la salud de puertas no vea —un cambio de mapeo, un grupo que se
 * fue de campamento sin avisar— cae igual aquí.
 */
export const UMBRAL_PLANTEL_PCT = 25;

/**
 * Grupos con menos alumnos que esto no disparan el candado de concentración:
 * en un grupo de tres, dos gripas son el 66 % y no son un fallo del sistema.
 * El candado del plantel sigue cubriéndolos.
 */
export const MINIMO_ALUMNOS_PARA_CANDADO = 5;

/** Prefijo de `Notificacion.claveUnica`. Es el contrato con S1-AVISOS. */
export const PREFIJO_CLAVE = 'inasistencia';

// ── Vocabulario ─────────────────────────────────────────────────────────────

/** Por qué un alumno NO cuenta como ausente. */
export type MotivoNoAusente =
  | 'ALUMNO_INACTIVO'
  | 'DIA_NO_LABORABLE'
  | 'AUN_NO_ES_HORA'
  | 'TIENE_ENTRADA'
  | 'JUSTIFICADO';

/** Por qué una ausencia real NO se avisa. Los tres candados, más el sin-tutor. */
export type MotivoNoAvisado =
  | 'PUERTAS_EN_RIESGO'
  | 'CONCENTRACION_PLANTEL'
  | 'CONCENTRACION_GRUPO'
  | 'YA_AVISADO'
  | 'SIN_TUTOR';

export interface DiaNoLaborableRef {
  /** «YYYY-MM-DD» en el calendario del plantel. */
  fecha: string;
  tipo: string;
  motivo: string;
  /** null = afecta a todo el plantel. */
  nivel: NivelEscolar | null;
}

export interface AlumnoParaEvaluar {
  alumnoId: string;
  nombre: string;
  nivel: NivelEscolar;
  activo: boolean;
  grupoId: string | null;
  grupoNombre: string | null;
  /** ¿Hay algún marcaje suyo clasificado ENTRADA o RETARDO ese día? */
  tieneEntrada: boolean;
  /** Motivo del justificante que cubre la fecha, o null si no hay. */
  justificante: string | null;
  /** A quién le tocaría el aviso. null = el expediente no tiene tutor. */
  tutorId: string | null;
  /** ¿Ya existe una `Notificacion` con la clave de hoy? */
  yaAvisado: boolean;
  /**
   * Puertas por las que el torniquete lo ha leído en las últimas semanas. Solo importa cuando hay un lector
   * mudo: si ninguna de las suyas es la muda, ese lector no puede estar escondiendo su entrada y su aviso
   * sale. Vacío, null o sin dato = no se sabe por dónde entra, y entonces se retiene como siempre.
   */
  puertasHabituales?: string[] | null;
}

/**
 * Salud de una puerta, más el dato que el candado necesita y que
 * `salud-puertas.ts` no tiene por qué conocer: si por ahí se ENTRA.
 *
 * Un torniquete de salida mudo no puede esconder una entrada. Meterlo en el
 * candado apagaría el aviso todas las mañanas —el lector de salida lleva
 * mudo desde que terminaron las clases de ayer— y un candado que salta
 * siempre es un candado que alguien va a quitar.
 */
export interface PuertaParaCandado extends SaludPuerta {
  cuentaParaEntrada: boolean;
}

export interface EntradaEvaluacion {
  /** «YYYY-MM-DD» en el calendario del plantel. */
  fecha: string;
  /** Zona IANA. Viene de `zonaEscolar()`; aquí no se adivina. */
  zona: string;
  /** El instante del corte. En una reejecución histórica NO es `new Date()`. */
  ahora: Date;
  alumnos: AlumnoParaEvaluar[];
  jornadaPorNivel: Record<NivelEscolar, JornadaEscolar>;
  diasNoLaborables: DiaNoLaborableRef[];
  puertas: PuertaParaCandado[];
  toleranciaMin?: number;
  umbralGrupoPct?: number;
  umbralPlantelPct?: number;
  minimoParaCandado?: number;
  /**
   * Puertas que dirección declaró fuera de servicio a sabiendas (se
   * desmontó, se cambió de sitio, el proveedor ya viene). Sin esta salida,
   * un lector roto que nadie repara silencia el aviso para siempre y la
   * plataforma se vuelve inútil sin que nadie lo decida.
   */
  puertasIgnoradas?: string[];
}

export interface Ausente {
  alumnoId: string;
  nombre: string;
  nivel: NivelEscolar;
  grupoId: string | null;
  grupoNombre: string | null;
  tutorId: string | null;
  /** Hora local del plantel a la que se dio por ausente, «HH:MM». */
  horaCorte: string;
  /** El mismo corte como instante UTC. */
  corteEn: string;
  claveUnica: string;
}

export interface Descarte {
  alumnoId: string;
  nombre: string;
  motivo: MotivoNoAusente;
  detalle?: string;
}

export interface Bloqueado {
  ausente: Ausente;
  motivo: MotivoNoAvisado;
  detalle: string;
}

export interface CandadoPuertas {
  verde: boolean;
  /** Puertas de entrada mudas mientras el plantel registraba pasos. */
  enRiesgo: { puertaId: string; nombre: string; minutosSinEventos: number | null; motivo: string }[];
  /** Nunca han registrado un paso: se reporta, no se bloquea. */
  advertencias: { puertaId: string; nombre: string; motivo: string }[];
  ignoradas: string[];
  detalle: string;
}

export interface ConcentracionGrupo {
  grupoId: string | null;
  grupoNombre: string;
  evaluables: number;
  ausentes: number;
  pct: number;
  disparado: boolean;
}

export interface CandadoConcentracion {
  evaluables: number;
  ausentes: number;
  plantelPct: number;
  umbralPlantelPct: number;
  umbralGrupoPct: number;
  minimoParaCandado: number;
  plantelDisparado: boolean;
  grupos: ConcentracionGrupo[];
  detalle: string;
}

export interface ResultadoInasistencia {
  fecha: string;
  zona: string;
  toleranciaMin: number;
  /** Alumnos que entraron a la evaluación. */
  evaluados: number;
  /** Los que llegaron al punto de poder ser ausentes (activos, día hábil, corte pasado). */
  evaluables: number;
  conEntrada: number;
  ausentes: Ausente[];
  /** Ausentes que pasaron los tres candados. Estos son los que se encolan. */
  avisables: Ausente[];
  bloqueados: Bloqueado[];
  descartes: Descarte[];
  resumenDescartes: Record<MotivoNoAusente, number>;
  candados: {
    puertas: CandadoPuertas;
    concentracion: CandadoConcentracion;
    yaAvisados: number;
    sinTutor: number;
  };
  /** Los días no laborables que caen en la fecha, tal cual, para el informe. */
  diasNoLaborables: DiaNoLaborableRef[];
  /** Corte por nivel, para que dirección pueda auditar la hora. */
  cortes: { nivel: NivelEscolar; entradaHasta: string; horaCorte: string; corteEn: string }[];
}

// ── Hora del corte ──────────────────────────────────────────────────────────

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

export function claveDeInasistencia(alumnoId: string, fecha: string): string {
  return `${PREFIJO_CLAVE}:${alumnoId}:${fecha}`;
}

/**
 * El instante UTC en que vence la paciencia para un nivel.
 *
 * Se calcula sumando minutos al inicio del día LOCAL, no restando un -6 a
 * mano. México abolió el horario de verano salvo en la franja fronteriza
 * norte: un colegio en Tijuana tiene dos días al año en que el corte de las
 * 09:30 no está a 9.5 horas de su medianoche. `inicioDelDiaEnZona` ya
 * pregunta a la base de husos del runtime, y aquí se verifica el resultado
 * releyendo la hora local: si el salto de horario cayó entre la medianoche y
 * el corte, se corrige.
 */
export function corteDelNivel(params: {
  fecha: string;
  zona: string;
  entradaHasta: string;
  toleranciaMin: number;
}): { corteEn: Date; horaCorte: string } {
  if (!FECHA_ISO.test(params.fecha)) {
    throw new Error(`Fecha inválida: ${params.fecha}`);
  }
  const minutosCierre = minutosDeHhMm(params.entradaHasta);
  if (minutosCierre === null) {
    throw new Error(`Hora de cierre inválida: ${params.entradaHasta}`);
  }
  const objetivo = minutosCierre + params.toleranciaMin;
  const medianoche = inicioDelDiaEnZona(params.fecha, params.zona).getTime();

  // Primera pasada, y corrección si el desfase cambió dentro del día.
  const aproximado = new Date(medianoche + objetivo * 60_000);
  const hhmm = horaLocalHhMm(aproximado, params.zona);
  const realMin = minutosDeHhMm(hhmm)!;
  // El objetivo puede pasar de la medianoche (una jornada nocturna con
  // tolerancia larga); en ese caso `realMin` da la vuelta y la diferencia
  // se normaliza al rango [-720, 720).
  let deriva = (objetivo % 1440) - realMin;
  if (deriva > 720) deriva -= 1440;
  if (deriva < -720) deriva += 1440;

  const corteEn = deriva === 0 ? aproximado : new Date(aproximado.getTime() + deriva * 60_000);
  return { corteEn, horaCorte: horaLocalHhMm(corteEn, params.zona) };
}

/** El día no laborable que aplica a ese nivel, o null. El de plantel manda. */
export function diaNoLaborableDe(
  dias: DiaNoLaborableRef[],
  fecha: string,
  nivel: NivelEscolar,
): DiaNoLaborableRef | null {
  const delDia = dias.filter((d) => d.fecha === fecha);
  return (
    delDia.find((d) => d.nivel === null) ?? delDia.find((d) => d.nivel === nivel) ?? null
  );
}

// ── La evaluación ───────────────────────────────────────────────────────────

const SIN_GRUPO = 'Sin grupo asignado';

function pct(parte: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((parte / total) * 1000) / 10;
}

export function evaluarInasistencias(entrada: EntradaEvaluacion): ResultadoInasistencia {
  const toleranciaMin = entrada.toleranciaMin ?? TOLERANCIA_MIN_POR_OMISION;
  const umbralGrupoPct = entrada.umbralGrupoPct ?? UMBRAL_GRUPO_PCT;
  const umbralPlantelPct = entrada.umbralPlantelPct ?? UMBRAL_PLANTEL_PCT;
  const minimoParaCandado = entrada.minimoParaCandado ?? MINIMO_ALUMNOS_PARA_CANDADO;
  const ahoraMs = entrada.ahora.getTime();

  // Un corte por nivel. El error que este proyecto ya cometió una vez fue
  // comparar los cuatro niveles contra las 8:00: el 76 % de los avisos de
  // preescolar eran falsos porque su jornada abre a las 08:15.
  const cortes = new Map<NivelEscolar, { corteEn: Date; horaCorte: string }>();
  const nivelesConJornada = Object.keys(entrada.jornadaPorNivel) as NivelEscolar[];
  for (const nivel of nivelesConJornada) {
    cortes.set(
      nivel,
      corteDelNivel({
        fecha: entrada.fecha,
        zona: entrada.zona,
        entradaHasta: entrada.jornadaPorNivel[nivel].entradaHasta,
        toleranciaMin,
      }),
    );
  }

  const ausentes: Ausente[] = [];
  const descartes: Descarte[] = [];
  let conEntrada = 0;
  let evaluables = 0;

  for (const a of entrada.alumnos) {
    if (!a.activo) {
      descartes.push({ alumnoId: a.alumnoId, nombre: a.nombre, motivo: 'ALUMNO_INACTIVO' });
      continue;
    }

    const feriado = diaNoLaborableDe(entrada.diasNoLaborables, entrada.fecha, a.nivel);
    if (feriado) {
      descartes.push({
        alumnoId: a.alumnoId,
        nombre: a.nombre,
        motivo: 'DIA_NO_LABORABLE',
        detalle: `${feriado.tipo}: ${feriado.motivo}`,
      });
      continue;
    }

    const corte = cortes.get(a.nivel);
    if (!corte) {
      // Nivel sin jornada configurada: no se inventa una hora global. Es
      // exactamente el atajo que produjo los falsos de preescolar.
      descartes.push({
        alumnoId: a.alumnoId,
        nombre: a.nombre,
        motivo: 'AUN_NO_ES_HORA',
        detalle: `Sin jornada configurada para ${a.nivel}; no se declara ausencia a ciegas.`,
      });
      continue;
    }

    if (ahoraMs < corte.corteEn.getTime()) {
      descartes.push({
        alumnoId: a.alumnoId,
        nombre: a.nombre,
        motivo: 'AUN_NO_ES_HORA',
        detalle: `El corte de ${a.nivel} es a las ${corte.horaCorte}.`,
      });
      continue;
    }

    evaluables++;

    if (a.tieneEntrada) {
      conEntrada++;
      descartes.push({ alumnoId: a.alumnoId, nombre: a.nombre, motivo: 'TIENE_ENTRADA' });
      continue;
    }

    if (a.justificante) {
      descartes.push({
        alumnoId: a.alumnoId,
        nombre: a.nombre,
        motivo: 'JUSTIFICADO',
        detalle: a.justificante,
      });
      continue;
    }

    ausentes.push({
      alumnoId: a.alumnoId,
      nombre: a.nombre,
      nivel: a.nivel,
      grupoId: a.grupoId,
      grupoNombre: a.grupoNombre,
      tutorId: a.tutorId,
      horaCorte: corte.horaCorte,
      corteEn: corte.corteEn.toISOString(),
      claveUnica: claveDeInasistencia(a.alumnoId, entrada.fecha),
    });
  }

  // ── Candado 1: los lectores ───────────────────────────────────────────────
  const ignoradas = new Set(entrada.puertasIgnoradas ?? []);
  const deEntrada = entrada.puertas.filter((p) => p.cuentaParaEntrada && !ignoradas.has(p.puertaId));
  const enRiesgo = deEntrada
    .filter((p) => p.estado === 'SILENCIOSA')
    .map((p) => ({
      puertaId: p.puertaId,
      nombre: p.nombre,
      minutosSinEventos: p.minutosSinEventos,
      motivo: p.motivo,
    }));
  // SIN_DATOS no bloquea: una puerta que NUNCA registró un paso tampoco
  // registró las entradas de ayer, así que no puede estar escondiendo las de
  // hoy. Es un problema de mapeo o una instalación a medias, y se reporta
  // siempre — pero bloquear por ella dejaría el aviso apagado hasta que
  // alguien borre la fila, y nadie borra filas.
  const advertencias = deEntrada
    .filter((p) => p.estado === 'SIN_DATOS')
    .map((p) => ({ puertaId: p.puertaId, nombre: p.nombre, motivo: p.motivo }));

  const puertasVerde = enRiesgo.length === 0;
  const candadoPuertas: CandadoPuertas = {
    verde: puertasVerde,
    enRiesgo,
    advertencias,
    ignoradas: [...ignoradas],
    detalle: puertasVerde
      ? advertencias.length > 0
        ? `Lectores de entrada al día. ${advertencias.length} puerta(s) nunca han registrado un paso: revisa el mapeo.`
        : 'Todos los lectores de entrada registraron pasos dentro de la ventana.'
      : `${enRiesgo.length} lector(es) de entrada llevan rato mudos mientras el plantel sí registraba pasos: ` +
        `${enRiesgo.map((p) => p.nombre).join(', ')}. Se retiene el aviso de quien suele entrar por ahí ` +
        `y de quien no tiene historial de entrada.`,
  };

  // ── Candado 2: concentración ──────────────────────────────────────────────
  const plantelPct = pct(ausentes.length, evaluables);
  const plantelDisparado = evaluables >= minimoParaCandado && plantelPct > umbralPlantelPct;

  const porGrupo = new Map<string, ConcentracionGrupo>();
  const llave = (g: string | null) => g ?? '(sin-grupo)';
  for (const a of entrada.alumnos) {
    if (!a.activo) continue;
    const corte = cortes.get(a.nivel);
    if (!corte || ahoraMs < corte.corteEn.getTime()) continue;
    if (diaNoLaborableDe(entrada.diasNoLaborables, entrada.fecha, a.nivel)) continue;
    const k = llave(a.grupoId);
    const g = porGrupo.get(k) ?? {
      grupoId: a.grupoId,
      grupoNombre: a.grupoNombre ?? SIN_GRUPO,
      evaluables: 0,
      ausentes: 0,
      pct: 0,
      disparado: false,
    };
    g.evaluables++;
    porGrupo.set(k, g);
  }
  for (const a of ausentes) {
    const g = porGrupo.get(llave(a.grupoId));
    if (g) g.ausentes++;
  }
  for (const g of porGrupo.values()) {
    g.pct = pct(g.ausentes, g.evaluables);
    g.disparado = g.evaluables >= minimoParaCandado && g.pct > umbralGrupoPct;
  }
  const gruposDisparados = [...porGrupo.values()].filter((g) => g.disparado);

  const candadoConcentracion: CandadoConcentracion = {
    evaluables,
    ausentes: ausentes.length,
    plantelPct,
    umbralPlantelPct,
    umbralGrupoPct,
    minimoParaCandado,
    plantelDisparado,
    grupos: [...porGrupo.values()].sort((x, y) => y.pct - x.pct),
    detalle: plantelDisparado
      ? `${plantelPct} % del plantel aparece ausente (umbral ${umbralPlantelPct} %). Un plantel medio vacío es un puente sin cargar o un fallo, no ${ausentes.length} faltas.`
      : gruposDisparados.length > 0
        ? `${gruposDisparados.length} grupo(s) por encima del ${umbralGrupoPct} %: ${gruposDisparados
            .map((g) => `${g.grupoNombre} (${g.pct} %)`)
            .join(', ')}. Se retiene su aviso y se escala a dirección.`
        : `Concentración normal: ${plantelPct} % del plantel, ningún grupo por encima del ${umbralGrupoPct} %.`,
  };

  // ── Candado 3 (por alumno) + reparto final ────────────────────────────────
  const avisables: Ausente[] = [];
  const bloqueados: Bloqueado[] = [];
  let yaAvisados = 0;
  let sinTutor = 0;
  const yaAvisadoPorId = new Map(entrada.alumnos.map((a) => [a.alumnoId, a.yaAvisado]));

  // Un lector mudo solo puede esconder la entrada de quien pasa por él. Antes retenía el aviso del plantel
  // entero: el torniquete de secundaria caído dejaba sin aviso a preescolar. Ahora retiene a quien lo ha usado
  // en las últimas semanas y a quien no tiene historial (alumno nuevo, regreso de vacaciones): con la duda,
  // no se le dice a una mamá que su hijo no llegó.
  const mudas = new Set(enRiesgo.map((p) => p.puertaId));
  const habitualesPorId = new Map(entrada.alumnos.map((a) => [a.alumnoId, a.puertasHabituales ?? []]));

  for (const a of ausentes) {
    if (!puertasVerde) {
      const suyas = habitualesPorId.get(a.alumnoId) ?? [];
      if (suyas.length === 0 || suyas.some((id) => mudas.has(id))) {
        bloqueados.push({ ausente: a, motivo: 'PUERTAS_EN_RIESGO', detalle: candadoPuertas.detalle });
        continue;
      }
    }
    if (plantelDisparado) {
      bloqueados.push({
        ausente: a,
        motivo: 'CONCENTRACION_PLANTEL',
        detalle: candadoConcentracion.detalle,
      });
      continue;
    }
    const g = porGrupo.get(llave(a.grupoId));
    if (g?.disparado) {
      bloqueados.push({
        ausente: a,
        motivo: 'CONCENTRACION_GRUPO',
        detalle: `${g.grupoNombre}: ${g.ausentes} de ${g.evaluables} ausentes (${g.pct} %, umbral ${umbralGrupoPct} %).`,
      });
      continue;
    }
    if (yaAvisadoPorId.get(a.alumnoId)) {
      yaAvisados++;
      bloqueados.push({
        ausente: a,
        motivo: 'YA_AVISADO',
        detalle: `Ya existe un aviso con la clave ${a.claveUnica}.`,
      });
      continue;
    }
    if (!a.tutorId) {
      sinTutor++;
      bloqueados.push({
        ausente: a,
        motivo: 'SIN_TUTOR',
        detalle: 'El expediente del alumno no tiene ningún tutor vinculado. Nadie a quien avisar.',
      });
      continue;
    }
    avisables.push(a);
  }

  const resumenDescartes: Record<MotivoNoAusente, number> = {
    ALUMNO_INACTIVO: 0,
    DIA_NO_LABORABLE: 0,
    AUN_NO_ES_HORA: 0,
    TIENE_ENTRADA: 0,
    JUSTIFICADO: 0,
  };
  for (const d of descartes) resumenDescartes[d.motivo]++;

  return {
    fecha: entrada.fecha,
    zona: entrada.zona,
    toleranciaMin,
    evaluados: entrada.alumnos.length,
    evaluables,
    conEntrada,
    ausentes,
    avisables,
    bloqueados,
    descartes,
    resumenDescartes,
    candados: {
      puertas: candadoPuertas,
      concentracion: candadoConcentracion,
      yaAvisados,
      sinTutor,
    },
    diasNoLaborables: entrada.diasNoLaborables.filter((d) => d.fecha === entrada.fecha),
    cortes: [...cortes.entries()].map(([nivel, c]) => ({
      nivel,
      entradaHasta: entrada.jornadaPorNivel[nivel].entradaHasta,
      horaCorte: c.horaCorte,
      corteEn: c.corteEn.toISOString(),
    })),
  };
}

// ── El texto que le llega a la mamá ────────────────────────────────────────

/**
 * Redacción del aviso. Vive en el dominio para que se pueda leer y discutir
 * sin abrir un servicio: es lo único de todo esto que la familia va a ver.
 *
 * Tres decisiones de tono, deliberadas:
 *  - Dice la hora del corte. «No ha llegado» sin hora es alarmante y vago;
 *    «al corte de las 09:30» es un hecho que la mamá puede contrastar.
 *  - Ofrece la salida antes de pedir nada: si ya está adentro, ignóralo.
 *    El sistema puede equivocarse y el mensaje tiene que admitirlo.
 *  - No dice CURP, ni grupo de otro alumno, ni nada que no sea de su hijo.
 */
export function redactarAviso(params: {
  nombre: string;
  grupoNombre: string | null;
  fecha: string;
  horaCorte: string;
}): { titulo: string; cuerpo: string } {
  const grupo = params.grupoNombre ? ` (${params.grupoNombre})` : '';
  return {
    titulo: `Sin registro de entrada de ${params.nombre} hoy`,
    cuerpo:
      `Al corte de las ${params.horaCorte} del ${params.fecha} no tenemos registro de entrada ` +
      `de ${params.nombre}${grupo}. Si ya está en el plantel o va en camino, ignora este aviso. ` +
      `Si hoy no asistirá, avísanos para registrar el justificante y no volver a molestarte.`,
  };
}
