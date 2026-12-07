import type { NivelEscolar } from '@escuela/dominio';
import type { CargaDelNivel, NivelDeEstructura } from '../../../../lib/api-asistente';

/* ══════════════════════════════════════════════════════════════════════════
   ASISTENTE DE ESTRUCTURA (alta sin código, bloque 2, 07-12-2026)

   Lo puro de la pantalla: pasar de la tabla «un renglón por grado» a lo que
   pide la API y de vuelta, llenar el renglón de la titular en primaria y
   proyectar las horas de cada maestro mientras se arma la carga. La regla de
   negocio vive en la API; esto solo arma la vista y avisa antes de guardar.
   ══════════════════════════════════════════════════════════════════════════ */

// «Cobro» va antes de «Alumnos»: al importarlos nacen sus cargos según el plan de su nivel (bloque 4).
export const PASOS_DEL_ASISTENTE = ['estructura', 'materias', 'personal', 'carga', 'cobro', 'alumnos'] as const;
export type PasoDelAsistente = (typeof PASOS_DEL_ASISTENTE)[number];

export const TITULO_DEL_PASO: Record<PasoDelAsistente, string> = {
  estructura: 'Estructura',
  materias: 'Materias',
  personal: 'Personal',
  carga: 'Carga académica',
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

/* ── Carga académica ──────────────────────────────────────────────────── */

/** Quién da cada celda: clave `grupoId|materiaId`, valor el usuario (o null si está vacía). */
export type Asignacion = Record<string, string | null>;

export const celda = (grupoId: string, materiaId: string) => `${grupoId}|${materiaId}`;

export function asignacionInicial(c: CargaDelNivel): Asignacion {
  const a: Asignacion = {};
  for (const x of c.celdas) a[celda(x.grupoId, x.materiaId)] = x.usuarioId;
  return a;
}

/**
 * Primaria: «la titular da todas las materias en este grupo». Llena el renglón del grupo con la titular; las
 * materias que ya tienen a otro maestro (inglés, educación física) se respetan salvo que se pida pisarlas.
 */
export function titularDaTodas(
  c: CargaDelNivel,
  a: Asignacion,
  grupoId: string,
  usuarioId: string,
  pisar = false,
): Asignacion {
  const grupo = c.grupos.find((g) => g.id === grupoId);
  if (!grupo?.grado) return a;
  const siguiente = { ...a };
  for (const m of c.materiasPorGrado[grupo.grado] ?? []) {
    const k = celda(grupoId, m.materiaId);
    if (pisar || !siguiente[k]) siguiente[k] = usuarioId;
  }
  return siguiente;
}

function horasDeCelda(c: CargaDelNivel, k: string): number {
  const [grupoId, materiaId] = k.split('|');
  const g = c.grupos.find((x) => x.id === grupoId);
  if (!g?.grado) return 0;
  return c.materiasPorGrado[g.grado]?.find((m) => m.materiaId === materiaId)?.horasSemana ?? 0;
}

/**
 * Horas por semana de cada maestro si se guarda así: lo que ya da en otros niveles (lo que contó el servidor
 * menos lo de este nivel) más lo que queda en esta tabla.
 */
export function horasProyectadas(c: CargaDelNivel, a: Asignacion): Map<string, number> {
  const delNivel = new Map<string, number>();
  for (const x of c.celdas) {
    if (!x.usuarioId) continue;
    delNivel.set(x.usuarioId, (delNivel.get(x.usuarioId) ?? 0) + horasDeCelda(c, celda(x.grupoId, x.materiaId)));
  }
  const r = new Map<string, number>();
  for (const d of c.docentes) r.set(d.id, Math.max(0, d.horas - (delNivel.get(d.id) ?? 0)));
  for (const [k, u] of Object.entries(a)) {
    if (!u) continue;
    r.set(u, (r.get(u) ?? 0) + horasDeCelda(c, k));
  }
  return r;
}

/** Quién se pasaría de su tope. Solo avisa: guardar se puede igual. */
export function avisosDeTope(c: CargaDelNivel, a: Asignacion) {
  const horas = horasProyectadas(c, a);
  return c.docentes
    .filter((d) => d.topeHorasSemana !== null && (horas.get(d.id) ?? 0) > d.topeHorasSemana)
    .map((d) => ({ usuarioId: d.id, nombre: d.nombre, horas: horas.get(d.id) ?? 0, tope: d.topeHorasSemana! }));
}

/** Lo que cambió respecto a lo guardado: solo eso viaja (las celdas vacías no se tocan). */
export function cambiosDeCarga(c: CargaDelNivel, a: Asignacion) {
  const guardado = asignacionInicial(c);
  return Object.entries(a)
    .filter(([k, u]) => u && guardado[k] !== u)
    .map(([k, u]) => {
      const [grupoId, materiaId] = k.split('|') as [string, string];
      return { grupoId, materiaId, usuarioId: u };
    });
}

/** Celdas del nivel y cuántas tienen maestro en la tabla. */
export function avanceDeCarga(c: CargaDelNivel, a: Asignacion): { celdas: number; conMaestro: number } {
  let celdas = 0;
  let conMaestro = 0;
  for (const g of c.grupos) {
    for (const m of (g.grado ? c.materiasPorGrado[g.grado] : undefined) ?? []) {
      celdas++;
      if (a[celda(g.id, m.materiaId)]) conMaestro++;
    }
  }
  return { celdas, conMaestro };
}

/** «R. Juárez» en una celda angosta. */
export function nombreCorto(nombre: string): string {
  const partes = nombre.trim().split(/\s+/);
  if (partes.length < 2) return nombre;
  return `${partes[0]![0]}. ${partes.slice(1).join(' ')}`;
}

/**
 * El plan de la SEP nombra cada materia con su nivel para que no choquen entre niveles («Lenguajes (Primaria)»).
 * Dentro de la tarjeta de un nivel el paréntesis sobra: solo se quita para mostrar, el nombre guardado no cambia.
 */
export function sinNivel(nombre: string): string {
  return nombre.replace(/\s*\((Preescolar|Primaria|Secundaria|Preparatoria|Universidad)\)\s*$/i, '');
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
