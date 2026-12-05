/**
 * La estructura del colegio: ciclos escolares y grupos.
 *
 * Dominio puro (sin Nest ni Prisma) que usan la API, para validar, y la web, para enseñar el nombre que va a
 * salir y los grados que caben en cada nivel antes de pulsar «Crear».
 *
 * ── Por qué el nombre del grupo se genera ──
 *
 * Los grupos eran texto libre («1o Primaria A», «primero A», «1°A», «1 A prim»). Con eso no hay forma de
 * cambiar de ciclo, ordenar ni contar por grado. Ahora el grupo se describe con nivel, grado y letra (y cupo y
 * carrera) y el nombre sale de ahí, con las mismas convenciones que ya tenían los grupos sembrados.
 */
import type { NivelEscolar } from './enums';

export interface UnidadDeNivel {
  /** Cómo se llama el grado en este nivel: «Primaria», «Semestre»… */
  unidad: string;
  /** Cuántos grados tiene. */
  max: number;
}

export const UNIDADES_POR_NIVEL: Readonly<Record<NivelEscolar, UnidadDeNivel>> = Object.freeze({
  PREESCOLAR: { unidad: 'Kínder', max: 3 },
  PRIMARIA: { unidad: 'Primaria', max: 6 },
  SECUNDARIA: { unidad: 'Secundaria', max: 3 },
  PREPARATORIA: { unidad: 'Semestre', max: 6 },
  UNIVERSIDAD: { unidad: 'Cuatrimestre', max: 12 },
});

/** Los grados que existen en un nivel: `[1, 2, 3]`. */
export const gradosDe = (nivel: NivelEscolar): number[] =>
  Array.from({ length: UNIDADES_POR_NIVEL[nivel].max }, (_, i) => i + 1);

/** «1er», «3er» y «2o», «4o»…: como ya se escriben los grupos del colegio. */
const ordinal = (n: number): string => (n === 1 ? '1er' : n === 3 ? '3er' : `${n}o`);

export const CUPO_MAXIMO = 200;

export interface EntradaDeGrupo {
  nivel: NivelEscolar;
  grado: number;
  /** «A»–«Z». Obligatoria en K-12; en universidad puede ir vacía (un solo grupo por cuatrimestre y carrera). */
  letra?: string | null;
  /** Nombre de la carrera: solo universidad, y solo para armar el nombre. */
  programa?: string | null;
  cupo?: number | null;
}

export interface GrupoValido {
  nivel: NivelEscolar;
  grado: number;
  letra: string | null;
  cupo: number | null;
  nombre: string;
}

export type ResultadoDeGrupo = { ok: true; valor: GrupoValido } | { ok: false; mensaje: string };

/** El nombre con el que se ve el grupo en todo el sistema. */
export function nombreDeGrupo(e: Pick<EntradaDeGrupo, 'nivel' | 'grado' | 'letra' | 'programa'>): string {
  const letra = (e.letra ?? '').trim();
  const g = e.grado;
  switch (e.nivel) {
    case 'PREESCOLAR':
      return `Kínder ${g}${letra ? ` ${letra}` : ''}`;
    case 'PRIMARIA':
      return `${g}o Primaria${letra ? ` ${letra}` : ''}`;
    case 'SECUNDARIA':
      return `${g}o Secundaria${letra ? ` ${letra}` : ''}`;
    case 'PREPARATORIA':
      return `${ordinal(g)} Semestre${letra ? ` ${letra}` : ''}`;
    case 'UNIVERSIDAD':
      return `${(e.programa ?? '').trim() || 'Carrera'} ${ordinal(g)} cuatrimestre${letra ? ` ${letra}` : ''}`;
  }
}

/** Valida un grupo y, si sirve, devuelve lo que se guarda (incluido el nombre ya armado). */
export function validarGrupo(e: EntradaDeGrupo): ResultadoDeGrupo {
  const u = UNIDADES_POR_NIVEL[e.nivel];
  if (!u) return { ok: false, mensaje: 'Elige el nivel del grupo.' };
  if (!Number.isInteger(e.grado) || e.grado < 1 || e.grado > u.max) {
    return { ok: false, mensaje: `En ${u.unidad.toLowerCase()} el grado va del 1 al ${u.max}.` };
  }
  const letra = (e.letra ?? '').trim().toUpperCase();
  if (letra && !/^[A-Z]$/.test(letra)) {
    return { ok: false, mensaje: 'La letra del grupo es una sola, de la A a la Z.' };
  }
  if (!letra && e.nivel !== 'UNIVERSIDAD') {
    return { ok: false, mensaje: 'Pon la letra del grupo (A, B, C…).' };
  }
  let cupo: number | null = null;
  if (e.cupo !== null && e.cupo !== undefined) {
    if (!Number.isInteger(e.cupo) || e.cupo < 1 || e.cupo > CUPO_MAXIMO) {
      return { ok: false, mensaje: `El cupo es un número entero de 1 a ${CUPO_MAXIMO}, o se deja vacío.` };
    }
    cupo = e.cupo;
  }
  if (e.nivel === 'UNIVERSIDAD' && !(e.programa ?? '').trim()) {
    return { ok: false, mensaje: 'Un grupo de universidad pertenece a una carrera: elige cuál.' };
  }
  return {
    ok: true,
    valor: {
      nivel: e.nivel,
      grado: e.grado,
      letra: letra || null,
      cupo,
      nombre: nombreDeGrupo({ nivel: e.nivel, grado: e.grado, letra, programa: e.programa }),
    },
  };
}

/* ── Ciclos ────────────────────────────────────────────────────────────── */

export interface EntradaDeCiclo {
  nombre: string;
  /** `YYYY-MM-DD` (o un ISO completo: se toman los primeros diez caracteres). */
  inicia: string;
  termina: string;
}

export type ResultadoDeCiclo =
  | { ok: true; valor: { nombre: string; inicia: string; termina: string } }
  | { ok: false; mensaje: string };

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const DIAS_MIN = 28;
const DIAS_MAX = 460;

/** Un día `YYYY-MM-DD` como número de días, o `null` si no es una fecha real. */
function diaNumero(d: string): number | null {
  if (!DIA.test(d)) return null;
  const t = Date.parse(`${d}T00:00:00Z`);
  if (Number.isNaN(t)) return null;
  // `Date.parse` acepta «2026-02-31» en algunos motores y lo corre al mes siguiente: se compara de vuelta.
  if (new Date(t).toISOString().slice(0, 10) !== d) return null;
  return Math.round(t / 86_400_000);
}

export function validarCiclo(e: EntradaDeCiclo): ResultadoDeCiclo {
  const nombre = (e.nombre ?? '').trim().replace(/\s+/g, ' ');
  if (nombre.length < 3 || nombre.length > 40) {
    return { ok: false, mensaje: 'El nombre del ciclo va de 3 a 40 letras, por ejemplo «2026-2027».' };
  }
  const inicia = String(e.inicia ?? '').slice(0, 10);
  const termina = String(e.termina ?? '').slice(0, 10);
  const a = diaNumero(inicia);
  const b = diaNumero(termina);
  if (a === null || b === null) return { ok: false, mensaje: 'Las fechas del ciclo no son válidas.' };
  if (b <= a) return { ok: false, mensaje: 'El ciclo tiene que terminar después de empezar.' };
  const dias = b - a + 1;
  if (dias < DIAS_MIN) return { ok: false, mensaje: `Un ciclo dura al menos ${DIAS_MIN} días.` };
  if (dias > DIAS_MAX) return { ok: false, mensaje: 'Un ciclo no dura más de un año y un trimestre.' };
  return { ok: true, valor: { nombre, inicia, termina } };
}

/** ¿Se encimaría el ciclo `a` con el `b`? Los días de inicio y de fin cuentan como parte del ciclo. */
export function ciclosSeTraslapan(
  a: { inicia: string; termina: string },
  b: { inicia: string; termina: string },
): boolean {
  const [ai, at, bi, bt] = [a.inicia, a.termina, b.inicia, b.termina].map((d) => d.slice(0, 10));
  return ai! <= bt! && bi! <= at!;
}
