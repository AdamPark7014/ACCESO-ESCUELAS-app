/**
 * Cuestionarios que se califican solos. Puro.
 *
 * Cuatro tipos para empezar (los que cubren casi todo en primaria y
 * secundaria): opción múltiple (una o varias correctas), verdadero o falso,
 * respuesta corta exacta y numérica con tolerancia.
 */

export type TipoPregunta = 'OPCION_MULTIPLE' | 'VERDADERO_FALSO' | 'RESPUESTA_CORTA' | 'NUMERICA';

export interface Pregunta {
  id: string;
  tipo: TipoPregunta;
  enunciado: string;
  puntos: number;
  /** Solo opción múltiple. */
  opciones?: Array<{ id: string; texto: string }>;
  /**
   *  · OPCION_MULTIPLE: ids de las correctas (todas, sin ninguna incorrecta).
   *  · VERDADERO_FALSO: true o false.
   *  · RESPUESTA_CORTA: respuestas aceptadas.
   *  · NUMERICA: { valor, tolerancia }.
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

export function esCorrecta(p: Pregunta, r: Respuesta | undefined): boolean {
  if (r === undefined || r === null) return false;
  switch (p.tipo) {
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
    const xs = v
      .filter((x) => typeof x === 'string')
      .slice(0, 8)
      .map((x) => x.slice(0, 20));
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
    const ok = esCorrecta(p, respuestas[p.id]);
    if (ok) puntos += vale;
    return { preguntaId: p.id, correcta: ok, puntos: ok ? vale : 0 };
  });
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
  };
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
