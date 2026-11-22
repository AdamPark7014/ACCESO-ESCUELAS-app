/* ══════════════════════════════════════════════════════════════════════════
   EXPORTAR A CSV

   Lo que la secretaría hace con el padrón al final del día es abrirlo en
   Excel: pegarlo en el oficio para la supervisión, cruzarlo con la lista de
   colegiaturas, mandarlo a la maestra. Hasta ahora eso se hacía copiando la
   tabla con el ratón, página por página.

   Tres decisiones que no son de gusto:

   1. **BOM UTF-8 al principio.** Sin él, Excel en Windows abre el archivo en
      Latin-1 y «Martínez» sale «MartÃ­nez». Es la queja número uno de
      cualquier CSV hecho en México.
   2. **Coma como separador.** En es-MX el punto es el decimal, así que Excel
      espera coma (a diferencia de es-ES, que espera punto y coma).
   3. **Celdas que empiezan con = + - @ se neutralizan** con un apóstrofo. Un
      nombre capturado como «=HYPERLINK(...)» se ejecutaría como fórmula al
      abrir el archivo (inyección de CSV). Son datos de menores; el archivo
      sale del plantel.

   Puro: arma el texto. La descarga, que sí toca el navegador, va aparte.
   ══════════════════════════════════════════════════════════════════════════ */

export interface ColumnaCsv<T> {
  /** El encabezado tal como lo leerá quien abra el archivo. */
  titulo: string;
  valor: (fila: T) => string | number | boolean | null | undefined;
}

const BOM = '﻿';

/** Una celda lista para el archivo: neutralizada y entrecomillada si hace falta. */
export function celdaCsv(valor: string | number | boolean | null | undefined): string {
  if (valor === null || valor === undefined) return '';
  let texto = typeof valor === 'boolean' ? (valor ? 'Sí' : 'No') : String(valor);
  // Los números de verdad (un total, una tasa) no son fórmulas aunque sean negativos.
  const esNumero = typeof valor === 'number';
  if (!esNumero && /^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  if (/[",\r\n]/.test(texto)) texto = `"${texto.replace(/"/g, '""')}"`;
  return texto;
}

/** El archivo completo, con BOM y finales de línea de Windows (lo que Excel espera). */
export function aCsv<T>(columnas: readonly ColumnaCsv<T>[], filas: readonly T[]): string {
  const lineas = [columnas.map((c) => celdaCsv(c.titulo)).join(',')];
  for (const f of filas) lineas.push(columnas.map((c) => celdaCsv(c.valor(f))).join(','));
  return BOM + lineas.join('\r\n') + '\r\n';
}

/**
 * «padron-3o-primaria-b-2026-11-20.csv». Sin acentos ni espacios: hay correos
 * y sistemas de la SEP que todavía se atragantan con ellos.
 */
export function nombreDeArchivo(...partes: Array<string | null | undefined>): string {
  const limpio = partes
    .filter((p): p is string => Boolean(p && p.trim()))
    .map((p) =>
      p
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''),
    )
    .filter(Boolean)
    .join('-');
  return `${limpio || 'exportacion'}.csv`;
}

/** Descarga el texto como archivo. Solo en el navegador. */
export function descargarCsv(nombre: string, contenido: string): void {
  if (typeof window === 'undefined') return;
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari necesita que la URL siga viva un instante después del clic.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
