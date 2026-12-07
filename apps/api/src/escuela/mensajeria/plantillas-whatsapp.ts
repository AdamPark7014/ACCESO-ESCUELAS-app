import type { MensajeAviso, TipoAviso } from './puerto';

/**
 * Catálogo de plantillas de WhatsApp.
 *
 * ── Por qué existe este archivo ────────────────────────────────────────────
 * La Cloud API de Meta **no acepta texto libre** fuera de la ventana de 24
 * horas desde el último mensaje que el usuario nos mandó. Un aviso saliente de
 * la escuela nunca cae dentro de esa ventana: la madre no nos escribió antes
 * de que su hijo no llegara. Así que **todo** aviso saliente tiene que ser una
 * plantilla dada de alta y aprobada por Meta.
 *
 * Hasta hoy el adaptador mandaba `type: "text"`. Con credenciales reales eso
 * devuelve error 131047 / 131026 y el aviso se pierde: parece que se mandó y
 * no llegó nunca. Peor que no tener el canal.
 *
 * ── Regla del sistema ──────────────────────────────────────────────────────
 * Un tipo de aviso **sin plantilla en esta tabla no se manda por WhatsApp**.
 * El enviador devuelve un fallo permanente y visible, y la preferencia de
 * canal rechaza que un tutor elija WhatsApp para ese tipo. No hay camino en el
 * que se intente texto libre.
 *
 * ── Qué hay que dar de alta en Meta ────────────────────────────────────────
 * Administrador de WhatsApp → Herramientas → Plantillas de mensajes. Categoría
 * **UTILITY** (la barata; MARKETING cuesta más y a un aviso escolar se le
 * puede negar). Idioma `es_MX`. Las tres variables van SIEMPRE en el mismo
 * orden: {{1}} plantel, {{2}} alumno, {{3}} detalle. El texto exacto propuesto
 * de cada una está en `textoParaAprobacion`.
 *
 * Meta rechaza el envío si una variable trae saltos de línea, tabuladores o
 * cuatro espacios seguidos: por eso `variableSegura`. Y rechaza la plantilla
 * en la revisión si el cuerpo empieza o termina en una variable: por eso
 * todas abren con «Aviso de» y cierran con una frase.
 */
export type PlantillaWhatsApp = {
  /** Nombre exacto con el que se da de alta en Meta. Minúsculas y guion bajo. */
  nombre: string;
  /** Código de idioma de la plantilla aprobada. */
  idioma: string;
  /** UTILITY es la tarifa de servicio; un aviso escolar no es marketing. */
  categoria: 'UTILITY';
  /** Qué significa cada {{n}}, en orden. */
  variables: readonly ['plantel', 'alumno', 'detalle'];
  /** Cuerpo que se manda a aprobación, para que quede escrito en el repo. */
  textoParaAprobacion: string;
};

const VARIABLES = ['plantel', 'alumno', 'detalle'] as const;

function plantilla(
  nombre: string,
  textoParaAprobacion: string,
): PlantillaWhatsApp {
  return {
    nombre,
    idioma: 'es_MX',
    categoria: 'UTILITY',
    variables: VARIABLES,
    textoParaAprobacion,
  };
}

/**
 * `null` = ese tipo NO va por WhatsApp.
 *
 * No es un pendiente: es una decisión de costo. 200 familias con un aviso de
 * entrada diario son 4,000 mensajes al mes, y a precio de utilidad de Meta en
 * México eso se come una parte visible de los $300 anuales por niño. Entrada y
 * salida sí tienen plantilla porque un colegio puede querer pagarlas, pero no
 * están en los canales por omisión (ver `avisos/politica-canal.ts`). Tarea,
 * calificación y boleta no tienen plantilla: no urgen y el portal y el correo
 * las cubren gratis.
 */
export const PLANTILLAS_WHATSAPP: Record<TipoAviso, PlantillaWhatsApp | null> = {
  INASISTENCIA: plantilla(
    'acceso_escuelas_inasistencia',
    'Aviso de {{1}}: {{2}} no registró entrada al plantel hoy. {{3}} Si ya reportaste la falta, puedes ignorar este mensaje.',
  ),
  ENTRADA: plantilla(
    'acceso_escuelas_entrada',
    'Aviso de {{1}}: {{2}} registró su entrada al plantel. {{3}} Consulta el detalle en el portal familia.',
  ),
  SALIDA: plantilla(
    'acceso_escuelas_salida',
    'Aviso de {{1}}: {{2}} registró su salida del plantel. {{3}} Consulta el detalle en el portal familia.',
  ),
  COBRO: plantilla(
    'acceso_escuelas_cobro',
    'Aviso de {{1}}: hay un cargo pendiente de {{2}}. {{3}} Consulta el detalle en el portal familia.',
  ),
  CONSENTIMIENTO: plantilla(
    'acceso_escuelas_consentimiento',
    'Aviso de {{1}}: falta tu autorización para {{2}}. {{3}} Puedes firmarla en el portal familia.',
  ),
  REUNION: plantilla(
    'acceso_escuelas_reunion',
    'Aviso de {{1}}: hay una reunión relacionada con {{2}}. {{3}} Consulta el detalle en el portal familia.',
  ),
  TAREA: null,
  CALIFICACION: null,
  BOLETA: null,
  CONDUCTA: null,
  // Sin WhatsApp: no hay plantilla aprobada y un mensaje directo nunca lleva su contenido fuera del portal.
  COMUNICADO: null,
  MENSAJE: null,
  DIGEST_SEMANAL: plantilla(
    'acceso_escuelas_digest_semanal',
    'Aviso de {{1}}: resumen semanal de {{2}}. {{3}} Consulta el detalle en el portal familia.',
  ),
  // Nuevos del 07-12-2026: esperan alta y aprobación en Meta (ver `PLANTILLAS_EN_REVISION`).
  FALTA_A_CLASE: null,
  RESUMEN_DIARIO: null,
};

/**
 * Versiones nuevas que esperan la aprobación de Meta.
 *
 * Una plantilla aprobada no se edita: se da de alta otra con nombre nuevo y, mientras Meta la revisa, se sigue
 * mandando la anterior. Para pasar a la nueva no hace falta tocar código: se agrega su nombre a la variable de
 * entorno `WHATSAPP_PLANTILLAS_APROBADAS` (separados por comas) cuando Meta la marque «Activa».
 *
 * Decisión de Adam (06-12-2026): la de inasistencia deja de decir «si ya reportaste la falta». La puerta solo sabe
 * que no hay registro de entrada; la falta la decide el maestro al pasar lista.
 */
export const PLANTILLAS_EN_REVISION: Partial<Record<TipoAviso, PlantillaWhatsApp>> = {
  INASISTENCIA: plantilla(
    'acceso_escuelas_inasistencia_v2',
    'Aviso de {{1}}: hoy no tenemos registro de entrada de {{2}} al plantel. {{3}} Si ya avisaste a la escuela, puedes ignorar este mensaje.',
  ),
  // Tanda 1 (07-12-2026). El {{3}} dice a qué hora entró y en qué clase lo marcaron ausente.
  FALTA_A_CLASE: plantilla(
    'acceso_escuelas_falta_a_clase',
    'Aviso de {{1}}: {{2}} registró su entrada al plantel, pero no está en una de sus clases. {{3}} La prefectura ya está enterada.',
  ),
  RESUMEN_DIARIO: plantilla(
    'acceso_escuelas_resumen_diario',
    'Aviso de {{1}}: resumen del día de {{2}}. {{3}} Consulta el detalle en el portal familia.',
  ),
};

/** Lee `WHATSAPP_PLANTILLAS_APROBADAS` («a,b , c» → ['a','b','c']). */
export function nombresAprobados(valor: string | undefined | null): string[] {
  return (valor ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * La plantilla con la que sale un aviso: la versión nueva si ya está en `aprobadas`, si no la de siempre.
 * Sin `aprobadas` se comporta como antes.
 */
export function plantillaPara(tipo: TipoAviso, aprobadas: readonly string[] = []): PlantillaWhatsApp | null {
  const nueva = PLANTILLAS_EN_REVISION[tipo];
  if (nueva && aprobadas.includes(nueva.nombre)) return nueva;
  return PLANTILLAS_WHATSAPP[tipo] ?? null;
}

/**
 * Un tipo cuya única plantilla está en revisión cuenta como «con plantilla» en cuanto su nombre aparece en
 * `WHATSAPP_PLANTILLAS_APROBADAS`, igual que la toma el adaptador. Sin eso, aprobarla en Meta no bastaría: la
 * política de canal seguiría saltándose WhatsApp para ese tipo.
 */
export function tipoTienePlantilla(
  tipo: TipoAviso,
  aprobadas: readonly string[] = nombresAprobados(process.env.WHATSAPP_PLANTILLAS_APROBADAS),
): boolean {
  return plantillaPara(tipo, aprobadas) !== null;
}

/** Los tipos que sí pueden salir por WhatsApp, para mensajes de error útiles. */
export function tiposConPlantilla(): TipoAviso[] {
  return (Object.keys(PLANTILLAS_WHATSAPP) as TipoAviso[]).filter((t) =>
    tipoTienePlantilla(t),
  );
}

/**
 * Meta rechaza el mensaje completo (error 132000 y parientes) si un parámetro
 * trae `\n`, `\t` o cuatro espacios seguidos. Un `cuerpo` de aviso con salto
 * de línea es lo normal, así que hay que aplanarlo antes de mandarlo.
 * Se recorta a 900 caracteres: el cuerpo de una plantilla admite 1024.
 */
export function variableSegura(texto: string): string {
  const plano = (texto ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{4,}/g, ' ')
    .trim();
  return (plano.length > 0 ? plano : '—').slice(0, 900);
}

/**
 * Las tres variables del mensaje, en orden.
 *
 * Ninguna lleva CURP, teléfono ni nada más del menor que su nombre de pila:
 * WhatsApp es un tercero y el aviso habla de un niño.
 */
export function variablesDe(msg: MensajeAviso): [string, string, string] {
  return [
    variableSegura(msg.plantel ?? 'Tu colegio'),
    variableSegura(msg.alumno ?? 'tu familia'),
    variableSegura(msg.cuerpo),
  ];
}
