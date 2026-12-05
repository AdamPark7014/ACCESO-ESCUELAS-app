import type { MedioColegio, TipoConceptoCobro } from '../../../lib/api';

/**
 * Cómo se llaman las cosas del cobro en pantalla. Vive aparte de `comun.tsx`
 * para que el recibo, el historial y el corte las usen sin importarse entre sí.
 */

export const ETIQUETA_TIPO: Record<TipoConceptoCobro, string> = {
  COLEGIATURA: 'Colegiatura',
  INSCRIPCION: 'Inscripción',
  REINSCRIPCION: 'Reinscripción',
  MATERIALES: 'Materiales',
  UNIFORME: 'Uniforme',
  TRANSPORTE: 'Transporte',
  EXAMEN: 'Examen',
  OTRO: 'Otro',
};

export const ETIQUETA_MEDIO: Record<MedioColegio, string> = {
  STRIPE: 'Tarjeta en línea',
  MERCADOPAGO: 'Mercado Pago',
  EFECTIVO: 'Efectivo en caja',
  TRANSFERENCIA: 'Transferencia',
  TERMINAL: 'Terminal en caja',
};

/** Lo que pasa por la ventanilla del colegio; lo demás entró por la pasarela. */
export const MEDIOS_DE_CAJA: readonly MedioColegio[] = ['EFECTIVO', 'TERMINAL', 'TRANSFERENCIA'];

const FECHA = new Intl.DateTimeFormat('es-MX', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'America/Mexico_City',
});
const FECHA_CORTA = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'America/Mexico_City',
});
const FECHA_Y_HORA = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'America/Mexico_City',
});
const HORA = new Intl.DateTimeFormat('es-MX', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'America/Mexico_City',
});

/** «miércoles 10 de septiembre». */
export const fechaLarga = (iso: string | null) => (iso ? FECHA.format(new Date(iso)) : '—');
export const fechaCorta = (iso: string | null) => (iso ? FECHA_CORTA.format(new Date(iso)) : '—');
/** «5 dic, 10:36 a.m.». */
export const fechaYHoraCorta = (iso: string | null) =>
  iso ? FECHA_Y_HORA.format(new Date(iso)) : '—';
/** «10:36 a.m.». */
export const horaCorta = (iso: string | null) => (iso ? HORA.format(new Date(iso)) : '—');
