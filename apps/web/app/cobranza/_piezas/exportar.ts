import type { ColumnaCsv } from '../../alumnos/_piezas/csv';
import { PINTA, QUIEN_PAGA, type FilaCargo } from './dinero';

/**
 * Las columnas del CSV de cobranza.
 *
 * El importe sale de centavos enteros a texto con dos decimales SIN pasar por
 * coma flotante (`30050` → `300.50`): la regla de la casa es que el dinero no
 * se divide en flotante en ningún sitio, tampoco al exportar. Va sin signo de
 * pesos ni separador de miles para que Excel lo lea como número.
 */
export function centavosATexto(centavos: number): string {
  const signo = centavos < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(centavos));
  return `${signo}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export const COLUMNAS_CSV_CARGOS: ColumnaCsv<FilaCargo>[] = [
  { titulo: 'Alumno', valor: (f) => f.alumno },
  { titulo: 'Familia', valor: (f) => f.familia },
  { titulo: 'Ciclo', valor: (f) => f.ciclo },
  { titulo: 'Estado', valor: (f) => PINTA[f.estado].texto },
  { titulo: 'Paga', valor: (f) => QUIEN_PAGA[f.quienPaga] },
  // Número, no texto: así Excel suma la columna. `celdaCsv` no toca números.
  { titulo: 'Importe (MXN)', valor: (f) => Number(centavosATexto(f.montoCentavos)) },
  { titulo: 'Pagado sin cobro', valor: (f) => (f.simulado ? 'Sí' : 'No') },
  { titulo: 'Motivo', valor: (f) => f.motivo ?? f.motivoPago ?? '' },
  { titulo: 'Intentos de pago', valor: (f) => f.intentos },
];
