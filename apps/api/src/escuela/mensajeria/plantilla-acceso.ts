import type { TipoAviso } from './puerto';

export function tipoDesdeSentido(sentido?: string | null): 'ENTRADA' | 'SALIDA' {
  return sentido === 'SALIDA' ? 'SALIDA' : 'ENTRADA';
}

export function horaAccesoEsMx(cuando: Date): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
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
