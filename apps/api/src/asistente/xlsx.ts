/**
 * Lectura y escritura mínima de hojas .xlsx, sin dependencias (asistente de estructura, bloque 2, 07-12-2026).
 *
 * Por qué propia y no una librería: el repo no tenía ninguna. ExcelJS 4.4.0 (la de siempre) arrastra 7 avisos
 * moderados de `npm audit` (uuid, glob, archiver) y SheetJS en npm está abandonada con avisos altos; las otras
 * candidatas traían dependencias recién publicadas que no se pudieron revisar. Un .xlsx es un ZIP con XML:
 * aquí se leen la primera hoja, las cadenas compartidas y las cadenas en línea, y se escribe una hoja con
 * cadenas en línea. Basta para las plantillas del asistente (personal y alumnos) y no ejecuta nada del archivo.
 *
 * Límites duros contra archivos hostiles: tamaño del archivo, tamaño descomprimido de cada parte (bomba de ZIP),
 * número de renglones y de columnas. Al escribir, lo que empieza con = + - @ (o tabulador) se antepone con un
 * apóstrofo para que ninguna hoja de cálculo lo tome como fórmula si alguien copia la celda a otro lado.
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib';

export const LIMITES_XLSX = Object.freeze({
  /** Tamaño máximo del archivo subido. */
  bytes: 2 * 1024 * 1024,
  /** Tamaño máximo descomprimido de una parte del ZIP. */
  bytesParte: 20 * 1024 * 1024,
  /** Renglones de datos (sin el encabezado). */
  renglones: 5000,
  columnas: 40,
});

export class ErrorDeXlsx extends Error {}

/* ── ZIP ──────────────────────────────────────────────────────────────────── */

interface EntradaZip {
  nombre: string;
  metodo: number;
  comprimido: number;
  descomprimido: number;
  desplazamiento: number;
}

function entradasDelZip(buf: Buffer): EntradaZip[] {
  // Fin del directorio central: firma 0x06054b50 en los últimos 64 KB + 22 bytes.
  const desde = Math.max(0, buf.length - 65557);
  let fin = -1;
  for (let i = buf.length - 22; i >= desde; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new ErrorDeXlsx('El archivo no es un Excel (.xlsx) válido.');
  const total = buf.readUInt16LE(fin + 10);
  let p = buf.readUInt32LE(fin + 16);
  if (total > 2000) throw new ErrorDeXlsx('El archivo trae demasiadas partes para ser una hoja de cálculo.');
  const entradas: EntradaZip[] = [];
  for (let i = 0; i < total; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) {
      throw new ErrorDeXlsx('El archivo no es un Excel (.xlsx) válido.');
    }
    const metodo = buf.readUInt16LE(p + 10);
    const comprimido = buf.readUInt32LE(p + 20);
    const descomprimido = buf.readUInt32LE(p + 24);
    const largoNombre = buf.readUInt16LE(p + 28);
    const largoExtra = buf.readUInt16LE(p + 30);
    const largoComentario = buf.readUInt16LE(p + 32);
    const desplazamiento = buf.readUInt32LE(p + 42);
    const nombre = buf.toString('utf8', p + 46, p + 46 + largoNombre);
    entradas.push({ nombre, metodo, comprimido, descomprimido, desplazamiento });
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return entradas;
}

function leerParte(buf: Buffer, e: EntradaZip): string {
  if (e.descomprimido > LIMITES_XLSX.bytesParte) {
    throw new ErrorDeXlsx('El archivo es demasiado grande por dentro.');
  }
  const p = e.desplazamiento;
  if (p + 30 > buf.length || buf.readUInt32LE(p) !== 0x04034b50) {
    throw new ErrorDeXlsx('El archivo no es un Excel (.xlsx) válido.');
  }
  const inicio = p + 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28);
  const datos = buf.subarray(inicio, inicio + e.comprimido);
  let salida: Buffer;
  if (e.metodo === 0) salida = datos;
  else if (e.metodo === 8) {
    try {
      salida = inflateRawSync(datos, { maxOutputLength: LIMITES_XLSX.bytesParte });
    } catch {
      throw new ErrorDeXlsx('El archivo está dañado o es demasiado grande por dentro.');
    }
  } else throw new ErrorDeXlsx('El archivo usa una compresión que no se reconoce.');
  return salida.toString('utf8');
}

/* ── XML ──────────────────────────────────────────────────────────────────── */

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodificar(t: string): string {
  return t.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTIDADES[e.toLowerCase()] ?? '';
  });
}

/** El texto de un `<si>` o `<is>`: junta todos sus `<t>` (los fragmentos con formato). */
function textoDe(xml: string): string {
  let r = '';
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) r += m[1];
  return decodificar(r);
}

function atributo(etiqueta: string, nombre: string): string | null {
  const m = new RegExp(`\\s${nombre}="([^"]*)"`).exec(etiqueta);
  return m ? decodificar(m[1]!) : null;
}

/** «C12» → 2 (columna en base 0). */
function columnaDe(ref: string): number {
  let n = 0;
  for (const c of ref.replace(/\d+$/, '')) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/**
 * Lee la primera hoja de un .xlsx como renglones de texto (el primero es el encabezado). Las celdas vacías salen
 * como `''`; los números, como su texto («2026», «12.5»).
 */
export function leerXlsx(buf: Buffer): string[][] {
  if (buf.length > LIMITES_XLSX.bytes) {
    throw new ErrorDeXlsx(`El archivo pasa de ${LIMITES_XLSX.bytes / 1024 / 1024} MB.`);
  }
  const entradas = entradasDelZip(buf);
  const parte = (nombre: string) => entradas.find((e) => e.nombre === nombre);

  // La primera hoja del libro, siguiendo sus relaciones (no siempre se llama sheet1.xml).
  let rutaHoja = 'xl/worksheets/sheet1.xml';
  const libro = parte('xl/workbook.xml');
  const rels = parte('xl/_rels/workbook.xml.rels');
  if (libro && rels) {
    const hoja = /<sheet\s[^>]*>/.exec(leerParte(buf, libro))?.[0];
    const rid = hoja ? (atributo(hoja, 'r:id') ?? atributo(hoja, 'id')) : null;
    if (rid) {
      for (const m of leerParte(buf, rels).matchAll(/<Relationship\s[^>]*>/g)) {
        if (atributo(m[0], 'Id') === rid) {
          const destino = atributo(m[0], 'Target') ?? '';
          rutaHoja = destino.startsWith('/') ? destino.slice(1) : `xl/${destino.replace(/^\.\//, '')}`;
        }
      }
    }
  }
  const hoja = parte(rutaHoja);
  if (!hoja) throw new ErrorDeXlsx('El archivo no trae ninguna hoja.');

  const compartidas: string[] = [];
  const ss = parte('xl/sharedStrings.xml');
  if (ss) for (const m of leerParte(buf, ss).matchAll(/<si>([\s\S]*?)<\/si>/g)) compartidas.push(textoDe(m[1]!));

  const xml = leerParte(buf, hoja);
  const filas: string[][] = [];
  for (const fila of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const numero = Number(atributo(fila[0].slice(0, fila[0].indexOf('>') + 1), 'r') ?? filas.length + 1);
    if (numero - 1 > LIMITES_XLSX.renglones) {
      throw new ErrorDeXlsx(`El archivo trae más de ${LIMITES_XLSX.renglones} renglones.`);
    }
    const celdas: string[] = [];
    for (const c of (fila[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const abre = `<c${c[1]}>`;
      const ref = atributo(abre, 'r');
      const col = ref ? columnaDe(ref) : celdas.length;
      if (col >= LIMITES_XLSX.columnas) continue;
      const tipo = atributo(abre, 't');
      const cuerpo = c[2] ?? '';
      const v = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
      let valor = '';
      if (tipo === 's') valor = compartidas[Number(v)] ?? '';
      else if (tipo === 'inlineStr') valor = textoDe(/<is>([\s\S]*?)<\/is>/.exec(cuerpo)?.[1] ?? '');
      else if (tipo === 'b') valor = v === '1' ? 'VERDADERO' : 'FALSO';
      else valor = v !== undefined ? decodificar(v) : '';
      while (celdas.length < col) celdas.push('');
      celdas[col] = valor.trim();
    }
    while (filas.length < numero - 1) filas.push([]);
    filas[numero - 1] = celdas;
  }
  // Sin renglones vacíos al final.
  while (filas.length && filas[filas.length - 1]!.every((c) => c === '')) filas.pop();
  return filas;
}

/* ── Escritura ────────────────────────────────────────────────────────────── */

const escapar = (t: string) =>
  t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Caracteres de control que el XML no admite.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

/** Nada que una hoja de cálculo pueda tomar por fórmula si la celda se copia o se exporta a CSV. */
export function sinFormula(t: string): string {
  return /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
}

const letraDeColumna = (i: number): string =>
  i < 26 ? String.fromCharCode(65 + i) : letraDeColumna(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26));

let tablaCrc: Int32Array | null = null;
function crc32(b: Buffer): number {
  if (!tablaCrc) {
    tablaCrc = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tablaCrc[n] = c;
    }
  }
  let c = -1;
  for (const byte of b) c = tablaCrc[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function zip(partes: Array<{ nombre: string; texto: string }>): Buffer {
  const locales: Buffer[] = [];
  const central: Buffer[] = [];
  let desplazamiento = 0;
  for (const p of partes) {
    const datos = Buffer.from(p.texto, 'utf8');
    const comprimido = deflateRawSync(datos);
    const nombre = Buffer.from(p.nombre, 'utf8');
    const crc = crc32(datos);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // nombres en UTF-8
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(nombre.length, 26);
    locales.push(local, nombre, comprimido);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(comprimido.length, 20);
    c.writeUInt32LE(datos.length, 24);
    c.writeUInt16LE(nombre.length, 28);
    c.writeUInt32LE(desplazamiento, 42);
    central.push(c, nombre);
    desplazamiento += 30 + nombre.length + comprimido.length;
  }
  const dir = Buffer.concat(central);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(partes.length, 8);
  fin.writeUInt16LE(partes.length, 10);
  fin.writeUInt32LE(dir.length, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, dir, fin]);
}

export interface HojaParaEscribir {
  nombre: string;
  /** El primer renglón es el encabezado (va en negritas). */
  filas: string[][];
  /** Ancho de cada columna, en caracteres. */
  anchos?: number[];
}

/** Escribe un libro .xlsx de una hoja, con el encabezado en negritas y fijo al bajar. */
export function escribirXlsx(hoja: HojaParaEscribir): Buffer {
  const cols = hoja.anchos?.length
    ? `<cols>${hoja.anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    : '';
  const filas = hoja.filas
    .map(
      (f, r) =>
        `<row r="${r + 1}">${f
          .map(
            (v, c) =>
              `<c r="${letraDeColumna(c)}${r + 1}" t="inlineStr"${r === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${escapar(sinFormula(v))}</t></is></c>`,
          )
          .join('')}</row>`,
    )
    .join('');
  const nombreHoja = escapar(hoja.nombre.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  return zip([
    {
      nombre: '[Content_Types].xml',
      texto:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    },
    {
      nombre: '_rels/.rels',
      texto:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    },
    {
      nombre: 'xl/workbook.xml',
      texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${nombreHoja}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      nombre: 'xl/_rels/workbook.xml.rels',
      texto:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    },
    {
      nombre: 'xl/styles.xml',
      texto:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>',
    },
    {
      nombre: 'xl/worksheets/sheet1.xml',
      texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${filas}</sheetData></worksheet>`,
    },
  ]);
}
