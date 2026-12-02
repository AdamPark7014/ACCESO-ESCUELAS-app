/**
 * ¿Se puede mandar un intento de esta tarea ahora? Puro: sin Prisma.
 *
 * Fase 2 del plan de cuentas (entregas reales). Las reglas viven aquí y no en
 * la pantalla: la web y la app solo preguntan y pintan la respuesta.
 *
 *  · `abreEn`: antes no se acepta nada.
 *  · `venceEn`: después cuenta como tarde.
 *  · `cierraEn`: después ya no se acepta, ni tarde. Si no hay, una tarea que
 *    no acepta tarde cierra al vencer.
 *  · `intentosMax`: cuántos envíos tiene el alumno (null = sin límite).
 *  · Una excepción por alumno (prórroga) mueve el vencimiento y el cierre y
 *    puede sumar intentos.
 */

export interface ReglasTarea {
  abreEn: Date | null;
  venceEn: Date | null;
  cierraEn: Date | null;
  intentosMax: number | null;
  aceptaTarde: boolean;
}

export interface ExcepcionAlumno {
  venceEn: Date | null;
  intentosExtra: number;
}

export type MotivoRechazo = 'AUN_NO_ABRE' | 'CERRADA' | 'SIN_INTENTOS';

export type VeredictoIntento =
  | { permitido: true; tarde: boolean; numero: number; restantes: number | null }
  | { permitido: false; motivo: MotivoRechazo };

export function puedeEnviarIntento(
  tarea: ReglasTarea,
  intentosPrevios: number,
  ahora: Date,
  excepcion?: ExcepcionAlumno | null,
): VeredictoIntento {
  const t = ahora.getTime();
  if (tarea.abreEn && t < tarea.abreEn.getTime()) return { permitido: false, motivo: 'AUN_NO_ABRE' };

  const vence = excepcion?.venceEn ?? tarea.venceEn;
  // La prórroga corre el cierre lo mismo que corre el vencimiento.
  const corrimiento =
    excepcion?.venceEn && tarea.venceEn ? excepcion.venceEn.getTime() - tarea.venceEn.getTime() : 0;
  const cierra = tarea.cierraEn
    ? new Date(tarea.cierraEn.getTime() + Math.max(0, corrimiento))
    : tarea.aceptaTarde
      ? null
      : vence;

  if (cierra && t > cierra.getTime()) return { permitido: false, motivo: 'CERRADA' };

  const maximo =
    tarea.intentosMax === null ? null : tarea.intentosMax + Math.max(0, excepcion?.intentosExtra ?? 0);
  if (maximo !== null && intentosPrevios >= maximo) return { permitido: false, motivo: 'SIN_INTENTOS' };

  return {
    permitido: true,
    tarde: Boolean(vence && t > vence.getTime()),
    numero: intentosPrevios + 1,
    restantes: maximo === null ? null : maximo - intentosPrevios - 1,
  };
}

/** Cuál intento cuenta para la calificación. */
export type CuentaIntento = 'ULTIMO' | 'MEJOR' | 'PROMEDIO';

export function calificacionQueCuenta(
  calificaciones: Array<number | null>,
  regla: CuentaIntento,
): number | null {
  const notas = calificaciones.filter((n): n is number => typeof n === 'number');
  if (notas.length === 0) return null;
  if (regla === 'MEJOR') return Math.max(...notas);
  if (regla === 'PROMEDIO') return Math.round((notas.reduce((a, b) => a + b, 0) / notas.length) * 100) / 100;
  // ÚLTIMO = el último intento calificado, en el orden en que se mandaron.
  return notas[notas.length - 1];
}

/** Archivos que se aceptan, por tipo real (no por la extensión que dice el nombre). */
export const TIPOS_PERMITIDOS: Readonly<Record<string, string>> = Object.freeze({
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'video/mp4': 'mp4',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
});
export const MAX_BYTES_ARCHIVO = 25 * 1024 * 1024;
export const MAX_ARCHIVOS_POR_INTENTO = 5;

/**
 * El tipo verdadero sale de los primeros bytes. Un .exe renombrado a .pdf
 * trae "MZ", no "%PDF", y se rechaza aunque el navegador diga lo contrario.
 */
export function tipoPorFirma(b: Uint8Array): string | null {
  const empieza = (...bytes: number[]) => bytes.every((x, i) => b[i] === x);
  const ascii = (desde: number, texto: string) =>
    [...texto].every((c, i) => b[desde + i] === c.charCodeAt(0));
  if (ascii(0, '%PDF-')) return 'application/pdf';
  if (empieza(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (empieza(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'image/webp';
  if (ascii(4, 'ftyp')) {
    const marca = String.fromCharCode(...b.slice(8, 12));
    if (/^(heic|heix|mif1)/.test(marca)) return 'image/heic';
    if (/^M4A/.test(marca)) return 'audio/mp4';
    return 'video/mp4';
  }
  if (ascii(0, 'ID3') || empieza(0xff, 0xfb)) return 'audio/mpeg';
  if (empieza(0x50, 0x4b, 0x03, 0x04)) return 'application/zip'; // Office: se decide por el nombre, abajo
  return null;
}

export function tipoAceptado(bytes: Uint8Array, nombre: string): string | null {
  const firma = tipoPorFirma(bytes);
  if (firma === 'application/zip') {
    const ext = nombre.toLowerCase().split('.').pop();
    const office: Record<string, string> = {
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    };
    return ext && office[ext] ? office[ext] : null;
  }
  return firma && TIPOS_PERMITIDOS[firma] ? firma : null;
}
