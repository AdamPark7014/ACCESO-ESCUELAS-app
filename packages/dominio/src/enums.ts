/**
 * Enumeraciones del dominio escolar.
 *
 * Copia literal de los `enum` de `apps/api/prisma/schema.prisma`. Se copian y
 * no se importan de `@prisma/client` por dos razones: el cliente generado no
 * se versiona, y el navegador no debe arrastrar el runtime de Prisma para
 * pintar un desplegable.
 *
 * Que no se desincronicen no es un acto de fe: `enums.spec.ts` lee el schema
 * y compara miembro por miembro. Si alguien agrega un estado en Prisma y no
 * aquí, la prueba falla.
 *
 * Cada enum va como objeto congelado + tipo del mismo nombre: el objeto sirve
 * para poblar filtros y `<select>`, el tipo para anotar. Es el mismo patrón
 * que genera Prisma, así que el código de la API y el de la web se leen igual.
 */

function enumerar<const T extends readonly string[]>(valores: T) {
  return Object.freeze(Object.fromEntries(valores.map((v) => [v, v])) as { [K in T[number]]: K });
}

export const ROLES_USUARIO = [
  'SUPER_ADMIN',
  'ADMIN',
  'DIRECTOR',
  'DOCENTE',
  'TUTOR',
  'OPERADOR',
  'RECEPCION',
  'ALUMNO',
  'PREFECTO',
  'ORIENTADOR',
  'CONTROL_ESCOLAR',
  'CAJA',
  'RECTOR',
  'DIRECTOR_ACADEMICO',
] as const;
export type RolUsuario = (typeof ROLES_USUARIO)[number];
export const RolUsuario = enumerar(ROLES_USUARIO);

export const NIVELES_ESCOLARES = [
  'PREESCOLAR',
  'PRIMARIA',
  'SECUNDARIA',
  'PREPARATORIA',
  'UNIVERSIDAD',
] as const;
export type NivelEscolar = (typeof NIVELES_ESCOLARES)[number];
export const NivelEscolar = enumerar(NIVELES_ESCOLARES);

export const ESTADOS_CARGO = ['PENDIENTE', 'PAGADO', 'CONDONADO', 'VENCIDO'] as const;
export type EstadoCargo = (typeof ESTADOS_CARGO)[number];
export const EstadoCargo = enumerar(ESTADOS_CARGO);

export const QUIENES_PAGAN = ['ESCUELA', 'FAMILIA'] as const;
export type QuienPaga = (typeof QUIENES_PAGAN)[number];
export const QuienPaga = enumerar(QUIENES_PAGAN);

export const SENTIDOS_PASO = ['ENTRADA', 'SALIDA', 'DESCONOCIDO'] as const;
export type SentidoPaso = (typeof SENTIDOS_PASO)[number];
export const SentidoPaso = enumerar(SENTIDOS_PASO);

export const TIPOS_ARCO = ['ACCESO', 'RECTIFICACION', 'CANCELACION', 'OPOSICION'] as const;
export type TipoArco = (typeof TIPOS_ARCO)[number];
export const TipoArco = enumerar(TIPOS_ARCO);

export const ESTADOS_ARCO = ['RECIBIDA', 'EN_TRAMITE', 'CONCEDIDA', 'NEGADA', 'EJECUTADA'] as const;
export type EstadoArco = (typeof ESTADOS_ARCO)[number];
export const EstadoArco = enumerar(ESTADOS_ARCO);

export const PROPOSITOS_CONSENTIMIENTO = [
  'FACIAL_BIOMETRICO',
  'IMAGEN_ALUMNO',
  'COMUNICACIONES',
  'LMS',
  'ANALITICA',
  'CUENTA_ALUMNO',
  'DATOS_SALUD',
] as const;
export type PropositoConsentimiento = (typeof PROPOSITOS_CONSENTIMIENTO)[number];
export const PropositoConsentimiento = enumerar(PROPOSITOS_CONSENTIMIENTO);

export const ESTADOS_CONSENTIMIENTO = ['OTORGADO', 'REVOCADO'] as const;
export type EstadoConsentimiento = (typeof ESTADOS_CONSENTIMIENTO)[number];
export const EstadoConsentimiento = enumerar(ESTADOS_CONSENTIMIENTO);

export const MEDIOS_CONSENTIMIENTO = [
  'FIRMA_ELECTRONICA',
  'FIRMA_AUTOGRAFA',
  'PORTAL_TUTOR',
] as const;
export type MedioConsentimiento = (typeof MEDIOS_CONSENTIMIENTO)[number];
export const MedioConsentimiento = enumerar(MEDIOS_CONSENTIMIENTO);

// `PUSH` va al final porque el orden de esta copia tiene que ser el mismo que
// el del enum de Prisma, y en Postgres un valor de enum solo se puede agregar
// al final sin reescribir el tipo. Este arreglo NO es el orden de entrega: ese
// lo decide `avisos/politica-canal.ts`.
export const CANALES_NOTIFICACION = ['INAPP', 'WHATSAPP', 'SMS', 'CORREO', 'PUSH'] as const;
export type CanalNotificacion = (typeof CANALES_NOTIFICACION)[number];
export const CanalNotificacion = enumerar(CANALES_NOTIFICACION);

export const TIPOS_NOTIFICACION = [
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
  // Un comunicado de la escuela: lleva al registro exacto (`Notificacion.comunicadoId`).
  'COMUNICADO',
  // «Tienes un mensaje nuevo»: nunca lleva el contenido del mensaje.
  'MENSAJE',
  // «Entró a la escuela, pero no está en una de sus clases» (torniquete × pase de lista).
  'FALTA_A_CLASE',
  // El resumen de las 7 pm a la familia.
  'RESUMEN_DIARIO',
] as const;
export type TipoNotificacion = (typeof TIPOS_NOTIFICACION)[number];
export const TipoNotificacion = enumerar(TIPOS_NOTIFICACION);

export const ESTADOS_AVISO = ['PENDIENTE', 'ENVIADO', 'FALLIDO', 'DESCARTADO'] as const;
export type EstadoAviso = (typeof ESTADOS_AVISO)[number];
export const EstadoAviso = enumerar(ESTADOS_AVISO);

export const TIPOS_DIA_NO_LABORABLE = [
  'FESTIVO_OFICIAL',
  'VACACIONES',
  'CONSEJO_TECNICO',
  'SUSPENSION',
  'ASUETO_DEL_PLANTEL',
] as const;
export type TipoDiaNoLaborable = (typeof TIPOS_DIA_NO_LABORABLE)[number];
export const TipoDiaNoLaborable = enumerar(TIPOS_DIA_NO_LABORABLE);

export const CUENTAS_INTENTO = ['ULTIMO', 'MEJOR', 'PROMEDIO'] as const;
export type CuentaIntento = (typeof CUENTAS_INTENTO)[number];
export const CuentaIntento = enumerar(CUENTAS_INTENTO);

export const TIPOS_ENTREGA = ['ARCHIVO', 'TEXTO', 'AMBOS', 'PAPEL'] as const;
export type TipoEntrega = (typeof TIPOS_ENTREGA)[number];
export const TipoEntrega = enumerar(TIPOS_ENTREGA);

export const ESTADOS_INTENTO = ['ENVIADO', 'DEVUELTO', 'CALIFICADO'] as const;
export type EstadoIntento = (typeof ESTADOS_INTENTO)[number];
export const EstadoIntento = enumerar(ESTADOS_INTENTO);

export const REVISIONES_ARCHIVO = ['LIMPIO', 'SIN_REVISAR'] as const;
export type RevisionArchivo = (typeof REVISIONES_ARCHIVO)[number];
export const RevisionArchivo = enumerar(REVISIONES_ARCHIVO);

export const CUANDO_RESPUESTAS = ['AL_ENVIAR', 'AL_CERRAR', 'NUNCA'] as const;
export type CuandoRespuestas = (typeof CUANDO_RESPUESTAS)[number];
export const CuandoRespuestas = enumerar(CUANDO_RESPUESTAS);

/** Exámenes (07-12-2026): qué tan cerrado va, qué pasa si sale y dificultad del banco. */
export const NIVELES_EXAMEN = ['ABIERTO', 'VIGILADO', 'BLOQUEADO', 'BLOQUEADO_SALON'] as const;
export type NivelExamen = (typeof NIVELES_EXAMEN)[number];
export const NivelExamen = enumerar(NIVELES_EXAMEN);

export const AL_SALIR_EXAMEN = ['PAUSAR', 'ANOTAR', 'ENTREGAR'] as const;
export type AlSalirExamen = (typeof AL_SALIR_EXAMEN)[number];
export const AlSalirExamen = enumerar(AL_SALIR_EXAMEN);

export const DIFICULTADES_PREGUNTA = ['FACIL', 'MEDIA', 'DIFICIL'] as const;
export type DificultadPregunta = (typeof DIFICULTADES_PREGUNTA)[number];
export const DificultadPregunta = enumerar(DIFICULTADES_PREGUNTA);

export const TIPOS_TOKEN_ACCESO = ['INVITACION', 'RECUPERACION', 'SOPORTE'] as const;
export type TipoTokenAcceso = (typeof TIPOS_TOKEN_ACCESO)[number];
export const TipoTokenAcceso = enumerar(TIPOS_TOKEN_ACCESO);

export const PAPELES_ALCANCE = [
  'COORDINADOR_NIVEL',
  'TITULAR_GRUPO',
  'COORDINADOR_PROGRAMA',
] as const;
export type PapelAlcance = (typeof PAPELES_ALCANCE)[number];
export const PapelAlcance = enumerar(PAPELES_ALCANCE);

export const PAPELES_DOCENTE = ['TITULAR', 'AUXILIAR', 'SUPLENTE'] as const;
export type PapelDocente = (typeof PAPELES_DOCENTE)[number];
export const PapelDocente = enumerar(PAPELES_DOCENTE);

export const PROVEEDORES_PAGO = ['STRIPE', 'MERCADOPAGO', 'DEMO'] as const;
export type ProveedorPago = (typeof PROVEEDORES_PAGO)[number];
export const ProveedorPago = enumerar(PROVEEDORES_PAGO);

export const ESTADOS_PAGO_INTENTO = [
  'CREADO',
  'PENDIENTE',
  'PAGADO',
  'FALLIDO',
  'CANCELADO',
] as const;
export type EstadoPagoIntento = (typeof ESTADOS_PAGO_INTENTO)[number];
export const EstadoPagoIntento = enumerar(ESTADOS_PAGO_INTENTO);

export const POLITICAS_COBRO = ['ESCUELA', 'FAMILIA', 'HIBRIDO'] as const;
export type PoliticaCobro = (typeof POLITICAS_COBRO)[number];
export const PoliticaCobro = enumerar(POLITICAS_COBRO);

export const TIPOS_PERSONA = ['ALUMNO', 'DOCENTE', 'STAFF'] as const;
export type TipoPersona = (typeof TIPOS_PERSONA)[number];
export const TipoPersona = enumerar(TIPOS_PERSONA);

export const ESTADOS_VISITA = [
  'PROGRAMADA',
  'ACTIVA',
  'CONSUMIDA',
  'CANCELADA',
  'EXPIRADA',
] as const;
export type EstadoVisita = (typeof ESTADOS_VISITA)[number];
export const EstadoVisita = enumerar(ESTADOS_VISITA);

// ───────────────────────────────────────────────────────────────────────────
// Uniones que NO existen en Prisma pero sí viajan en las respuestas. Se
// calculan en el dominio del API y llegan al navegador tal cual.
// ───────────────────────────────────────────────────────────────────────────

/**
 * Salud de un lector, deducida del tráfico (no hay latido por dispositivo).
 * SILENCIOSA solo aparece si el resto del plantel sí está registrando pasos:
 * de noche nadie está mudo, está cerrado.
 * Origen: `apps/api/src/escuela/dominio/salud-puertas.ts`.
 */
export const ESTADOS_PUERTA = ['ACTIVA', 'SILENCIOSA', 'SIN_DATOS'] as const;
export type EstadoPuerta = (typeof ESTADOS_PUERTA)[number];
export const EstadoPuerta = enumerar(ESTADOS_PUERTA);

/**
 * Por qué NO se puede enrolar o usar el rostro de un menor.
 * Origen: `apps/api/src/escuela/dominio/consentimiento.ts`.
 */
export const MOTIVOS_BLOQUEO = [
  'SIN_AVISO_VIGENTE',
  'SIN_CONSENTIMIENTO',
  'REVOCADO',
  'AVISO_DESACTUALIZADO',
  'TUTOR_NO_PUEDE_CONSENTIR',
  'BIOMETRICO_NO_ESCRITO',
] as const;
export type MotivoBloqueo = (typeof MOTIVOS_BLOQUEO)[number];
export const MotivoBloqueo = enumerar(MOTIVOS_BLOQUEO);

/**
 * Decisiones del motor de acceso. Salir NUNCA se niega (ADR-0010).
 * Origen: `apps/api/src/escuela/dominio/acceso.ts`.
 */
export const CODIGOS_ACCESO = [
  'PERMITIDO',
  'ALUMNO_INACTIVO',
  'DISPOSITIVO_CAIDO',
  'FACIAL_SIN_CONSENTIMIENTO',
  'PREESCOLAR_REQUIERE_ALTERNA',
  'REENROLAMIENTO_REQUERIDO',
  'ANTIPASSBACK',
] as const;
export type CodigoAcceso = (typeof CODIGOS_ACCESO)[number];
export const CodigoAcceso = enumerar(CODIGOS_ACCESO);

export const CLASIFICACIONES_PASO = ['ENTRADA', 'RETARDO', 'SALIDA', 'NINGUNA'] as const;
export type ClasificacionPaso = (typeof CLASIFICACIONES_PASO)[number];
export const ClasificacionPaso = enumerar(CLASIFICACIONES_PASO);

/**
 * De dónde salió un marcaje de asistencia.
 * Origen: `AsistenciaMarcaje.origen` en `schema.prisma`.
 *
 * La regla que hay que respetar al pintarlo: la asistencia (¿vino?) se cuenta
 * con todos los orígenes; la puntualidad (¿a qué hora?) solo con TORNIQUETE.
 * Un marcaje MANUAL lo tecleó una persona a la hora que recuerda, y sumarlo a
 * un informe de puntualidad lo hace mentir justo los días en que el lector
 * falló — que son los días en que alguien va a mirarlo.
 */
export const ORIGENES_MARCAJE = ['TORNIQUETE', 'MANUAL', 'IMPORTADO'] as const;
export type OrigenMarcaje = (typeof ORIGENES_MARCAJE)[number];
export const OrigenMarcaje = enumerar(ORIGENES_MARCAJE);

/**
 * Orquestación de acceso: lo que puede hacer una regla del plantel.
 * Origen: `ReglaAcceso.efecto` en `schema.prisma`; el evaluador vive en
 * `apps/api/src/escuela/dominio/orquestacion.ts`. Ninguno cierra una salida
 * (ADR-0010): lo más fuerte es una alerta para que un adulto mire.
 */
export const EFECTOS_REGLA_ACCESO = [
  'TOLERANCIA_ENTRADA',
  'EXIMIR_RETARDO',
  'ALERTA_SALIDA',
  'AUTORIZAR_SALIDA',
  'ALERTA_PASO',
  'SILENCIAR_AVISO_TUTOR',
] as const;
export type EfectoReglaAcceso = (typeof EFECTOS_REGLA_ACCESO)[number];
export const EfectoReglaAcceso = enumerar(EFECTOS_REGLA_ACCESO);

export const SENTIDOS_REGLA_ACCESO = ['ENTRADA', 'SALIDA', 'CUALQUIERA'] as const;
export type SentidoReglaAcceso = (typeof SENTIDOS_REGLA_ACCESO)[number];
export const SentidoReglaAcceso = enumerar(SENTIDOS_REGLA_ACCESO);

export const CALENDARIOS_REGLA_ACCESO = [
  'SIEMPRE',
  'SOLO_LABORABLES',
  'SOLO_NO_LABORABLES',
] as const;
export type CalendarioReglaAcceso = (typeof CALENDARIOS_REGLA_ACCESO)[number];
export const CalendarioReglaAcceso = enumerar(CALENDARIOS_REGLA_ACCESO);

export const SEVERIDADES_ALERTA = ['INFO', 'ATENCION', 'URGENTE'] as const;
export type SeveridadAlerta = (typeof SEVERIDADES_ALERTA)[number];
export const SeveridadAlerta = enumerar(SEVERIDADES_ALERTA);

export const ESTADOS_ALERTA_ACCESO = ['ABIERTA', 'ATENDIDA', 'DESCARTADA'] as const;
export type EstadoAlertaAcceso = (typeof ESTADOS_ALERTA_ACCESO)[number];
export const EstadoAlertaAcceso = enumerar(ESTADOS_ALERTA_ACCESO);

/**
 * Por qué un tutor no puede entregar una tarea.
 * Origen: `apps/api/src/escuela/dominio/lms.ts`.
 */
export type VeredictoEntregaTutor =
  { ok: true } | { ok: false; codigo: 'TUTOR_SIN_EXPEDIENTE' | 'ALUMNO_NO_VINCULADO' };

export const TIPOS_CONCEPTO = [
  'COLEGIATURA',
  'INSCRIPCION',
  'REINSCRIPCION',
  'MATERIALES',
  'UNIFORME',
  'TRANSPORTE',
  'EXAMEN',
  'OTRO',
] as const;
export type TipoConcepto = (typeof TIPOS_CONCEPTO)[number];
export const TipoConcepto = enumerar(TIPOS_CONCEPTO);

export const ESTADOS_CARGO_FAMILIA = ['PENDIENTE', 'PAGADO', 'CANCELADO', 'CONDONADO'] as const;
export type EstadoCargoFamilia = (typeof ESTADOS_CARGO_FAMILIA)[number];
export const EstadoCargoFamilia = enumerar(ESTADOS_CARGO_FAMILIA);

export const RECARGO_MODOS = ['NINGUNO', 'FIJO', 'PORCENTAJE'] as const;
export type RecargoModo = (typeof RECARGO_MODOS)[number];
export const RecargoModo = enumerar(RECARGO_MODOS);

export const MEDIOS_PAGO_COLEGIO = [
  'STRIPE',
  'MERCADOPAGO',
  'EFECTIVO',
  'TRANSFERENCIA',
  'TERMINAL',
] as const;
export type MedioPagoColegio = (typeof MEDIOS_PAGO_COLEGIO)[number];
export const MedioPagoColegio = enumerar(MEDIOS_PAGO_COLEGIO);

export const ESTADOS_PAGO_COLEGIO = ['PENDIENTE', 'PAGADO', 'CANCELADO', 'FALLIDO', 'ANULADO'] as const;
export type EstadoPagoColegio = (typeof ESTADOS_PAGO_COLEGIO)[number];
export const EstadoPagoColegio = enumerar(ESTADOS_PAGO_COLEGIO);

/** El punto de la revisión de un justificante: vale solo el APROBADO (Adam, 05-12-2026, e). */
export const ESTADOS_JUSTIFICANTE = ['PENDIENTE', 'APROBADO', 'RECHAZADO'] as const;
export type EstadoJustificante = (typeof ESTADOS_JUSTIFICANTE)[number];
export const EstadoJustificante = enumerar(ESTADOS_JUSTIFICANTE);

/**
 * Por qué faltó el alumno, en una lista CERRADA (Adam, 05-12-2026, e). El texto libre de un justificante suele ser
 * un dato de salud de un menor: la categoría es lo que lee todo el que ve el expediente, y lo que cuente la familia
 * va aparte, en una nota reservada que no entra en la bitácora ni en los avisos.
 */
export const CATEGORIAS_JUSTIFICANTE = ['ENFERMEDAD', 'CITA_MEDICA', 'OTRO'] as const;
export type CategoriaJustificante = (typeof CATEGORIAS_JUSTIFICANTE)[number];
export const CategoriaJustificante = enumerar(CATEGORIAS_JUSTIFICANTE);

export const ESTADOS_CUENTA_COBRO = ['PENDIENTE', 'ACTIVA', 'RESTRINGIDA', 'DESCONECTADA'] as const;
export type EstadoCuentaCobro = (typeof ESTADOS_CUENTA_COBRO)[number];
export const EstadoCuentaCobro = enumerar(ESTADOS_CUENTA_COBRO);

export const TIPOS_INCIDENCIA = ['CONDUCTA', 'ACOSO', 'DANO_MATERIAL', 'ACADEMICA', 'SALUD', 'OTRA'] as const;
export type TipoIncidencia = (typeof TIPOS_INCIDENCIA)[number];
export const TipoIncidencia = enumerar(TIPOS_INCIDENCIA);

export const GRAVEDADES_INCIDENCIA = ['LEVE', 'MODERADA', 'GRAVE'] as const;
export type GravedadIncidencia = (typeof GRAVEDADES_INCIDENCIA)[number];
export const GravedadIncidencia = enumerar(GRAVEDADES_INCIDENCIA);

export const ESTADOS_INCIDENCIA = ['ABIERTA', 'EN_SEGUIMIENTO', 'CERRADA'] as const;
export type EstadoIncidencia = (typeof ESTADOS_INCIDENCIA)[number];
export const EstadoIncidencia = enumerar(ESTADOS_INCIDENCIA);

export const ESTADOS_ASISTENCIA_CLASE = ['PRESENTE', 'RETARDO', 'FALTA', 'JUSTIFICADA'] as const;
export type EstadoAsistenciaClase = (typeof ESTADOS_ASISTENCIA_CLASE)[number];
export const EstadoAsistenciaClase = enumerar(ESTADOS_ASISTENCIA_CLASE);

/** A dónde va un comunicado (decisión de Adam, 05-12-2026 19:59 UTC). */
export const TIPOS_DESTINO_COMUNICADO = ['PLANTEL', 'NIVEL', 'PROGRAMA', 'GRUPO', 'CURSO'] as const;
export type TipoDestinoComunicado = (typeof TIPOS_DESTINO_COMUNICADO)[number];
export const TipoDestinoComunicado = enumerar(TIPOS_DESTINO_COMUNICADO);

/** Los dos lados de una conversación directa: el maestro y la familia. */
export const LADOS_CONVERSACION = ['DOCENTE', 'TUTOR'] as const;
export type LadoConversacion = (typeof LADOS_CONVERSACION)[number];
export const LadoConversacion = enumerar(LADOS_CONVERSACION);

/** Por qué se abre una conversación a la dirección: un reporte de alguno de los dos lados o una alerta. */
export const ORIGENES_REPORTE_CONVERSACION = ['REPORTE', 'ALERTA'] as const;
export type OrigenReporteConversacion = (typeof ORIGENES_REPORTE_CONVERSACION)[number];
export const OrigenReporteConversacion = enumerar(ORIGENES_REPORTE_CONVERSACION);

export const ESTADOS_REPORTE_CONVERSACION = ['ABIERTO', 'ATENDIDO'] as const;
export type EstadoReporteConversacion = (typeof ESTADOS_REPORTE_CONVERSACION)[number];
export const EstadoReporteConversacion = enumerar(ESTADOS_REPORTE_CONVERSACION);

/** Plantilla de institución con la que se da de alta una escuela (alta sin código, 07-12-2026). */
export const TIPOS_INSTITUCION = [
  'PREESCOLAR_PRIMARIA',
  'SECUNDARIA',
  'PREPA_SEMESTRAL',
  'UNIVERSIDAD',
  'MIXTA',
] as const;
export type TipoInstitucion = (typeof TIPOS_INSTITUCION)[number];
export const TipoInstitucion = enumerar(TIPOS_INSTITUCION);

/** Quién llena las listas de un nivel: el grupo (kínder a prepa) o el alumno materia por materia (universidad). */
export const ORGANIZACIONES_NIVEL = ['GRUPO_FIJO', 'OFERTA_LIBRE'] as const;
export type OrganizacionNivel = (typeof ORGANIZACIONES_NIVEL)[number];
export const OrganizacionNivel = enumerar(ORGANIZACIONES_NIVEL);

export const PERIODICIDADES = ['ANUAL', 'SEMESTRAL', 'CUATRIMESTRAL'] as const;
export type Periodicidad = (typeof PERIODICIDADES)[number];
export const Periodicidad = enumerar(PERIODICIDADES);

/**
 * Calendario al que pertenece un ciclo escolar (decisión de Adam del 05-12-2026: cada calendario por separado).
 * ESCOLAR_SEP: preescolar a prepa, ciclo SEP anual. SUPERIOR: universidad, con sus semestres o cuatrimestres.
 * GUARDERIA: lactantes y maternal (reservado; su nivel llega con el spec de guardería).
 */
export const CALENDARIOS = ['ESCOLAR_SEP', 'SUPERIOR', 'GUARDERIA'] as const;
export type Calendario = (typeof CALENDARIOS)[number];
export const Calendario = enumerar(CALENDARIOS);

/** Cuánta IA admite una tarea (Tanda 3). El servidor da la regla en palabras; nunca un «% hecho con IA». */
export const NIVELES_IA = ['SIN_IA', 'IDEAS', 'EDICION', 'LIBRE'] as const;
export type NivelIA = (typeof NIVELES_IA)[number];
export const NivelIA = enumerar(NIVELES_IA);

/** En qué va la defensa oral corta de una entrega. */
export const ESTADOS_DEFENSA = ['PROPUESTA', 'PEDIDA_AUDIO', 'RESPONDIDA', 'HECHA_EN_CLASE'] as const;
export type EstadoDefensa = (typeof ESTADOS_DEFENSA)[number];
export const EstadoDefensa = enumerar(ESTADOS_DEFENSA);

/** En qué va una sección (curso) del ciclo (bloque 3). Las de grupo fijo nacen publicadas. */
export const ESTADOS_CURSO = ['PROPUESTA', 'APROBADA', 'PUBLICADA', 'CERRADA', 'CANCELADA'] as const;
export type EstadoCurso = (typeof ESTADOS_CURSO)[number];
export const EstadoCurso = enumerar(ESTADOS_CURSO);

/** Quién inscribió al alumno en la sección: la regla de grupo fijo, el alumno mismo o control escolar. */
export const ORIGENES_INSCRIPCION = ['GRUPO', 'ALUMNO', 'CONTROL_ESCOLAR'] as const;
export type OrigenInscripcion = (typeof ORIGENES_INSCRIPCION)[number];
export const OrigenInscripcion = enumerar(ORIGENES_INSCRIPCION);

/** Si el alumno está hoy en la sección, la dejó (la fila queda como historia) o espera lugar. */
export const ESTADOS_INSCRIPCION = ['INSCRITO', 'BAJA', 'LISTA_ESPERA'] as const;
export type EstadoInscripcion = (typeof ESTADOS_INSCRIPCION)[number];
export const EstadoInscripcion = enumerar(ESTADOS_INSCRIPCION);

/** Por qué un alumno no puede inscribirse (bloque 5). ADEUDO lo pone y lo quita solo el sistema. */
export const MOTIVOS_BLOQUEO_INSCRIPCION = ['ADEUDO', 'DOCUMENTOS', 'ACADEMICO', 'OTRO'] as const;
export type MotivoBloqueoInscripcion = (typeof MOTIVOS_BLOQUEO_INSCRIPCION)[number];
export const MotivoBloqueoInscripcion = enumerar(MOTIVOS_BLOQUEO_INSCRIPCION);
