/**
 * Tanda 2 (07-12-2026) — el curso por unidades.
 *
 * Reglas puras del constructor de curso: estado de una unidad, qué ve la familia, dónde cae un elemento al
 * soltarlo y qué le pasa a su fecha. La base de datos y los permisos viven en `unidades.service.ts`.
 *
 * Una unidad agrupa tareas y materiales y se publica entera. Lo que está dentro de una unidad sin publicar no
 * lo ven el alumno ni la familia (es el «Publicar módulo» de Canvas). Lo que no está en ninguna unidad sigue
 * como antes: lo gobierna solo `abreEn` de la tarea.
 */

export type EstadoUnidad = 'BORRADOR' | 'PROGRAMADA' | 'PUBLICADA';

export function estadoDeUnidad(u: { publicaEn: Date | null }, ahora: Date): EstadoUnidad {
  if (!u.publicaEn) return 'BORRADOR';
  return u.publicaEn.getTime() > ahora.getTime() ? 'PROGRAMADA' : 'PUBLICADA';
}

/**
 * Filtro de Prisma para tareas y materiales que la familia y el alumno pueden ver por su unidad: sin unidad,
 * o en una unidad ya publicada. Se combina (AND) con el de `abreEn` que ya existía.
 */
export function dondeUnidadPublicada(ahora: Date) {
  return { OR: [{ unidadId: null }, { unidad: { publicaEn: { lte: ahora } } }] };
}

/** Lo mismo sobre una fila ya leída (para servicios que filtran en memoria). */
export function visiblePorUnidad(
  fila: { unidadId?: string | null; unidad?: { publicaEn: Date | null } | null },
  ahora: Date,
): boolean {
  if (!fila.unidadId) return true;
  const p = fila.unidad?.publicaEn;
  return !!p && p.getTime() <= ahora.getTime();
}

/** Inserta `id` en `lista` en la posición `indice` (acotada), quitándolo antes si ya estaba. */
export function insertarEn(lista: readonly string[], id: string, indice: number): string[] {
  const sin = lista.filter((x) => x !== id);
  const i = Math.max(0, Math.min(Math.trunc(Number.isFinite(indice) ? indice : sin.length), sin.length));
  return [...sin.slice(0, i), id, ...sin.slice(i)];
}

/** Fin del día (23:59:59.999) de una fecha en la zona del colegio, como instante UTC. */
export function finDelDia(fecha: Date, zona: string): Date {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(fecha); // AAAA-MM-DD
  // 23:59:59.999 local = medianoche del día siguiente local menos 1 ms.
  const [a, m, d] = partes.split('-').map(Number);
  const mediodiaUtc = Date.UTC(a, m - 1, d, 12);
  const desfaseMin = desfaseDeZona(new Date(mediodiaUtc), zona);
  return new Date(Date.UTC(a, m - 1, d + 1) - desfaseMin * 60_000 - 1);
}

/** Minutos que la zona va por delante de UTC en ese instante (México: −360). */
export function desfaseDeZona(instante: Date, zona: string): number {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: zona,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(instante);
  const v = (t: string) => Number(f.find((p) => p.type === t)?.value);
  const local = Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'));
  return Math.round((local - Math.floor(instante.getTime() / 60_000) * 60_000) / 60_000);
}

export interface ConsecuenciaDeMover {
  /** Fecha de entrega nueva si la actual cae fuera de las fechas de la unidad destino. */
  nuevaFecha: Date | null;
  /** La familia deja de verla (va a una unidad sin publicar) o empieza a verla (sale de una). */
  visibilidad: 'IGUAL' | 'SE_OCULTA' | 'SE_MUESTRA';
}

/**
 * Qué pasa al soltar una tarea en otra unidad. Lo enseña la web ANTES de soltar («su fecha se ajusta al 18 dic;
 * se avisa cuando la unidad se publique») y lo aplica el servidor al guardar: la misma función en los dos lados.
 *
 * La fecha solo se mueve si la unidad destino tiene fechas y la entrega cae fuera: se lleva al último día de la
 * unidad (si venció antes de que empiece o después de que termine). Sin fecha de entrega no se inventa una.
 */
export function consecuenciaDeMover(
  tarea: { venceEn: Date | null; unidadId: string | null },
  origen: { publicaEn: Date | null } | null,
  destino: { id: string; iniciaEn: Date | null; terminaEn: Date | null; publicaEn: Date | null } | null,
  ahora: Date,
  zona: string,
): ConsecuenciaDeMover {
  const visibleAntes = !origen || estadoDeUnidad(origen, ahora) === 'PUBLICADA';
  const visibleDespues = !destino || estadoDeUnidad(destino, ahora) === 'PUBLICADA';
  const visibilidad = visibleAntes === visibleDespues ? 'IGUAL' : visibleDespues ? 'SE_MUESTRA' : 'SE_OCULTA';

  let nuevaFecha: Date | null = null;
  if (destino && tarea.venceEn && (destino.iniciaEn || destino.terminaEn)) {
    const t = tarea.venceEn.getTime();
    const antes = destino.iniciaEn && t < destino.iniciaEn.getTime();
    const despues = destino.terminaEn && t > finDelDia(destino.terminaEn, zona).getTime();
    if (antes || despues) {
      const ref = destino.terminaEn ?? destino.iniciaEn!;
      nuevaFecha = finDelDia(ref, zona);
    }
  }
  return { nuevaFecha, visibilidad };
}

/* ── Plantilla de la coordinación ─────────────────────────────────────────── */

export interface UnidadDePlantilla {
  titulo: string;
  pesoPct: number | null;
  semanas: number | null;
}

export const MAX_UNIDADES = 24;

/**
 * Valida y limpia las unidades de una plantilla. Los % no pueden pasar de 100 entre todas (pueden sumar menos:
 * el resto lo pone el maestro). Devuelve el error en palabras para que la web lo enseñe tal cual.
 */
export function validarUnidadesDePlantilla(
  entrada: unknown,
): { ok: true; unidades: UnidadDePlantilla[] } | { ok: false; error: string } {
  if (!Array.isArray(entrada) || entrada.length === 0) {
    return { ok: false, error: 'La plantilla necesita al menos una unidad.' };
  }
  if (entrada.length > MAX_UNIDADES) {
    return { ok: false, error: `Una plantilla admite hasta ${MAX_UNIDADES} unidades.` };
  }
  const unidades: UnidadDePlantilla[] = [];
  const vistos = new Set<string>();
  for (const [i, u] of entrada.entries()) {
    const titulo = String((u as { titulo?: unknown })?.titulo ?? '').trim().slice(0, 120);
    if (!titulo) return { ok: false, error: `La unidad ${i + 1} no tiene nombre.` };
    const clave = titulo.toLocaleLowerCase('es-MX');
    if (vistos.has(clave)) return { ok: false, error: `La unidad «${titulo}» está repetida.` };
    vistos.add(clave);
    const pesoBruto = (u as { pesoPct?: unknown })?.pesoPct;
    const peso = pesoBruto === null || pesoBruto === undefined || pesoBruto === '' ? null : Number(pesoBruto);
    if (peso !== null && (!Number.isFinite(peso) || peso < 0 || peso > 100)) {
      return { ok: false, error: `El porcentaje de «${titulo}» debe estar entre 0 y 100.` };
    }
    const semBruto = (u as { semanas?: unknown })?.semanas;
    const semanas = semBruto === null || semBruto === undefined || semBruto === '' ? null : Math.trunc(Number(semBruto));
    if (semanas !== null && (!Number.isFinite(semanas) || semanas < 1 || semanas > 40)) {
      return { ok: false, error: `Las semanas de «${titulo}» deben estar entre 1 y 40.` };
    }
    unidades.push({ titulo, pesoPct: peso === null ? null : Math.round(peso * 10) / 10, semanas });
  }
  const suma = unidades.reduce((s, u) => s + (u.pesoPct ?? 0), 0);
  if (suma > 100.05) {
    return { ok: false, error: `Los porcentajes suman ${Math.round(suma * 10) / 10} %; no pueden pasar de 100 %.` };
  }
  return { ok: true, unidades };
}

/**
 * Aplicar una plantilla a un curso: qué unidades se crean y cuáles se renombran o reciben su %.
 * Empata por posición: la unidad 1 del curso toma el nombre y el % de la 1 de la plantilla, y así. Las que
 * sobran en el curso se quedan como están (no se borra nada que el maestro ya llenó).
 */
export function planDePlantilla(
  existentes: { id: string; titulo: string; pesoPct: number | null }[],
  plantilla: UnidadDePlantilla[],
): { actualizar: { id: string; titulo: string; pesoPct: number | null; orden: number }[]; crear: { titulo: string; pesoPct: number | null; orden: number }[] } {
  const actualizar: { id: string; titulo: string; pesoPct: number | null; orden: number }[] = [];
  const crear: { titulo: string; pesoPct: number | null; orden: number }[] = [];
  plantilla.forEach((p, i) => {
    const e = existentes[i];
    if (e) actualizar.push({ id: e.id, titulo: p.titulo, pesoPct: p.pesoPct, orden: i });
    else crear.push({ titulo: p.titulo, pesoPct: p.pesoPct, orden: i });
  });
  existentes.slice(plantilla.length).forEach((e, j) => {
    actualizar.push({ id: e.id, titulo: e.titulo, pesoPct: e.pesoPct, orden: plantilla.length + j });
  });
  return { actualizar, crear };
}
