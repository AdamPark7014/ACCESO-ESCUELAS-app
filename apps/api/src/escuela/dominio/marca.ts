/**
 * Marca del colegio (white-label). Dominio puro: valida y normaliza, no toca
 * Prisma ni Nest.
 *
 * Qué se guarda y qué no: solo tres columnas de texto en `Tenant`. No hay
 * almacenamiento de archivos — o la escuela hospeda su logo en su propio
 * dominio, o lo pega como data URI y vive en la base. Esa decisión evita
 * montar subida de binarios (y su superficie de ataque) para un logo que
 * cambia una vez cada dos años.
 *
 * El logo se valida con lista blanca de esquemas, no con lista negra: es la
 * única forma de que no se cuele un `javascript:` disfrazado. Y aunque se
 * permite SVG, la interfaz debe pintarlo SIEMPRE con <img> o
 * background-image, nunca inyectando el SVG en el DOM: dentro de un <img> los
 * scripts de un SVG no se ejecutan; incrustado en la página, sí.
 */

export interface MarcaColegio {
  marcaColorPrimario: string | null;
  marcaLogoUrl: string | null;
  marcaNombreCorto: string | null;
}

export type CampoMarca = keyof MarcaColegio;

export type CodigoErrorMarca =
  | 'COLOR_INVALIDO'
  | 'LOGO_ESQUEMA_NO_PERMITIDO'
  | 'LOGO_TIPO_NO_PERMITIDO'
  | 'LOGO_DEMASIADO_GRANDE'
  | 'NOMBRE_CORTO_LARGO';

export type ResultadoMarca =
  | { ok: true; valor: Partial<MarcaColegio> }
  | { ok: false; codigo: CodigoErrorMarca; mensaje: string };

/** «Colegio Bilingüe Xicoténcatl» no cabe en una barra; «Xicoténcatl», sí. */
export const MAX_NOMBRE_CORTO = 40;

/**
 * 256 KB de data URI. No es un límite estético: esta cadena viaja en cada
 * lectura de marca y en cada pintado del panel. Un PNG de logo decente pesa
 * 20 KB; si alguien pega una foto de 4 MB, el panel se arrastra.
 */
export const MAX_BYTES_LOGO = 256 * 1024;

export const TIPOS_IMAGEN_PERMITIDOS = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
];

const COLOR_HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Expande «#abc» a «#aabbcc» y baja a minúsculas para comparar sin sorpresas. */
export function normalizarColor(valor: string): string | null {
  const limpio = valor.trim();
  if (!COLOR_HEX.test(limpio)) return null;
  const hex = limpio.slice(1).toLowerCase();
  if (hex.length === 3) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
  }
  return `#${hex}`;
}

function validarLogo(valor: string): ResultadoMarca {
  const limpio = valor.trim();

  if (limpio.toLowerCase().startsWith('data:')) {
    if (Buffer.byteLength(limpio, 'utf8') > MAX_BYTES_LOGO) {
      return {
        ok: false,
        codigo: 'LOGO_DEMASIADO_GRANDE',
        mensaje:
          `El logo embebido supera ${Math.round(MAX_BYTES_LOGO / 1024)} KB. ` +
          'Súbelo a tu propio dominio y pega la URL.',
      };
    }
    const cabecera = /^data:([a-z0-9.+/-]+)\s*[;,]/i.exec(limpio);
    const tipo = (cabecera?.[1] ?? '').toLowerCase();
    if (!TIPOS_IMAGEN_PERMITIDOS.includes(tipo)) {
      return {
        ok: false,
        codigo: 'LOGO_TIPO_NO_PERMITIDO',
        mensaje: `Tipo de imagen no permitido. Usa: ${TIPOS_IMAGEN_PERMITIDOS.join(', ')}.`,
      };
    }
    return { ok: true, valor: { marcaLogoUrl: limpio } };
  }

  // Solo https: un logo por http mancharía de «contenido mixto» un panel que
  // sirve datos de menores.
  if (/^https:\/\/\S+$/i.test(limpio)) {
    return { ok: true, valor: { marcaLogoUrl: limpio } };
  }

  return {
    ok: false,
    codigo: 'LOGO_ESQUEMA_NO_PERMITIDO',
    mensaje: 'El logo debe ser una URL https:// o un data URI de imagen.',
  };
}

/**
 * Valida los campos que vienen en la petición. Un campo ausente no se toca;
 * un campo en cadena vacía o null LIMPIA la marca — así se quita un logo sin
 * inventar un endpoint de borrado.
 */
export function normalizarMarca(entrada: {
  marcaColorPrimario?: string | null;
  marcaLogoUrl?: string | null;
  marcaNombreCorto?: string | null;
}): ResultadoMarca {
  const valor: Partial<MarcaColegio> = {};

  if ('marcaColorPrimario' in entrada) {
    const crudo = entrada.marcaColorPrimario ?? null;
    if (crudo === null || crudo.trim() === '') {
      valor.marcaColorPrimario = null;
    } else {
      const color = normalizarColor(crudo);
      if (!color) {
        return {
          ok: false,
          codigo: 'COLOR_INVALIDO',
          mensaje: 'El color debe ser hexadecimal: #1B4D3E o #1b4.',
        };
      }
      valor.marcaColorPrimario = color;
    }
  }

  if ('marcaLogoUrl' in entrada) {
    const crudo = entrada.marcaLogoUrl ?? null;
    if (crudo === null || crudo.trim() === '') {
      valor.marcaLogoUrl = null;
    } else {
      const r = validarLogo(crudo);
      if (!r.ok) return r;
      valor.marcaLogoUrl = r.valor.marcaLogoUrl ?? null;
    }
  }

  if ('marcaNombreCorto' in entrada) {
    const crudo = (entrada.marcaNombreCorto ?? '').trim();
    if (crudo === '') {
      valor.marcaNombreCorto = null;
    } else if (crudo.length > MAX_NOMBRE_CORTO) {
      return {
        ok: false,
        codigo: 'NOMBRE_CORTO_LARGO',
        mensaje: `El nombre corto no puede pasar de ${MAX_NOMBRE_CORTO} caracteres.`,
      };
    } else {
      valor.marcaNombreCorto = crudo;
    }
  }

  return { ok: true, valor };
}
