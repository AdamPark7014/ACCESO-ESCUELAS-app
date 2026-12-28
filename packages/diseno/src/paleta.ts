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
  '--marca-neutro-25': '#fbfaf8',
  '--marca-neutro-50': '#f5f4f0',
  '--marca-neutro-100': '#eeede7',
  '--marca-neutro-200': '#e3e1da',
  '--marca-neutro-300': '#cfccc3',
  '--marca-neutro-400': '#a1a6a8',
  '--marca-neutro-500': '#6f7c86',
  '--marca-neutro-600': '#5e6b77',
  '--marca-neutro-700': '#44505b',
  '--marca-neutro-800': '#2f3a44',
  '--marca-neutro-900': '#1e2832',
  '--marca-neutro-950': '#121a22',
  '--marca-primario': '#0f4e96',
  '--marca-primario-sobre-claro': '#0f4e96',
  '--marca-primario-contraste': '#ffffff',
  '--marca-primario-oscuro': '#0b3f7c',
  '--marca-primario-claro': '#4c9bf2',
  '--marca-secundario': '#0f766e',
  '--marca-secundario-sobre-claro': '#0f766e',
  '--marca-secundario-contraste': '#ffffff',
  '--marca-exito': '#1d7a4f',
  '--marca-aviso': '#9a5b00',
  '--marca-peligro': '#b42318',
  '--marca-info': '#0f4e96',
  '--marca-pizarra-950': '#0b131b',
  '--marca-pizarra-900': '#101b25',
  '--marca-pizarra-800': '#182633',
  '--marca-pizarra-700': '#243646',
  '--marca-pizarra-400': '#7b8d9c',
  '--marca-pizarra-300': '#a9b6c1',
  '--marca-pizarra-200': '#c3ced8',
  '--marca-tiza': '#f2b632',
} as const;

/**
 * El semáforo de acceso — espejo de `dominio.css`.
 *
 * Verde permitido, rojo denegado, ámbar retardo, gris el lector que lleva
 * horas mudo. No cambia con la marca del colegio; el porqué está en el CSS.
 */
export const COLORES_ACCESO = {
  permitido: '#147a3a',
  denegado: '#b91c1c',
  retardo: '#925a06',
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
