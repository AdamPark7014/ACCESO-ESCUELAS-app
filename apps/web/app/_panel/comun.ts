import { fechaEscolarDeHoy, minutosDelDia } from '../../lib/reloj';

/**
 * El resultado de pedirle algo a la API desde una portada con roles.
 *
 * `vedado` es la clave: significa «este rol no puede pedirlo, así que ni se intentó». Es
 * distinto de `falló`, y la distinción es lo que permite escribir «—» en vez de dejar un
 * hueco o pintar un error rojo por algo que funciona como debe.
 */
export type Traido<T> =
  | { estado: 'cargando' }
  | { estado: 'vedado' }
  | { estado: 'listo'; dato: T }
  | { estado: 'falló'; error: unknown };

export const CARGANDO: Traido<never> = { estado: 'cargando' };

/** El dato cuando existe, sin encadenar comprobaciones. */
export function dato<T>(t: Traido<T>): T | null {
  return t.estado === 'listo' ? t.dato : null;
}

/** «1 grupos» delata que nadie leyó la pantalla. */
export const plural = (n: number | null, uno: string, varios: string) => (n === 1 ? uno : varios);

/** Une trozos en una frase de verdad: coma, «y» al final, mayúscula y punto. */
export function frase(trozos: string[]): string {
  const t = trozos.join(', ').replace(/, ([^,]*)$/, ' y $1');
  return t.charAt(0).toLocaleUpperCase('es-MX') + t.slice(1) + '.';
}

/**
 * Mismo día del calendario ESCOLAR, no el de quien mira la pantalla.
 *
 * `fechaEscolarDeHoy` acepta cualquier instante y devuelve el día que era en el plantel;
 * comparar dos de esos es comparar días del colegio.
 */
export function esHoy(iso: string): boolean {
  return fechaEscolarDeHoy(new Date(iso)) === fechaEscolarDeHoy();
}

/** «4622 minutos» no se lee. «3 días» sí. */
export function formatearSilencio(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 48) return horas === 1 ? '1 hora' : `${horas} horas`;
  return `${Math.floor(horas / 24)} días`;
}

/** «Buenos días», «Buenas tardes» o «Buenas noches» según la hora DEL COLEGIO, no la del equipo. */
export function saludoDelDia(ahora: Date = new Date()): string {
  const h = Math.floor(minutosDelDia(ahora.toISOString()) / 60);
  if (h < 12) return 'Buenos días';
  if (h < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

/** Cada cuánto se refrescan solos los datos con la pestaña a la vista. */
export const REFRESCO_MS = 5 * 60 * 1000;

/**
 * Refresco solo: cada cinco minutos con la pestaña a la vista, y al volver a ella si los
 * datos ya tienen más de cinco minutos. La portada se deja abierta toda la mañana; un
 * «0 pasos» de las 7:10 todavía en pantalla a las 9:00 es un dato falso.
 */
export function suscribirRefresco(refrescar: () => void, hayDatosViejos: () => boolean): () => void {
  const reloj = window.setInterval(() => {
    if (document.visibilityState === 'visible') refrescar();
  }, REFRESCO_MS);
  const alVolver = () => {
    if (document.visibilityState === 'visible' && hayDatosViejos()) refrescar();
  };
  document.addEventListener('visibilitychange', alVolver);
  return () => {
    window.clearInterval(reloj);
    document.removeEventListener('visibilitychange', alVolver);
  };
}
