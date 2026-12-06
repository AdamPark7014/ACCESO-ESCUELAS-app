/**
 * Código QR sin dependencias, para el alta de la verificación en dos pasos: el navegador lo dibuja con la
 * dirección `otpauth://` que le da la API y el secreto no pasa por ningún servicio de imágenes de terceros.
 *
 * Alcance deliberado: modo de bytes, corrección de errores M y versiones 1 a 10 (hasta 213 bytes), que sobra
 * para una dirección `otpauth://` (unos 140). Si el texto no cabe, lanza: no dibuja un código a medias.
 *
 * Adaptación del algoritmo de «QR Code generator library» de Project Nayuki
 * (https://www.nayuki.io/page/qr-code-generator-library): estructura, tablas de la norma ISO/IEC 18004 y
 * Reed-Solomon sobre GF(256). Su licencia (MIT) pide conservar este aviso:
 *
 * Copyright (c) Project Nayuki. (MIT License)
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 * to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 * - The above copyright notice and this permission notice shall be included in all copies or substantial portions
 *   of the Software.
 * - The Software is provided "as is", without warranty of any kind, express or implied, including but not limited
 *   to the warranties of merchantability, fitness for a particular purpose and noninfringement. In no event shall
 *   the authors or copyright holders be liable for any claim, damages or other liability, whether in an action of
 *   contract, tort or otherwise, arising from, out of or in connection with the Software or the use or other
 *   dealings in the Software.
 */

const VERSION_MAXIMA = 10;
/** Palabras de corrección de errores por bloque y número de bloques, nivel M, versiones 1 a 10 (índice = versión). */
const ECC_POR_BLOQUE = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOQUES = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
/** Bits del nivel M dentro de la información de formato. */
const BITS_NIVEL_M = 0;

const bit = (n: number, i: number) => ((n >>> i) & 1) !== 0;

/** Módulos de datos más corrección (sin los patrones fijos) de una versión. */
function modulosCrudos(v: number): number {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const alin = Math.floor(v / 7) + 2;
    r -= (25 * alin - 10) * alin - 55;
    if (v >= 7) r -= 36;
  }
  return r;
}

function palabrasDeDatos(v: number): number {
  return Math.floor(modulosCrudos(v) / 8) - ECC_POR_BLOQUE[v] * BLOQUES[v];
}

// ── Reed-Solomon sobre GF(256), polinomio 0x11D ──────────────────────────────

function multiplicarGf(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function divisorRs(grado: number): number[] {
  const r: number[] = new Array(grado).fill(0);
  r[grado - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < grado; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = multiplicarGf(r[j], raiz);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    raiz = multiplicarGf(raiz, 0x02);
  }
  return r;
}

function residuoRs(datos: number[], divisor: number[]): number[] {
  const r = divisor.map(() => 0);
  for (const b of datos) {
    const f = b ^ (r.shift() as number);
    r.push(0);
    divisor.forEach((c, i) => (r[i] ^= multiplicarGf(c, f)));
  }
  return r;
}

// ── Construcción ─────────────────────────────────────────────────────────────

function posicionesDeAlineacion(v: number): number[] {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2;
  const tam = v * 4 + 17;
  const paso = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
  const r = [6];
  for (let pos = tam - 7; r.length < n; pos -= paso) r.splice(1, 0, pos);
  return r;
}

/** Datos en bytes, relleno, corrección de errores por bloque e intercalado. */
function palabrasFinales(bytes: number[], v: number): number[] {
  const capacidad = palabrasDeDatos(v);
  const bits: number[] = [];
  const poner = (valor: number, largo: number) => {
    for (let i = largo - 1; i >= 0; i--) bits.push((valor >>> i) & 1);
  };
  poner(0b0100, 4);
  poner(bytes.length, v <= 9 ? 8 : 16);
  for (const b of bytes) poner(b, 8);
  poner(0, Math.min(4, capacidad * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const datos: number[] = [];
  for (let i = 0; i < bits.length; i += 8) datos.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let relleno = 0xec; datos.length < capacidad; relleno ^= 0xec ^ 0x11) datos.push(relleno);

  const nBloques = BLOQUES[v];
  const eccLargo = ECC_POR_BLOQUE[v];
  const crudas = Math.floor(modulosCrudos(v) / 8);
  const cortos = nBloques - (crudas % nBloques);
  const largoCorto = Math.floor(crudas / nBloques);
  const divisor = divisorRs(eccLargo);
  const bloques: number[][] = [];
  for (let i = 0, k = 0; i < nBloques; i++) {
    const dat = datos.slice(k, k + largoCorto - eccLargo + (i < cortos ? 0 : 1));
    k += dat.length;
    const ecc = residuoRs(dat, divisor);
    if (i < cortos) dat.push(0);
    bloques.push(dat.concat(ecc));
  }
  const salida: number[] = [];
  for (let i = 0; i < bloques[0].length; i++) {
    bloques.forEach((b, j) => {
      if (i !== largoCorto - eccLargo || j >= cortos) salida.push(b[i]);
    });
  }
  return salida;
}

function penalizacion(m: boolean[][]): number {
  const tam = m.length;
  let total = 0;
  const historial = (corrida: number, h: number[]) => {
    if (h[0] === 0) corrida += tam;
    h.pop();
    h.unshift(corrida);
  };
  const patrones = (h: number[]) => {
    const n = h[1];
    const nucleo = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
    return (nucleo && h[0] >= n * 4 && h[6] >= n ? 1 : 0) + (nucleo && h[6] >= n * 4 && h[0] >= n ? 1 : 0);
  };
  for (const vertical of [false, true]) {
    for (let a = 0; a < tam; a++) {
      let color = false;
      let corrida = 0;
      const h = [0, 0, 0, 0, 0, 0, 0];
      for (let b = 0; b < tam; b++) {
        const actual = vertical ? m[b][a] : m[a][b];
        if (actual === color) {
          corrida++;
          if (corrida === 5) total += 3;
          else if (corrida > 5) total++;
        } else {
          historial(corrida, h);
          if (!color) total += patrones(h) * 40;
          color = actual;
          corrida = 1;
        }
      }
      if (color) {
        historial(corrida, h);
        corrida = 0;
      }
      corrida += tam;
      historial(corrida, h);
      total += patrones(h) * 40;
    }
  }
  for (let y = 0; y < tam - 1; y++) {
    for (let x = 0; x < tam - 1; x++) {
      const c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) total += 3;
    }
  }
  let oscuros = 0;
  for (const fila of m) for (const c of fila) if (c) oscuros++;
  const todos = tam * tam;
  total += (Math.ceil(Math.abs(oscuros * 20 - todos * 10) / todos) - 1) * 10;
  return total;
}

const MASCARAS: Array<(x: number, y: number) => boolean> = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/**
 * El código QR de un texto: una matriz cuadrada de módulos (`true` = oscuro) SIN el margen blanco (quien lo dibuja
 * deja al menos 4 módulos alrededor). Lanza si el texto no cabe en la versión 10 con corrección M.
 */
export function matrizQr(texto: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(texto));
  let v = 1;
  const cabe = (ver: number) => {
    const encabezado = 4 + (ver <= 9 ? 8 : 16);
    return encabezado + bytes.length * 8 <= palabrasDeDatos(ver) * 8;
  };
  while (v <= VERSION_MAXIMA && !cabe(v)) v++;
  if (v > VERSION_MAXIMA) throw new Error('El texto es demasiado largo para este código QR.');

  const tam = v * 4 + 17;
  const modulos: boolean[][] = Array.from({ length: tam }, () => new Array<boolean>(tam).fill(false));
  const fijo: boolean[][] = Array.from({ length: tam }, () => new Array<boolean>(tam).fill(false));
  const poner = (x: number, y: number, oscuro: boolean) => {
    modulos[y][x] = oscuro;
    fijo[y][x] = true;
  };

  // Patrones fijos: sincronía, buscadores (con su separador), alineación y, desde la versión 7, la versión.
  for (let i = 0; i < tam; i++) {
    poner(6, i, i % 2 === 0);
    poner(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [
    [3, 3],
    [tam - 4, 3],
    [3, tam - 4],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < tam && y >= 0 && y < tam) poner(x, y, d !== 2 && d !== 4);
      }
    }
  }
  const alin = posicionesDeAlineacion(v);
  alin.forEach((ax, i) => {
    alin.forEach((ay, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === alin.length - 1) || (i === alin.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) poner(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    });
  });
  const formato = (mascara: number) => {
    const datos = (BITS_NIVEL_M << 3) | mascara;
    let resto = datos;
    for (let i = 0; i < 10; i++) resto = (resto << 1) ^ ((resto >>> 9) * 0x537);
    const bits = ((datos << 10) | resto) ^ 0x5412;
    for (let i = 0; i <= 5; i++) poner(8, i, bit(bits, i));
    poner(8, 7, bit(bits, 6));
    poner(8, 8, bit(bits, 7));
    poner(7, 8, bit(bits, 8));
    for (let i = 9; i < 15; i++) poner(14 - i, 8, bit(bits, i));
    for (let i = 0; i < 8; i++) poner(tam - 1 - i, 8, bit(bits, i));
    for (let i = 8; i < 15; i++) poner(8, tam - 15 + i, bit(bits, i));
    poner(8, tam - 8, true);
  };
  formato(0);
  if (v >= 7) {
    let resto = v;
    for (let i = 0; i < 12; i++) resto = (resto << 1) ^ ((resto >>> 11) * 0x1f25);
    const bits = (v << 12) | resto;
    for (let i = 0; i < 18; i++) {
      const a = tam - 11 + (i % 3);
      const b = Math.floor(i / 3);
      poner(a, b, bit(bits, i));
      poner(b, a, bit(bits, i));
    }
  }

  // Palabras de datos y corrección, en zigzag de dos columnas desde abajo a la derecha.
  const palabras = palabrasFinales(bytes, v);
  let k = 0;
  for (let derecha = tam - 1; derecha >= 1; derecha -= 2) {
    if (derecha === 6) derecha = 5;
    for (let vert = 0; vert < tam; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = derecha - j;
        const y = ((derecha + 1) & 2) === 0 ? tam - 1 - vert : vert;
        if (!fijo[y][x] && k < palabras.length * 8) {
          modulos[y][x] = bit(palabras[k >>> 3], 7 - (k & 7));
          k++;
        }
      }
    }
  }

  // La máscara con la menor penalización.
  const aplicar = (mascara: number) => {
    for (let y = 0; y < tam; y++) for (let x = 0; x < tam; x++) if (!fijo[y][x] && MASCARAS[mascara](x, y)) modulos[y][x] = !modulos[y][x];
  };
  let mejor = 0;
  let minimo = Infinity;
  for (let m = 0; m < 8; m++) {
    aplicar(m);
    formato(m);
    const p = penalizacion(modulos);
    if (p < minimo) {
      mejor = m;
      minimo = p;
    }
    aplicar(m);
  }
  aplicar(mejor);
  formato(mejor);
  return modulos;
}
