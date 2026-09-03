/**
 * Salud de los lectores/torniquetes, deducida del tráfico que sí llega.
 *
 * El problema que resuelve: un lector muerto y un día sin faltas se ven
 * exactamente igual en la asistencia. Nadie se entera hasta que un papá
 * reclama que su hijo sí fue a la escuela.
 *
 * No preguntamos al dispositivo si está vivo — la nube del fabricante no nos
 * da un latido por puerta. Lo inferimos comparando puertas del mismo sitio:
 * si el plantel está registrando pasos y esta puerta lleva rato muda, es
 * sospechosa. Si el plantel entero está en calma (noche, fin de semana,
 * vacaciones) no se concluye nada, que es la diferencia entre una alerta útil
 * y una que la escuela aprende a ignorar.
 *
 * Dominio puro: recibe `ahora`, no consulta reloj ni base de datos.
 */

export type EstadoPuerta = 'ACTIVA' | 'SILENCIOSA' | 'SIN_DATOS';

export interface PuertaObservada {
  puertaId: string;
  nombre: string;
  sitioId: string;
  /** Último evento de acceso visto en esta puerta. */
  ultimoEventoEn: string | Date | null;
}

export interface SaludPuerta {
  puertaId: string;
  nombre: string;
  sitioId: string;
  estado: EstadoPuerta;
  minutosSinEventos: number | null;
  motivo: string;
}

/** Dos horas: cubre un recreo largo sin disparar por cada hueco de clase. */
export const VENTANA_SILENCIO_MIN = 120;

function aMs(v: string | Date | null): number | null {
  if (v === null || v === undefined) return null;
  const ms = v instanceof Date ? v.getTime() : Date.parse(v);
  return Number.isNaN(ms) ? null : ms;
}

export function evaluarSaludPuertas(params: {
  puertas: PuertaObservada[];
  ahora: string | Date;
  ventanaMin?: number;
}): SaludPuerta[] {
  const ahora = aMs(params.ahora);
  if (ahora === null) throw new Error('«ahora» inválido');
  const ventana = params.ventanaMin ?? VENTANA_SILENCIO_MIN;
  const ventanaMs = ventana * 60_000;

  // Actividad más reciente por sitio: es la referencia para decidir si el
  // silencio de una puerta significa algo.
  const ultimoDelSitio = new Map<string, number>();
  for (const p of params.puertas) {
    const ms = aMs(p.ultimoEventoEn);
    if (ms === null) continue;
    const previo = ultimoDelSitio.get(p.sitioId);
    if (previo === undefined || ms > previo) ultimoDelSitio.set(p.sitioId, ms);
  }

  return params.puertas.map((p) => {
    const ms = aMs(p.ultimoEventoEn);
    if (ms === null) {
      return {
        puertaId: p.puertaId,
        nombre: p.nombre,
        sitioId: p.sitioId,
        estado: 'SIN_DATOS' as const,
        minutosSinEventos: null,
        motivo: 'Nunca ha registrado un paso. Revisa el mapeo de la puerta o la instalación.',
      };
    }

    const minutos = Math.floor((ahora - ms) / 60_000);
    const sitioActivo = (ultimoDelSitio.get(p.sitioId) ?? 0) >= ahora - ventanaMs;

    if (minutos <= ventana) {
      return {
        puertaId: p.puertaId,
        nombre: p.nombre,
        sitioId: p.sitioId,
        estado: 'ACTIVA' as const,
        minutosSinEventos: minutos,
        motivo: 'Registró pasos hace poco.',
      };
    }

    if (sitioActivo) {
      return {
        puertaId: p.puertaId,
        nombre: p.nombre,
        sitioId: p.sitioId,
        estado: 'SILENCIOSA' as const,
        minutosSinEventos: minutos,
        motivo:
          'El plantel está registrando pasos por otras puertas y esta lleva rato muda. Revísala antes de dar la asistencia por buena.',
      };
    }

    return {
      puertaId: p.puertaId,
      nombre: p.nombre,
      sitioId: p.sitioId,
      estado: 'ACTIVA' as const,
      minutosSinEventos: minutos,
      motivo: 'Todo el plantel está en calma; el silencio de esta puerta no dice nada.',
    };
  });
}
