import { zonaEscolar } from '../dominio/zona-escolar';
import type { TipoAviso } from './puerto';

export function tipoDesdeSentido(sentido?: string | null): 'ENTRADA' | 'SALIDA' {
  return sentido === 'SALIDA' ? 'SALIDA' : 'ENTRADA';
}

/** Hora que le llega al tutor por WhatsApp: la del colegio (ZONA_ESCOLAR). */
export function horaAccesoEsMx(cuando: Date): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: zonaEscolar(),
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(cuando);
}

export function mensajeAccesoAlumno(
  nombre: string,
  cuando: Date,
  tipo: TipoAviso,
): { titulo: string; cuerpo: string } {
  const hora = horaAccesoEsMx(cuando);
  const titulo = tipo === 'SALIDA' ? 'Salida del plantel' : 'Entrada al plantel';
  return {
    titulo,
    cuerpo: `Tu hijo/a ${nombre} registró un acceso a las ${hora}.`,
  };
}

/**
 * El aviso de un pase de lista a mano: dice que el niño SÍ está (o salió) y a qué hora lo registró el colegio, sin
 * fingir que fue una lectura del torniquete. Nunca sale como falta: es el aviso de entrada de siempre.
 */
export function mensajeAccesoManual(
  nombre: string,
  cuando: Date,
  tipo: TipoAviso,
): { titulo: string; cuerpo: string } {
  const hora = horaAccesoEsMx(cuando);
  if (tipo === 'SALIDA') {
    return {
      titulo: 'Salida del plantel',
      cuerpo: `Tu hijo/a ${nombre} salió del plantel. El colegio lo registró a las ${hora}.`,
    };
  }
  return {
    titulo: 'Entrada al plantel',
    cuerpo: `Tu hijo/a ${nombre} entró al plantel. El colegio lo registró a las ${hora}.`,
  };
}
