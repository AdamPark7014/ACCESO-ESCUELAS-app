/**
 * Contraste WCAG 2.1 y corrección automática de la marca del colegio.
 *
 * Portado del sistema de Pádel del Arte, donde nació por un bug concreto: un
 * `globals.css` heredado pintaba el body con un degradado claro y ganaba por
 * especificidad, dejando texto casi blanco sobre fondo casi blanco. Ninguna
 * prueba lo vio.
 *
 * Aquí hace falta por una razón adicional y peor: la marca no la elegimos
 * nosotros. Un colegio sube su amarillo, su naranja o su cian, y si el panel
 * lo obedece literalmente, el botón de cobrar deja de leerse. Una regla de
 * color que solo la protege el ojo de quien mira la captura no es una regla.
 */

export type Rgb = { r: number; g: number; b: number };
export type Hsl = { h: number; s: number; l: number };

export class ContrasteError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ContrasteError';
  }
}

/** Acepta la forma corta de tres dígitos y la larga de seis. Cualquier otra
 *  cosa es un error, no un silencio. */
export function hexARgb(hex: string): Rgb {
  const limpio = hex.trim().replace(/^#/, '');
  const expandido =
    limpio.length === 3
      ? limpio
          .split('')
          .map((c) => c + c)
          .join('')
      : limpio;

  if (!/^[0-9a-fA-F]{6}$/.test(expandido)) {
    throw new ContrasteError('HEX_INVALIDO', `No es un color hexadecimal: ${hex}`);
  }

  return {
    r: parseInt(expandido.slice(0, 2), 16),
    g: parseInt(expandido.slice(2, 4), 16),
    b: parseInt(expandido.slice(4, 6), 16),
  };
}

export function rgbAHex({ r, g, b }: Rgb): string {
  const canal = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${canal(r)}${canal(g)}${canal(b)}`;
}

/** Luminancia relativa según la fórmula de WCAG 2.1. */
export function luminancia({ r, g, b }: Rgb): number {
  const canal = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

/** Ratio de contraste entre dos colores. Va de 1 (idénticos) a 21 (negro/blanco). */
export function ratioContraste(colorA: string, colorB: string): number {
  const a = luminancia(hexARgb(colorA));
  const b = luminancia(hexARgb(colorB));
  const claro = Math.max(a, b);
  const oscuro = Math.min(a, b);
  return (claro + 0.05) / (oscuro + 0.05);
}

export type NivelWcag = 'AA' | 'AA-grande' | 'AAA';

const MINIMO: Record<NivelWcag, number> = {
  AA: 4.5,
  /** Texto grande: 18.66 px en negrita o 24 px normal. */
  'AA-grande': 3,
  AAA: 7,
};

export function cumple(colorTexto: string, colorFondo: string, nivel: NivelWcag = 'AA'): boolean {
  // Se redondea a dos decimales antes de comparar: un 4.4999 que la norma da
  // por bueno no debería fallar por el error de coma flotante.
  return Number(ratioContraste(colorTexto, colorFondo).toFixed(2)) >= MINIMO[nivel];
}

export function minimoPara(nivel: NivelWcag): number {
  return MINIMO[nivel];
}

/* ── Conversión a HSL ─────────────────────────────────────────────────────
   Se corrige la LUMINOSIDAD y se conservan tono y saturación, que es lo que
   el colegio reconoce como "su" color. Bajarle la saturación al amarillo lo
   convierte en beige y la respuesta que llega es «ese no es nuestro amarillo».
   Oscurecerlo lo convierte en mostaza, que sí lo aceptan. */

export function rgbAHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;

  if (d === 0) return { h: 0, s: 0, l };

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;

  return { h, s, l };
}

export function hslARgb({ h, s, l }: Hsl): Rgb {
  if (s === 0) return { r: l * 255, g: l * 255, b: l * 255 };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const canal = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };

  return { r: canal(h + 1 / 3) * 255, g: canal(h) * 255, b: canal(h - 1 / 3) * 255 };
}

/* ── Corrección ──────────────────────────────────────────────────────────── */

const BLANCO = '#ffffff';
const NEGRO_TEXTO = '#121920';

/**
 * El fondo contra el que se corrige la marca: `--ae-fondo`, no `#ffffff`.
 *
 * Esto costó una prueba roja y merece la explicación. El instinto es corregir
 * contra blanco, porque el texto vive en tarjetas blancas. Pero el fondo de
 * página es un papel cálido —#f5f4f0— y contra un fondo MÁS OSCURO el texto
 * oscuro contrasta MENOS, no más. Un mostaza ajustado a 4.50:1 sobre blanco
 * cae a 4.31:1 en cuanto lo pones sobre la página, que es justo donde van los
 * títulos de sección.
 *
 * Así que se corrige contra la superficie clara más oscura del sistema: lo que
 * se lee ahí se lee en todas las demás. La prueba «el fondo de referencia es
 * el de verdad» comprueba que esta constante siga siendo `--ae-fondo`.
 */
export const FONDO_PAGINA_REFERENCIA = '#f5f4f0';

/**
 * Devuelve el color de texto que de verdad se lee sobre `fondo`.
 *
 * No es «si el fondo es claro, negro». Un ámbar medio da 4.9:1 con negro y
 * 4.2:1 con blanco: la diferencia importa y no se adivina a ojo. Se calculan
 * los dos y gana el que más contraste dé.
 *
 * Se usa en el avatar de iniciales (el color sale del nombre, así que puede
 * caer en cualquier sitio de la rueda) y en cualquier chip relleno con color
 * de marca.
 */
export function colorLegibleSobre(fondo: string, opciones?: { claro?: string; oscuro?: string }): string {
  const claro = opciones?.claro ?? BLANCO;
  const oscuro = opciones?.oscuro ?? NEGRO_TEXTO;
  return ratioContraste(claro, fondo) >= ratioContraste(oscuro, fondo) ? claro : oscuro;
}

export interface OpcionesAjuste {
  /** Contra qué se mide. Por omisión, la superficie blanca de una tarjeta. */
  fondo?: string;
  nivel?: NivelWcag;
}

/**
 * Oscurece o aclara un color de marca hasta que se lea sobre `fondo`.
 *
 * Si ya cumple, lo devuelve intacto — corregir lo que no hace falta es la
 * forma más rápida de que el colegio deje de reconocer su color.
 *
 * Camina la luminosidad en HSL en pasos de 1 % hacia donde haya contraste
 * (hacia abajo sobre fondo claro, hacia arriba sobre fondo oscuro) y se para
 * en cuanto alcanza el mínimo: el resultado es el color más parecido al
 * original que ya es legible, no el negro más seguro.
 *
 * Si ni el extremo llega —pasa con fondos grises medios, donde ni negro ni
 * blanco dan 4.5:1— falla con nombre en vez de devolver algo que se ve mal.
 */
export function ajustarSiIlegible(colorMarca: string, opciones: OpcionesAjuste = {}): string {
  const fondo = opciones.fondo ?? BLANCO;
  const nivel = opciones.nivel ?? 'AA';

  if (cumple(colorMarca, fondo, nivel)) return colorMarca;

  const hsl = rgbAHsl(hexARgb(colorMarca));
  // Sobre fondo claro solo puede ganarse contraste bajando; sobre oscuro,
  // subiendo. El pivote no es 0.5 sino 0.18, que es donde se cruzan los dos
  // umbrales de AA: por debajo, el blanco puro llega a 4.5:1; por encima, el
  // negro puro. Que los dos rangos se solapen es lo que garantiza que en AA
  // esta función siempre encuentra salida.
  const haciaAbajo = luminancia(hexARgb(fondo)) > 0.18;
  const paso = haciaAbajo ? -0.01 : 0.01;

  for (let i = 1; i <= 100; i++) {
    const l = Math.max(0, Math.min(1, hsl.l + paso * i));
    const candidato = rgbAHex(hslARgb({ ...hsl, l }));
    if (cumple(candidato, fondo, nivel)) return candidato;
    if (l === 0 || l === 1) break;
  }

  throw new ContrasteError(
    'SIN_AJUSTE_POSIBLE',
    `Ningún ajuste de luminosidad de ${colorMarca} alcanza ${MINIMO[nivel]}:1 sobre ${fondo}. ` +
      'Suele significar que el fondo es un gris medio: no hay color que se lea encima.',
  );
}

/**
 * Los seis colores que el tema necesita a partir del único hex que sube el
 * colegio.
 *
 * Es la función que convierte «nuestro color es el #ffe100» en una interfaz
 * usable. `relleno` conserva el color tal cual —el amarillo del escudo sigue
 * siendo el amarillo del escudo en el fondo del botón—; `tinta` es la versión
 * oscurecida para escribir, y `contraste` es lo que va encima del relleno.
 */
export interface PaletaMarca {
  /** Fondo de botón, barra, chip relleno. El color del colegio, sin tocar. */
  relleno: string;
  /** Texto, iconos y bordes sobre superficie clara. Ajustado a 4.5:1. */
  tinta: string;
  /** Lo que se escribe ENCIMA de `relleno`. Blanco o casi negro, el que gane. */
  contraste: string;
  /** Hover y estado presionado. */
  oscuro: string;
  /** Bordes suaves, fondos de selección. */
  claro: string;
  /** true si hubo que corregir. La guía de estilo lo muestra. */
  ajustado: boolean;
}

export function paletaDeMarca(hex: string, opciones: OpcionesAjuste = {}): PaletaMarca {
  const fondo = opciones.fondo ?? FONDO_PAGINA_REFERENCIA;
  const relleno = rgbAHex(hexARgb(hex)); // normaliza #abc → #aabbcc
  const tinta = ajustarSiIlegible(relleno, { fondo, nivel: opciones.nivel ?? 'AA' });
  const hsl = rgbAHsl(hexARgb(tinta));

  return {
    relleno,
    tinta,
    contraste: colorLegibleSobre(relleno),
    oscuro: rgbAHex(hslARgb({ ...hsl, l: Math.max(0, hsl.l - 0.08) })),
    claro: rgbAHex(hslARgb({ ...rgbAHsl(hexARgb(relleno)), l: Math.min(1, rgbAHsl(hexARgb(relleno)).l + 0.22) })),
    ajustado: tinta.toLowerCase() !== relleno.toLowerCase(),
  };
}

/* ── La especificación de legibilidad ─────────────────────────────────────
   No es una lista de ejemplos: es lo que el sistema PROMETE. La prueba la
   recorre entera para cada marca. Añadir un token de color al sistema
   significa añadir aquí su par; si no, nadie comprueba que se lea. */

export type ParContraste = {
  texto: string;
  fondo: string;
  nivel: NivelWcag;
  /** Qué se rompe si este par falla. Sale en el mensaje de error. */
  donde: string;
};

export const PARES_CONTRASTE: readonly ParContraste[] = [
  { texto: '--ae-texto', fondo: '--ae-fondo', nivel: 'AA', donde: 'texto corrido sobre el fondo de página' },
  { texto: '--ae-texto', fondo: '--ae-superficie', nivel: 'AA', donde: 'texto dentro de una tarjeta' },
  { texto: '--ae-texto-suave', fondo: '--ae-fondo', nivel: 'AA', donde: 'texto secundario' },
  { texto: '--ae-texto-suave', fondo: '--ae-superficie', nivel: 'AA', donde: 'texto secundario en tarjeta' },
  { texto: '--ae-texto-tenue', fondo: '--ae-superficie', nivel: 'AA', donde: 'etiquetas del menú, de columna y pies de tabla' },

  // Marca como TINTA sobre fondo claro. El par que caza el amarillo.
  { texto: '--ae-primario-texto', fondo: '--ae-superficie', nivel: 'AA', donde: 'enlace o cifra de marca en una tarjeta' },
  { texto: '--ae-primario-texto', fondo: '--ae-fondo', nivel: 'AA', donde: 'marca sobre la página' },
  { texto: '--ae-enlace', fondo: '--ae-superficie', nivel: 'AA', donde: 'enlaces' },
  { texto: '--ae-secundario-texto', fondo: '--ae-superficie', nivel: 'AA', donde: 'texto secundario de marca' },
  // Y el inverso: lo que se escribe ENCIMA del relleno de marca.
  { texto: '--ae-primario-contraste', fondo: '--ae-primario', nivel: 'AA', donde: 'texto del botón principal' },
  { texto: '--ae-secundario-contraste', fondo: '--ae-secundario', nivel: 'AA', donde: 'texto del chip secundario' },
  // El anillo de foco tiene que verse contra la página, o el teclado se pierde.
  { texto: '--ae-foco', fondo: '--ae-fondo', nivel: 'AA-grande', donde: 'anillo de foco sobre la página' },

  { texto: '--ae-exito', fondo: '--ae-superficie', nivel: 'AA', donde: 'estado correcto' },
  { texto: '--ae-aviso', fondo: '--ae-superficie', nivel: 'AA', donde: 'estado de aviso' },
  { texto: '--ae-peligro', fondo: '--ae-superficie', nivel: 'AA', donde: 'estado de error' },
  { texto: '--ae-info', fondo: '--ae-superficie', nivel: 'AA', donde: 'estado informativo' },

  // Dominio: si el semáforo de la caseta no se lee, el operador deja de mirarlo.
  { texto: '--ae-acceso-permitido', fondo: '--ae-superficie', nivel: 'AA', donde: 'acceso permitido' },
  { texto: '--ae-acceso-denegado', fondo: '--ae-superficie', nivel: 'AA', donde: 'acceso denegado' },
  { texto: '--ae-acceso-retardo', fondo: '--ae-superficie', nivel: 'AA', donde: 'retardo' },
  { texto: '--ae-acceso-silencioso', fondo: '--ae-superficie', nivel: 'AA', donde: 'lector silencioso' },
  { texto: '--ae-acceso-permitido', fondo: '--ae-fondo', nivel: 'AA', donde: 'acceso permitido sobre la página' },
  { texto: '--ae-acceso-denegado', fondo: '--ae-fondo', nivel: 'AA', donde: 'acceso denegado sobre la página' },

  // El menú lateral es la pizarra: lo que se escribe encima tiene que leerse igual que en una tarjeta.
  { texto: '--ae-menu-texto', fondo: '--ae-menu-fondo', nivel: 'AA', donde: 'destino del menú lateral' },
  { texto: '--ae-menu-texto-fuerte', fondo: '--ae-menu-fondo', nivel: 'AA', donde: 'destino activo y nombre del colegio en el menú' },
  { texto: '--ae-menu-texto-tenue', fondo: '--ae-menu-fondo', nivel: 'AA', donde: 'rótulos de sección y rol del usuario en el menú' },
  { texto: '--ae-tiza', fondo: '--ae-menu-fondo', nivel: 'AA-grande', donde: 'marca del destino activo (barra de tiza)' },
  { texto: '--ae-tiza-texto', fondo: '--ae-tiza', nivel: 'AA', donde: 'cifra de pendientes sobre la tiza' },
];
