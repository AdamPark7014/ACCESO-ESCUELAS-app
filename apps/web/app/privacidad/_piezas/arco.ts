import type { EstadoArco, TipoArco } from '@escuela/dominio';

import {
  fechaEscolarDeHoy,
  fechaLarga as fechaLargaEscolar,
  fechaYHora as fechaYHoraEscolar,
} from '../../../lib/reloj';

/**
 * El vocabulario de ARCO, traducido.
 *
 * La pantalla anterior enseñaba `CANCELACION`, `EN_TRAMITE` y
 * `{"alumno":1,"persona":1,"consentimientos":3}` tal cual salían de la base.
 * Son los nombres de las columnas de Prisma, no palabras que una coordinadora
 * de plantel tenga que aprenderse para atender a un padre en la ventanilla.
 *
 * Aquí no se calcula ni un solo plazo: el reloj legal lo trae el servidor ya
 * resuelto en días hábiles (`escuela/dominio/arco.ts`) y esta capa solo lo
 * pinta. Lo único que se compara con el calendario es «¿esta fecha ya pasó?»,
 * que no es aritmética de plazos sino leer si hoy es mayor que un día dado.
 */

/* ── Tipos de solicitud ──────────────────────────────────────────────────── */

export interface DescripcionTipo {
  etiqueta: string;
  /** Qué pide el tutor, en una frase. Va debajo del nombre en el selector. */
  resumen: string;
  /** Lo mismo, dicho a quien lo pide: la familia. */
  paraFamilia: string;
  /** Qué pasa al ejecutarla. Es lo que hay que confirmar. */
  alEjecutar: string;
  /** Solo la cancelación borra. Decide el color del botón y del diálogo. */
  destructiva: boolean;
}

export const TIPO_ARCO: Record<TipoArco, DescripcionTipo> = {
  ACCESO: {
    etiqueta: 'Acceso',
    resumen: 'El tutor pide copia de los datos que el colegio tiene de su hijo.',
    paraFamilia: 'Quiero una copia de los datos que el colegio tiene de mi hijo.',
    alEjecutar: 'Se marca como entregada la copia de los datos. No se borra nada.',
    destructiva: false,
  },
  RECTIFICACION: {
    etiqueta: 'Rectificación',
    resumen: 'El tutor pide corregir un dato inexacto o incompleto.',
    paraFamilia: 'Quiero que corrijan un dato que está mal o incompleto.',
    alEjecutar: 'Se marca la corrección como aplicada. No se borra nada.',
    destructiva: false,
  },
  CANCELACION: {
    etiqueta: 'Cancelación',
    resumen: 'El tutor pide que se borre el expediente del alumno.',
    paraFamilia: 'Quiero que borren los datos de mi hijo.',
    alEjecutar:
      'Se borra el expediente del alumno de esta plataforma y se intenta borrar también su ficha en Hik-Connect. No hay vuelta atrás.',
    destructiva: true,
  },
  OPOSICION: {
    etiqueta: 'Oposición',
    resumen: 'El tutor pide dejar de usar los datos para una finalidad concreta.',
    paraFamilia: 'No quiero que usen los datos de mi hijo para algo en particular.',
    alEjecutar: 'Se marca la oposición como atendida. No se borra nada.',
    destructiva: false,
  },
};

/* ── Estados ─────────────────────────────────────────────────────────────── */

export type TonoEstado = 'espera' | 'trabajo' | 'concedida' | 'negada' | 'cerrada';

export interface DescripcionEstado {
  etiqueta: string;
  /** Qué falta por hacer. Vacío si el expediente ya está cerrado. */
  siguiente: string;
  /** En qué va, dicho a la familia: ella no tiene nada que tramitar. */
  paraFamilia: string;
  tono: TonoEstado;
  /** Un expediente abierto corre plazo; uno cerrado ya no. */
  abierta: boolean;
}

export const ESTADO_ARCO: Record<EstadoArco, DescripcionEstado> = {
  RECIBIDA: {
    etiqueta: 'Recibida',
    siguiente: 'Falta ponerla en trámite y responder dentro del plazo.',
    paraFamilia: 'El colegio ya la recibió y tiene que contestarte antes de esa fecha.',
    tono: 'espera',
    abierta: true,
  },
  EN_TRAMITE: {
    etiqueta: 'En trámite',
    siguiente: 'Falta conceder o negar antes de que venza el plazo de respuesta.',
    paraFamilia: 'El colegio la está revisando y tiene que contestarte antes de esa fecha.',
    tono: 'trabajo',
    abierta: true,
  },
  CONCEDIDA: {
    etiqueta: 'Concedida',
    siguiente: 'Falta ejecutarla dentro del plazo de ejecución.',
    paraFamilia: 'El colegio la aceptó. Falta que la cumpla.',
    tono: 'concedida',
    abierta: true,
  },
  NEGADA: {
    etiqueta: 'Negada',
    siguiente: '',
    paraFamilia: '',
    tono: 'negada',
    abierta: false,
  },
  EJECUTADA: {
    etiqueta: 'Ejecutada',
    siguiente: '',
    paraFamilia: '',
    tono: 'cerrada',
    abierta: false,
  },
};

/** El semáforo del estado. Del dominio, no de la marca del colegio. */
export const COLOR_ESTADO: Record<TonoEstado, string> = {
  espera: 'var(--ae-info)',
  trabajo: 'var(--ae-aviso)',
  concedida: 'var(--ae-acceso-permitido)',
  negada: 'var(--ae-acceso-denegado)',
  cerrada: 'var(--ae-texto-tenue)',
};

/* ── Fechas ──────────────────────────────────────────────────────────────── */

/**
 * «2026-09-30» → «miércoles, 30 de septiembre de 2026».
 *
 * El ancla a mediodía sigue siendo imprescindible —`new Date('2026-09-30')` es
 * medianoche UTC y en México eso retrocede al día 29, y un plazo legal mal
 * impreso por un día no es un detalle— pero ahora la pone `lib/reloj.ts`, que
 * además ancla y lee las dos veces en UTC: así el resultado no depende del
 * valor del ancla ni de la zona del navegador. Antes esto formateaba con la
 * zona de quien miraba.
 *
 * El `slice(0, 10)` se queda aquí porque el servidor manda estos vencimientos
 * unas veces como «YYYY-MM-DD» y otras como ISO completo, y `fechaLarga` trata
 * cada forma distinto: recortar los deja todos en la primera, que es la
 * definición correcta de un plazo (un día del calendario, no un instante).
 */
export function fechaLarga(fecha: string): string {
  return fechaLargaEscolar(fecha.slice(0, 10));
}

/**
 * Fecha y hora de un instante ISO completo, para «recibida el…».
 *
 * En 12 h con a.m./p.m., como todo lo que en este panel lee una persona sobre
 * un momento. La bitácora es la única que va en 24 h, y va en 24 h porque es
 * un registro de auditoría; un expediente ARCO no lo es: lo que importa aquí
 * es el DÍA, que es lo que cuenta el plazo legal, y la hora solo sitúa.
 */
export const fechaYHora = fechaYHoraEscolar;

/**
 * Hoy en el calendario **del plantel**, como «YYYY-MM-DD».
 *
 * Antes se componía con `getFullYear/getMonth/getDate`, o sea el calendario de
 * quien mira, y el comentario lo defendía diciendo que el desfase «adelanta el
 * aviso un día, nunca lo atrasa». Eso solo es cierto si quien mira está en
 * México o al oeste. Desde España son ocho horas por delante: a las 00:30 de
 * Madrid el navegador ya dice «mañana» y un expediente que vence hoy se pintaba
 * vencido. Con la zona del plantel no hace falta ningún criterio conservador,
 * porque la respuesta es la correcta.
 */
export const hoyIso = fechaEscolarDeHoy;

/* ── El plazo, contado ───────────────────────────────────────────────────── */

export type GravedadPlazo = 'sin-plazo' | 'holgado' | 'en-riesgo' | 'vencido';

export interface SituacionDelPlazo {
  gravedad: GravedadPlazo;
  /** Qué plazo corre ahora mismo: responder o ejecutar. */
  titulo: string;
  /** La fecha, escrita larga. */
  cuando: string | null;
  /** El apunte legal que justifica el plazo. */
  fundamento: string;
}

/**
 * Qué plazo corre y cómo va.
 *
 * Dos plazos distintos, nunca a la vez: hasta que se responde corre el de
 * respuesta (20 días hábiles, ampliables una vez por un periodo igual); desde
 * que se concede corre el de ejecución (15 días hábiles). Un expediente
 * negado o ya ejecutado no corre ninguno, y por eso `enRiesgo` del servidor no
 * basta por sí solo para pintar en rojo.
 *
 * Y no se vuelve atrás: una CONCEDIDA nunca regresa al plazo de responder,
 * aunque falte la fecha del de ejecución. Se puede no saber cuándo vence un
 * plazo; lo que no se puede es enseñar el plazo equivocado y encima vencido.
 */
export function situacionDelPlazo(s: {
  estado: EstadoArco;
  respondidaEn: string | null;
  ejecutadaEn: string | null;
  prorrogaUsada: boolean;
  reloj: { venceRespuesta: string; venceEjecucion: string | null; enRiesgo: boolean };
  hoy: string;
}): SituacionDelPlazo {
  const cerrada = !ESTADO_ARCO[s.estado].abierta;
  if (cerrada) {
    return {
      gravedad: 'sin-plazo',
      titulo: 'Sin plazo en curso',
      cuando: null,
      fundamento: 'El expediente está cerrado: ya no corre ningún término.',
    };
  }

  /* Qué plazo corre lo decide el ESTADO, no el hecho de que el servidor haya
     publicado la fecha. La condición llevaba pegado un
     `&& s.reloj.venceEjecucion !== null` y ese cabo suelto devolvía la
     CONCEDIDA al plazo de respuesta: como para conceder hay que haber
     respondido, ese vencimiento casi siempre está en el pasado, y la pantalla
     pintaba en rojo «Plazo para responder al tutor» sobre un trámite ya
     respondido. Mandaba a la coordinadora a contestar lo que no hay que
     contestar, y de paso contaba el expediente entre los vencidos del
     tablero. */
  const enEjecucion = s.estado === 'CONCEDIDA';
  const fecha = enEjecucion ? s.reloj.venceEjecucion : s.reloj.venceRespuesta;
  /* `venceEjecucion` viene en null cuando el expediente está concedido sin
     `respondidaEn` —`relojArco` no puede fechar los quince días hábiles sin
     saber desde cuándo—. Sin fecha no se afirma vencimiento ni riesgo: se dice
     qué plazo corre y que falta el dato, que es lo único cierto. */
  const vencido = fecha !== null && fecha < s.hoy;
  const enRiesgo = fecha !== null && s.reloj.enRiesgo;

  return {
    gravedad: vencido ? 'vencido' : enRiesgo ? 'en-riesgo' : 'holgado',
    titulo: enEjecucion ? 'Plazo para ejecutar lo concedido' : 'Plazo para responder al tutor',
    cuando: fecha,
    fundamento: enEjecucion
      ? fecha === null
        ? 'Quince días hábiles desde la resolución (art. 32 LFPDPPP). El expediente no registra la fecha de la respuesta, así que el vencimiento no se puede fechar.'
        : 'Quince días hábiles desde la resolución (art. 32 LFPDPPP).'
      : s.prorrogaUsada
        ? 'Veinte días hábiles ampliados una vez por un periodo igual (art. 31 LFPDPPP).'
        : 'Veinte días hábiles desde que se recibió (art. 31 LFPDPPP).',
  };
}

export const COLOR_PLAZO: Record<GravedadPlazo, string> = {
  'sin-plazo': 'var(--ae-texto-tenue)',
  holgado: 'var(--ae-texto-suave)',
  // Más oscuro que el ámbar de marca: sobre el fondo hundido daba 4.2:1 (capataz).
  'en-riesgo': 'color-mix(in srgb, var(--ae-aviso) 82%, #000)',
  vencido: 'var(--ae-peligro)',
};

/* ── La constancia de borrado ────────────────────────────────────────────── */

interface LineaInventario {
  etiqueta: string;
  cantidad: number;
  /** Por qué ese número es el que es. Solo donde hace falta explicarlo. */
  nota?: string;
}

const NOMBRE_INVENTARIO: Record<string, { etiqueta: string; nota?: string }> = {
  alumno: { etiqueta: 'Expediente del alumno' },
  persona: { etiqueta: 'Ficha de la persona' },
  consentimientos: { etiqueta: 'Consentimientos firmados' },
  asistencias: { etiqueta: 'Registros de asistencia' },
  cargos: { etiqueta: 'Cargos de cobranza' },
  nivelesAcceso: { etiqueta: 'Permisos de puerta asignados' },
  hctPersona: {
    etiqueta: 'Ficha en Hik-Connect',
    nota: 'Si sale 0, el borrado en la nube del proveedor falló y hay que hacerlo a mano.',
  },
  photoData: {
    etiqueta: 'Fotografías',
    nota: 'Siempre 0: esta plataforma no guarda fotografías de menores.',
  },
  plantillasFaciales: {
    etiqueta: 'Plantillas faciales',
    nota: 'Siempre 0: la plantilla vive en Hik-Connect, nunca aquí.',
  },
};

/**
 * El inventario de la constancia, como lista que se lee.
 *
 * En la pantalla anterior esto era literalmente `JSON.stringify(inventario)`
 * en un `<Typography variant="caption">`. Es el acta de un borrado: el
 * documento que la escuela enseñaría si el INAI preguntara qué se eliminó.
 *
 * Las claves desconocidas no se tiran —si mañana el servidor añade un conteo,
 * ocultarlo sería peor que enseñarlo feo— sino que se muestran con la clave
 * tal cual y se ordenan al final.
 */
export function describirInventario(inventario: Record<string, number>): LineaInventario[] {
  const conocidas: LineaInventario[] = [];
  const nuevas: LineaInventario[] = [];

  for (const [clave, cantidad] of Object.entries(inventario)) {
    const conocida = NOMBRE_INVENTARIO[clave];
    if (conocida) {
      conocidas.push({ etiqueta: conocida.etiqueta, cantidad, nota: conocida.nota });
    } else {
      nuevas.push({ etiqueta: clave, cantidad });
    }
  }

  const orden = Object.keys(NOMBRE_INVENTARIO);
  conocidas.sort(
    (a, b) =>
      orden.indexOf(clavePorEtiqueta(a.etiqueta)) - orden.indexOf(clavePorEtiqueta(b.etiqueta)),
  );
  return [...conocidas, ...nuevas];
}

function clavePorEtiqueta(etiqueta: string): string {
  return (
    Object.entries(NOMBRE_INVENTARIO).find(([, v]) => v.etiqueta === etiqueta)?.[0] ?? etiqueta
  );
}

/** Un total humano de lo borrado, para el encabezado del acta. */
export function totalBorrado(inventario: Record<string, number>): number {
  return Object.values(inventario).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
}
