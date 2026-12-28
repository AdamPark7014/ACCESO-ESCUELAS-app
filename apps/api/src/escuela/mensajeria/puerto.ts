/**
 * El puerto de mensajería: lo único que el despachador sabe de un canal.
 *
 * Cada adaptador (WhatsApp, correo, SMS) implementa `Enviador` y devuelve
 * siempre un `ResultadoEnvio`; nunca lanza para decir «no se pudo». La cola
 * necesita distinguir tres desenlaces y no dos:
 *
 * - `ok: true`                    → entregado, se marca ENVIADO.
 * - `ok: true, skipped: true`     → el canal no está contratado en este
 *                                    colegio; no es un fallo, se prueba el
 *                                    siguiente canal.
 * - `ok: false, permanente: true` → reintentar no va a arreglarlo (no hay
 *                                    plantilla aprobada, el número no existe,
 *                                    el remitente no está verificado). Se
 *                                    marca FALLIDO al primer intento en vez
 *                                    de gastar cinco.
 * - `ok: false`                   → fallo temporal (500, red, 429): reintento
 *                                    con espera creciente.
 */

/**
 * Debe coincidir con el enum `TipoNotificacion` de `prisma/schema.prisma`.
 * Se declara aquí y no se importa de `@prisma/client` por la misma razón que
 * `auth/roles.ts`: que `tsc` tipifique sin exigir `prisma generate`.
 */
export const TIPOS_AVISO = [
  'ENTRADA',
  'SALIDA',
  'INASISTENCIA',
  'TAREA',
  'CALIFICACION',
  'BOLETA',
  'REUNION',
  'COBRO',
  'CONSENTIMIENTO',
  'DIGEST_SEMANAL',
  'CONDUCTA',
  'COMUNICADO',
  'MENSAJE',
  'FALTA_A_CLASE',
  'RESUMEN_DIARIO',
] as const;
export type TipoAviso = (typeof TIPOS_AVISO)[number];

/**
 * Debe coincidir con el enum `CanalNotificacion` de `prisma/schema.prisma`.
 * El orden es el del enum, no el de entrega: el de entrega lo pone
 * `avisos/politica-canal.ts`.
 */
export const CANALES_AVISO = ['INAPP', 'WHATSAPP', 'SMS', 'CORREO', 'PUSH'] as const;
export type CanalAviso = (typeof CANALES_AVISO)[number];

export function esTipoAviso(v: unknown): v is TipoAviso {
  return typeof v === 'string' && (TIPOS_AVISO as readonly string[]).includes(v);
}

export function esCanalAviso(v: unknown): v is CanalAviso {
  return typeof v === 'string' && (CANALES_AVISO as readonly string[]).includes(v);
}

/**
 * Un teléfono del tutor, tal como lo necesita el adaptador de push.
 *
 * Lleva el `id` del renglón y no solo el token porque un token muerto hay que
 * poder retirarlo, y retirarlo por `id` no obliga a que el adaptador toque la
 * base ni a que el token vuelva a viajar de regreso.
 */
export type DispositivoDestino = {
  id: string;
  token: string;
  /** ANDROID | IOS. Decide por dónde se le manda: Firebase o Apple. */
  plataforma?: string | null;
};

export type DestinoAviso = {
  tutorId: string;
  telefono?: string | null;
  /** Correo del expediente del tutor. `Tutor.email` es obligatorio en el esquema. */
  correo?: string | null;
  /** Nombre del tutor, solo para el saludo del correo. Nunca va a WhatsApp. */
  nombre?: string | null;
  /**
   * Teléfonos activos de la cuenta del tutor. Vacío o ausente = la familia no
   * instaló la app; el canal PUSH devuelve `skipped` y se prueba el siguiente.
   */
  dispositivos?: readonly DispositivoDestino[];
};

export type MensajeAviso = {
  titulo: string;
  cuerpo: string;
  tipo: TipoAviso;
  /**
   * Nombre del alumno del que habla el aviso. Es variable de plantilla de
   * WhatsApp; si el aviso no habla de un alumno concreto se queda vacío y la
   * plantilla dice «tu familia».
   */
  alumno?: string | null;
  /**
   * Nombre del plantel. Va en las plantillas porque la cuenta de WhatsApp es
   * de la plataforma, no del colegio: sin esto la familia recibe un mensaje
   * de un número que no reconoce.
   */
  plantel?: string | null;
  /** Id de la fila: la notificación al celular lo usa para reemplazarse a sí misma y para abrir el aviso. */
  avisoId?: string;
  /** Después de esto el aviso ya no sirve; Google y Apple no lo entregan tarde a un teléfono que estaba apagado. */
  caducaEn?: Date;
};

export type ResultadoEnvio = {
  ok: boolean;
  /** El canal no está configurado en este colegio. No cuenta como fallo. */
  skipped?: boolean;
  error?: string;
  /** `true` = reintentar no sirve de nada. Ver el comentario de arriba. */
  permanente?: boolean;
  /**
   * Ids de `DispositivoPush` que el proveedor declaró muertos —el
   * `UNREGISTERED` de FCM: la app se desinstaló o el sistema operativo revocó
   * el token—. Quien despacha los retira; el adaptador no toca la base.
   *
   * Va aquí y no en `error` porque un token muerto es un hecho que hay que
   * escribir, no un texto que leer: si no se retira, cada aviso vuelve a
   * intentarlo contra un teléfono que ya no existe.
   */
  dispositivosMuertos?: readonly string[];
};

export interface Enviador {
  enviar(dest: DestinoAviso, msg: MensajeAviso): Promise<ResultadoEnvio>;
}
