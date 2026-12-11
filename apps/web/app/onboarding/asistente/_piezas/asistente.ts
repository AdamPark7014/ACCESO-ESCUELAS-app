import type { NivelEscolar } from '@escuela/dominio';
import type { NivelDeEstructura } from '../../../../lib/api-asistente';

/* ══════════════════════════════════════════════════════════════════════════
   ASISTENTE DE ESTRUCTURA (alta sin código, bloque 2, 07-12-2026)

   Lo puro de la pantalla: pasar de la tabla «un renglón por grado» a lo que
   pide la API y de vuelta, y leer lo que la escuela escribe en los campos de
   pesos del plan de cobro. La regla de negocio vive en la API; esto solo arma
   la vista. QuillSlate ya no arma materias ni carga académica (11-12-2026):
   el asistente se queda en lo que hace falta para controlar accesos y cobrar.
   ══════════════════════════════════════════════════════════════════════════ */

// «Cobro» va antes de «Alumnos»: al importarlos nacen sus cargos según el plan de su nivel (bloque 4).
export const PASOS_DEL_ASISTENTE = ['estructura', 'personal', 'cobro', 'alumnos'] as const;
export type PasoDelAsistente = (typeof PASOS_DEL_ASISTENTE)[number];

export const TITULO_DEL_PASO: Record<PasoDelAsistente, string> = {
  estructura: 'Estructura',
  personal: 'Personal',
  cobro: 'Cobro',
  alumnos: 'Alumnos',
};

export function pasoDeLaUrl(valor: string | null): PasoDelAsistente {
  return (PASOS_DEL_ASISTENTE as readonly string[]).includes(valor ?? '') ? (valor as PasoDelAsistente) : 'estructura';
}

export const NOMBRE_NIVEL: Record<NivelEscolar, string> = {
  PREESCOLAR: 'Preescolar',
  PRIMARIA: 'Primaria',
  SECUNDARIA: 'Secundaria',
  PREPARATORIA: 'Preparatoria',
  UNIVERSIDAD: 'Universidad',
};

export const ORDEN_NIVEL: NivelEscolar[] = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'];

/** Grados de cada nivel por omisión (los mismos que la plantilla de la API). */
export const GRADOS_DEL_NIVEL: Record<NivelEscolar, number> = {
  PREESCOLAR: 3,
  PRIMARIA: 6,
  SECUNDARIA: 3,
  PREPARATORIA: 6,
  UNIVERSIDAD: 9,
};

export const LETRAS_MAX = 26;
export const CUPO_MAX = 60;

/** «1.°», «2.°»… y «1er semestre» en prepa. */
export function etiquetaDeGrado(nivel: NivelEscolar, grado: number): string {
  if (nivel === 'PREPARATORIA' || nivel === 'UNIVERSIDAD') return `${grado}.° semestre`;
  return `${grado}.°`;
}

export const letrasHasta = (n: number) =>
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(0, Math.max(0, Math.min(n, LETRAS_MAX))).split('');

/* ── Estructura: un renglón por grado ─────────────────────────────────── */

export interface FilaDeGrado {
  nivel: NivelEscolar;
  grado: number;
  letras: number;
  cupo: number | null;
}

export interface TablaDeEstructura {
  filas: FilaDeGrado[];
  turnos: Partial<Record<NivelEscolar, string>>;
}

/** De lo que da la API (niveles con `porGrado`) a la tabla editable. */
export function tablaDeNiveles(niveles: readonly NivelDeEstructura[]): TablaDeEstructura {
  const filas: FilaDeGrado[] = [];
  const turnos: Partial<Record<NivelEscolar, string>> = {};
  for (const n of [...niveles].sort((a, b) => ORDEN_NIVEL.indexOf(a.nivel) - ORDEN_NIVEL.indexOf(b.nivel))) {
    if (n.turno) turnos[n.nivel] = n.turno;
    for (let g = 1; g <= n.grados; g++) {
      const ajuste = n.porGrado?.find((x) => x.grado === g);
      filas.push({
        nivel: n.nivel,
        grado: g,
        letras: ajuste?.gruposPorGrado ?? n.gruposPorGrado ?? 1,
        cupo: ajuste?.cupo !== undefined ? ajuste.cupo : (n.cupo ?? null),
      });
    }
  }
  return { filas, turnos };
}

/** De la tabla a lo que pide la API: cada nivel con sus grados y un ajuste por grado. */
export function nivelesDeTabla(t: TablaDeEstructura): NivelDeEstructura[] {
  const niveles: NivelDeEstructura[] = [];
  for (const nivel of ORDEN_NIVEL) {
    const filas = t.filas.filter((f) => f.nivel === nivel).sort((a, b) => a.grado - b.grado);
    if (!filas.length) continue;
    niveles.push({
      nivel,
      grados: filas.length,
      gruposPorGrado: 1,
      cupo: null,
      turno: t.turnos[nivel] ?? null,
      porGrado: filas.map((f, i) => ({ grado: i + 1, gruposPorGrado: f.letras, cupo: f.cupo })),
    });
  }
  return niveles;
}

/** Agrega un nivel con sus grados completos (una letra, sin cupo). */
export function agregarNivel(t: TablaDeEstructura, nivel: NivelEscolar): TablaDeEstructura {
  if (t.filas.some((f) => f.nivel === nivel)) return t;
  const nuevas = Array.from({ length: GRADOS_DEL_NIVEL[nivel] }, (_v, i) => ({
    nivel,
    grado: i + 1,
    letras: 1,
    cupo: null,
  }));
  return { ...t, filas: [...t.filas, ...nuevas], turnos: { ...t.turnos, [nivel]: t.turnos[nivel] ?? 'Matutino' } };
}

export function quitarNivel(t: TablaDeEstructura, nivel: NivelEscolar): TablaDeEstructura {
  const turnos = { ...t.turnos };
  delete turnos[nivel];
  return { filas: t.filas.filter((f) => f.nivel !== nivel), turnos };
}

/** Cambia letras o cupo de un renglón, dentro de los límites de la API. */
export function ajustarFila(
  t: TablaDeEstructura,
  nivel: NivelEscolar,
  grado: number,
  cambio: Partial<Pick<FilaDeGrado, 'letras' | 'cupo'>>,
): TablaDeEstructura {
  return {
    ...t,
    filas: t.filas.map((f) => {
      if (f.nivel !== nivel || f.grado !== grado) return f;
      const letras =
        cambio.letras === undefined ? f.letras : Math.min(LETRAS_MAX, Math.max(1, Math.round(cambio.letras)));
      const cupo =
        cambio.cupo === undefined
          ? f.cupo
          : cambio.cupo === null || Number.isNaN(cambio.cupo)
            ? null
            : Math.min(CUPO_MAX, Math.max(1, Math.round(cambio.cupo)));
      return { ...f, letras, cupo };
    }),
  };
}

/** Grupos y lugares que dejaría la tabla: «26 grupos, cupo total 710». */
export function totalesDeTabla(t: TablaDeEstructura): { grupos: number; lugares: number | null } {
  const grupos = t.filas.reduce((s, f) => s + f.letras, 0);
  const sinCupo = t.filas.some((f) => f.cupo === null);
  return { grupos, lugares: sinCupo ? null : t.filas.reduce((s, f) => s + f.letras * (f.cupo ?? 0), 0) };
}

/* ── Cobro: el plan de cada nivel (bloque 4) ───────────────────────────── */

export const MESES_DEL_ANIO = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Lo que escribe la escuela en un campo de pesos: «4,200», «4200.5», «$3 500». Vacío = 0. Más de 2 decimales o
 * letras = `null` (el campo se marca y no se guarda).
 */
export function centavosDeTexto(texto: string): number | null {
  const t = texto.replace(/[\s$,]/g, '');
  if (t === '') return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** 420000 → «4200»; 420050 → «4200.50». Para volver a poner el monto guardado en el campo. */
export function textoDePesos(centavos: number): string {
  if (!centavos) return '';
  return centavos % 100 === 0 ? String(centavos / 100) : (centavos / 100).toFixed(2);
}

/** «2026-09-10» → «10 sep 2026». */
export function fechaDeVencimiento(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number) as [number, number, number];
  return `${d} ${MESES_CORTOS[m - 1]} ${a}`;
}

/** «2026-09» → «Septiembre». */
export function mesDelPeriodo(periodo: string): string {
  return MESES_DEL_ANIO[Number(periodo.slice(5, 7)) - 1] ?? periodo;
}
