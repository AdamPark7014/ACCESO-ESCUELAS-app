/**
 * Cuestionarios que se califican solos. Puro.
 *
 * Opción múltiple (una o varias correctas), verdadero o falso, respuesta
 * corta exacta y numérica con tolerancia. Exámenes (07-12-2026) suma
 * relacionar columnas, ordenar y completar espacios, con crédito parcial.
 */

export type TipoPregunta =
  | 'OPCION_MULTIPLE'
  | 'VERDADERO_FALSO'
  | 'RESPUESTA_CORTA'
  | 'NUMERICA'
  | 'RELACIONAR'
  | 'ORDENAR'
  | 'COMPLETAR';

export const TIPOS_PREGUNTA: TipoPregunta[] = [
  'OPCION_MULTIPLE',
  'VERDADERO_FALSO',
  'RESPUESTA_CORTA',
  'NUMERICA',
  'RELACIONAR',
  'ORDENAR',
  'COMPLETAR',
];

/** Un espacio para completar se escribe con tres o más guiones bajos: «El agua hierve a ___ °C». */
const ESPACIO = /_{3,}/g;
export const contarEspacios = (enunciado: string) => (enunciado.match(ESPACIO) ?? []).length;

export interface Pregunta {
  id: string;
  tipo: TipoPregunta;
  enunciado: string;
  puntos: number;
  /**
   * Opción múltiple y ordenar: las opciones. Relacionar: las dos columnas,
   * cada elemento con `lado` 'izq' o 'der'.
   */
  opciones?: Array<{ id: string; texto: string; lado?: 'izq' | 'der' }>;
  /**
   *  · OPCION_MULTIPLE: ids de las correctas (todas, sin ninguna incorrecta).
   *  · VERDADERO_FALSO: true o false.
   *  · RESPUESTA_CORTA: respuestas aceptadas.
   *  · NUMERICA: { valor, tolerancia }.
   *  · RELACIONAR: { [idIzquierda]: idDerecha }.
   *  · ORDENAR: ids en el orden correcto.
   *  · COMPLETAR: por cada espacio, la lista de respuestas aceptadas.
   */
  correcta: unknown;
}

export type Respuesta = string | string[] | boolean | number | null;

export interface Calificado {
  puntos: number;
  posibles: number;
  calificacion: number;
  detalle: Array<{ preguntaId: string; correcta: boolean; puntos: number }>;
}

/** «Ciudad de México», «ciudad de mexico » y «CIUDAD DE MÉXICO» son la misma respuesta. */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Qué parte de la pregunta acertó, de 0 a 1. Relacionar, ordenar y completar
 * dan crédito parcial (cada pareja, posición o espacio vale lo mismo); los
 * demás tipos son todo o nada.
 */
export function fraccionAcertada(p: Pregunta, r: Respuesta | undefined): number {
  if (r === undefined || r === null) return 0;
  switch (p.tipo) {
    case 'RELACIONAR': {
      const c = (p.correcta && typeof p.correcta === 'object' && !Array.isArray(p.correcta)
        ? p.correcta
        : {}) as Record<string, string>;
      const claves = Object.keys(c);
      if (claves.length === 0 || !Array.isArray(r)) return 0;
      const elegido = new Map<string, string>();
      for (const par of r) {
        const [izq, der] = String(par).split(':');
        if (izq && der && !elegido.has(izq)) elegido.set(izq, der);
      }
      return claves.filter((k) => elegido.get(k) === String(c[k])).length / claves.length;
    }
    case 'ORDENAR': {
      const c = Array.isArray(p.correcta) ? p.correcta.map(String) : [];
      if (c.length === 0 || !Array.isArray(r) || r.length !== c.length) return 0;
      if (new Set(r).size !== r.length) return 0;
      return c.filter((id, i) => r[i] === id).length / c.length;
    }
    case 'COMPLETAR': {
      const c = Array.isArray(p.correcta) ? (p.correcta as unknown[]) : [];
      if (c.length === 0) return 0;
      const xs = Array.isArray(r) ? r : typeof r === 'string' ? [r] : [];
      const bien = c.filter((aceptadas, i) => {
        const dicho = xs[i];
        if (typeof dicho !== 'string' || !dicho.trim()) return false;
        const lista = (Array.isArray(aceptadas) ? aceptadas : [aceptadas]).map((a) =>
          normalizar(String(a)),
        );
        return lista.includes(normalizar(dicho));
      }).length;
      return bien / c.length;
    }
    default:
      return esCorrecta(p, r) ? 1 : 0;
  }
}

export function esCorrecta(p: Pregunta, r: Respuesta | undefined): boolean {
  if (r === undefined || r === null) return false;
  switch (p.tipo) {
    case 'RELACIONAR':
    case 'ORDENAR':
    case 'COMPLETAR':
      return fraccionAcertada(p, r) === 1;
    case 'OPCION_MULTIPLE': {
      const correctas = new Set((Array.isArray(p.correcta) ? p.correcta : []).map(String));
      const elegidas = new Set((Array.isArray(r) ? r : [r]).map(String));
      return (
        correctas.size > 0 &&
        correctas.size === elegidas.size &&
        [...correctas].every((c) => elegidas.has(c))
      );
    }
    case 'VERDADERO_FALSO':
      return typeof r === 'boolean' && r === p.correcta;
    case 'RESPUESTA_CORTA': {
      const aceptadas = (Array.isArray(p.correcta) ? p.correcta : []).map((a) =>
        normalizar(String(a)),
      );
      return typeof r === 'string' && aceptadas.includes(normalizar(r));
    }
    case 'NUMERICA': {
      const c = p.correcta as { valor?: number; tolerancia?: number } | null;
      const n = leerNumero(r);
      if (!c || n === null || !Number.isFinite(Number(c.valor))) return false;
      return Math.abs(n - Number(c.valor)) <= Math.abs(Number(c.tolerancia ?? 0)) + 1e-9;
    }
    default:
      return false;
  }
}

/**
 * Lee lo que escribió el alumno como número. Vacío no es cero.
 * «1,000» y «1 000» son mil; «3,5» es tres y medio; «1,000.5» es mil y medio.
 */
export function leerNumero(r: unknown): number | null {
  if (typeof r === 'number') return Number.isFinite(r) ? r : null;
  if (typeof r !== 'string') return null;
  let t = r.trim().replace(/\s+/g, '');
  if (!t) return null;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^-?\d+,\d+$/.test(t)) t = t.replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Deja solo respuestas con forma válida: texto, sí/no, número o lista de
 * textos. Un objeto o un valor raro se descarta (cuenta como sin contestar).
 */
export function limpiarRespuesta(v: unknown): Respuesta | undefined {
  if (typeof v === 'string') return v.slice(0, 500);
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (Array.isArray(v)) {
    // Hasta 20 elementos: parejas de relacionar, pasos de ordenar o espacios de completar.
    if (v.length > 20) return undefined;
    const xs = v.filter((x) => typeof x === 'string').map((x) => x.slice(0, 200));
    return xs.length === v.length ? xs : undefined;
  }
  return undefined;
}

export function calificarCuestionario(
  preguntas: Pregunta[],
  respuestas: Record<string, Respuesta>,
): Calificado {
  let puntos = 0;
  let posibles = 0;
  const detalle = preguntas.map((p) => {
    const vale = Math.max(0, p.puntos);
    posibles += vale;
    const fraccion = fraccionAcertada(p, respuestas[p.id]);
    const gana = Math.round(vale * fraccion * 100) / 100;
    puntos += gana;
    return { preguntaId: p.id, correcta: fraccion === 1, puntos: gana };
  });
  puntos = Math.round(puntos * 100) / 100;
  return {
    puntos,
    posibles,
    calificacion: posibles > 0 ? Math.round((puntos / posibles) * 1000) / 10 : 0,
    detalle,
  };
}

/** Lo que ve el alumno al contestar: nunca la respuesta correcta. */
export function paraContestar(p: Pregunta) {
  return {
    id: p.id,
    tipo: p.tipo,
    enunciado: p.enunciado,
    puntos: p.puntos,
    ...(p.tipo === 'OPCION_MULTIPLE'
      ? {
          opciones: p.opciones ?? [],
          variasCorrectas: Array.isArray(p.correcta) && p.correcta.length > 1,
        }
      : {}),
    ...(p.tipo === 'RELACIONAR'
      ? {
          izquierda: (p.opciones ?? [])
            .filter((o) => o.lado !== 'der')
            .map(({ id, texto }) => ({ id, texto })),
          // La columna derecha va revuelta: en el orden guardado coincidiría con la izquierda.
          derecha: revolverDistinto(
            (p.opciones ?? []).filter((o) => o.lado === 'der').map(({ id, texto }) => ({ id, texto })),
            `${p.id}:der`,
          ),
        }
      : {}),
    ...(p.tipo === 'ORDENAR'
      ? {
          opciones: revolverDistinto(
            (p.opciones ?? []).map(({ id, texto }) => ({ id, texto })),
            `${p.id}:ord`,
          ),
        }
      : {}),
    ...(p.tipo === 'COMPLETAR' ? { espacios: contarEspacios(p.enunciado) } : {}),
  };
}

/** Revuelve y, si por azar quedó igual, lo recorre uno: nunca se entrega ya resuelto. */
function revolverDistinto<T>(lista: T[], semilla: string): T[] {
  if (lista.length < 2) return lista;
  const r = mezclar(lista, semilla);
  return r.every((x, i) => x === lista[i]) ? [...r.slice(1), r[0]] : r;
}

/** Revisa que una pregunta se pueda calificar antes de guardarla. */
export function validarPregunta(p: Omit<Pregunta, 'id'>): string | null {
  if (!p.enunciado?.trim()) return 'La pregunta necesita enunciado.';
  if (!(p.puntos > 0) || p.puntos > 100) return 'Los puntos van de 1 a 100.';
  switch (p.tipo) {
    case 'OPCION_MULTIPLE': {
      const ops = p.opciones ?? [];
      if (ops.length < 2 || ops.length > 8) return 'Pon de 2 a 8 opciones.';
      const ids = new Set(ops.map((o) => o.id));
      if (ids.size !== ops.length || ops.some((o) => !o.id))
        return 'Cada opción necesita su propia clave.';
      if (ops.some((o) => !o.texto?.trim())) return 'Ninguna opción puede ir vacía.';
      const c = Array.isArray(p.correcta) ? p.correcta.map(String) : [];
      if (new Set(c).size !== c.length) return 'Una opción correcta está repetida.';
      if (c.length === 0 || c.some((x) => !ids.has(x)))
        return 'Marca al menos una opción correcta.';
      return null;
    }
    case 'VERDADERO_FALSO':
      return typeof p.correcta === 'boolean' ? null : 'Indica si es verdadero o falso.';
    case 'RESPUESTA_CORTA':
      if (!Array.isArray(p.correcta) || !p.correcta.some((a) => typeof a === 'string' && a.trim()))
        return 'Escribe al menos una respuesta aceptada.';
      if (p.correcta.length > 20 || p.correcta.some((a) => typeof a !== 'string' || a.length > 200))
        return 'Hasta 20 respuestas aceptadas, de 200 letras cada una.';
      return null;
    case 'NUMERICA': {
      const c = p.correcta as { valor?: number; tolerancia?: number } | null;
      return c &&
        typeof c === 'object' &&
        typeof c.valor === 'number' &&
        Number.isFinite(c.valor) &&
        Number.isFinite(Number(c.tolerancia ?? 0)) &&
        Number(c.tolerancia ?? 0) >= 0
        ? null
        : 'Indica el valor correcto y la tolerancia.';
    }
    case 'RELACIONAR': {
      const ops = p.opciones ?? [];
      const izq = ops.filter((o) => o.lado === 'izq');
      const der = ops.filter((o) => o.lado === 'der');
      if (izq.length < 2 || izq.length > 10 || der.length < 2 || der.length > 12)
        return 'Pon de 2 a 10 elementos a la izquierda y de 2 a 12 a la derecha.';
      if (ops.some((o) => !o.texto?.trim())) return 'Ningún elemento puede ir vacío.';
      const ids = ops.map((o) => o.id);
      if (new Set(ids).size !== ids.length || ids.some((x) => !x || x.includes(':')))
        return 'Cada elemento necesita su propia clave.';
      const c = p.correcta as Record<string, unknown> | null;
      if (!c || typeof c !== 'object' || Array.isArray(c)) return 'Indica la pareja de cada elemento.';
      const derIds = new Set(der.map((o) => o.id));
      if (izq.some((o) => !derIds.has(String(c[o.id] ?? ''))))
        return 'Cada elemento de la izquierda necesita su pareja.';
      if (Object.keys(c).some((k) => !izq.some((o) => o.id === k)))
        return 'Hay una pareja de un elemento que no existe.';
      return null;
    }
    case 'ORDENAR': {
      const ops = p.opciones ?? [];
      if (ops.length < 3 || ops.length > 10) return 'Pon de 3 a 10 elementos para ordenar.';
      if (ops.some((o) => !o.texto?.trim())) return 'Ningún elemento puede ir vacío.';
      const ids = ops.map((o) => o.id);
      if (new Set(ids).size !== ids.length || ids.some((x) => !x))
        return 'Cada elemento necesita su propia clave.';
      const c = Array.isArray(p.correcta) ? p.correcta.map(String) : [];
      if (c.length !== ids.length || new Set(c).size !== c.length || c.some((x) => !ids.includes(x)))
        return 'Indica el orden correcto con todos los elementos.';
      return null;
    }
    case 'COMPLETAR': {
      const n = contarEspacios(p.enunciado ?? '');
      if (n < 1 || n > 10) return 'Marca de 1 a 10 espacios con tres guiones bajos (___).';
      const c = p.correcta;
      if (!Array.isArray(c) || c.length !== n)
        return 'Escribe las respuestas aceptadas de cada espacio.';
      const bien = c.every(
        (lista) =>
          Array.isArray(lista) &&
          lista.length >= 1 &&
          lista.length <= 10 &&
          lista.every((a) => typeof a === 'string' && a.trim() && a.length <= 100),
      );
      return bien ? null : 'Cada espacio necesita de 1 a 10 respuestas aceptadas, de hasta 100 letras.';
    }
    default:
      return 'Tipo de pregunta desconocido.';
  }
}

/** Orden aleatorio estable por alumno e intento (mismo orden si recarga). */
export function mezclar<T>(lista: T[], semilla: string): T[] {
  let h = 2166136261;
  for (const c of semilla) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const r = [...lista];
  for (let i = r.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    const j = h % (i + 1);
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}


/* ─────────────────────────── Banco y sorteo ─────────────────────────── */

export type Dificultad = 'FACIL' | 'MEDIA' | 'DIFICIL';

export interface PreguntaDeBanco extends Pregunta {
  dificultad: Dificultad;
  tema?: string | null;
}

export interface Regla {
  bancoId: string;
  cantidad: number;
  dificultad?: Dificultad | null;
  tema?: string | null;
}

const delTema = (p: { tema?: string | null }, tema?: string | null) =>
  !tema || normalizar(p.tema ?? '') === normalizar(tema);

/**
 * Para cada regla, cuántas preguntas le faltan al banco para cumplirla. Se
 * cuenta en orden y sin repetir: si dos reglas piden del mismo montón, la
 * segunda no puede usar las de la primera. Lista vacía = el sorteo alcanza.
 */
export function faltantesDelSorteo(
  reglas: Regla[],
  bancos: Record<string, PreguntaDeBanco[]>,
): Array<{ indice: number; faltan: number }> {
  const usadas = new Set<string>();
  const faltan: Array<{ indice: number; faltan: number }> = [];
  reglas.forEach((r, indice) => {
    const libres = (bancos[r.bancoId] ?? []).filter(
      (p) => !usadas.has(p.id) && (!r.dificultad || p.dificultad === r.dificultad) && delTema(p, r.tema),
    );
    libres.slice(0, r.cantidad).forEach((p) => usadas.add(p.id));
    if (libres.length < r.cantidad) faltan.push({ indice, faltan: r.cantidad - libres.length });
  });
  return faltan;
}

/**
 * Las preguntas que le tocan a un alumno: de cada regla, `cantidad` al azar
 * (estable por semilla, sin repetir entre reglas). Si el banco no alcanza, da
 * las que haya: el servidor revisa antes con `faltantesDelSorteo`.
 */
export function sortearPreguntas(
  reglas: Regla[],
  bancos: Record<string, PreguntaDeBanco[]>,
  semilla: string,
): PreguntaDeBanco[] {
  const usadas = new Set<string>();
  const salen: PreguntaDeBanco[] = [];
  reglas.forEach((r, i) => {
    const libres = (bancos[r.bancoId] ?? []).filter(
      (p) => !usadas.has(p.id) && (!r.dificultad || p.dificultad === r.dificultad) && delTema(p, r.tema),
    );
    for (const p of mezclar(libres, `${semilla}:${i}`).slice(0, Math.max(0, r.cantidad))) {
      usadas.add(p.id);
      salen.push(p);
    }
  });
  return salen;
}
