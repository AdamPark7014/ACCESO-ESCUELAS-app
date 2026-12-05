import {
  NIVELES_ESCOLARES,
  UNIDADES_POR_NIVEL,
  ciclosSeTraslapan,
  gradosDe,
  nombreDeGrupo,
  validarCiclo,
  validarGrupo,
  type NivelEscolar,
} from '@escuela/dominio';
import type { CicloDeEstructura, GrupoDeEstructura, ResumenDeEstructura } from '../../../lib/api';

/**
 * Lo que la pantalla de ciclos y grupos decide sin tocar la red: qué ciclo proponer, qué grupos saldrían de
 * «1º a 6º, A y B», cuáles ya existen y qué problema tiene lo que se está escribiendo. Las reglas de fondo (grados
 * por nivel, letra, cupo, fechas, traslape) son las de `@escuela/dominio`, las mismas que aplica la API: aquí solo
 * se arma lo que se enseña antes de pulsar «Crear».
 */

export const LETRAS_DE_GRUPO = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

export const ETIQUETA_NIVEL: Readonly<Record<NivelEscolar, string>> = {
  PREESCOLAR: 'Preescolar',
  PRIMARIA: 'Primaria',
  SECUNDARIA: 'Secundaria',
  PREPARATORIA: 'Preparatoria',
  UNIVERSIDAD: 'Universidad',
};

/** «Grado» en K-12, «Semestre» en prepa, «Cuatrimestre» en universidad: como lo dice la gente del nivel. */
export const unidadDe = (nivel: NivelEscolar): string =>
  nivel === 'PREESCOLAR' || nivel === 'PRIMARIA' || nivel === 'SECUNDARIA' ? 'Grado' : UNIDADES_POR_NIVEL[nivel].unidad;

/** Los niveles donde quien mira puede crear grupos: todos, o los suyos (una dirección de carrera, solo universidad). */
export function nivelesPermitidos(alcance: ResumenDeEstructura['alcance']): NivelEscolar[] {
  if (!alcance) return [...NIVELES_ESCOLARES];
  const n = new Set<NivelEscolar>(alcance.niveles);
  if (alcance.programaIds.length > 0) n.add('UNIVERSIDAD');
  return NIVELES_ESCOLARES.filter((x) => n.has(x));
}

/** Cuántos grupos se crean de un golpe como máximo: pasado eso se confunde más de lo que se ahorra. */
export const MAXIMO_POR_LOTE = 36;

export type EstadoDeCiclo = 'vigente' | 'cerrado' | 'por-activar';

export function estadoDeCiclo(c: Pick<CicloDeEstructura, 'vigente' | 'cerradoEn'>): EstadoDeCiclo {
  if (c.cerradoEn) return 'cerrado';
  return c.vigente ? 'vigente' : 'por-activar';
}

const dia = (d: string): string => d.slice(0, 10);

/** `2026-08-24` → «24 ago 2026». Sin pasar por la zona horaria del navegador: un día es un día. */
export function fechaCorta(d: string): string {
  const [a, m, di] = dia(d).split('-').map(Number);
  if (!a || !m || !di) return d;
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${di} ${meses[m - 1]} ${a}`;
}

/**
 * El ciclo que sigue. Con ciclos ya dados de alta, el año en que termina el último (2027 para «2026-2027»);
 * sin ninguno, el del año escolar que corre hoy (de junio en adelante ya es el que empieza). Las fechas son las
 * de siempre del calendario escolar mexicano y la persona las ajusta: aquí solo se ahorra el teclado.
 */
export function cicloSugerido(
  ciclos: ReadonlyArray<Pick<CicloDeEstructura, 'termina'>>,
  hoy: string,
): { nombre: string; inicia: string; termina: string } {
  let anio: number;
  if (ciclos.length > 0) {
    anio = Math.max(...ciclos.map((c) => Number(dia(c.termina).slice(0, 4))));
  } else {
    const [a, m] = dia(hoy).split('-').map(Number);
    anio = (m ?? 1) >= 6 ? (a ?? 2026) : (a ?? 2026) - 1;
  }
  return { nombre: `${anio}-${anio + 1}`, inicia: `${anio}-08-24`, termina: `${anio + 1}-07-16` };
}

/** Lo que está mal con un ciclo antes de mandarlo, con las mismas reglas que la API; `null` si sirve. */
export function problemaDeCiclo(
  e: { nombre: string; inicia: string; termina: string },
  otros: ReadonlyArray<Pick<CicloDeEstructura, 'id' | 'nombre' | 'inicia' | 'termina'>>,
  yoId: string | null,
): string | null {
  const v = validarCiclo(e);
  if (!v.ok) return v.mensaje;
  const resto = otros.filter((c) => c.id !== yoId);
  if (resto.some((c) => c.nombre.trim().toLowerCase() === v.valor.nombre.toLowerCase())) {
    return `Ya existe un ciclo llamado «${v.valor.nombre}».`;
  }
  const choque = resto.find((c) => ciclosSeTraslapan({ inicia: dia(c.inicia), termina: dia(c.termina) }, v.valor));
  if (choque) {
    return `Las fechas se encíman con el ciclo «${choque.nombre}» (${fechaCorta(choque.inicia)} al ${fechaCorta(choque.termina)}).`;
  }
  return null;
}

/* ── Grupos ───────────────────────────────────────────────────────────────── */

export interface GrupoPorCrear {
  nivel: NivelEscolar;
  grado: number;
  letra: string | null;
  nombre: string;
}

/**
 * Todos los grupos que salen de elegir varios grados y varias letras: «1º y 2º, A y B» son cuatro. En
 * universidad la letra es opcional (un solo grupo por cuatrimestre y carrera) y el nombre lleva la carrera.
 */
export function combinaciones(e: {
  nivel: NivelEscolar;
  grados: readonly number[];
  letras: readonly string[];
  programa?: string | null;
}): GrupoPorCrear[] {
  const validos = new Set(gradosDe(e.nivel));
  const grados = [...new Set(e.grados)].filter((g) => validos.has(g)).sort((a, b) => a - b);
  const letras = [...new Set(e.letras.map((l) => l.trim().toUpperCase()).filter(Boolean))].sort();
  const columnas: Array<string | null> = letras.length > 0 ? letras : e.nivel === 'UNIVERSIDAD' ? [null] : [];
  return grados.flatMap((grado) =>
    columnas.map((letra) => ({
      nivel: e.nivel,
      grado,
      letra,
      nombre: nombreDeGrupo({ nivel: e.nivel, grado, letra, programa: e.programa ?? null }),
    })),
  );
}

const claveDeNombre = (n: string) => n.trim().toLowerCase();

/** Separa lo que se crearía de lo que ya está en el ciclo (vivo o archivado), para no ofrecerlo dos veces. */
export function sinRepetidos(
  porCrear: readonly GrupoPorCrear[],
  existentes: ReadonlyArray<Pick<GrupoDeEstructura, 'nombre' | 'archivadoEn'>>,
): { nuevos: GrupoPorCrear[]; repetidos: GrupoPorCrear[]; archivados: number } {
  const vivos = new Set(existentes.filter((g) => !g.archivadoEn).map((g) => claveDeNombre(g.nombre)));
  const archivados = new Set(existentes.filter((g) => g.archivadoEn).map((g) => claveDeNombre(g.nombre)));
  const nuevos: GrupoPorCrear[] = [];
  const repetidos: GrupoPorCrear[] = [];
  let enArchivo = 0;
  for (const g of porCrear) {
    const k = claveDeNombre(g.nombre);
    if (vivos.has(k) || archivados.has(k)) {
      repetidos.push(g);
      if (archivados.has(k)) enArchivo += 1;
    } else {
      nuevos.push(g);
    }
  }
  return { nuevos, repetidos, archivados: enArchivo };
}

/** El cupo cuenta alumnos activos: «12 de 30», o solo «12» cuando no hay tope. */
export function ocupacion(g: Pick<GrupoDeEstructura, 'alumnos' | 'cupo'>): { texto: string; lleno: boolean } {
  if (g.cupo === null) return { texto: String(g.alumnos), lleno: false };
  return { texto: `${g.alumnos} de ${g.cupo}`, lleno: g.alumnos >= g.cupo };
}

/** Por qué un grupo no se archiva todavía; `null` si se puede. Es lo mismo que exige la API. */
export function porQueNoSeArchiva(g: Pick<GrupoDeEstructura, 'alumnos' | 'cursos'>): string | null {
  if (g.alumnos > 0) {
    return `Tiene ${g.alumnos} ${g.alumnos === 1 ? 'alumno activo' : 'alumnos activos'}: pásalos a otro grupo antes.`;
  }
  if (g.cursos > 0) {
    return `Tiene ${g.cursos} ${g.cursos === 1 ? 'curso' : 'cursos'}: ciérralos o muévelos antes.`;
  }
  return null;
}

/** Lo que está mal con un grupo suelto (editar): grado, letra, cupo y que el cupo no baje de los alumnos. */
export function problemaDeGrupo(
  e: { nivel: NivelEscolar; grado: number; letra: string; cupo: string; programa: string | null },
  alumnos: number,
): string | null {
  const cupoTexto = e.cupo.trim();
  const cupo = cupoTexto === '' ? null : Number(cupoTexto);
  const v = validarGrupo({ nivel: e.nivel, grado: e.grado, letra: e.letra, cupo, programa: e.programa });
  if (!v.ok) return v.mensaje;
  if (v.valor.cupo !== null && v.valor.cupo < alumnos) {
    return `Hay ${alumnos} ${alumnos === 1 ? 'alumno activo' : 'alumnos activos'} en el grupo: el cupo no puede ser menor.`;
  }
  return null;
}

/** El ciclo que se abre al entrar: el vigente, y si no hay, el que empieza más reciente. */
export function cicloInicial(ciclos: ReadonlyArray<CicloDeEstructura>): string | null {
  const vivo = ciclos.find((c) => estadoDeCiclo(c) === 'vigente');
  if (vivo) return vivo.id;
  const abiertos = ciclos.filter((c) => estadoDeCiclo(c) !== 'cerrado');
  const pool = abiertos.length > 0 ? abiertos : ciclos;
  return [...pool].sort((a, b) => dia(b.inicia).localeCompare(dia(a.inicia)))[0]?.id ?? null;
}

/**
 * Los grupos de antes de la estructura no traen grado ni letra: solo el nombre en texto libre («1o Primaria A»,
 * «Kínder 2 A», «3er Semestre B», «Derecho 2o cuatrimestre»). Para editarlos sin que la persona los teclee otra
 * vez, se lee del nombre lo que se pueda; lo que no se reconozca queda en `null` y se pide a mano.
 */
export function inferirDeNombre(nombre: string, nivel: NivelEscolar): { grado: number | null; letra: string | null } {
  const limpio = nombre.trim().replace(/\s+/g, ' ');
  const patron: Record<NivelEscolar, RegExp> = {
    PREESCOLAR: /k[ií]nder\s+(\d+)(?:\s+([A-Za-z]))?$/i,
    PRIMARIA: /^(\d+)\s*(?:er|o|º|°)?\s+primaria(?:\s+([A-Za-z]))?$/i,
    SECUNDARIA: /^(\d+)\s*(?:er|o|º|°)?\s+secundaria(?:\s+([A-Za-z]))?$/i,
    PREPARATORIA: /^(\d+)\s*(?:er|o|º|°)?\s+semestre(?:\s+([A-Za-z]))?$/i,
    UNIVERSIDAD: /(\d+)\s*(?:er|o|º|°)?\s+cuatrimestre(?:\s+([A-Za-z]))?$/i,
  };
  const m = patron[nivel].exec(limpio);
  if (!m) return { grado: null, letra: null };
  const grado = Number(m[1]);
  return {
    grado: gradosDe(nivel).includes(grado) ? grado : null,
    letra: m[2] ? m[2].toUpperCase() : null,
  };
}
