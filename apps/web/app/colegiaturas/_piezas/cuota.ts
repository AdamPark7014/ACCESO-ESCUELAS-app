'use client';

import * as React from 'react';

import { cobranzaEscolar, type CargoDelCobroConSimulado } from '../../../lib/api';
import { esSimulado } from '../../cobranza/_piezas/dinero';

/* La cuota de acceso de la familia, dentro de «Pagos».

   Sigue siendo OTRO cobro: entra a otra cuenta, así que cada cuota lleva su botón y nunca se suma a lo que se
   marca de colegiaturas. Lo único que se junta es la pantalla. El servidor ya recorta los cargos a sus hijos. */

export type Cuota = CargoDelCobroConSimulado;

const estaAbierta = (c: Cuota) => c.estado === 'PENDIENTE' || c.estado === 'VENCIDO';

/** Lo que la familia debe de cuota. La que cubre el colegio no es deuda suya. */
export const cuotasPorPagar = (cargos: readonly Cuota[]) =>
  cargos.filter((c) => estaAbierta(c) && c.quienPaga === 'FAMILIA');

export interface HijoConPagos<P> {
  alumnoId: string;
  nombre: string;
  grupo: string | null;
  pendientes: P[];
  cuotas: Cuota[];
}

/** Un bloque por hijo con sus dos cobros. Quien solo tiene cuota también sale. */
export function juntarPorHijo<P>(
  hijos: ReadonlyArray<{ alumnoId: string; nombre: string | null; grupo: string | null; pendientes: P[] }>,
  cuotas: readonly Cuota[],
): HijoConPagos<P>[] {
  const mapa = new Map<string, HijoConPagos<P>>();
  for (const h of hijos) {
    mapa.set(h.alumnoId, { ...h, nombre: h.nombre ?? 'Tu hijo', cuotas: [] });
  }
  for (const c of cuotas.filter(estaAbierta)) {
    let h = mapa.get(c.alumnoId);
    if (!h) {
      h = { alumnoId: c.alumnoId, nombre: c.alumno?.persona?.nombre ?? 'Tu hijo', grupo: null, pendientes: [], cuotas: [] };
      mapa.set(c.alumnoId, h);
    }
    h.cuotas.push(c);
  }
  return [...mapa.values()];
}

export interface Cubierto {
  id: string;
  descripcion: string;
  montoCentavos: number;
  pagadoEn: string | null;
  hijo: string | null;
  /** Solo las colegiaturas tienen recibo del colegio. */
  pagoId: string | null;
  /** Lo que «pagado» a secas haría creer mal: que hubo un cobro cuando no lo hubo. */
  nota: string | null;
}

/** Las cuotas que ya no se deben, listas para la misma lista de «Pagado». */
export function cuotasCubiertas(cargos: readonly Cuota[]): Cubierto[] {
  return cargos
    .filter((c) => c.estado === 'PAGADO' || c.estado === 'CONDONADO')
    .map((c) => ({
      id: c.id,
      descripcion: `Cuota de acceso ${c.ciclo?.nombre ?? ''}`.trim(),
      montoCentavos: c.montoCentavos,
      pagadoEn: c.pagadoEn ? String(c.pagadoEn) : null,
      hijo: c.alumno?.persona?.nombre ?? null,
      pagoId: null,
      nota:
        c.estado === 'CONDONADO'
          ? `Condonada por el colegio${c.motivoCondonacion ? `: ${c.motivoCondonacion}` : ''}`
          : esSimulado(c)
            ? 'El colegio la dio por pagada. No se te cobró nada.'
            : null,
    }));
}

/** `activo` es falso para el alumno que paga lo suyo: la cuota de acceso es de la familia. */
export function useCuota(tenantId: string | null, activo: boolean) {
  const [cargos, setCargos] = React.useState<Cuota[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const cargar = React.useCallback(async () => {
    if (!tenantId || !activo) return;
    setError(null);
    try {
      setCargos(await cobranzaEscolar.cargos(tenantId));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, activo]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);
  return { cargos: cargos ?? [], listo: !activo || cargos !== null || error !== null, error, cargar };
}
