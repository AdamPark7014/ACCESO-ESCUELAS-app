import { zonaEscolar } from '../dominio/zona-escolar';
import type { TipoAviso } from './puerto';

export function tipoDesdeSentido(sentido?: string | null): 'ENTRADA' | 'SALIDA' {
  return sentido === 'SALIDA' ? 'SALIDA' : 'ENTRADA';
}

/** «Recibimos tu pago»: la familia que paga en OXXO se entera cuando se acredita, sin tener que entrar a revisar. */
export function mensajePagoRecibido(
  montoCentavos: number,
  opciones: { alumno?: string | null; folio?: number | null; requiereDevolucion?: boolean } = {},
): { titulo: string; cuerpo: string } {
  const monto = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(montoCentavos / 100);
  const de = opciones.alumno ? ` de ${opciones.alumno}` : '';
  const folio = opciones.folio ? ` Folio ${opciones.folio}.` : '';
  return {
    titulo: 'Pago recibido',
    cuerpo: opciones.requiereDevolucion
      ? `Recibimos tu pago${de} por ${monto}, pero una parte ya estaba pagada. La escuela revisará la devolución.${folio}`
      : `Recibimos tu pago${de} por ${monto}. Tu comprobante ya está en la sección de pagos.${folio}`,
  };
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

/**
 * El aviso del torniquete, en las palabras que la familia espera: «ya está en la escuela».
 * Si la puerta no tiene configurado si es de entrada o de salida, no se afirma ninguna de las dos.
 */
export function mensajeAccesoAlumno(
  nombre: string,
  cuando: Date,
  tipo: TipoAviso,
  sentidoConocido = true,
): { titulo: string; cuerpo: string } {
  const hora = horaAccesoEsMx(cuando);
  if (!sentidoConocido) {
    return { titulo: 'Paso por la puerta', cuerpo: `${nombre} pasó por la puerta de la escuela a las ${hora}.` };
  }
  const titulo = tipo === 'SALIDA' ? 'Salida del plantel' : 'Entrada al plantel';
  return {
    titulo,
    cuerpo:
      tipo === 'SALIDA'
        ? `${nombre} salió de la escuela a las ${hora}.`
        : `${nombre} ya está en la escuela. Entró a las ${hora}.`,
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
