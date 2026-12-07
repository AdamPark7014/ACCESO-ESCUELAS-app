/**
 * Horario semanal y pase de lista por clase. Puro: no toca Prisma.
 *
 *  · Un bloque es «materia X, lunes de 8:00 a 8:50». No se enciman dos
 *    bloques del mismo grupo (un salón no tiene dos clases a la vez) ni dos
 *    del mismo maestro (no puede estar en dos salones). La base no sabe
 *    expresar «no se enciman» con un índice: lo dice `choques()`.
 *  · El pase por clase es uno por alumno, materia y día del colegio. El
 *    maestro lo puede corregir hasta 7 días después; dirección, cuando sea.
 *    Ningún día futuro.
 */

export const ESTADOS_CLASE = ['PRESENTE', 'RETARDO', 'FALTA', 'JUSTIFICADA'] as const;
export type EstadoClase = (typeof ESTADOS_CLASE)[number];
export const DIAS_CORRECCION_DOCENTE = 7;

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function minutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export interface BloqueNuevo {
  cursoId: string;
  dia: number;
  inicio: string;
  fin: string;
  aula: string;
}

export function normalizarBloque(e: unknown): { ok: true; datos: BloqueNuevo } | { ok: false; errores: string[] } {
  const errores: string[] = [];
  const x = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>;
  const cursoId = typeof x.cursoId === 'string' ? x.cursoId.trim() : '';
  if (!cursoId) errores.push('Elige la materia.');
  const dia = typeof x.dia === 'number' ? x.dia : Number(x.dia);
  if (!Number.isInteger(dia) || dia < 1 || dia > 7) errores.push('El día va de lunes (1) a domingo (7).');
  const inicio = typeof x.inicio === 'string' ? x.inicio.trim() : '';
  const fin = typeof x.fin === 'string' ? x.fin.trim() : '';
  if (!HHMM.test(inicio)) errores.push('La hora de inicio va como 08:00.');
  if (!HHMM.test(fin)) errores.push('La hora de fin va como 08:50.');
  if (HHMM.test(inicio) && HHMM.test(fin)) {
    const d = minutos(fin) - minutos(inicio);
    if (d <= 0) errores.push('La clase debe terminar después de empezar.');
    else if (d < 10) errores.push('Una clase dura al menos 10 minutos.');
    else if (d > 240) errores.push('Una clase dura como máximo 4 horas.');
  }
  const aula = typeof x.aula === 'string' ? x.aula.trim().slice(0, 40) : '';
  if (errores.length) return { ok: false, errores };
  return { ok: true, datos: { cursoId, dia, inicio, fin, aula } };
}

export interface BloqueExistente {
  id: string;
  dia: number;
  inicio: string;
  fin: string;
  /** Bloque 3: null en una sección abierta (sin grupo); entonces no hay choque «de grupo». */
  grupoId: string | null;
  docenteIds: readonly string[];
  materia: string;
}

/** Se enciman si comparten algún minuto. Terminar 8:50 y empezar 8:50 no es choque. */
export function seEnciman(a: { inicio: string; fin: string }, b: { inicio: string; fin: string }): boolean {
  return minutos(a.inicio) < minutos(b.fin) && minutos(b.inicio) < minutos(a.fin);
}

/** Los choques del bloque nuevo contra el horario, en frases para la pantalla. */
export function choques(
  nuevo: { id?: string; dia: number; inicio: string; fin: string; grupoId: string | null; docenteIds: readonly string[] },
  existentes: readonly BloqueExistente[],
): string[] {
  const salida: string[] = [];
  for (const b of existentes) {
    if (b.id === nuevo.id || b.dia !== nuevo.dia || !seEnciman(nuevo, b)) continue;
    if (nuevo.grupoId && b.grupoId === nuevo.grupoId) salida.push(`El grupo ya tiene ${b.materia} de ${b.inicio} a ${b.fin}.`);
    else if (b.docenteIds.some((d) => nuevo.docenteIds.includes(d))) {
      salida.push(`El maestro ya da ${b.materia} en otro grupo de ${b.inicio} a ${b.fin}.`);
    }
  }
  return salida;
}

/** ¿Se puede pasar o corregir lista de ese día? `fecha` y `hoy` son días del colegio «AAAA-MM-DD». */
export function puedePasarLista(
  fecha: string,
  hoy: string,
  esDocente: boolean,
): { ok: true } | { ok: false; error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, error: 'La fecha va como AAAA-MM-DD.' };
  if (fecha > hoy) return { ok: false, error: 'No se pasa lista de un día que no ha llegado.' };
  if (esDocente) {
    const dias = (Date.parse(`${hoy}T12:00:00Z`) - Date.parse(`${fecha}T12:00:00Z`)) / 86_400_000;
    if (dias > DIAS_CORRECCION_DOCENTE) {
      return { ok: false, error: `Pasados ${DIAS_CORRECCION_DOCENTE} días, el pase lo corrige dirección.` };
    }
  }
  return { ok: true };
}

/** Día ISO (1 = lunes) de un día del colegio «AAAA-MM-DD». */
export function diaDeLaSemana(fecha: string): number {
  const d = new Date(`${fecha}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Faltas y retardos por materia, para el expediente. */
export function resumenPorMateria(
  filas: ReadonlyArray<{ cursoId: string; materia: string; estado: EstadoClase }>,
): Array<{ cursoId: string; materia: string; clases: number; faltas: number; retardos: number; justificadas: number }> {
  const m = new Map<string, { cursoId: string; materia: string; clases: number; faltas: number; retardos: number; justificadas: number }>();
  for (const f of filas) {
    const r = m.get(f.cursoId) ?? { cursoId: f.cursoId, materia: f.materia, clases: 0, faltas: 0, retardos: 0, justificadas: 0 };
    r.clases++;
    if (f.estado === 'FALTA') r.faltas++;
    if (f.estado === 'RETARDO') r.retardos++;
    if (f.estado === 'JUSTIFICADA') r.justificadas++;
    m.set(f.cursoId, r);
  }
  return [...m.values()].sort((a, b) => b.faltas - a.faltas || a.materia.localeCompare(b.materia));
}
