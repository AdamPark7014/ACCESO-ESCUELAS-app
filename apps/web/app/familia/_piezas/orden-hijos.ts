/**
 * En qué orden se enseñan los hijos.
 *
 * ── Por qué esto existe ──
 *
 * `GET /familia/hijos` los devuelve con `orderBy: { creadoEn: 'desc' }`
 * (`portal-familia.service.ts`): la fecha en que administración capturó el
 * expediente. Para el papá eso es aleatorio —no tiene nada que ver con la edad,
 * ni con el nivel, ni con el nombre— y, lo que es peor, **puede cambiar**: el
 * día que la escuela rehace el alta de uno de los tres, ese hijo salta al
 * principio de la pantalla y los otros dos se mueven de sitio. Un papá que abre
 * el portal todas las mañanas y busca a su hija por dónde estaba, la pierde.
 *
 * ── El orden que se elige, y lo que NO se puede usar ──
 *
 * Lo natural sería por edad, y no se puede: `Alumno` no tiene fecha de
 * nacimiento (`PLAN-PLATAFORMA-COMPLETA.md` §1.3 lo cuenta como el hueco que
 * bloquea las cuentas de alumno). Lo más cercano que hay es el nivel, que sí
 * ordena de mayor a menor con bastante fidelidad en una familia, y después el
 * grupo y el nombre.
 *
 * El desempate final es el `id` y no es un adorno: sin él, dos hermanos del
 * mismo nivel, mismo grupo y mismo nombre de pila —que pasa con los nombres
 * compuestos que la escuela captura a medias— quedarían en el orden en que
 * llegaron, que es justo el que se está quitando.
 *
 * De mayor a menor, y no al revés, porque en una familia el hijo del que más
 * cosas hay que mirar —tareas, calificaciones, boletas— es casi siempre el
 * mayor.
 */

import type { HijoPortalFamilia, NivelEscolar } from '@escuela/dominio';

/** Del más grande al más chico. Fuera de la lista, al final. */
const ORDEN_NIVEL: Record<NivelEscolar, number> = {
  UNIVERSIDAD: -1,
  PREPARATORIA: 0,
  SECUNDARIA: 1,
  PRIMARIA: 2,
  PREESCOLAR: 3,
};

/** Comparación de texto en español: la «ñ» y los acentos en su sitio. */
const COTEJA = new Intl.Collator('es-MX', { sensitivity: 'base', numeric: true });

/**
 * Los hijos en un orden estable: nivel, grupo, nombre e id.
 *
 * No muta la lista que recibe. Devolver una copia importa: la lista original
 * es la que React guarda en estado, y ordenarla en el sitio dispara repintados
 * que no cuadran con el estado anterior.
 */
export function ordenarHijos(hijos: readonly HijoPortalFamilia[]): HijoPortalFamilia[] {
  return [...hijos].sort((a, b) => {
    const nivel = (ORDEN_NIVEL[a.nivel] ?? 99) - (ORDEN_NIVEL[b.nivel] ?? 99);
    if (nivel !== 0) return nivel;

    // Un hijo sin grupo asignado va después de los que sí lo tienen: es el
    // caso raro —recién inscrito, o cambiando de salón— y no debe abrir la
    // pantalla.
    const grupoA = a.grupo?.nombre ?? '';
    const grupoB = b.grupo?.nombre ?? '';
    if (grupoA === '' && grupoB !== '') return 1;
    if (grupoB === '' && grupoA !== '') return -1;
    const grupo = COTEJA.compare(grupoA, grupoB);
    if (grupo !== 0) return grupo;

    const nombre = COTEJA.compare(a.persona.nombre, b.persona.nombre);
    if (nombre !== 0) return nombre;

    return a.id.localeCompare(b.id);
  });
}
