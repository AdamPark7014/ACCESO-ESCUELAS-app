/**
 * Motor de decisión de acceso escolar. Puro y fail-closed para entrar.
 * Hikvision abre el relé; nosotros decidimos si el marcaje cuenta
 * y si un enrolamiento/apertura remota debe proceder.
 *
 * Una regla manda sobre todas: **salir nunca se niega** (ver ADR-0010). Un
 * torniquete escolar está en la ruta de evacuación de cientos de menores;
 * retener a alguien no es función de este software. En sentido de salida el
 * motor registra y deja pasar, aunque el alumno esté dado de baja.
 */

export type NivelEscolar = 'PREESCOLAR' | 'PRIMARIA' | 'SECUNDARIA' | 'PREPARATORIA' | 'UNIVERSIDAD';
/**
 * Credencial con la que se presentó la persona.
 *
 * `desconocido` no es un descuido: el evento que devuelve la nube no dice con
 * qué credencial se abrió, y el catálogo de tipos del fabricante no se
 * adivina. Cuando se proyecta la asistencia a partir de un evento ya ocurrido
 * ese es el valor honesto, y hace que el motor no corra las reglas del
 * facial —consentimiento, re-enrolamiento, alterna de preescolar— contra un
 * método que nadie afirmó. Negarlas ahí no cerraría ninguna puerta: la
 * persona ya pasó. Solo borraría su asistencia del expediente.
 */
export type MetodoAcceso =
  | 'facial'
  | 'qr'
  | 'tarjeta'
  | 'pin'
  | 'manual'
  | 'desconocido';
export type SentidoAcceso = 'ENTRADA' | 'SALIDA' | 'DESCONOCIDO';

/** Ventana de entrada del nivel, en hora local del plantel («07:00»). */
export interface JornadaEscolar {
  entradaDesde: string;
  /** Después de esta hora la entrada sigue permitida, pero cuenta como retardo. */
  entradaHasta: string;
}

export interface ContextoAcceso {
  alumnoActivo: boolean;
  nivel: NivelEscolar;
  credencialAlterna: boolean;
  metodo: MetodoAcceso;
  facialPermitido: boolean;
  dispositivoOnline: boolean;
  /** Por omisión ENTRADA: es el caso que hay que decidir. */
  sentido?: SentidoAcceso;
  /**
   * El rostro se enrola por ciclo escolar. Los rostros infantiles cambian y
   * la tasa de acierto cae con los meses, así que un enrolamiento de un ciclo
   * anterior no sirve como credencial (ADR-0006).
   * Por omisión true, para no romper a quien aún no lo alimenta.
   */
  enroladoEnCicloVigente?: boolean;
  /** Hora local del paso, «HH:MM». Sin ella no se clasifica el retardo. */
  hora?: string;
  jornada?: JornadaEscolar | null;
  /** Minutos desde el último paso del mismo alumno en el mismo sentido. */
  minutosDesdeUltimoPasoMismoSentido?: number | null;
  /** Ventana de anti-passback. 0 o ausente lo desactiva. */
  antiPassbackMin?: number;
}

export type CodigoAcceso =
  | 'PERMITIDO'
  | 'ALUMNO_INACTIVO'
  | 'DISPOSITIVO_CAIDO'
  | 'FACIAL_SIN_CONSENTIMIENTO'
  | 'PREESCOLAR_REQUIERE_ALTERNA'
  | 'REENROLAMIENTO_REQUERIDO'
  | 'ANTIPASSBACK';

/** Cómo cuenta el paso para la asistencia. */
export type ClasificacionPaso = 'ENTRADA' | 'RETARDO' | 'SALIDA' | 'NINGUNA';

export interface DecisionAcceso {
  permitido: boolean;
  codigo: CodigoAcceso;
  openGate: boolean;
  clasificacion: ClasificacionPaso;
}

function aMinutos(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/**
 * Clasifica una entrada permitida. Sin hora o sin jornada configurada se
 * queda en ENTRADA: inventar un retardo con datos incompletos sería peor que
 * no marcarlo, porque el retardo tiene consecuencias para la familia.
 */
function clasificarEntrada(ctx: ContextoAcceso): ClasificacionPaso {
  // Un paso por una puerta cuyo sentido la escuela no configuró no se puede
  // llamar retardo: no sabemos si venía llegando o se estaba yendo. Cuenta
  // como presente, sin juicio de puntualidad. `undefined` sí se decide: es el
  // caso normal de una entrada (ver `sentido` en ContextoAcceso).
  if (ctx.sentido === 'DESCONOCIDO') return 'ENTRADA';
  if (!ctx.hora || !ctx.jornada) return 'ENTRADA';
  const hora = aMinutos(ctx.hora);
  const limite = aMinutos(ctx.jornada.entradaHasta);
  if (hora === null || limite === null) return 'ENTRADA';
  return hora > limite ? 'RETARDO' : 'ENTRADA';
}

export function evaluarAccesoEscolar(ctx: ContextoAcceso): DecisionAcceso {
  // Salir nunca se niega. Ver ADR-0010: la evacuación manda sobre el registro.
  if (ctx.sentido === 'SALIDA') {
    return { permitido: true, codigo: 'PERMITIDO', openGate: true, clasificacion: 'SALIDA' };
  }

  const negar = (codigo: CodigoAcceso): DecisionAcceso => ({
    permitido: false,
    codigo,
    openGate: false,
    clasificacion: 'NINGUNA',
  });

  if (!ctx.alumnoActivo) return negar('ALUMNO_INACTIVO');
  if (!ctx.dispositivoOnline) return negar('DISPOSITIVO_CAIDO');

  if (ctx.metodo === 'facial') {
    if (!ctx.facialPermitido) return negar('FACIAL_SIN_CONSENTIMIENTO');
    if (ctx.enroladoEnCicloVigente === false) return negar('REENROLAMIENTO_REQUERIDO');
    if (ctx.nivel === 'PREESCOLAR' && !ctx.credencialAlterna) {
      // La terminal MinMoe sugiere 1.40–1.90 m. Un niño de 6 años ~1.15 m.
      // Preescolar exige QR/tarjeta de respaldo; el facial es opt-in con pedestal bajo.
      return negar('PREESCOLAR_REQUIERE_ALTERNA');
    }
  }

  // Anti-passback lógico: respaldo del que hace el torniquete, no su sustituto.
  // Sirve sobre todo para no contar dos veces la misma entrada cuando el
  // hardware reenvía el evento o el alumno vuelve a pasar el rostro.
  const ventana = ctx.antiPassbackMin ?? 0;
  const desde = ctx.minutosDesdeUltimoPasoMismoSentido;
  if (ventana > 0 && desde !== null && desde !== undefined && desde < ventana) {
    return negar('ANTIPASSBACK');
  }

  return {
    permitido: true,
    codigo: 'PERMITIDO',
    openGate: true,
    clasificacion: clasificarEntrada(ctx),
  };
}
