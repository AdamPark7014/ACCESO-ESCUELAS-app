/**
 * La boleta del alumno con cuenta propia: qué versión le toca según su nivel y su grado, y cómo se dice el
 * resultado de una materia.
 *
 * Decisión de Adam (tarjeta del 05-12-2026, 19:59 UTC): «Todos los niveles». Cualquier alumno con cuenta ve
 * **su propia boleta publicada**, con una versión visual simple para los más chicos. Nunca un borrador y nunca
 * la boleta de otro alumno: eso lo decide la API (la consulta lleva `alumnoId` y `publicada: true` en el
 * `where`); esta regla solo decide **cómo se le enseña**, no si se le enseña.
 *
 * ── Qué versión toca ──
 *
 * | Nivel y grado                      | Versión      | Cómo se ve                                                  |
 * |------------------------------------|--------------|-------------------------------------------------------------|
 * | Preescolar (los tres grados)       | `VISUAL`     | Íconos grandes, color por materia, una carita por resultado |
 * | Primaria 1.º a 3.º                 | `VISUAL`     | Lo mismo                                                    |
 * | Primaria 4.º a 6.º                 | `CON_COLOR`  | La calificación de cada materia con el color de su resultado|
 * | Secundaria, preparatoria, universidad | `COMPLETA` | La boleta de siempre, la que se imprime                     |
 *
 * Una primaria **sin grado conocido** (un grupo anterior a la estructura del colegio, que no se pudo leer ni de
 * su nombre) recibe `CON_COLOR`: trae la cifra y el color, que lo entiende un niño de primero y no estorba a
 * uno de sexto. Un nivel que no se conoce recibe la completa, que es la que el colegio entrega siempre.
 *
 * ── La escala es la de siempre ──
 *
 * No hay una cifra nueva: la boleta guarda `valor` de 0 a 100 con 60 de mínima aprobatoria (espejo de
 * `apps/api/src/escuela/dominio/boleta.ts` y de `CALIFICACION_*` en `apps/web/lib/api.ts`; una prueba de la API
 * y otra de la web comprueban que no se separen). La carita y el color son una **lectura** de ese mismo número,
 * no otro número: preescolar no tiene hoy otra escala (no hay calificación cualitativa en la base) y, si la
 * tuviera, entraría aquí como otra entrada del mismo `resultadoDeCalificacion`, no como una pantalla aparte.
 */
import type { NivelEscolar } from './enums';
import { NIVELES_ESCOLARES } from './enums';

/** La escala del plantel, igual para todos los niveles. */
export const ESCALA_DE_BOLETA = Object.freeze({ minima: 0, maxima: 100, aprobatoria: 60 });

/** Desde aquí una materia se dice «Excelente»; entre 80 y 89.9, «Muy bien». Debajo de la aprobatoria, «A reforzar». */
export const UMBRAL_EXCELENTE = 90;
export const UMBRAL_MUY_BIEN = 80;

export const PRESENTACIONES_DE_BOLETA = ['VISUAL', 'CON_COLOR', 'COMPLETA'] as const;
export type PresentacionDeBoleta = (typeof PRESENTACIONES_DE_BOLETA)[number];

/** Último grado de primaria que lleva la versión visual simple. */
export const ULTIMO_GRADO_VISUAL = 3;

const esNivel = (nivel: unknown): nivel is NivelEscolar =>
  typeof nivel === 'string' && (NIVELES_ESCOLARES as readonly string[]).includes(nivel);

const ORDINALES: Readonly<Record<string, number>> = Object.freeze({
  primero: 1,
  primer: 1,
  segundo: 2,
  tercero: 3,
  tercer: 3,
  cuarto: 4,
  quinto: 5,
  sexto: 6,
});

/**
 * El grado de un grupo. Sale de `grado` cuando existe; los grupos anteriores a la estructura del colegio lo
 * traen en `null` y el grado se lee del nombre con las convenciones que ya tienen («1o Primaria A»,
 * «Kínder 2 A», «3er Semestre B», «primero A», «1°A»). Lo que no se puede leer es `null`: no se adivina.
 */
export function gradoDeGrupo(grupo: { grado?: number | null; nombre?: string | null } | null | undefined): number | null {
  if (!grupo) return null;
  if (typeof grupo.grado === 'number' && Number.isInteger(grupo.grado) && grupo.grado > 0) return grupo.grado;
  const nombre = (grupo.nombre ?? '').trim().toLowerCase();
  if (!nombre) return null;
  const kinder = /^k[ií]nder\s+(\d{1,2})\b/.exec(nombre);
  if (kinder) return Number(kinder[1]);
  const cifra = /^(\d{1,2})\s*(?:o|º|°|er|ro|do|to|vo|no)?(?![a-z0-9])/.exec(nombre);
  if (cifra) return Number(cifra[1]);
  const palabra = /^([a-záéíóú]+)\b/.exec(nombre);
  return palabra && ORDINALES[palabra[1]!] ? ORDINALES[palabra[1]!]! : null;
}

/**
 * Qué versión de la boleta le toca a un alumno. `grado` es el del grupo (`gradoDeGrupo`); solo importa en
 * primaria, y sin él la primaria recibe la del medio.
 */
export function presentacionDeBoleta(
  nivel: string | null | undefined,
  grado?: number | null,
): PresentacionDeBoleta {
  if (!esNivel(nivel)) return 'COMPLETA';
  switch (nivel) {
    case 'PREESCOLAR':
      return 'VISUAL';
    case 'PRIMARIA':
      if (typeof grado !== 'number' || !Number.isInteger(grado) || grado < 1) return 'CON_COLOR';
      return grado <= ULTIMO_GRADO_VISUAL ? 'VISUAL' : 'CON_COLOR';
    default:
      return 'COMPLETA';
  }
}

export const RESULTADOS_DE_MATERIA = ['EXCELENTE', 'MUY_BIEN', 'BIEN', 'A_REFORZAR'] as const;
export type ResultadoDeMateria = (typeof RESULTADOS_DE_MATERIA)[number];

/** Lo que se lee junto a la carita. Corto: lo leen los que apenas leen. */
export const ETIQUETA_DE_RESULTADO: Readonly<Record<ResultadoDeMateria, string>> = Object.freeze({
  EXCELENTE: 'Excelente',
  MUY_BIEN: 'Muy bien',
  BIEN: 'Bien',
  A_REFORZAR: 'A reforzar',
});

/**
 * La lectura de una calificación con la escala del plantel. `null` si no es un número dentro de la escala:
 * una cifra que no se entiende no se pinta como «Excelente» ni como «A reforzar».
 */
export function resultadoDeCalificacion(valor: number | null | undefined): ResultadoDeMateria | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return null;
  if (valor < ESCALA_DE_BOLETA.minima || valor > ESCALA_DE_BOLETA.maxima) return null;
  if (valor >= UMBRAL_EXCELENTE) return 'EXCELENTE';
  if (valor >= UMBRAL_MUY_BIEN) return 'MUY_BIEN';
  if (valor >= ESCALA_DE_BOLETA.aprobatoria) return 'BIEN';
  return 'A_REFORZAR';
}
