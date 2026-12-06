/* ══════════════════════════════════════════════════════════════════════════
   JUSTIFICANTES — lo que se decide sin pintar nada

   La pantalla de antes era una pila de tarjetas con fechas en ISO
   («2026-11-20 → 2026-11-22»), sin búsqueda, sin saber cuál está vigente hoy
   y con un «Quitar» que borraba sin preguntar. Aquí vive lo que se puede
   probar: cómo se lee una fecha, en qué estado está cada justificante, qué
   pasa los filtros y qué le falta al formulario antes de mandarlo.

   Los topes son los del servidor (`justificantes.service.ts`): se repiten
   aquí solo para avisar antes de pulsar Guardar. Quien decide sigue siendo el
   servidor, y su mensaje se enseña tal cual si contesta otra cosa.
   ══════════════════════════════════════════════════════════════════════════ */

import {
  motivoDeJustificante,
  puedeVerMotivoDeJustificante,
  type CategoriaJustificante,
  type RolUsuario,
} from '@escuela/dominio';
import type { Justificante, RevisionDeJustificante } from '../../../lib/api';

export const MS_DIA = 86_400_000;
/** `MAX_DIAS_VENTANILLA` del servidor. */
export const MAX_DIAS_VENTANILLA = 180;
/** `MOTIVO_MAX` del servidor: lo que cabe en el motivo de un rechazo. */
export const MOTIVO_MAX = 300;

export function sumarDias(iso: string, dias: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + dias * MS_DIA).toISOString().slice(0, 10);
}

export function diasInclusive(desde: string, hasta: string): number {
  return (
    Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / MS_DIA) + 1
  );
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * «vie 20 nov». La fecha es del calendario del plantel, no un instante: se
 * arma en UTC para que la zona del navegador no la corra un día, y a mano
 * para que no dependa de la versión de ICU de cada navegador.
 */
export function fechaCorta(iso: string): string {
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(t)) return iso;
  const d = new Date(t);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`;
}

/**
 * ¿Esta cuenta recibe la categoría y la nota de los justificantes? Solo para el texto de la pantalla: quien decide es
 * la API, que manda `motivo`, `categoria` y `notaReservada` en `null` a los demás (pedido de la coordinación,
 * 05-12-2026: dato de salud de un menor). El panel nunca pinta un hueco en su lugar: lo que no llega, no se muestra.
 */
export function leeElMotivoDelJustificante(rol: RolUsuario | undefined): boolean {
  return rol !== undefined && puedeVerMotivoDeJustificante({ rol });
}

/**
 * ¿Esta cuenta puede descargar el comprobante (nota del médico, receta)? La misma regla que el motivo: la API le
 * responde 403 a todos los demás y manda el comprobante sin su nombre, así que el panel no les pinta un botón que rebota
 * (pedido de la coordinación, 05-12-2026).
 */
export function puedeDescargarElComprobante(rol: RolUsuario | undefined): boolean {
  return leeElMotivoDelJustificante(rol);
}

/** «Cubre vie 20 nov · «Enfermedad».» o, sin motivo, «Cubre vie 20 nov.»: sin comillas vacías. */
export function resumenParaConfirmar(j: Pick<Justificante, 'desde' | 'hasta' | 'dias' | 'motivo'>): string {
  return `Cubre ${rangoLegible(j)}${j.motivo ? ` · «${j.motivo}»` : ''}.`;
}

/** «vie 20 nov» o «lun 16 → vie 20 nov · 5 días». */
export function rangoLegible(j: Pick<Justificante, 'desde' | 'hasta' | 'dias'>): string {
  if (j.desde === j.hasta) return fechaCorta(j.desde);
  return `${fechaCorta(j.desde)} → ${fechaCorta(j.hasta)} · ${j.dias} ${j.dias === 1 ? 'día' : 'días'}`;
}

export type EstadoJustificante = 'VIGENTE' | 'PROXIMO' | 'PASADO';

/** ¿Cubre hoy, cubre días que vienen o ya pasó? Comparación de texto ISO: es exacta. */
export function estadoDe(j: Pick<Justificante, 'desde' | 'hasta'>, hoy: string): EstadoJustificante {
  if (j.hasta < hoy) return 'PASADO';
  if (j.desde > hoy) return 'PROXIMO';
  return 'VIGENTE';
}

export const ESTADO_LEGIBLE: Record<
  EstadoJustificante,
  { texto: string; color: 'success' | 'info' | 'default' }
> = {
  VIGENTE: { texto: 'Cubre hoy', color: 'success' },
  PROXIMO: { texto: 'Próximo', color: 'info' },
  PASADO: { texto: 'Ya pasó', color: 'default' },
};

/**
 * La revisión (Adam, 05-12-2026, e): un justificante vale solo cuando prefectura o control escolar lo
 * aprueba. Es otra cosa que `EstadoJustificante` (de qué días cubre): uno rechazado o pendiente no
 * «cubre hoy» aunque sus fechas lo digan.
 */
export const REVISION_LEGIBLE: Record<
  RevisionDeJustificante,
  { texto: string; color: 'warning' | 'success' | 'error'; ayuda: string }
> = {
  PENDIENTE: {
    texto: 'Por revisar',
    color: 'warning',
    ayuda: 'Todavía no vale: el día sigue contando sin registro de entrada y el aviso puede salir hasta que prefectura o control escolar lo apruebe.',
  },
  APROBADO: { texto: 'Aprobado', color: 'success', ayuda: 'Vale: justifica esos días sin registro de entrada.' },
  RECHAZADO: { texto: 'Rechazado', color: 'error', ayuda: 'No vale: el día sigue contando sin registro de entrada.' },
};

/** Solo un justificante aprobado justifica la falta. */
export function justificaLaFalta(j: Pick<Justificante, 'estado'>): boolean {
  return j.estado === 'APROBADO';
}

export function plano(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export interface CriteriosJustificantes {
  busqueda: string;
  grupoId: string;
  /**
   * Los días que cubre (de los aprobados) o, aparte, en qué punto de la revisión está: `POR_REVISAR`
   * (la cola de quien aprueba) y `RECHAZADO`. Vacío = todos.
   */
  estado: '' | EstadoJustificante | 'POR_REVISAR' | 'RECHAZADO';
}

export const CRITERIOS_VACIOS: CriteriosJustificantes = { busqueda: '', grupoId: '', estado: '' };

/** Lo que la pantalla sabe del alumno además del justificante (viene del padrón). */
export interface DatosAlumno {
  grupoId: string | null;
  grupo: string | null;
}

export function filtrarJustificantes(
  lista: readonly Justificante[],
  c: CriteriosJustificantes,
  hoy: string,
  alumnoDe: (alumnoId: string) => DatosAlumno | undefined,
): Justificante[] {
  const palabras = plano(c.busqueda).split(/\s+/).filter(Boolean);
  return lista.filter((j) => {
    if (c.estado === 'POR_REVISAR') {
      if (j.estado !== 'PENDIENTE') return false;
    } else if (c.estado === 'RECHAZADO') {
      if (j.estado !== 'RECHAZADO') return false;
    } else if (c.estado && (!justificaLaFalta(j) || estadoDe(j, hoy) !== c.estado)) {
      return false;
    }
    const datos = alumnoDe(j.alumnoId);
    if (c.grupoId && datos?.grupoId !== c.grupoId) return false;
    if (palabras.length > 0) {
      const pajar = plano(`${j.alumno ?? ''} ${j.motivo ?? ''} ${j.notaReservada ?? ''} ${j.tutor ?? ''} ${datos?.grupo ?? ''}`);
      if (!palabras.every((p) => pajar.includes(p))) return false;
    }
    return true;
  });
}

/**
 * Orden de trabajo: primero lo que espera revisión (lo más viejo primero: es la cola de quien
 * aprueba), luego lo que cubre hoy, lo próximo (el más cercano primero), lo pasado (el más
 * reciente primero) y al final lo rechazado.
 */
export function ordenarJustificantes(lista: readonly Justificante[], hoy: string): Justificante[] {
  const peso: Record<EstadoJustificante, number> = { VIGENTE: 1, PROXIMO: 2, PASADO: 3 };
  const rango = (j: Justificante) =>
    j.estado === 'PENDIENTE' ? 0 : j.estado === 'RECHAZADO' ? 9 : peso[estadoDe(j, hoy)];
  return [...lista].sort((a, b) => {
    const ra = rango(a);
    const rb = rango(b);
    if (ra !== rb) return ra - rb;
    if (a.estado === 'PENDIENTE') return a.desde.localeCompare(b.desde) || a.creadoEn.localeCompare(b.creadoEn);
    const ea = estadoDe(a, hoy);
    const eb = estadoDe(b, hoy);
    if (ea !== eb) return peso[ea] - peso[eb];
    if (ea === 'PASADO') return b.hasta.localeCompare(a.hasta);
    return a.desde.localeCompare(b.desde) || (a.alumno ?? '').localeCompare(b.alumno ?? '', 'es-MX');
  });
}

export function cuentasDe(lista: readonly Justificante[], hoy: string) {
  let vigentes = 0;
  let proximos = 0;
  let porRevisar = 0;
  const alumnos = new Set<string>();
  for (const j of lista) {
    if (j.estado === 'PENDIENTE') porRevisar++;
    // Solo uno aprobado cubre: uno por revisar o rechazado no es «vigente» aunque sus fechas lo sean.
    if (justificaLaFalta(j)) {
      const e = estadoDe(j, hoy);
      if (e === 'VIGENTE') vigentes++;
      else if (e === 'PROXIMO') proximos++;
    }
    alumnos.add(j.alumnoId);
  }
  return { total: lista.length, vigentes, proximos, porRevisar, alumnos: alumnos.size };
}

/** Los rangos que se piden siempre. Semana de lunes a viernes; mes natural. */
export function atajosDeRango(hoy: string): Array<{ clave: string; texto: string; desde: string; hasta: string }> {
  const dow = new Date(`${hoy}T12:00:00Z`).getUTCDay(); // 0 domingo
  const lunes = sumarDias(hoy, dow === 0 ? -6 : 1 - dow);
  const [a, m] = hoy.split('-').map(Number) as [number, number];
  const primero = `${a}-${String(m).padStart(2, '0')}-01`;
  const ultimo = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  return [
    { clave: 'semana', texto: 'Esta semana', desde: lunes, hasta: sumarDias(lunes, 4) },
    { clave: 'mes', texto: 'Este mes', desde: primero, hasta: ultimo },
    { clave: 'alrededor', texto: '±30 días', desde: sumarDias(hoy, -30), hasta: sumarDias(hoy, 30) },
    { clave: 'proximos', texto: 'Próximos', desde: hoy, hasta: sumarDias(hoy, 90) },
  ];
}

/** Lo que le falta al formulario, en una frase, o `null` si se puede mandar. */
export function faltaEnFormulario(f: {
  alumnoId: string | null;
  desde: string;
  hasta: string;
  categoria: CategoriaJustificante | null;
  nota: string;
}): string | null {
  if (!f.alumnoId) return 'Elige al alumno.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.desde) || !/^\d{4}-\d{2}-\d{2}$/.test(f.hasta)) {
    return 'Escribe las dos fechas.';
  }
  if (f.hasta < f.desde) return 'El último día no puede ser anterior al primero.';
  if (diasInclusive(f.desde, f.hasta) > MAX_DIAS_VENTANILLA) {
    return `Un justificante cubre como máximo ${MAX_DIAS_VENTANILLA} días.`;
  }
  // La misma regla que el servidor: categoría de lista cerrada, y nota si es «otro motivo». Sin categoría no hay
  // «motivo de antes» que valga aquí: el formulario nuevo siempre la manda.
  if (!f.categoria) return 'Elige por qué faltó: enfermedad, cita médica u otro motivo.';
  const motivo = motivoDeJustificante({ categoria: f.categoria, nota: f.nota });
  if (!motivo.ok) return motivo.mensaje;
  return null;
}
