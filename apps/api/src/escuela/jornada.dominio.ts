/**
 * La jornada escolar como dato del plantel: horas de fábrica, validación y la
 * conversión de un instante a la hora local con la que el motor decide.
 *
 * Dominio puro: sin Prisma y sin Nest, para que se pueda probar sin base.
 */
import {
  evaluarAccesoEscolar,
  type ClasificacionPaso,
  type JornadaEscolar,
  type NivelEscolar,
  type SentidoAcceso,
} from './dominio/acceso';
import { desfaseZonaMs } from './dominio/zona-escolar';

export const NIVELES: readonly NivelEscolar[] = [
  'PREESCOLAR',
  'PRIMARIA',
  'SECUNDARIA',
  'PREPARATORIA',
  'UNIVERSIDAD',
] as const;

/**
 * Horario de fábrica de un colegio mexicano de jornada matutina. No es una
 * verdad universal —cada plantel mueve la suya— pero un valor por omisión
 * razonable es lo que evita que la jornada nazca vacía y el motor se quede
 * sin poder distinguir un retardo el día de la instalación.
 *
 * El escalón por nivel es el real: preescolar entra más tarde porque los
 * papás dejan primero al mayor, y secundaria y preparatoria arrancan
 * temprano porque su carga de horas es mayor. La ventana de tolerancia es de
 * media hora en todos, que es lo que dura una fila de coches en la banqueta.
 */
export const JORNADA_POR_OMISION: Readonly<Record<NivelEscolar, JornadaEscolar>> =
  Object.freeze({
    PREESCOLAR: { entradaDesde: '08:15', entradaHasta: '08:45' },
    PRIMARIA: { entradaDesde: '07:30', entradaHasta: '08:00' },
    SECUNDARIA: { entradaDesde: '06:45', entradaHasta: '07:15' },
    PREPARATORIA: { entradaDesde: '06:45', entradaHasta: '07:15' },
    // Universidad no tiene campana única; la ventana es un punto de partida que cada plantel cambia.
    UNIVERSIDAD: { entradaDesde: '07:00', entradaHasta: '07:30' },
  });

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** «07:30» sí, «7:30» y «25:00» no. Se exige el cero de la izquierda. */
export function esHoraValida(hhmm: unknown): hhmm is string {
  return typeof hhmm === 'string' && HHMM.test(hhmm);
}

export function minutosDeHhMm(hhmm: string): number | null {
  const m = HHMM.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * La hora del reloj de la pared del plantel, «HH:MM», para un instante UTC.
 *
 * Se apoya en `desfaseZonaMs`, que pregunta a la base de datos de husos del
 * runtime en vez de restar un -6 constante. Ese -6 es correcto en Puebla y
 * falso en Tijuana dos veces al año, y es el mismo error de familia que a las
 * 19:00 locales dejaba el panel en cero. Sin esta función el motor
 * clasificaría un paso de las 07:40 de la mañana como las 13:40 y todo el
 * plantel saldría con retardo.
 */
export function horaLocalHhMm(instante: Date, zona: string): string {
  const local = new Date(instante.getTime() + desfaseZonaMs(instante, zona));
  const hh = String(local.getUTCHours()).padStart(2, '0');
  const mm = String(local.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Un paso que ya ocurrió, tal como lo conoce la proyección de asistencia. */
export interface PasoObservado {
  alumnoActivo: boolean;
  nivel: NivelEscolar;
  credencialAlterna: boolean;
  sentido: SentidoAcceso;
  /** Lo que el lector reportó: `false` es un intento que no abrió nada. */
  exitoso: boolean;
  ocurrioEn: Date;
  zona: string;
  jornada: JornadaEscolar | null;
  antiPassbackMin?: number;
  minutosDesdeUltimoPasoMismoSentido?: number | null;
}

/**
 * Traduce un paso ya ocurrido al vocabulario del motor y devuelve su
 * veredicto. Es la ÚNICA puerta por la que la asistencia clasifica, para que
 * la proyección en vivo y la reclasificación del pasado no puedan divergir.
 *
 * Aquí no se decide si abrir: la persona ya pasó y el torniquete ya giró.
 * Se decide cómo cuenta. De ahí tres elecciones deliberadas del contexto:
 *
 *  - `metodo: 'desconocido'` — el evento no dice con qué credencial se
 *    presentó. Suponer «facial» activaría las reglas de consentimiento y de
 *    re-enrolamiento, que a estas alturas ya no cierran ninguna puerta: solo
 *    borrarían del expediente la asistencia de un niño que sí llegó.
 *  - `dispositivoOnline: true` — el evento existe, luego el lector habló.
 *  - la salida se respeta pase lo que pase (ADR-0010). Ni un alumno dado de
 *    baja ni un intento que el lector marcó fallido la degradan: dar por no
 *    salido a quien el lector no alcanzó a validar deja a un menor «dentro»
 *    del plantel en el tablero, y ese es el error caro. En entrada el error
 *    caro es el contrario, así que ahí un intento fallido no cuenta.
 */
export function clasificarPasoObservado(paso: PasoObservado): ClasificacionPaso {
  const decision = evaluarAccesoEscolar({
    alumnoActivo: paso.alumnoActivo,
    nivel: paso.nivel,
    credencialAlterna: paso.credencialAlterna,
    metodo: 'desconocido',
    facialPermitido: true,
    dispositivoOnline: true,
    sentido: paso.sentido,
    hora: horaLocalHhMm(paso.ocurrioEn, paso.zona),
    jornada: paso.jornada,
    antiPassbackMin: paso.antiPassbackMin ?? 0,
    minutosDesdeUltimoPasoMismoSentido: paso.minutosDesdeUltimoPasoMismoSentido ?? null,
  });

  if (paso.sentido === 'SALIDA') return 'SALIDA';
  return paso.exitoso ? decision.clasificacion : 'NINGUNA';
}
