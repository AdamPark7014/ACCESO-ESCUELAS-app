/**
 * * Alto de los controles: 32 px con ratón (canon ERP de escritorio) y 44 px con
 * el dedo (Apple HIG). El capataz tacha 44 px fijos en escritorio y 36 px en
 * un teléfono: el tamaño lo decide el puntero, no el ancho de la ventana.
 */
export const TACTIL = { minHeight: 32, '@media (pointer: coarse)': { minHeight: 44 } } as const;
