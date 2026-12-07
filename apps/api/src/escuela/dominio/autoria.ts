/**
 * Tanda 3 (07-12-2026) — autoría honesta de una entrega, en lugar de un detector de IA.
 *
 * Decisión de producto (propuesta aprobada por Adam): QuillSlate NO da un «porcentaje hecho con IA». Los
 * detectores se equivocan demasiado para acusar a un alumno, y más con quien escribe en su segunda lengua.
 * Lo que sí da es evidencia del proceso, para que el maestro mire de cerca y decida:
 *
 * - cómo se escribió (sesiones, tiempo, borradores y bloques pegados de golpe), reproducible;
 * - la regla de IA de la tarea y lo que el alumno declara haber usado;
 * - tres preguntas sobre lo que el alumno mismo escribió, para una defensa oral de 2 minutos.
 *
 * Aquí solo hay cálculo puro. Base de datos, permisos e IA viven en `autoria.service.ts`.
 */

/** Un bloque pegado de este tamaño o más se cuenta y se resalta. Menos es una palabra o una cita corta. */
export const UMBRAL_PEGADO = 40;
/** Más de esto sin escribir separa dos sesiones. */
export const PAUSA_DE_SESION_MS = 30 * 60_000;
/** Entre dos fotos, solo cuenta como tiempo escribiendo si están a menos de esto. */
export const HUECO_ACTIVO_MS = 5 * 60_000;
/** Tope de fotos por alumno y tarea; al pasarlo se adelgazan las más viejas. */
export const MAX_INSTANTANEAS = 300;
export const MAX_TEXTO = 20_000;

export interface Instantanea {
  id?: string;
  en: Date;
  texto: string;
  tecleados: number;
  pegados: number;
  pegado: string | null;
}

export interface TramoDeLinea {
  desde: string;
  hasta: string;
  tipo: 'escritura' | 'pegado';
}

export interface ResumenDeRedaccion {
  sesiones: number;
  minutosEscribiendo: number;
  bloquesPegados: number;
  palabrasPegadas: number;
  borradores: number;
  caracteresTecleados: number;
  caracteresPegados: number;
  primeraEn: string | null;
  ultimaEn: string | null;
  /** Para pintar la línea de tiempo: escritura y pegados, en orden. */
  linea: TramoDeLinea[];
}

export function contarPalabras(texto: string): number {
  const t = texto.trim();
  return t ? t.split(/\s+/u).length : 0;
}

/** Resume cómo se escribió a partir de las fotos (en cualquier orden). */
export function resumirRedaccion(fotos: readonly Instantanea[]): ResumenDeRedaccion {
  const orden = [...fotos].sort((a, b) => a.en.getTime() - b.en.getTime());
  let sesiones = 0;
  let activoMs = 0;
  let bloquesPegados = 0;
  let palabrasPegadas = 0;
  let tecleados = 0;
  let pegados = 0;
  const linea: TramoDeLinea[] = [];
  let previo: Instantanea | null = null;
  for (const f of orden) {
    const hueco = previo ? f.en.getTime() - previo.en.getTime() : Infinity;
    if (hueco > PAUSA_DE_SESION_MS) sesiones++;
    else if (hueco <= HUECO_ACTIVO_MS) activoMs += hueco;
    tecleados += Math.max(0, f.tecleados);
    pegados += Math.max(0, f.pegados);
    const esPegado = !!f.pegado && f.pegado.length >= UMBRAL_PEGADO;
    if (esPegado) {
      bloquesPegados++;
      palabrasPegadas += contarPalabras(f.pegado!);
    }
    const desde = previo && hueco <= HUECO_ACTIVO_MS ? previo.en : f.en;
    const tipo: TramoDeLinea['tipo'] = esPegado ? 'pegado' : 'escritura';
    const ultimo = linea[linea.length - 1];
    if (ultimo && ultimo.tipo === tipo && ultimo.hasta === desde.toISOString()) {
      ultimo.hasta = f.en.toISOString();
    } else {
      linea.push({ desde: desde.toISOString(), hasta: f.en.toISOString(), tipo });
    }
    previo = f;
  }
  return {
    sesiones,
    minutosEscribiendo: Math.round(activoMs / 60_000),
    bloquesPegados,
    palabrasPegadas,
    borradores: orden.length,
    caracteresTecleados: tecleados,
    caracteresPegados: pegados,
    primeraEn: orden[0]?.en.toISOString() ?? null,
    ultimaEn: orden[orden.length - 1]?.en.toISOString() ?? null,
    linea,
  };
}

/** Normaliza espacios para comparar un bloque pegado contra la versión final (el alumno pudo reacomodar líneas). */
function plano(s: string): string {
  return s.replace(/\s+/gu, ' ').trim();
}

/**
 * Qué bloques pegados de golpe siguen en el texto entregado, con su posición, para resaltarlos en ámbar suave.
 * Si el alumno los reescribió, ya no están y no se resaltan: lo que se mira es lo que entregó.
 */
export function fragmentosPegados(
  textoFinal: string,
  fotos: readonly Instantanea[],
): { inicio: number; fin: number; palabras: number }[] {
  const salida: { inicio: number; fin: number; palabras: number }[] = [];
  const vistos = new Set<string>();
  for (const f of fotos) {
    if (!f.pegado || f.pegado.length < UMBRAL_PEGADO) continue;
    const bloque = plano(f.pegado);
    if (!bloque || vistos.has(bloque)) continue;
    vistos.add(bloque);
    let i = textoFinal.indexOf(f.pegado.trim());
    let largo = f.pegado.trim().length;
    if (i < 0) {
      // Sin coincidencia exacta: buscar ignorando saltos y espacios dobles.
      const idx = buscarPlano(textoFinal, bloque);
      if (!idx) continue;
      i = idx.inicio;
      largo = idx.fin - idx.inicio;
    }
    salida.push({ inicio: i, fin: i + largo, palabras: contarPalabras(f.pegado) });
  }
  return salida.sort((a, b) => a.inicio - b.inicio).filter((r, k, arr) => k === 0 || r.inicio >= arr[k - 1].fin);
}

function buscarPlano(texto: string, bloquePlano: string): { inicio: number; fin: number } | null {
  // Mapa de índice del texto plano → índice del original.
  const mapa: number[] = [];
  let planoTxt = '';
  let enEspacio = false;
  for (let k = 0; k < texto.length; k++) {
    const c = texto[k];
    if (/\s/u.test(c)) {
      if (!enEspacio && planoTxt.length > 0) {
        planoTxt += ' ';
        mapa.push(k);
      }
      enEspacio = true;
    } else {
      planoTxt += c;
      mapa.push(k);
      enEspacio = false;
    }
  }
  const i = planoTxt.indexOf(bloquePlano);
  if (i < 0) return null;
  return { inicio: mapa[i], fin: mapa[i + bloquePlano.length - 1] + 1 };
}

/** Qué fotos borrar para no pasar del tope: se conservan la primera, la última, todas las de pegados y una de cada dos viejas. */
export function idsParaAdelgazar(fotos: readonly (Instantanea & { id: string })[], max = MAX_INSTANTANEAS): string[] {
  if (fotos.length <= max) return [];
  const orden = [...fotos].sort((a, b) => a.en.getTime() - b.en.getTime());
  const sobran = orden.length - max;
  const borrar: string[] = [];
  for (let k = 1; k < orden.length - 1 && borrar.length < sobran; k += 2) {
    if (orden[k].pegado) continue;
    borrar.push(orden[k].id);
  }
  return borrar;
}

/* ── Defensa oral ─────────────────────────────────────────────────────────── */

/** Divide en oraciones de forma sencilla (punto, signos de cierre o salto de línea). */
export function oraciones(texto: string): string[] {
  return texto
    .replace(/\r/g, '')
    .split(/(?<=[.!?…])\s+|\n+/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function recortar(s: string, max: number): string {
  if (s.length <= max) return s;
  const corte = s.slice(0, max);
  const esp = corte.lastIndexOf(' ');
  return `${(esp > max * 0.6 ? corte.slice(0, esp) : corte).replace(/[,;:]$/u, '')}…`;
}

/**
 * Tres preguntas sacadas del propio texto, sin IA. Es el respaldo cuando la puerta de IA no está configurada o
 * falla: elige las oraciones con más sustancia (largas y repartidas por el texto) y le pide al alumno explicarlas,
 * dar un ejemplo o defender el porqué. Quien escribió su trabajo lo puede explicar.
 */
export function preguntasDesdeTexto(texto: string): string[] {
  const candidatas = oraciones(texto)
    .map((s, i) => ({ s: s.replace(/^[-•*\d.)\s]+/u, '').trim(), i }))
    .filter((c) => contarPalabras(c.s) >= 6);
  if (candidatas.length === 0) {
    return [
      'Explica con tus palabras de qué trata tu entrega.',
      '¿Qué fue lo más difícil de hacerla y cómo lo resolviste?',
      'Si tuvieras que mejorar una parte, ¿cuál sería y por qué?',
    ];
  }
  // Las más largas, pero de partes distintas del texto (inicio, medio, final).
  const n = candidatas.length;
  const tercios = [0, 1, 2].map((t) =>
    candidatas.filter((c, k) => Math.min(2, Math.floor((k * 3) / n)) === t).sort((a, b) => b.s.length - a.s.length)[0],
  );
  const elegidas = (tercios.filter(Boolean) as { s: string; i: number }[]).slice(0, 3);
  for (const c of [...candidatas].sort((a, b) => b.s.length - a.s.length)) {
    if (elegidas.length >= 3) break;
    if (!elegidas.includes(c)) elegidas.push(c);
  }
  elegidas.sort((a, b) => a.i - b.i);
  const moldes = [
    (x: string) => `Escribiste: «${x}». Explícalo con tus palabras.`,
    (x: string) => `Dices que «${x}». Dame un ejemplo concreto.`,
    (x: string) => `¿Por qué afirmas que «${x}»? ¿De dónde lo sacaste?`,
  ];
  const preguntas = elegidas.map((c, k) => moldes[k % moldes.length](recortar(c.s.replace(/[.!?…]+$/u, ''), 110)));
  while (preguntas.length < 3) {
    preguntas.push(
      preguntas.length === 1
        ? '¿Qué fue lo más difícil de hacer esta entrega y cómo lo resolviste?'
        : 'Si tuvieras que mejorar una parte, ¿cuál sería y por qué?',
    );
  }
  return preguntas;
}

/** Limpia preguntas que vengan de la IA o del maestro: 1 a 5, sin vacías, de largo razonable. */
export function limpiarPreguntas(entrada: unknown): string[] {
  if (!Array.isArray(entrada)) return [];
  return entrada
    .map((p) => String(p ?? '').replace(/\s+/gu, ' ').trim().slice(0, 300))
    .filter((p) => p.length >= 8)
    .slice(0, 5);
}

/* ── Nivel de IA ──────────────────────────────────────────────────────────── */

export type NivelIA = 'SIN_IA' | 'IDEAS' | 'EDICION' | 'LIBRE';

export const NIVELES_IA: readonly NivelIA[] = ['SIN_IA', 'IDEAS', 'EDICION', 'LIBRE'];

export const REGLA_IA: Record<NivelIA, { nombre: string; regla: string }> = {
  SIN_IA: { nombre: 'Sin IA', regla: 'No uses inteligencia artificial en esta tarea, ni para ideas ni para corregir.' },
  IDEAS: { nombre: 'Ideas', regla: 'Puedes usar IA para ideas o un esquema. El texto lo escribes tú.' },
  EDICION: { nombre: 'Edición', regla: 'Escribe tú; puedes usar IA para corregir ortografía, estilo y orden.' },
  LIBRE: { nombre: 'Libre', regla: 'Puedes usar IA como quieras. Declara qué usaste y para qué.' },
};

/** El tutor socrático se ofrece si la regla permite algo de IA. Sin regla o «Sin IA», no. */
export function tutorDisponible(nivel: NivelIA | null): boolean {
  return nivel === 'IDEAS' || nivel === 'EDICION' || nivel === 'LIBRE';
}

export function esNivelIA(v: unknown): v is NivelIA {
  return typeof v === 'string' && (NIVELES_IA as readonly string[]).includes(v);
}
