/**
 * El texto del digest semanal Bergman & Chan.
 *
 * Tres datos por hijo —faltas del periodo, promedio y entregas pendientes—
 * en UN aviso semanal. El goteo por evento entrena a ignorar; este no.
 *
 * Dominio puro: sin Prisma, sin Nest. El servicio arma los números; aquí solo
 * se decide cómo se dicen, con tope de longitud para WhatsApp (`variableSegura`
 * recorta a 900 y Meta odia los saltos de línea).
 */

export interface HijoParaDigest {
  /** Solo el nombre de pila / como lo conoce la familia. Sin CURP. */
  nombre: string;
  faltas: number;
  /** `null` = no se compara (grupo chico o sin grupo). */
  faltasTipicasDelGrupo: number | null;
  /** Promedio 0–100 del periodo; `null` si aún no hay calificaciones. */
  promedio: number | null;
  entregasPendientes: number;
}

export interface DigestArmado {
  titulo: string;
  /** Una sola línea: WhatsApp aplana igual, y el portal lo lee igual de bien. */
  cuerpo: string;
  /** Primer hijo nombrado (variable {{2}} de la plantilla). */
  alumnoPrincipal: string;
}

/** Lunes de la semana que contiene `hoy` (YYYY-MM-DD), anclado a mediodía UTC. */
export function lunesDeLaSemana(hoy: string): string {
  const d = new Date(`${hoy}T12:00:00Z`);
  const dia = d.getUTCDay(); // 0=domingo
  const delta = dia === 0 ? -6 : 1 - dia;
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Clave de idempotencia: un digest por tutor y semana. */
export function claveDigest(tutorId: string, hoy: string): string {
  return `digest:${tutorId}:${lunesDeLaSemana(hoy)}`;
}

function fraseFaltas(h: HijoParaDigest): string {
  const base =
    h.faltas === 0 ? 'sin faltas' : `${h.faltas} falta${h.faltas === 1 ? '' : 's'}`;
  if (h.faltasTipicasDelGrupo === null) return base;
  return `${base} (salón ${h.faltasTipicasDelGrupo})`;
}

function frasePromedio(h: HijoParaDigest): string {
  if (h.promedio === null) return 'sin califs aún';
  return `promedio ${Math.round(h.promedio)}`;
}

function fraseEntregas(h: HijoParaDigest): string {
  if (h.entregasPendientes <= 0) return 'al día en entregas';
  return `${h.entregasPendientes} entrega${h.entregasPendientes === 1 ? '' : 's'} pendiente${
    h.entregasPendientes === 1 ? '' : 's'
  }`;
}

function renglónHijo(h: HijoParaDigest): string {
  return `${h.nombre}: ${fraseFaltas(h)}; ${frasePromedio(h)}; ${fraseEntregas(h)}`;
}

/**
 * Arma el mensaje. Con varios hijos, un renglón por hijo separado por « · ».
 * Vacío → no se encola (el servicio se calla).
 */
export function armarDigestSemanal(hijos: readonly HijoParaDigest[]): DigestArmado | null {
  if (hijos.length === 0) return null;
  const cuerpo = hijos.map(renglónHijo).join(' · ');
  return {
    titulo: 'Resumen semanal de tus hijos',
    cuerpo,
    alumnoPrincipal: hijos[0].nombre,
  };
}

/** Promedio aritmético 0–100; `null` si la lista está vacía. */
export function promedioDe(valores: readonly number[]): number | null {
  if (valores.length === 0) return null;
  const suma = valores.reduce((a, b) => a + b, 0);
  return suma / valores.length;
}
