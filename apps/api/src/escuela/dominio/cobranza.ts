export type PoliticaCobro = 'ESCUELA' | 'FAMILIA' | 'HIBRIDO';
export type QuienPaga = 'ESCUELA' | 'FAMILIA';

/** $300.00 MXN / alumno / año — precio de lista confirmado por el dueño. */
export const MONTO_ANUAL_CENTAVOS = 30_000;
export const MONEDA = 'MXN';

export function resolverQuienPaga(
  politica: PoliticaCobro,
  override?: QuienPaga | null,
): QuienPaga {
  if (politica === 'ESCUELA') return 'ESCUELA';
  if (politica === 'FAMILIA') return 'FAMILIA';
  return override ?? 'FAMILIA';
}

export function montoDeLista(centavos = MONTO_ANUAL_CENTAVOS): {
  centavos: number;
  pesos: number;
  moneda: typeof MONEDA;
} {
  return { centavos, pesos: centavos / 100, moneda: MONEDA };
}
