import type { ResultadoEnvio, TipoAviso } from '../mensajeria/puerto';

/**
 * Cuántas veces y cuándo se reintenta un aviso. Dominio puro.
 *
 * ── Por qué caduca ─────────────────────────────────────────────────────────
 * Un aviso no es un pago: reintentarlo para siempre no lo hace más útil, lo
 * hace dañino. «Su hijo no llegó al plantel» entregado tres días después no
 * informa de nada, asusta a una madre cuyo hijo ya volvió a casa dos veces, y
 * quema la confianza en el canal. Por eso cada tipo tiene una vida útil medida
 * desde que se creó la fila, no desde el último intento: pasada esa ventana el
 * aviso se marca DESCARTADO con el motivo escrito y no se vuelve a tocar.
 *
 * La ventana es corta donde el dato pierde valor rápido (entrada, salida,
 * inasistencia) y larga donde no (boleta, consentimiento, cobro).
 */
export const CADUCIDAD_MINUTOS: Record<TipoAviso, number> = {
  // Una hora: pasado eso, «tu hijo entró a las 7:45» es ruido.
  ENTRADA: 60,
  SALIDA: 60,
  // Cuatro horas: tiene que llegar dentro de la jornada escolar del día. Si no
  // salió hoy, no sale.
  INASISTENCIA: 240,
  TAREA: 24 * 60,
  CALIFICACION: 3 * 24 * 60,
  BOLETA: 7 * 24 * 60,
  // Dos días: después de la reunión el aviso sobra.
  REUNION: 2 * 24 * 60,
  COBRO: 3 * 24 * 60,
  CONSENTIMIENTO: 7 * 24 * 60,
  // Una semana: el siguiente digest lo sustituye; reintentar más no aporta.
  DIGEST_SEMANAL: 7 * 24 * 60,
  // Una semana: un reporte sigue vigente aunque llegue tarde.
  CONDUCTA: 7 * 24 * 60,
  // Un comunicado sigue vigente aunque llegue tarde.
  COMUNICADO: 7 * 24 * 60,
  // Un mensaje pierde sentido pronto: dos días.
  MENSAJE: 2 * 24 * 60,
  // Tres horas: «no está en su clase de las 10:00» solo sirve dentro de la jornada.
  FALTA_A_CLASE: 180,
  // Doce horas: el de hoy deja de servir cuando empieza el día siguiente.
  RESUMEN_DIARIO: 12 * 60,
};

/**
 * Tope de intentos. Cinco cubre una caída de Meta o del proveedor de correo de
 * casi una hora; más que eso ya no es un problema pasajero y hay que verlo en
 * el tablero de la cola, no seguir insistiendo.
 */
export const MAX_INTENTOS = 5;

/** Espera base del reintento. 1 min → 2 → 4 → 8, con tope de 30 min. */
export const ESPERA_BASE_MS = 60_000;
export const ESPERA_TOPE_MS = 30 * 60_000;

/**
 * Espera antes del siguiente intento, creciente. Determinista a propósito: el
 * despachador corre en una sola instancia a la vez y por lotes acotados, así
 * que no hay estampida que romper con jitter, y sí hay pruebas que leer.
 */
export function esperaMs(intentosRealizados: number): number {
  const n = Math.max(1, intentosRealizados);
  const cruda = ESPERA_BASE_MS * 2 ** (n - 1);
  return Math.min(cruda, ESPERA_TOPE_MS);
}

export function caducaEn(tipo: TipoAviso, creadoEn: Date): Date {
  const minutos = CADUCIDAD_MINUTOS[tipo] ?? 24 * 60;
  return new Date(creadoEn.getTime() + minutos * 60_000);
}

export function estaCaducado(tipo: TipoAviso, creadoEn: Date, ahora: Date): boolean {
  return ahora.getTime() >= caducaEn(tipo, creadoEn).getTime();
}

export type EstadoAvisoCola = 'PENDIENTE' | 'ENVIADO' | 'FALLIDO' | 'DESCARTADO';

export type Desenlace = {
  estado: EstadoAvisoCola;
  /** Solo tiene valor si el estado es PENDIENTE. */
  proximoIntentoEn: Date | null;
  enviadaEn: Date | null;
  error: string | null;
};

/**
 * Qué hacer con la fila después de intentar entregarla.
 *
 * `intentos` es el contador **ya incrementado** por el reclamo del lote: si
 * vale 1, este fue el primer intento.
 */
export function resolverDesenlace(params: {
  tipo: TipoAviso;
  creadoEn: Date;
  intentos: number;
  ahora: Date;
  resultado: ResultadoEnvio;
}): Desenlace {
  const { resultado, ahora } = params;

  if (resultado.ok) {
    return { estado: 'ENVIADO', proximoIntentoEn: null, enviadaEn: ahora, error: null };
  }

  const error = (resultado.error ?? 'Fallo sin detalle').slice(0, 500);

  // Reintentar no arregla una plantilla que no existe ni un remitente sin
  // verificar. Se marca FALLIDO al primer intento y se ve en el tablero.
  if (resultado.permanente) {
    return { estado: 'FALLIDO', proximoIntentoEn: null, enviadaEn: null, error };
  }

  if (params.intentos >= MAX_INTENTOS) {
    return {
      estado: 'FALLIDO',
      proximoIntentoEn: null,
      enviadaEn: null,
      error: `${error} (agotados ${MAX_INTENTOS} intentos)`,
    };
  }

  const siguiente = new Date(ahora.getTime() + esperaMs(params.intentos));

  // No tiene sentido programar un reintento para después de que el aviso
  // caduque: se corta aquí y se dice por qué.
  if (siguiente.getTime() >= caducaEn(params.tipo, params.creadoEn).getTime()) {
    return {
      estado: 'DESCARTADO',
      proximoIntentoEn: null,
      enviadaEn: null,
      error: `${error} (caducó antes del siguiente intento)`,
    };
  }

  return { estado: 'PENDIENTE', proximoIntentoEn: siguiente, enviadaEn: null, error };
}
