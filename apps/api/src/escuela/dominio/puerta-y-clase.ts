/**
 * La puerta y el salón, juntos. Dominio puro: sin Prisma y sin Nest.
 *
 * Dos usos en la Tanda 1 (07-12-2026):
 *
 * 1. **Pase de lista en un toque.** Al abrir el pase de hoy, cada alumno trae
 *    lo que dijo el torniquete. Quien no pasó la puerta llega sugerido como
 *    falta y el resto como presente; el maestro solo toca las excepciones.
 * 2. **«Entró pero no está en clase».** Si el torniquete lo vio entrar, no lo
 *    vio salir, y su maestro lo marcó ausente, el alumno está en la escuela y
 *    no en su salón. Ningún LMS puede decir esto porque no ve la puerta.
 *
 * Regla de prudencia: el torniquete no es la lista del maestro (decisión de
 * Adam del 06-12-2026). Aquí solo se SUGIERE y se AVISA; nunca se escribe una
 * falta ni una asistencia por cuenta propia. Y ante la duda (un paso sin
 * sentido después de otro), no se avisa: un aviso falso a una madre cuesta
 * más que uno que no salió.
 */

export type SentidoDePaso = 'ENTRADA' | 'SALIDA' | 'DESCONOCIDO';

export interface PasoDelDia {
  ocurrioEn: Date;
  sentido: SentidoDePaso;
  exitoso: boolean;
}

/**
 * - `DENTRO`: el último paso fue una entrada (o el único paso del día, sin sentido).
 * - `SALIO`: el último paso fue una salida.
 * - `SIN_ENTRADA`: no hay un solo paso exitoso hasta ese momento.
 * - `INCIERTO`: el último paso no dice su sentido y no es el primero del día.
 */
export type EstadoEnPuerta = 'DENTRO' | 'SALIO' | 'SIN_ENTRADA' | 'INCIERTO';

export function estadoEnPuerta(pasos: readonly PasoDelDia[], hasta: Date): EstadoEnPuerta {
  const validos = pasos
    .filter((p) => p.exitoso && p.ocurrioEn.getTime() <= hasta.getTime())
    .sort((a, b) => a.ocurrioEn.getTime() - b.ocurrioEn.getTime());
  if (validos.length === 0) return 'SIN_ENTRADA';
  const ultimo = validos.at(-1)!;
  if (ultimo.sentido === 'ENTRADA') return 'DENTRO';
  if (ultimo.sentido === 'SALIDA') return 'SALIO';
  return validos.length === 1 ? 'DENTRO' : 'INCIERTO';
}

/** Primera entrada y última salida del día, para decirlas con hora. */
export function entradaYSalida(pasos: readonly PasoDelDia[]): { entrada: Date | null; salida: Date | null } {
  const validos = pasos.filter((p) => p.exitoso).sort((a, b) => a.ocurrioEn.getTime() - b.ocurrioEn.getTime());
  if (validos.length === 0) return { entrada: null, salida: null };
  const primero = validos[0]!;
  const entrada = primero.sentido === 'SALIDA' ? null : primero.ocurrioEn;
  const salidas = validos.filter((p) => p.sentido === 'SALIDA');
  let salida: Date | null = salidas.length > 0 ? salidas.at(-1)!.ocurrioEn : null;
  // Sin sentido en el lector: con dos o más pasos, el último del día se toma como salida.
  if (!salida && validos.length >= 2 && validos.at(-1)!.sentido === 'DESCONOCIDO') salida = validos.at(-1)!.ocurrioEn;
  return { entrada, salida };
}

export type EstadoDeClase = 'PRESENTE' | 'RETARDO' | 'FALTA' | 'JUSTIFICADA';

/**
 * Lo que el pase de hoy le propone al maestro. `null` = no se sugiere nada y el
 * maestro decide (salió de la escuela, o la puerta no es clara).
 */
export function sugerenciaDePase(estado: EstadoEnPuerta): EstadoDeClase | null {
  if (estado === 'DENTRO') return 'PRESENTE';
  if (estado === 'SIN_ENTRADA') return 'FALTA';
  return null;
}

/** Clave de idempotencia de la alerta de prefectura: una por alumno, materia y día. */
export function claveAlertaFaltaAClase(alumnoId: string, cursoId: string, fecha: string): string {
  return `falta-clase:${alumnoId}:${cursoId}:${fecha}`;
}

/** Clave del aviso a cada tutor: uno por tutor, alumno, materia y día. */
export function claveAvisoFaltaAClase(tutorId: string, alumnoId: string, cursoId: string, fecha: string): string {
  return `falta-clase:${tutorId}:${alumnoId}:${cursoId}:${fecha}`;
}

/** «07:21» en la zona del colegio. */
export function horaEnZona(instante: Date, zona: string): string {
  return new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: zona }).format(
    instante,
  );
}

export interface FaltaConEntrada {
  /** Nombre de pila, como lo conoce la familia. */
  nombre: string;
  materia: string;
  /** Hora local de la entrada («07:21»); `null` si el paso no dijo su hora útil. */
  horaEntrada: string | null;
}

/** Texto del aviso a la familia y de la alerta de prefectura. Una sola línea (WhatsApp aplana igual). */
export function redactarFaltaConEntrada(f: FaltaConEntrada): { titulo: string; cuerpo: string; alerta: string } {
  const entro = f.horaEntrada ? `entró a la escuela a las ${f.horaEntrada}` : 'entró a la escuela';
  return {
    titulo: `${f.nombre} no está en su clase de ${f.materia}`,
    cuerpo: `${f.nombre} ${entro}, pero tiene falta en su clase de ${f.materia} de hoy. La prefectura ya está enterada.`,
    alerta: `${f.nombre} ${entro} y no ha salido, pero tiene falta en ${f.materia}. Revisar dónde está dentro del plantel.`,
  };
}

/** Minutos que se espera tras el pase antes de avisar: el maestro puede corregir un toque equivocado. */
export const ESPERA_ANTES_DE_AVISAR_MIN = 10;
