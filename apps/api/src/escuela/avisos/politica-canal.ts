import { tipoTienePlantilla } from '../mensajeria/plantillas-whatsapp';
import type { CanalAviso, TipoAviso } from '../mensajeria/puerto';

/**
 * Por dónde sale cada aviso. Dominio puro: sin Prisma y sin Nest.
 *
 * ── Las tres reglas que gobiernan esto ─────────────────────────────────────
 *
 * 1. **Un aviso se entrega por UN canal externo, no por todos.** Si el sistema
 *    permite «mándalo por WhatsApp y por correo y por SMS», alguien lo va a
 *    encender y la factura de Meta se come el margen. La fila de la cola
 *    guarda el canal por el que de verdad salió.
 *    La **notificación al celular (`PUSH`) es la excepción**: no cuesta por
 *    mensaje, así que sale primero y ADEMÁS del canal externo. Adam lo eligió
 *    así el 28-12-2026: «App con notificación, y correo». `elegirCanal` no la
 *    conoce; la manda el despachador antes de preguntar.
 * 2. **La fila del portal existe siempre.** `INAPP` no es un canal que se
 *    entregue: es la fila misma. Que el aviso esté en la tabla ya es estar en
 *    el portal familia. Por eso `INAPP` en la lista significa «basta con el
 *    portal, no gastes en nada más».
 * 3. **Sin preferencia guardada no es lo mismo que preferencia vacía.**
 *    - No hay renglón de `PreferenciaDeAviso` → el tutor nunca eligió: se
 *      usan los canales por omisión de su tipo.
 *    - Hay renglón con `canales` vacío → el tutor eligió **no recibirlo**. Es
 *      una elección válida y se respeta: el aviso se marca DESCARTADO con el
 *      motivo escrito, para que quede constancia de que no se le avisó a
 *      propósito.
 */

/**
 * Costo por mensaje, de menor a mayor. No se usa para ordenar automáticamente
 * —el orden lo pone la preferencia del tutor— pero es el criterio con el que
 * se eligieron los canales por omisión de más abajo.
 */
export const ORDEN_DE_COSTO: readonly CanalAviso[] = ['INAPP', 'PUSH', 'CORREO', 'SMS', 'WHATSAPP'];

/**
 * Canales por omisión, por tipo de aviso.
 *
 * ENTRADA y SALIDA salen como **notificación al celular y por correo**
 * (Adam, 28-12-2026), nunca por WhatsApp por omisión: son los avisos de mayor
 * volumen (dos por niño y por día) y WhatsApp se cobra por mensaje. Un colegio
 * que quiera pagarlo puede pedirlo: hay plantilla dada de alta y basta con que
 * el tutor ponga WHATSAPP en su preferencia.
 *
 * INASISTENCIA sale por WhatsApp por omisión porque lo merece: es información que la madre necesita **ahora**, no cuando
 * abra el correo por la tarde.
 */
export const CANALES_POR_OMISION: Record<TipoAviso, readonly CanalAviso[]> = {
  ENTRADA: ['INAPP', 'PUSH', 'CORREO'],
  SALIDA: ['INAPP', 'PUSH', 'CORREO'],
  INASISTENCIA: ['INAPP', 'PUSH', 'WHATSAPP', 'CORREO'],
  TAREA: ['INAPP'],
  CALIFICACION: ['INAPP'],
  BOLETA: ['INAPP', 'CORREO'],
  REUNION: ['INAPP', 'CORREO'],
  COBRO: ['INAPP', 'CORREO'],
  CONSENTIMIENTO: ['INAPP', 'CORREO'],
  // Un mensaje a la semana: el costo de WhatsApp cabe; el portal no basta
  // porque el papá no entra a buscarlo (Bergman & Chan 2021).
  DIGEST_SEMANAL: ['INAPP', 'WHATSAPP', 'CORREO'],
  // Reporte de la escuela: en el portal y por correo, sin el detalle. Sin
  // WhatsApp hasta que haya plantilla aprobada.
  CONDUCTA: ['INAPP', 'CORREO'],
  // Un comunicado de la escuela: el portal y el correo, según la preferencia de la familia. Sin WhatsApp (no hay plantilla).
  COMUNICADO: ['INAPP', 'CORREO'],
  // «Tienes un mensaje nuevo»: el aviso nunca lleva el contenido del mensaje, así que el correo no lo expone.
  MENSAJE: ['INAPP', 'CORREO'],
  // Urgente como la inasistencia: el torniquete lo vio entrar y su maestro no lo tiene en clase. WhatsApp sale en
  // cuanto Meta apruebe la plantilla (`PLANTILLAS_EN_REVISION`); mientras, correo y portal.
  FALTA_A_CLASE: ['INAPP', 'PUSH', 'WHATSAPP', 'CORREO'],
  // Uno al día por familia: el portal y el correo por omisión. WhatsApp es opción de la familia (o del colegio
  // que lo pague): un mensaje diario por familia son ~20 al mes, y eso sí se nota en la cuota.
  RESUMEN_DIARIO: ['INAPP', 'CORREO'],
};

const CANALES_VALIDOS: readonly CanalAviso[] = ORDEN_DE_COSTO;

/**
 * Los canales por omisión de un tipo. Los de entrada y salida se pueden cambiar en
 * el servidor con `AVISOS_ACCESO_CANALES` («INAPP,PUSH» para no gastar correo, o
 * «INAPP,PUSH,WHATSAPP,CORREO») sin tocar código: cuánto gastar en cada paso lo
 * decide quien paga la cuenta. Vacío o ilegible = los de arriba. Lo que elija cada familia siempre manda.
 */
export function canalesPorOmision(
  tipo: TipoAviso,
  acceso: string | undefined = process.env.AVISOS_ACCESO_CANALES,
): CanalAviso[] {
  if (tipo === 'ENTRADA' || tipo === 'SALIDA') {
    const pedidos = sinRepetir(
      (acceso ?? '')
        .split(',')
        .map((c) => c.trim().toUpperCase() as CanalAviso)
        .filter((c) => CANALES_VALIDOS.includes(c)),
    );
    // El portal siempre queda: es la fila misma y no cuesta nada.
    if (pedidos.length > 0) return sinRepetir(['INAPP', ...pedidos]);
  }
  return [...(CANALES_POR_OMISION[tipo] ?? ['INAPP'])];
}

export type PreferenciaGuardada = { canales: CanalAviso[] } | null | undefined;

export type CanalesEfectivos = {
  canales: CanalAviso[];
  origen: 'preferencia' | 'omision';
  /** El tutor pidió expresamente no recibir este tipo de aviso. */
  bajaVoluntaria: boolean;
};

/**
 * Resuelve la lista de canales aceptados. El **orden importa**: es el orden en
 * que se intentará entregar, y en la preferencia del tutor es el orden en que
 * él los puso.
 */
export function canalesEfectivos(params: {
  tipo: TipoAviso;
  preferencia?: PreferenciaGuardada;
}): CanalesEfectivos {
  const pref = params.preferencia;
  if (pref === null || pref === undefined) {
    return {
      canales: canalesPorOmision(params.tipo),
      origen: 'omision',
      bajaVoluntaria: false,
    };
  }
  const limpios = sinRepetir(pref.canales ?? []);
  return {
    canales: limpios,
    origen: 'preferencia',
    // Vacío es una elección, no un hueco de configuración.
    bajaVoluntaria: limpios.length === 0,
  };
}

export type ContextoDeEntrega = {
  tieneTelefono: boolean;
  tieneCorreo: boolean;
  /** Falso cuando el plantel ya rebasó su tope diario de WhatsApp. */
  whatsappDisponible: boolean;
  /** Canales que ya se probaron en esta pasada y devolvieron `skipped`. */
  yaProbados?: readonly CanalAviso[];
};

export type EleccionCanal =
  | { canal: CanalAviso; soloPortal: false }
  | { canal: 'INAPP'; soloPortal: true }
  | { canal: null; motivo: string };

/**
 * Elige el canal externo por el que se intenta la entrega.
 *
 * Devuelve `soloPortal` cuando la lista solo pide INAPP: eso es un éxito, no
 * un fallo — el aviso ya está en el portal familia por el hecho de existir.
 */
export function elegirCanal(
  canales: readonly CanalAviso[],
  tipo: TipoAviso,
  ctx: ContextoDeEntrega,
): EleccionCanal {
  if (canales.length === 0) {
    return { canal: null, motivo: 'El tutor desactivó este tipo de aviso.' };
  }

  const probados = new Set(ctx.yaProbados ?? []);
  const externos = canales.filter((c) => c !== 'INAPP' && c !== 'PUSH' && !probados.has(c));
  const estorbos: string[] = canales.includes('PUSH') ? ['la familia no tiene la app con notificaciones'] : [];

  for (const canal of externos) {
    if (canal === 'WHATSAPP') {
      if (!tipoTienePlantilla(tipo)) {
        estorbos.push(`WhatsApp no tiene plantilla aprobada para ${tipo}`);
        continue;
      }
      if (!ctx.tieneTelefono) {
        estorbos.push('el tutor no tiene teléfono en el expediente');
        continue;
      }
      if (!ctx.whatsappDisponible) {
        estorbos.push('el plantel rebasó su tope diario de WhatsApp');
        continue;
      }
      return { canal, soloPortal: false };
    }
    if (canal === 'SMS') {
      if (!ctx.tieneTelefono) {
        estorbos.push('el tutor no tiene teléfono en el expediente');
        continue;
      }
      return { canal, soloPortal: false };
    }
    if (canal === 'CORREO') {
      if (!ctx.tieneCorreo) {
        estorbos.push('el tutor no tiene correo en el expediente');
        continue;
      }
      return { canal, soloPortal: false };
    }
  }

  if (canales.includes('INAPP')) {
    return { canal: 'INAPP', soloPortal: true };
  }
  return {
    canal: null,
    motivo:
      estorbos.length > 0
        ? `Sin canal utilizable: ${estorbos.join('; ')}.`
        : 'Sin canal utilizable para este tutor.',
  };
}

/**
 * Qué canales tiene sentido ofrecerle a un tutor para un tipo dado. Lo usa el
 * endpoint de preferencias para rechazar combinaciones imposibles en vez de
 * dejar que fallen dentro de tres horas en la cola.
 *
 * El SMS no se ofrece: no hay proveedor contratado (`sms-stub.ts` no envía nada) y una familia que lo eligiera se
 * quedaría esperando un aviso que nunca llega.
 */
export function canalesPermitidos(tipo: TipoAviso): CanalAviso[] {
  return ORDEN_DE_COSTO.filter((c) => c !== 'SMS' && (c !== 'WHATSAPP' || tipoTienePlantilla(tipo)));
}

function sinRepetir(canales: readonly CanalAviso[]): CanalAviso[] {
  const vistos = new Set<CanalAviso>();
  const out: CanalAviso[] = [];
  for (const c of canales) {
    if (vistos.has(c)) continue;
    vistos.add(c);
    out.push(c);
  }
  return out;
}
