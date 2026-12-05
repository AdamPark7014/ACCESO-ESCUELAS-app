import type { AusenteDelDia, ResumenInasistencia } from '../../../lib/api';

/* ══════════════════════════════════════════════════════════════════════════
   LA PREGUNTA DE LAS 8:30, EN UN SOLO SITIO

   «¿Quién faltó hoy y a quién ya se le avisó?» El servidor la contesta desde
   hace meses —`inasistencia.service.ts` manda una fila por alumno ausente con
   `avisado` y `motivoRetencion`, comentada como «lista corta para que dirección
   pueda llamar por teléfono»— y el cliente la tiraba a la basura porque su tipo
   no declaraba el campo.

   Aquí vive la parte que se puede equivocar, separada del JSX para poder
   probarla. Son dos trampas, y las dos se leen al revés si uno se fía del
   nombre de los campos:

   1. **`avisado: false` NO significa «se nos olvidó».** El caso más frecuente
      es `YA_AVISADO`, que quiere decir exactamente lo contrario: el aviso ya
      existe y no se manda dos veces. Meterlo en la lista de llamadas manda a
      dirección a telefonear a una familia que ya está enterada.

   2. **`avisado: true` NO significa «ya se le avisó».** Significa que esa
      ausencia pasa los tres candados y ENTRARÍA en la cola. El cron está
      apagado por omisión; hasta que alguien pulse «Encolar avisos» no ha salido
      nada. Lo que de verdad salió lo dice `cola`, que se cuenta aparte.

   De ahí que «a quién hay que llamar» no sea `!avisado`, sino los ausentes a
   los que el sistema no va a avisar y que además no están ya avisados. Los
   candados que retienen un aviso son deliberados —lector mudo, media clase
   ausente, expediente sin tutor— y por eso el motivo se enseña con su
   explicación al lado y no se esconde detrás de un icono rojo.
   ══════════════════════════════════════════════════════════════════════════ */

/** En qué situación está el aviso de un ausente concreto. */
export type ClaveSituacion = 'YA_AVISADO' | 'POR_AVISAR' | 'SIN_TUTOR' | 'RETENIDO';

export interface Situacion {
  clave: ClaveSituacion;
  /** El rótulo del chip. Nunca la constante del dominio en mayúsculas. */
  texto: string;
  /** Color del `Chip` de MUI. */
  color: 'success' | 'warning' | 'error' | 'info';
  /** Token CSS, para cuando hace falta teñir texto y no un chip. */
  variable: string;
  /** Qué significa para quien lee, en una frase. */
  explicacion: string;
  /**
   * ¿Esta familia se va a quedar sin enterarse si nadie hace nada?
   *
   * Es la única pregunta que decide si el nombre entra en la lista de
   * llamadas. Ni `avisado` ni `motivoRetencion` la contestan por sí solos.
   */
  hayQueLlamar: boolean;
}

const RETENIDO_GENERICO = (texto: string, explicacion: string): Situacion => ({
  clave: 'RETENIDO',
  texto,
  color: 'warning',
  variable: 'var(--ae-aviso)',
  explicacion,
  hayQueLlamar: true,
});

/**
 * Los cinco motivos de `MotivoNoAvisado`, dichos en castellano.
 *
 * El texto largo del servidor (`noAvisadas[].detalle`) es el dato concreto —qué
 * puerta, qué grupo, qué porcentaje— y se enseña además de esto, no en su
 * lugar: uno dice qué clase de candado saltó y el otro dice con qué cifras.
 */
const POR_MOTIVO: Record<string, Situacion> = {
  YA_AVISADO: {
    clave: 'YA_AVISADO',
    texto: 'Ya avisado',
    color: 'success',
    variable: 'var(--ae-exito)',
    explicacion:
      'El aviso de hoy para esta familia ya existe. No se manda dos veces: la clave del día lo impide.',
    hayQueLlamar: false,
  },
  SIN_TUTOR: {
    clave: 'SIN_TUTOR',
    texto: 'Sin tutor a quien avisar',
    color: 'error',
    variable: 'var(--ae-peligro)',
    explicacion:
      'El expediente del alumno no tiene ningún tutor vinculado. No hay a quién mandarle nada: hay que llamar y, de paso, arreglar el expediente.',
    hayQueLlamar: true,
  },
  PUERTAS_EN_RIESGO: RETENIDO_GENERICO(
    'Retenido: lector dudoso',
    'Un lector de entrada llevaba rato mudo mientras el plantel sí registraba pasos. Puede que el alumno entrara y nadie lo leyera, así que el aviso se retuvo a propósito.',
  ),
  CONCENTRACION_PLANTEL: RETENIDO_GENERICO(
    'Retenido: faltó medio plantel',
    'Faltaron tantos a la vez que parece un fallo de la plataforma y no doscientas ausencias reales. El candado prefiere no avisar a avisar en falso a todo el colegio.',
  ),
  CONCENTRACION_GRUPO: RETENIDO_GENERICO(
    'Retenido: faltó el grupo entero',
    'Casi todo el grupo figura ausente. Suele ser una salida, un cambio de aula o un lector de ese acceso: el candado retiene el aviso hasta que alguien lo mire.',
  ),
};

/**
 * Qué le pasa al aviso de este alumno.
 *
 * El orden importa: `motivoRetencion` manda sobre `avisado`, porque un ausente
 * bloqueado siempre llega con `avisado: false` y el motivo es lo único que
 * distingue «ya se le dijo» de «nadie se lo va a decir».
 */
export function situacionDe(
  /* Solo los dos campos que de verdad se leen, y no la fila entera.
     El bloque «Por qué no se avisó» de la pantalla llama a esta función con un
     motivo suelto —no tiene una fila, tiene un recuento por motivo— y con la
     firma anterior tenía que fabricar un `AusenteDelDia` completo de mentira.
     Cada campo que se le añada a la fila rompía esa llamada y obligaba a
     inventarse un valor más: así pasó con el teléfono del tutor. Pedir lo que
     se usa hace que las dos llamadas sean honestas. */
  fila: Pick<AusenteDelDia, 'avisado' | 'motivoRetencion'>,
): Situacion {
  if (fila.motivoRetencion) {
    return (
      POR_MOTIVO[fila.motivoRetencion] ??
      RETENIDO_GENERICO(
        `Retenido: ${fila.motivoRetencion}`,
        'El servidor retuvo el aviso por un motivo que esta pantalla todavía no sabe explicar. Se enseña tal cual en vez de esconderlo.',
      )
    );
  }
  if (fila.avisado) {
    return {
      clave: 'POR_AVISAR',
      texto: 'Por avisar',
      color: 'info',
      variable: 'var(--ae-info)',
      explicacion:
        'Pasa los tres candados. Entra en la cola en cuanto alguien pulse «Encolar avisos»; el envío automático está apagado por omisión.',
      hayQueLlamar: false,
    };
  }
  // No debería llegar nunca: todo ausente que no es avisable viene bloqueado
  // con su motivo. Si llega, se dice — es peor darlo por resuelto en silencio.
  return RETENIDO_GENERICO(
    'Sin clasificar',
    'El servidor no lo marcó como avisable ni dio un motivo de retención. Trátalo como pendiente de llamada hasta saber más.',
  );
}

/** Los ausentes cuya familia no se va a enterar si nadie hace nada. */
export function porLlamar(detalle: readonly AusenteDelDia[]): AusenteDelDia[] {
  return detalle.filter((a) => situacionDe(a).hayQueLlamar);
}

/**
 * El orden en el que se hacen las llamadas: primero quien no está avisado,
 * luego por grupo, y dentro del grupo por nombre.
 *
 * Los alumnos sin grupo van al final y no al principio: `''` ordena antes que
 * cualquier letra y dejaba «(sin grupo)» encabezando la lista de un colegio
 * donde eso son dos casos raros.
 */
export function ordenarAusentes(detalle: readonly AusenteDelDia[]): AusenteDelDia[] {
  return [...detalle].sort((a, b) => {
    const llamaA = situacionDe(a).hayQueLlamar ? 0 : 1;
    const llamaB = situacionDe(b).hayQueLlamar ? 0 : 1;
    if (llamaA !== llamaB) return llamaA - llamaB;
    const grupoA = a.grupo ?? '￿';
    const grupoB = b.grupo ?? '￿';
    if (grupoA !== grupoB) return grupoA.localeCompare(grupoB, 'es-MX');
    return a.nombre.localeCompare(b.nombre, 'es-MX');
  });
}

/**
 * El texto largo del servidor para cada motivo, indexado.
 *
 * `noAvisadas` ya trae el «por qué» con cifras concretas —qué puerta, qué
 * porcentaje— una vez por motivo. La lista nominal lo reutiliza en vez de
 * repetir los nombres: era el mismo dato dos veces en la misma pantalla.
 */
export function explicacionesDelServidor(
  noAvisadas: ResumenInasistencia['noAvisadas'],
): Map<string, string> {
  return new Map(noAvisadas.map((b) => [b.motivo, b.detalle]));
}

/* ── Lo que de verdad salió ────────────────────────────────────────────── */

const ESTADO_AVISO: Record<string, { uno: string; varios: string }> = {
  PENDIENTE: { uno: 'pendiente', varios: 'pendientes' },
  ENVIADO: { uno: 'enviado', varios: 'enviados' },
  FALLIDO: { uno: 'fallido', varios: 'fallidos' },
  DESCARTADO: { uno: 'descartado', varios: 'descartados' },
};

/** Los estados que significan «esto no llegó y no va a llegar solo». */
const ESTADOS_CON_PROBLEMA = ['FALLIDO', 'DESCARTADO'];

export interface ColaDelDia {
  total: number;
  /** «2 enviados, 1 pendiente». Cadena vacía si no hay nada en la cola. */
  texto: string;
  /** Avisos que fallaron o se descartaron: los que hay que mirar en /avisos. */
  conProblema: number;
  /** Encolados y todavía sin salir. */
  pendientes: number;
}

/**
 * La cola de avisos de ese día, leída.
 *
 * Es la única cifra de la respuesta que dice qué SALIÓ de verdad. `avisadas`
 * dice qué es avisable, que no es lo mismo mientras el cron esté apagado.
 */
export function leerCola(cola: ResumenInasistencia['cola'] | undefined): ColaDelDia {
  const porEstado = cola?.porEstado ?? {};
  const trozos: string[] = [];
  for (const [estado, n] of Object.entries(porEstado)) {
    if (!n) continue;
    const palabra = ESTADO_AVISO[estado] ?? { uno: estado, varios: estado };
    trozos.push(`${n} ${n === 1 ? palabra.uno : palabra.varios}`);
  }
  return {
    total: cola?.total ?? 0,
    texto: trozos.join(', '),
    conProblema: ESTADOS_CON_PROBLEMA.reduce((s, e) => s + (porEstado[e] ?? 0), 0),
    pendientes: porEstado.PENDIENTE ?? 0,
  };
}

/* ── Los que ni siquiera contaron como ausentes ────────────────────────── */

const MOTIVO_DESCARTE: Record<string, string> = {
  ALUMNO_INACTIVO: 'de baja',
  DIA_NO_LABORABLE: 'el día no es laborable para su nivel',
  AUN_NO_ES_HORA: 'todavía no vence la tolerancia de su nivel',
  TIENE_ENTRADA: 'sí registraron entrada',
  JUSTIFICADO: 'con justificante',
};

export interface Descarte {
  motivo: string;
  cuantos: number;
  texto: string;
}

/**
 * Por qué un alumno no llegó ni a contar como ausente.
 *
 * Se enseña porque es la diferencia entre «hoy solo faltaron tres» y «hoy la
 * mitad del colegio todavía no llega a su hora de corte». Un cero no se pinta:
 * el `Record` del servidor trae los cinco motivos siempre.
 */
export function descartesLegibles(
  descartes: ResumenInasistencia['descartes'] | undefined,
): Descarte[] {
  return Object.entries(descartes ?? {})
    .filter(([, n]) => n > 0)
    .map(([motivo, cuantos]) => ({
      motivo,
      cuantos,
      texto: MOTIVO_DESCARTE[motivo] ?? motivo.toLowerCase().replace(/_/g, ' '),
    }))
    .sort((a, b) => b.cuantos - a.cuantos);
}

/* ── El titular ────────────────────────────────────────────────────────── */

export interface TitularDeAusencias {
  ausencias: number;
  /** Los que ya tienen su aviso hecho (`YA_AVISADO`). */
  yaAvisados: number;
  /** Los que entrarían en la cola si alguien la lanza. */
  porAvisar: number;
  /** Los que nadie va a avisar: la lista de llamadas. */
  porLlamar: number;
}

/**
 * Los cuatro números del titular, contados sobre la lista nominal y no sobre
 * los agregados.
 *
 * A propósito: `avisadas` y `retenidas` del servidor cuentan bien, pero
 * mezclan `YA_AVISADO` con los candados dentro de «retenidas», y ahí está justo
 * la distinción que le importa a quien va a coger el teléfono.
 */
export function titular(detalle: readonly AusenteDelDia[]): TitularDeAusencias {
  let yaAvisados = 0;
  let porAvisar = 0;
  let llamadas = 0;
  for (const a of detalle) {
    const s = situacionDe(a);
    if (s.hayQueLlamar) llamadas++;
    else if (s.clave === 'YA_AVISADO') yaAvisados++;
    else porAvisar++;
  }
  return { ausencias: detalle.length, yaAvisados, porAvisar, porLlamar: llamadas };
}

/* ── ¿Hay con qué afirmar una falta? ───────────────────────────────────── */

/**
 * Un día sin ni un solo paso no prueba ninguna falta.
 *
 * Es la MISMA regla que ya usa Asistencia («Ni un solo paso… esta pantalla no
 * pinta N faltas: no tiene con qué demostrarlas»): con cero marcajes en todo
 * el plantel lo más probable es que los lectores no estén reportando, no que
 * haya faltado el colegio entero. El panel decía «Faltaron hoy 292» mientras
 * Asistencia se negaba a decirlo (B-20): dos definiciones de «falta» en la
 * misma mañana. Quien pinte un número de faltas pregunta esto primero.
 *
 * Solo cuenta si había a quién evaluar: sin alumnos evaluables (fin de
 * semana, día no laborable) no hay nada que desmentir.
 */
export function sinPasosEseDia(
  resumen: { alumnos?: { evaluables: number; conMarcaje: number } } | null | undefined,
): boolean {
  const a = resumen?.alumnos;
  return !!a && a.evaluables > 0 && a.conMarcaje === 0;
}

/* ── A quién se llama ──────────────────────────────────────────────────── */

export interface Llamada {
  /**
   * Qué pintar. `null` significa **no pintar nada**: el chip de la fila ya lo
   * dijo, y repetirlo es el defecto que esta pantalla ya corrigió una vez
   * cuando el bloque de motivos imprimía los mismos nombres que la lista.
   */
  clase: 'NUMERO' | 'SIN_NUMERO' | 'SIN_TUTOR' | null;
  /** A quién se llama, cuando hay alguien. */
  nombre: string | null;
  /** El número tal y como lo capturó la escuela, para leerlo. */
  telefono: string | null;
  /**
   * El mismo número listo para `tel:`, sin espacios, guiones ni paréntesis.
   *
   * Se limpia porque un `tel:+52 222 111 2233` con espacios lo marcan bien los
   * teléfonos pero no todos los marcadores de escritorio, y esta lista se usa
   * desde el ordenador de dirección tanto como desde un móvil. El `+` se
   * respeta: quitarlo convierte un número internacional en uno local.
   */
  marcar: string | null;
}

const NADA: Llamada = { clase: null, nombre: null, telefono: null, marcar: null };

/** Deja el número como lo quiere un `tel:`, conservando el prefijo `+`. */
export function paraMarcar(telefono: string): string {
  const limpio = telefono.replace(/[^\d+]/g, '');
  // Un `+` que no encabeza no es un prefijo internacional, es basura de
  // captura: «222+111» no se marca, se deja para que alguien lo arregle.
  return limpio.startsWith('+') ? `+${limpio.slice(1).replace(/\+/g, '')}` : limpio.replace(/\+/g, '');
}

/**
 * A quién hay que llamar por este ausente, y con qué número.
 *
 * El campo `detalle` del servidor existe —dicho por él— como «lista corta para
 * que dirección pueda llamar por teléfono», y hasta ahora no traía ningún
 * teléfono: la fila decía nombre, grupo, nivel y hora de corte, y ahí se
 * acababa. Quien tenía que llamar abría el expediente de cada niño para sacar
 * un número.
 *
 * Los dos nulos NO son el mismo problema y por eso no se dicen igual:
 *
 *  - **Sin tutor** es un expediente incompleto: no hay a quién avisar de nada,
 *    ni por teléfono ni por la cola. Cuando además es el motivo de retención,
 *    el chip ya lo está diciendo con todas sus letras y aquí se calla.
 *  - **Sin número** es un contacto a medias: hay un adulto responsable, y lo
 *    que falta es un dato que alguien puede capturar hoy mismo. Se enseña el
 *    nombre igual, porque saber a quién se busca ya es la mitad.
 */
export function aQuienLlamar(fila: AusenteDelDia): Llamada {
  const tutor = fila.tutor;
  if (!tutor) {
    // El chip «Sin tutor a quien avisar» ya ocupa la fila. Dos veces lo mismo
    // en dos renglones seguidos es ruido, no énfasis.
    if (situacionDe(fila).clave === 'SIN_TUTOR') return NADA;
    return { clase: 'SIN_TUTOR', nombre: null, telefono: null, marcar: null };
  }

  const telefono = tutor.telefono?.trim() ?? '';
  if (!telefono) {
    return { clase: 'SIN_NUMERO', nombre: tutor.nombre, telefono: null, marcar: null };
  }

  const marcar = paraMarcar(telefono);
  // Un campo con texto pero sin un solo dígito —«pendiente», «no tiene»— es
  // basura de captura: se enseña tal cual para que se vea y se arregle, pero
  // no se convierte en un enlace que no va a marcar nada.
  if (!/\d/.test(marcar)) {
    return { clase: 'SIN_NUMERO', nombre: tutor.nombre, telefono, marcar: null };
  }

  return { clase: 'NUMERO', nombre: tutor.nombre, telefono, marcar };
}

/* ══════════════════════════════════════════════════════════════════════════
   FILTRAR Y EXPORTAR LA LISTA

   Un día malo son ciento noventa nombres en una sola columna (el sábado 21 de
   noviembre de 2026 la pantalla medía 48 000 píxeles). La directora necesita
   ver solo a los que hay que llamar; la maestra de 3o B, solo a su grupo; y
   la secretaría, sacarlo a Excel para repartir las llamadas.

   Todo en memoria y a propósito: `detalle` ya llega entero y recortado por el
   servidor (al docente, a sus grupos). Filtrar aquí no ensancha nada.
   ══════════════════════════════════════════════════════════════════════════ */

export type FiltroLlamada = 'todos' | 'por-llamar' | 'avisados';

export interface CriteriosAusentes {
  busqueda: string;
  nivel: string;
  grupo: string;
  llamada: FiltroLlamada;
}

export const CRITERIOS_VACIOS: CriteriosAusentes = {
  busqueda: '',
  nivel: '',
  grupo: '',
  llamada: 'todos',
};

/** Sin acentos ni mayúsculas: «gomez» encuentra a Gómez. */
export function plano(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** Valor del filtro de grupo para quienes no tienen grupo. No choca con ningún nombre. */
export const SIN_GRUPO_FILTRO = '__sin-grupo__';

export function filtrarAusentes(
  lista: readonly AusenteDelDia[],
  c: CriteriosAusentes,
): AusenteDelDia[] {
  const q = plano(c.busqueda);
  return lista.filter((a) => {
    if (c.nivel && a.nivel !== c.nivel) return false;
    if (c.grupo) {
      if (c.grupo === SIN_GRUPO_FILTRO ? a.grupo !== null : a.grupo !== c.grupo) return false;
    }
    if (c.llamada !== 'todos') {
      const llama = situacionDe(a).hayQueLlamar;
      if (c.llamada === 'por-llamar' && !llama) return false;
      if (c.llamada === 'avisados' && llama) return false;
    }
    if (q) {
      const pajar = plano(`${a.nombre} ${a.grupo ?? ''} ${a.tutor?.nombre ?? ''}`);
      // Cada palabra por separado: «ana 3o» encuentra a Ana de 3o B.
      if (!q.split(/\s+/).every((p) => pajar.includes(p))) return false;
    }
    return true;
  });
}

/** Los grupos y niveles presentes en la lista, para los desplegables. */
export function opcionesDeAusentes(lista: readonly AusenteDelDia[]): {
  niveles: string[];
  grupos: string[];
  haySinGrupo: boolean;
} {
  const niveles = new Set<string>();
  const grupos = new Set<string>();
  let haySinGrupo = false;
  for (const a of lista) {
    niveles.add(a.nivel);
    if (a.grupo) grupos.add(a.grupo);
    else haySinGrupo = true;
  }
  const ORDEN = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'];
  return {
    niveles: [...niveles].sort((x, y) => ORDEN.indexOf(x) - ORDEN.indexOf(y)),
    grupos: [...grupos].sort((x, y) => x.localeCompare(y, 'es-MX', { numeric: true })),
    haySinGrupo,
  };
}

/** Una fila del CSV de llamadas: lo que se necesita para repartirlas en papel. */
export function filaCsvAusente(a: AusenteDelDia) {
  const s = situacionDe(a);
  const l = aQuienLlamar(a);
  return {
    alumno: a.nombre,
    grupo: a.grupo ?? 'Sin grupo asignado',
    nivel: a.nivel,
    corte: a.horaCorte,
    situacion: s.texto,
    hayQueLlamar: s.hayQueLlamar,
    tutor: a.tutor?.nombre ?? '',
    telefono: l.clase === 'NUMERO' ? l.telefono : (a.tutor?.telefono ?? ''),
  };
}
