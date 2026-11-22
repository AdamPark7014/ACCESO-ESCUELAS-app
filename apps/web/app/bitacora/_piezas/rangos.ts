/**
 * Rangos rápidos de la bitácora: «Hoy», «7 días», «30 días», «Este mes».
 *
 * Quien audita casi nunca quiere teclear dos fechas: quiere «lo de esta
 * semana». Las fechas se calculan sobre el día ESCOLAR de hoy (zona del
 * plantel, ver `lib/reloj`) que la pantalla le pasa, y salen como
 * «YYYY-MM-DD», el mismo formato de los dos campos de fecha. La conversión a
 * instante con huso la sigue haciendo `aIsoConOffset` al consultar.
 */

export type RangoRapido = 'hoy' | '7d' | '30d' | 'mes';

export const RANGOS: Array<{ id: RangoRapido; etiqueta: string }> = [
  { id: 'hoy', etiqueta: 'Hoy' },
  { id: '7d', etiqueta: 'Últimos 7 días' },
  { id: '30d', etiqueta: 'Últimos 30 días' },
  { id: 'mes', etiqueta: 'Este mes' },
];

function menosDias(iso: string, dias: number): string {
  // A mediodía UTC: sobrevive a cualquier huso sin cambiar de fecha.
  return new Date(Date.parse(`${iso}T12:00:00.000Z`) - dias * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** `hoy` es «YYYY-MM-DD» en la zona del plantel. Los rangos incluyen hoy. */
export function rangoDe(id: RangoRapido, hoy: string): { desde: string; hasta: string } {
  switch (id) {
    case 'hoy':
      return { desde: hoy, hasta: hoy };
    case '7d':
      return { desde: menosDias(hoy, 6), hasta: hoy };
    case '30d':
      return { desde: menosDias(hoy, 29), hasta: hoy };
    case 'mes':
      return { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy };
  }
}

/** Qué rango rápido coincide con las fechas puestas, para marcar su chip. */
export function rangoActivo(desde: string, hasta: string, hoy: string): RangoRapido | null {
  for (const r of RANGOS) {
    const x = rangoDe(r.id, hoy);
    if (x.desde === desde && x.hasta === hasta) return r.id;
  }
  return null;
}

/** «Desde» después de «Hasta» no es un rango: el servidor devolvería vacío. */
export function rangoInvalido(desde: string, hasta: string): boolean {
  return Boolean(desde && hasta && desde > hasta);
}
