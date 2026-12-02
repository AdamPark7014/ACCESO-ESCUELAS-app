/**
 * «Lo que sigue» de un alumno: vencida, vence hoy, pronto y reciente. Puro.
 *
 * Es la misma respuesta para el alumno, para cada hijo en el portal de la
 * familia y para la app: la regla vive aquí y los clientes solo pintan.
 * «Hoy» es el día del calendario del colegio, no de Greenwich.
 */
import { fechaEnZona } from './zona-escolar';

export interface TareaParaSeguir {
  id: string;
  titulo: string;
  curso: string;
  venceEn: Date | null;
  abreEn: Date | null;
  cierraEn: Date | null;
  aceptaTarde: boolean;
  tipoEntrega: string;
  /** ¿Ya entregó (o se registró en papel)? */
  entregada: boolean;
  calificacion: number | null;
  calificadaEn: Date | null;
  /** Prórroga del alumno, si la hay. */
  venceEnPropio?: Date | null;
}

export type Grupo = 'VENCIDA' | 'HOY' | 'PRONTO' | 'SIN_FECHA';

export interface ItemSigue {
  tareaId: string;
  titulo: string;
  curso: string;
  venceEn: string | null;
  grupo: Grupo;
  /** Para las vencidas: hasta cuándo se acepta tarde (null = ya no). */
  aceptaHasta: string | null;
}

export interface LoQueSigue {
  vencidas: ItemSigue[];
  hoy: ItemSigue[];
  pronto: ItemSigue[];
  sinFecha: ItemSigue[];
  /** Calificaciones de los últimos 14 días, la más nueva primero. */
  recientes: Array<{
    tareaId: string;
    titulo: string;
    curso: string;
    calificacion: number;
    calificadaEn: string;
  }>;
}

const DIA = 86_400_000;

export function loQueSigue(
  tareas: TareaParaSeguir[],
  ahora: Date,
  zona: string,
  diasPronto = 7,
): LoQueSigue {
  const hoy = fechaEnZona(ahora, zona);
  const r: LoQueSigue = { vencidas: [], hoy: [], pronto: [], sinFecha: [], recientes: [] };

  for (const t of tareas) {
    // Las de papel aparecen igual: el alumno tiene que llevarlas a clase.
    if (t.abreEn && t.abreEn > ahora) continue;
    if (!t.entregada) {
      const vence =
        t.venceEnPropio && (!t.venceEn || t.venceEnPropio > t.venceEn)
          ? t.venceEnPropio
          : t.venceEn;
      const base = {
        tareaId: t.id,
        titulo: t.titulo,
        curso: t.curso,
        venceEn: vence?.toISOString() ?? null,
      };
      if (!vence) {
        r.sinFecha.push({ ...base, grupo: 'SIN_FECHA', aceptaHasta: null });
      } else if (vence <= ahora) {
        const cierre = t.aceptaTarde ? t.cierraEn : vence;
        // Vencida y ya cerrada sin entrega tarde: no se ofrece entregar, pero se avisa.
        r.vencidas.push({
          ...base,
          grupo: 'VENCIDA',
          aceptaHasta: t.aceptaTarde
            ? cierre && cierre > ahora
              ? cierre.toISOString()
              : cierre
                ? null
                : 'SIN_CIERRE'
            : null,
        });
      } else if (fechaEnZona(vence, zona) === hoy) {
        r.hoy.push({ ...base, grupo: 'HOY', aceptaHasta: null });
      } else if (vence.getTime() - ahora.getTime() <= diasPronto * DIA) {
        r.pronto.push({ ...base, grupo: 'PRONTO', aceptaHasta: null });
      }
    }
    if (
      t.calificacion !== null &&
      t.calificadaEn &&
      ahora.getTime() - t.calificadaEn.getTime() <= 14 * DIA
    ) {
      r.recientes.push({
        tareaId: t.id,
        titulo: t.titulo,
        curso: t.curso,
        calificacion: t.calificacion,
        calificadaEn: t.calificadaEn.toISOString(),
      });
    }
  }

  const porFecha = (a: ItemSigue, b: ItemSigue) => (a.venceEn ?? '').localeCompare(b.venceEn ?? '');
  r.vencidas.sort(porFecha);
  r.hoy.sort(porFecha);
  r.pronto.sort(porFecha);
  r.recientes.sort((a, b) => b.calificadaEn.localeCompare(a.calificadaEn));
  return r;
}
