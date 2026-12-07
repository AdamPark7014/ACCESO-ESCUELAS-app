/**
 * El resumen de las 7 pm a la familia. Dominio puro: sin Prisma y sin Nest.
 *
 * Un solo aviso al día con todo lo que no es urgente: entrada y salida,
 * asistencia por clase, tareas para el siguiente día de clases y
 * calificaciones nuevas. Lo urgente (no llegó, entró pero no está en clase)
 * sigue saliendo al momento por su cuenta.
 *
 * Una sola línea por hijo, separados por « · »: WhatsApp no admite saltos de
 * línea en las variables y el portal lo lee igual de bien.
 */

export interface TareaParaManana {
  materia: string;
}

export interface CalificacionNueva {
  materia: string;
  valor: number;
  /** Puntos de la tarea, si los tiene: «18 de 20» dice más que «18». */
  puntos: number | null;
}

export interface HijoParaResumen {
  /** Nombre de pila, como lo conoce la familia. */
  nombre: string;
  /** «07:21» o null si no hay registro. */
  entrada: string | null;
  salida: string | null;
  /** Clases con lista hoy y en cuántas estuvo (presente, retardo o justificada). */
  clasesConLista: number;
  clasesAsistidas: number;
  /** Materias donde tiene falta hoy, sin repetir. */
  faltasEn: string[];
  tareasParaManana: TareaParaManana[];
  calificacionesNuevas: CalificacionNueva[];
}

export interface ResumenArmado {
  titulo: string;
  cuerpo: string;
  alumnoPrincipal: string;
}

/** Clave de idempotencia: un resumen por tutor y día. */
export function claveResumenDiario(tutorId: string, fecha: string): string {
  return `resumen:${tutorId}:${fecha}`;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/**
 * El siguiente día de clases después de `fecha` (AAAA-MM-DD), saltando sábado y
 * domingo. Los festivos los resuelve quien llama, si los tiene.
 */
export function siguienteDiaDeClases(fecha: string, esNoLaborable: (f: string) => boolean = () => false): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  for (let i = 0; i < 14; i++) {
    d.setUTCDate(d.getUTCDate() + 1);
    const f = d.toISOString().slice(0, 10);
    const dia = d.getUTCDay();
    if (dia !== 0 && dia !== 6 && !esNoLaborable(f)) return f;
  }
  return d.toISOString().slice(0, 10);
}

/** «mañana» si es el día siguiente; si no, «el lunes», «el martes»… */
export function cuandoEs(hoy: string, siguiente: string): string {
  const a = new Date(`${hoy}T12:00:00Z`).getTime();
  const b = new Date(`${siguiente}T12:00:00Z`);
  if (Math.round((b.getTime() - a) / 86_400_000) === 1) return 'mañana';
  return `el ${DIAS.at(b.getUTCDay())}`;
}

function sinRepetir(xs: readonly string[]): string[] {
  return [...new Set(xs)];
}

function numero(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function fraseEntrada(h: HijoParaResumen): string | null {
  if (h.entrada && h.salida) return `entró ${h.entrada}, salió ${h.salida}`;
  if (h.entrada) return `entró ${h.entrada}`;
  if (h.salida) return `salió ${h.salida}`;
  return 'sin registro de entrada';
}

function fraseClases(h: HijoParaResumen): string | null {
  if (h.clasesConLista <= 0) return null;
  const base = `asistió a ${h.clasesAsistidas} de ${h.clasesConLista} ${h.clasesConLista === 1 ? 'clase' : 'clases'}`;
  const faltas = sinRepetir(h.faltasEn);
  return faltas.length > 0 ? `${base} (falta en ${faltas.join(', ')})` : base;
}

function fraseTareas(h: HijoParaResumen, cuando: string): string {
  const n = h.tareasParaManana.length;
  if (n === 0) return `nada por entregar ${cuando}`;
  const materias = sinRepetir(h.tareasParaManana.map((t) => t.materia));
  return `${cuando} entrega ${n} ${n === 1 ? 'tarea' : 'tareas'} (${materias.join(', ')})`;
}

function fraseCalificaciones(h: HijoParaResumen): string | null {
  const c = h.calificacionesNuevas;
  if (c.length === 0) return null;
  const lista = c
    .slice(0, 3)
    .map((x) => `${x.materia} ${numero(x.valor)}${x.puntos ? ` de ${numero(x.puntos)}` : ''}`)
    .join(', ');
  const extra = c.length > 3 ? ` y ${c.length - 3} más` : '';
  return `${c.length === 1 ? 'nueva calificación' : 'calificaciones nuevas'}: ${lista}${extra}`;
}

export function renglonDelHijo(h: HijoParaResumen, cuando: string): string {
  const partes = [fraseEntrada(h), fraseClases(h), fraseTareas(h, cuando), fraseCalificaciones(h)].filter(
    (p): p is string => !!p,
  );
  return `${h.nombre}: ${partes.join('; ')}.`;
}

/** Si un hijo no tiene nada que contar hoy (sin puerta, sin lista, sin tareas ni notas). */
export function hijoSinNada(h: HijoParaResumen): boolean {
  return (
    !h.entrada &&
    !h.salida &&
    h.clasesConLista === 0 &&
    h.tareasParaManana.length === 0 &&
    h.calificacionesNuevas.length === 0
  );
}

/**
 * Arma el resumen. `null` si no hay nada que contar de ningún hijo: el servicio
 * se calla en vez de mandar «sin registros» a una familia en día festivo.
 */
export function armarResumenDiario(
  hijos: readonly HijoParaResumen[],
  hoy: string,
  siguiente: string,
): ResumenArmado | null {
  const conAlgo = hijos.filter((h) => !hijoSinNada(h));
  if (conAlgo.length === 0) return null;
  const cuando = cuandoEs(hoy, siguiente);
  return {
    titulo: hijos.length === 1 ? `El día de ${hijos[0]!.nombre}` : 'El día de tus hijos',
    cuerpo: hijos.map((h) => renglonDelHijo(h, cuando)).join(' · '),
    alumnoPrincipal: hijos[0]!.nombre,
  };
}
