/**
 * Espejo en TypeScript de la capa de marca y del semáforo de dominio.
 *
 * ── Por qué existe si el CSS ya manda ──
 *
 * MUI construye su paleta en JavaScript y necesita hexes de verdad: cada vez
 * que un componente calcula un hover hace `alpha(palette.primary.main, 0.08)`,
 * y `alpha('var(--ae-primario)')` revienta. No hay forma de darle a MUI la
 * variable CSS y que siga funcionando.
 *
 * Así que sí, esto es una segunda escritura de los mismos colores. Lo que
 * evita que se convierta en una segunda FUENTE DE VERDAD es la prueba «el
 * espejo TypeScript coincide con el CSS», que resuelve token por token los dos
 * lados y falla si difieren en un dígito. Cambiar un color sigue siendo cambiar
 * el CSS; si te olvidas de este archivo, la prueba te lo dice por su nombre.
 */

/** Marca base del producto — espejo de `marca/base.css`. */
export const MARCA_BASE = {
  '--marca-neutro-0': '#ffffff',
  '--marca-neutro-25': '#fbfcfd',
  '--marca-neutro-50': '#f5f7f9',
  '--marca-neutro-100': '#eaeef2',
  '--marca-neutro-200': '#d9e0e7',
  '--marca-neutro-300': '#bcc7d2',
  '--marca-neutro-400': '#94a3b3',
  '--marca-neutro-500': '#6f8092',
  '--marca-neutro-600': '#556777',
  '--marca-neutro-700': '#40505e',
  '--marca-neutro-800': '#2d3a45',
  '--marca-neutro-900': '#1d262e',
  '--marca-neutro-950': '#121920',
  '--marca-primario': '#1764c0',
  '--marca-primario-sobre-claro': '#1764c0',
  '--marca-primario-contraste': '#ffffff',
  '--marca-primario-oscuro': '#0e4f96',
  '--marca-primario-claro': '#3b8deb',
  '--marca-secundario': '#0f766e',
  '--marca-secundario-sobre-claro': '#0f766e',
  '--marca-secundario-contraste': '#ffffff',
  '--marca-exito': '#15803d',
  '--marca-aviso': '#a16207',
  '--marca-peligro': '#b91c1c',
  '--marca-info': '#1d4ed8',
} as const;

/**
 * El semáforo de acceso — espejo de `dominio.css`.
 *
 * Verde permitido, rojo denegado, ámbar retardo, gris el lector que lleva
 * horas mudo. No cambia con la marca del colegio; el porqué está en el CSS.
 */
export const COLORES_ACCESO = {
  permitido: '#15803d',
  denegado: '#b91c1c',
  retardo: '#a16207',
  silencioso: '#525b64',
} as const;

/** Nombre del token CSS de cada tono del semáforo, para la prueba de espejo. */
export const TOKENS_ACCESO = {
  permitido: '--dominio-acceso-permitido',
  denegado: '--dominio-acceso-denegado',
  retardo: '--dominio-acceso-retardo',
  silencioso: '--dominio-acceso-silencioso',
} as const;

export type TonoAcceso = keyof typeof COLORES_ACCESO;
