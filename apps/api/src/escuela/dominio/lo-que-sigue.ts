/**
 * «Lo que sigue» de un alumno: vencida, vence hoy, pronto y reciente. Puro.
 *
 * Es la misma respuesta para el alumno, para cada hijo en el portal de la
 * familia y para la app: la regla vive aquí y los clientes solo pintan.
 * «Hoy» es el día del calendario del colegio, no de Greenwich.
 */
import { puedeEnviarIntento } from './intento';
import { fechaEnZona } from './zona-escolar';

export interface TareaParaSeguir {
  id: string;
  titulo: string;
  curso: string;
  /** El curso de la tarea: con él la pantalla abre la tarea exacta (`/aula?curso=…&tarea=…`). */
  cursoId?: string;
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
  /** Exenta: no es pendiente. */
  exenta?: boolean;
  /** El maestro la devolvió para corregir: vuelve a ser pendiente. */
  devuelta?: boolean;
  /** Minutos del cuestionario si la tarea lo es (null = sin límite; undefined = no es cuestionario). */
  cuestionarioMinutos?: number | null;
  intentosUsados?: number;
  /** De los usados, cuántos devolvió el maestro (no gastan el límite). */
  intentosDevueltos?: number;
  intentosMax?: number | null;
  /** Intentos extra de la prórroga del alumno. */
  intentosExtra?: number;
  /** Retroalimentación del maestro en la nota que cuenta. */
  observacion?: string | null;
  /** Lo que escribió el maestro al devolverla: qué hay que corregir. */
  observacionDevuelta?: string | null;
}

export type Grupo = 'VENCIDA' | 'HOY' | 'PRONTO' | 'SIN_FECHA';

export interface ItemSigue {
  tareaId: string;
  titulo: string;
  curso: string;
  cursoId?: string;
  venceEn: string | null;
  grupo: Grupo;
  /** ¿Todavía se puede entregar? (las vencidas con entrega tarde abierta, sí). */
  seAcepta: boolean;
  /** Hasta cuándo se acepta tarde; null si no hay cierre o si ya no se acepta. */
  aceptaHasta: string | null;
  /** El maestro la devolvió para corregir. */
  devuelta: boolean;
  tipoEntrega: string;
  /** Si es cuestionario: sus minutos (null = sin límite). Si no lo es: undefined. */
  cuestionario?: { minutos: number | null };
  intentosUsados: number;
  intentosMax: number | null;
  /** Intentos que le quedan con su prórroga, si se acepta; null = sin límite. */
  restantes: number | null;
  /** Si está devuelta: qué le pidió corregir el maestro. */
  observacion: string | null;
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
    cursoId?: string;
    calificacion: number;
    calificadaEn: string;
    observacion: string | null;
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
    if ((!t.entregada || t.devuelta) && !t.exenta) {
      const vence =
        t.venceEnPropio && (!t.venceEn || t.venceEnPropio > t.venceEn)
          ? t.venceEnPropio
          : t.venceEn;
      // La misma regla, con los mismos números, que decide si la API acepta el
      // envío: intentos usados y devueltos, límite y prórroga. Antes se llamaba
      // sin intentos y la pantalla ofrecía «Corregir» a quien el servidor
      // rechazaba por «ya usaste tus intentos» (auditoría 02-12-2026).
      const veredicto = puedeEnviarIntento(
        {
          abreEn: t.abreEn,
          venceEn: t.venceEn,
          cierraEn: t.cierraEn,
          intentosMax: t.intentosMax ?? null,
          aceptaTarde: t.aceptaTarde,
        },
        t.intentosUsados ?? 0,
        ahora,
        t.venceEnPropio || t.intentosExtra
          ? { venceEn: t.venceEnPropio ?? null, intentosExtra: t.intentosExtra ?? 0 }
          : null,
        t.intentosDevueltos ?? 0,
      );
      const corrimiento =
        vence && t.venceEn ? Math.max(0, vence.getTime() - t.venceEn.getTime()) : 0;
      const cierre = t.cierraEn ? new Date(t.cierraEn.getTime() + corrimiento) : null;
      const base = {
        tareaId: t.id,
        titulo: t.titulo,
        curso: t.curso,
        ...(t.cursoId ? { cursoId: t.cursoId } : {}),
        venceEn: vence?.toISOString() ?? null,
        seAcepta: veredicto.permitido,
        aceptaHasta: null as string | null,
        devuelta: Boolean(t.devuelta),
        tipoEntrega: t.tipoEntrega,
        ...(t.cuestionarioMinutos !== undefined
          ? { cuestionario: { minutos: t.cuestionarioMinutos } }
          : {}),
        intentosUsados: t.intentosUsados ?? 0,
        intentosMax: t.intentosMax ?? null,
        restantes: veredicto.permitido ? veredicto.restantes : null,
        observacion: t.devuelta ? (t.observacionDevuelta ?? null) : null,
      };
      if (!vence) {
        r.sinFecha.push({ ...base, grupo: 'SIN_FECHA' });
      } else if (vence <= ahora) {
        // Las vencidas de hace más de 30 días que ya no se aceptan no se arrastran todo el año.
        if (veredicto.permitido || ahora.getTime() - vence.getTime() <= 30 * DIA) {
          r.vencidas.push({
            ...base,
            grupo: 'VENCIDA',
            aceptaHasta: veredicto.permitido && cierre ? cierre.toISOString() : null,
          });
        }
      } else if (fechaEnZona(vence, zona) === hoy) {
        r.hoy.push({ ...base, grupo: 'HOY' });
      } else if (vence.getTime() - ahora.getTime() <= diasPronto * DIA) {
        r.pronto.push({ ...base, grupo: 'PRONTO' });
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
        ...(t.cursoId ? { cursoId: t.cursoId } : {}),
        calificacion: t.calificacion,
        calificadaEn: t.calificadaEn.toISOString(),
        observacion: t.observacion ?? null,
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
