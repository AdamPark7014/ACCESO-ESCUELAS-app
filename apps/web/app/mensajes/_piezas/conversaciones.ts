/**
 * Lo puro de la lista de conversaciones y del selector de contactos: buscar sin acentos, las palomitas del último
 * mensaje, el contador de no leídos y el aviso de las familias sin cuenta.
 */

import type { Contacto, ConversacionDeLista } from '../../../lib/api-mensajes';

/** Para buscar: minúsculas y sin acentos («Lopez» encuentra «López»). */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** ¿Alguno de los textos contiene todas las palabras de la búsqueda? Sin búsqueda, todo coincide. */
export function coincide(busqueda: string, ...textos: Array<string | null | undefined>): boolean {
  const palabras = normalizar(busqueda).split(' ').filter(Boolean);
  if (palabras.length === 0) return true;
  const pajar = normalizar(textos.filter(Boolean).join(' '));
  return palabras.every((p) => pajar.includes(p));
}

export function filtrarConversaciones(items: readonly ConversacionDeLista[], busqueda: string): ConversacionDeLista[] {
  return items.filter((c) => coincide(busqueda, c.contraparte.nombre, c.contraparte.detalle, c.ultimo?.extracto));
}

export function filtrarContactos(contactos: readonly Contacto[], busqueda: string): Contacto[] {
  return contactos.filter((c) => coincide(busqueda, c.nombre, c.detalle));
}

/** Las palomitas del extracto cuando el último mensaje es mío: una enviado, dos visto. Si no es mío, ninguna. */
export function palomitasDeUltimo(ultimo: ConversacionDeLista['ultimo']): 'VISTO' | 'ENVIADO' | null {
  if (!ultimo || !ultimo.mio) return null;
  return ultimo.visto ? 'VISTO' : 'ENVIADO';
}

/** El número de la insignia: «7», «99+». `null` si no hay nada que contar. */
export function etiquetaDeNoLeidos(n: number): string | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  return n > 99 ? '99+' : String(Math.floor(n));
}

/** Para el lector de pantalla: «3 mensajes sin leer». */
export const noLeidosEnPalabras = (n: number): string =>
  n === 1 ? '1 mensaje sin leer' : `${n} mensajes sin leer`;

/** El aviso del selector: las familias que aún no activaron su cuenta no se pueden contactar por aquí. */
export function avisoDeFamiliasSinCuenta(n: number): string | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  return n === 1
    ? '1 familia de tus alumnos aún no tiene cuenta en el portal. Cuando la active podrás escribirle aquí.'
    : `${n} familias de tus alumnos aún no tienen cuenta en el portal. Cuando la activen podrás escribirles aquí.`;
}

/** Cuántas conversaciones faltan por traer: `true` si la lista aún no llega al total. */
export const hayMasPaginas = (p: { pagina: number; porPagina: number; total: number }): boolean =>
  p.pagina * p.porPagina < p.total;

/**
 * Junta páginas de la lista (la 1, la 2…) en el orden en que llegan, sin repetir ninguna conversación: una que
 * recibió un mensaje mientras se pedía la página siguiente puede salir en las dos, y se queda con su primer lugar.
 */
export function unirPaginas(...paginas: ReadonlyArray<readonly ConversacionDeLista[]>): ConversacionDeLista[] {
  const vistos = new Set<string>();
  const salida: ConversacionDeLista[] = [];
  for (const pagina of paginas) {
    for (const c of pagina) {
      if (vistos.has(c.id)) continue;
      vistos.add(c.id);
      salida.push(c);
    }
  }
  return salida;
}

/** Lo que dice el vacío del selector, según de qué lado está quien escribe. */
export function vacioDeContactos(lado: 'DOCENTE' | 'TUTOR'): { titulo: string; descripcion: string } {
  return lado === 'DOCENTE'
    ? {
        titulo: 'Aún no hay familias a quienes escribir',
        descripcion:
          'Aquí aparecen las familias de los alumnos de los grupos que atiendes, en cuanto activan su cuenta en el portal.',
      }
    : {
        titulo: 'Aún no hay maestros a quienes escribir',
        descripcion: 'Aquí aparecen los maestros que atienden a tus hijos en este ciclo.',
      };
}
