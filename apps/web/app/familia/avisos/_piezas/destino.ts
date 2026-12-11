import type { AvisoDelPortal } from '../../../../lib/api';
import { fechaEscolarDeHoy } from '../../../../lib/reloj';

/**
 * A dónde lleva un aviso.
 *
 * Solo accesos (11-12-2026): los avisos que quedan hablan de entradas y
 * salidas, de una inasistencia, de un cobro o de un permiso, y cada uno abre
 * la pantalla donde se hace algo con eso. Las pantallas a las que llevaban los
 * avisos académicos (tarea, calificación, boleta, comunicado, conversación)
 * quedaron guardadas en la etiqueta `plataforma-completa-2026-12`.
 */
export interface EnlaceDeAviso {
  href: string;
  /** El botón: dice a qué se va, no «Ver más». */
  etiqueta: string;
}

type DatosDeAviso = Pick<AvisoDelPortal, 'tipo' | 'alumnoId' | 'creadoEn'>;

export function enlaceDeAviso(aviso: DatosDeAviso): EnlaceDeAviso | null {
  switch (aviso.tipo) {
    case 'ENTRADA':
    case 'SALIDA':
    case 'RESUMEN_DIARIO':
      // El día del aviso, en el calendario del colegio: un aviso de la semana pasada no abre «hoy».
      return { href: `/asistencia?fecha=${fechaEscolarDeHoy(new Date(aviso.creadoEn))}`, etiqueta: 'Ver el día' };
    case 'INASISTENCIA':
      return {
        href: aviso.alumnoId
          ? `/familia/justificantes?hijo=${encodeURIComponent(aviso.alumnoId)}`
          : '/familia/justificantes',
        etiqueta: 'Justificar',
      };
    case 'COBRO':
      return { href: '/colegiaturas', etiqueta: 'Ver pagos' };
    case 'CONSENTIMIENTO':
      return { href: '/familia#rostro', etiqueta: 'Ver el permiso' };
    default:
      // Tipos que salieron con el aula: no hay a dónde llevar.
      return null;
  }
}
