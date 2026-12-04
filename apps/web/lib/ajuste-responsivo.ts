/**
 * Las dos cuentas con las que la web se ajusta a su caja sin desplazarse de lado ni dejar huérfana a una
 * tarjeta (capataz, 04-12-2026). Son funciones puras, sin DOM, para poder probarlas: el componente solo
 * mide el ancho y aplica el resultado.
 */

/**
 * Cuántas tarjetas de indicador van por renglón.
 *
 * Primero se ve cuántas caben (`ancho` entre el mínimo de una tarjeta más el hueco) y, con eso, cuántos
 * renglones hacen falta; el reparto es parejo entre ellos. Así 5 tarjetas en un portátil son 3 y 2 —no 4 y
 * una sola colgada—, 7 son 4 y 3 y 6 son 3 y 3. Bajo `corte` px (el teléfono) es una columna.
 */
export function kpisPorFila(
  n: number,
  ancho: number,
  opciones: { minimo?: number; hueco?: number; corte?: number } = {},
): number {
  const { minimo = 224, hueco = 16, corte = 600 } = opciones;
  if (n <= 1) return 1;
  const caben = ancho < corte ? 1 : Math.max(1, Math.min(n, Math.floor((ancho + hueco) / (minimo + hueco))));
  const renglones = Math.ceil(n / caben);
  return Math.ceil(n / renglones);
}

/** Lo mínimo que la tabla necesita saber de una columna. */
export interface ColumnaMedible {
  field: string;
  minWidth?: number;
  width?: number;
}

/** El ancho que reclama una columna: su mínimo si es flexible, su ancho si es fija, 100 si no dice nada. */
export const anchoMinimoDe = (c: ColumnaMedible): number => c.minWidth ?? c.width ?? 100;

/**
 * Qué columnas se esconden para que la tabla quepa.
 *
 * Mientras la suma de los anchos mínimos pase del ancho de la caja (menos `reserva`: la barra de scroll
 * vertical y el borde de la rejilla), se esconde la siguiente de `secundarias`, en ese orden. Una columna
 * que no esté en la lista no se esconde nunca; si ya se escondieron todas y aun así no cabe, la tabla se
 * desplaza —no hay otra salida honesta—.
 */
export function columnasQueSeEsconden(
  columnas: readonly ColumnaMedible[],
  secundarias: readonly string[],
  ancho: number,
  reserva = 20,
): string[] {
  if (ancho <= 0) return [];
  let total = columnas.reduce((suma, c) => suma + anchoMinimoDe(c), 0);
  const fuera: string[] = [];
  for (const campo of secundarias) {
    if (total <= ancho - reserva) break;
    const c = columnas.find((x) => x.field === campo);
    if (!c) continue;
    total -= anchoMinimoDe(c);
    fuera.push(campo);
  }
  return fuera;
}
