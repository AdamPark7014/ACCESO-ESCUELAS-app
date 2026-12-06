/**
 * Las filas tal como llegan por HTTP.
 *
 * REGLA QUE NO SE PUEDE OLVIDAR: **todas las fechas son `string` ISO-8601**,
 * no `Date`. `JSON.stringify` convierte los `DateTime` de Prisma a texto y
 * `fetch().json()` no los reconstruye. Tipar `Date` aquí sería mentir y el
 * primer `.getTime()` lo pagaría en runtime.
 *
 * Segunda regla: **aquí no hay biométricos**. `Persona` guarda el
 * `hctPersonId` y la fecha de enrolamiento; la plantilla facial vive en
 * Hik-Connect y nunca cruza esta frontera (ADR-0005 / LFPDPPP). Si alguna vez
 * ves un `photoData` en una respuesta, es un bug de seguridad, no un campo
 * que falte tipar.
 */

import type {
  CanalNotificacion,
  ClasificacionPaso,
  EstadoArco,
  EstadoCargo,
  EstadoConsentimiento,
  EstadoPagoIntento,
  EstadoVisita,
  MedioConsentimiento,
  NivelEscolar,
  OrigenMarcaje,
  PoliticaCobro,
  PropositoConsentimiento,
  ProveedorPago,
  QuienPaga,
  RolUsuario,
  SentidoPaso,
  TipoArco,
  TipoNotificacion,
  TipoPersona,
} from './enums';

/** Fecha-hora ISO-8601 en UTC, «2026-09-04T13:45:00.000Z». */
export type FechaIso = string;
/** Solo fecha, «2026-09-04», ya en la zona del colegio (ZONA_ESCOLAR). */
export type FechaCalendario = string;

// ─── Plantel ────────────────────────────────────────────────────────────────

export interface Tenant {
  id: string;
  slug: string;
  nombre: string;
  activo: boolean;
  creadoEn: FechaIso;
  politicaCobro: PoliticaCobro;
  montoAnualCentavos: number;
  moneda: string;
  marcaColorPrimario: string | null;
  marcaLogoUrl: string | null;
  marcaNombreCorto: string | null;
}

/** GET /tenants/:id/marca — lo que la interfaz necesita para pintarse. */
export interface MarcaColegio {
  tenantId: string;
  slug: string;
  nombre: string;
  /** «#1b4d3e» normalizado a minúsculas, o null si el colegio no la configuró. */
  marcaColorPrimario: string | null;
  /** URL https o data URI. Píntalo con <img>, nunca inyectando el SVG. */
  marcaLogoUrl: string | null;
  marcaNombreCorto: string | null;
}

export interface CicloEscolar {
  id: string;
  tenantId: string;
  nombre: string;
  inicia: FechaIso;
  termina: FechaIso;
  vigente: boolean;
}

export interface GrupoEscolar {
  id: string;
  tenantId: string;
  cicloId: string;
  nombre: string;
  nivel: NivelEscolar;
}

/** GET /tenants/:id/grupos — incluye el ciclo. */
export interface GrupoConCiclo extends GrupoEscolar {
  ciclo: CicloEscolar;
}

// ─── Personas y familia ─────────────────────────────────────────────────────

export interface Persona {
  id: string;
  hctPersonId: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  tenantId: string;
  tipo: TipoPersona;
  activo: boolean;
  creadoEn: FechaIso;
  consintioBiometricos: boolean;
  consintioBiometricosEn: FechaIso | null;
  /** Cuándo se enroló el rostro. NO es la plantilla: es solo la fecha. */
  rostroEnroladoEn: FechaIso | null;
  /** Ciclo del enrolamiento: caduca al cambiar de ciclo (ADR-0006). */
  rostroCicloId: string | null;
}

export interface Alumno {
  id: string;
  tenantId: string;
  personaId: string;
  familiaId: string;
  grupoId: string | null;
  nivel: NivelEscolar;
  curp: string | null;
  activo: boolean;
  /** QR o tarjeta: la terminal facial no alcanza a un niño de preescolar. */
  credencialAlterna: boolean;
  creadoEn: FechaIso;
}

export interface Familia {
  id: string;
  tenantId: string;
  nombre: string;
}

export interface Tutor {
  id: string;
  tenantId: string;
  familiaId: string;
  nombre: string;
  email: string;
  telefono: string | null;
}

export interface RelacionTutorAlumno {
  id: string;
  tutorId: string;
  alumnoId: string;
  parentesco: string;
  /** Solo quien puede consentir biométricos (madre/padre/tutor legal). */
  puedeConsentir: boolean;
}

export interface UsuarioPublico {
  id: string;
  email: string;
  nombre: string;
  rol: RolUsuario;
  activo: boolean;
  tenantId: string | null;
  tutorId: string | null;
}

// ─── Privacidad ─────────────────────────────────────────────────────────────

export interface AvisoPrivacidad {
  id: string;
  tenantId: string;
  version: string;
  hash: string;
  cuerpo: string;
  publicadoEn: FechaIso;
  vigente: boolean;
}

export interface Consentimiento {
  id: string;
  tenantId: string;
  alumnoId: string;
  tutorId: string;
  avisoId: string;
  /** Hash del aviso firmado. Si no coincide con el vigente, caducó. */
  avisoHash: string;
  proposito: PropositoConsentimiento;
  estado: EstadoConsentimiento;
  medio: MedioConsentimiento;
  otorgadoEn: FechaIso;
  revocadoEn: FechaIso | null;
}

export interface SolicitudArco {
  id: string;
  tenantId: string;
  /** Se pone en null cuando una CANCELACION se ejecuta y borra al alumno. */
  alumnoId: string | null;
  tutorId: string | null;
  tipo: TipoArco;
  estado: EstadoArco;
  recibidaEn: FechaIso;
  respondidaEn: FechaIso | null;
  ejecutadaEn: FechaIso | null;
  prorrogaUsada: boolean;
  motivoResolucion: string | null;
}

/** Conteos y huella de lo borrado. Nunca el contenido, nunca photoData. */
export interface ConstanciaCancelacion {
  id: string;
  solicitudId: string;
  huellaSha256: string;
  inventario: Record<string, number>;
  creadoEn: FechaIso;
}

// ─── Acceso y asistencia ────────────────────────────────────────────────────

export interface Sitio {
  id: string;
  hctAreaId: string;
  nombre: string;
  tenantId: string;
  sincronizado: FechaIso;
}

export interface Puerta {
  id: string;
  hctResourceId: string;
  nombre: string;
  deviceSerial: string | null;
  sitioId: string;
  /** Config local: HCT no reporta el sentido y la sync no lo pisa. */
  sentido: SentidoPaso;
  sincronizado: FechaIso;
}

export interface EventoAcceso {
  id: string;
  hctEventId: string;
  ocurrioEn: FechaIso;
  tipo: number | null;
  exitoso: boolean;
  personaId: string | null;
  puertaId: string | null;
  personaNombre: string | null;
  puertaNombre: string | null;
  crudo: unknown;
  recibidoEn: FechaIso;
}

export interface AsistenciaMarcaje {
  id: string;
  tenantId: string;
  alumnoId: string;
  eventoAccesoId: string | null;
  ocurrioEn: FechaIso;
  sentido: SentidoPaso;
  exitoso: boolean;
  /**
   * Veredicto del motor de acceso, congelado en el momento del paso.
   *
   * `null` NO es «puntual»: es «este marcaje nunca pasó por el motor», el
   * estado de todo lo anterior a que la jornada existiera como dato. Quien
   * pinte puntualidad tiene que distinguirlos, o inventará un plantel sin un
   * solo retardo. Se rellena con el endpoint de reclasificación.
   */
  clasificacion: ClasificacionPaso | null;  /**
   * Quién dejó el marcaje: el torniquete, un maestro a mano o una importación.
   * Solo `TORNIQUETE` trae una hora observada; en los otros dos la hora es la
   * del tecleo, así que no se enseña como «entró a las…» ni se juzga su
   * puntualidad. Opcional porque las respuestas viejas no lo traen: ausente
   * se lee como `TORNIQUETE`, igual que el `@default` de Prisma y que el móvil.
   */
  origen?: OrigenMarcaje;
}

/**
 * La jornada de un nivel. Las horas son «HH:MM» en la zona del plantel, que
 * viaja aparte en `JornadaDelPlantel.zona` — no las interpretes con la zona
 * del navegador.
 */
export interface JornadaEscolar {
  nivel: NivelEscolar;
  /** Primera hora en que el plantel espera alumnos. Informativa. */
  entradaDesde: string;
  /** A partir de aquí la entrada es RETARDO. Nunca se niega el paso. */
  entradaHasta: string;
  /** Anti-passback lógico en minutos; 0 lo apaga. */
  antiPassbackMin: number;
  /** `false` = son las horas de fábrica, nadie del colegio las ha revisado. */
  configurada: boolean;
  actualizadoEn: FechaIso | null;
}

export interface Visita {
  id: string;
  nombre: string;
  telefono: string | null;
  email: string | null;
  desde: FechaIso;
  hasta: FechaIso;
  aperturas: number;
  estado: EstadoVisita;
  hctTempAuthId: string | null;
  respaldoPin: string | null;
  tenantId: string;
  anfitrionId: string | null;
  creadoEn: FechaIso;
}

// ─── Cobranza ───────────────────────────────────────────────────────────────

export interface CargoPlataforma {
  id: string;
  tenantId: string;
  alumnoId: string;
  cicloId: string;
  quienPaga: QuienPaga;
  montoCentavos: number;
  moneda: string;
  estado: EstadoCargo;
  creadoEn: FechaIso;
  pagadoEn: FechaIso | null;
  motivoCondonacion: string | null;
  condonadoEn: FechaIso | null;
  condonadoPorId: string | null;
}

export interface PagoIntento {
  id: string;
  tenantId: string;
  cargoId: string;
  proveedor: ProveedorPago;
  estado: EstadoPagoIntento;
  idExterno: string | null;
  idempotencyKey: string;
  creadoEn: FechaIso;
}

// ─── Aula / LMS ─────────────────────────────────────────────────────────────

export interface Curso {
  id: string;
  tenantId: string;
  grupoId: string;
  nombre: string;
  docenteUsuarioId: string | null;
}

export interface Tarea {
  id: string;
  cursoId: string;
  titulo: string;
  descripcion: string;
  venceEn: FechaIso | null;
  rubricaId: string | null;
}

export interface Entrega {
  id: string;
  tareaId: string;
  alumnoId: string;
  enviadaEn: FechaIso;
  calificacion: number | null;
}

export interface MaterialCurso {
  id: string;
  cursoId: string;
  tareaId: string | null;
  titulo: string;
  /** Liga externa; vacía si el material es un archivo subido. */
  url: string;
  /** Archivo subido (cifrado en el almacén). Se baja por `GET materiales/:id/archivo`. */
  nombreArchivo?: string | null;
  tipoArchivo?: string | null;
  bytes?: number | null;
  creadoEn: FechaIso;
}

export interface NivelRubrica {
  id: string;
  criterioId: string;
  nombre: string;
  puntos: number;
  descripcion: string;
  orden: number;
}

export interface CriterioRubrica {
  id: string;
  rubricaId: string;
  nombre: string;
  maxPuntos: number;
  /** Solo cuando el servidor los incluye (bandeja de entregas, detalle de tarea). */
  niveles?: NivelRubrica[];
}

export interface Rubrica {
  id: string;
  tenantId: string;
  cursoId: string | null;
  nombre: string;
}

export interface RubricaConCriterios extends Rubrica {
  criterios: CriterioRubrica[];
}

export interface ComentarioTarea {
  id: string;
  tareaId: string;
  cuerpo: string;
  autorUsuarioId: string | null;
  autorTutorId: string | null;
  creadoEn: FechaIso;
}

export interface EventoCalendario {
  id: string;
  tenantId: string;
  /** null = evento de todo el plantel; el tutor también lo ve. */
  cursoId: string | null;
  titulo: string;
  inicia: FechaIso;
  termina: FechaIso;
}

export interface Calificacion {
  id: string;
  tenantId: string;
  alumnoId: string;
  cursoId: string;
  periodo: string;
  valor: number;
  comentario: string;
}

/** Fila congelada dentro de `Boleta.snapshot`. No afirma formato SEP. */
export interface EntradaSnapshotBoleta {
  cursoId: string;
  cursoNombre: string;
  valor: number;
  comentario: string;
}

export interface Boleta {
  id: string;
  tenantId: string;
  alumnoId: string;
  cicloId: string;
  periodo: string;
  publicada: boolean;
  publicadaEn: FechaIso | null;
  snapshot: EntradaSnapshotBoleta[];
}

// ─── Avisos ─────────────────────────────────────────────────────────────────

/**
 * El registro al que lleva un aviso académico (A-01): la tarea, la calificación
 * o la boleta exactas, no una lista. Solo los avisos de tarea, mensaje del
 * maestro, calificación y boleta lo traen; el resto va sin destino.
 */
export type DestinoAviso =
  | {
      tipo: 'TAREA';
      cursoId: string;
      tareaId: string;
      /** El aviso es un mensaje privado del maestro, no una tarea nueva. */
      mensaje: boolean;
    }
  | { tipo: 'CALIFICACION'; alumnoId: string; cursoId: string; tareaId: string }
  | { tipo: 'BOLETA'; boletaId: string; alumnoId: string }
  /** Un comunicado de la escuela (tipo COMUNICADO): abre ese comunicado en Mensajes. */
  | { tipo: 'COMUNICADO'; comunicadoId: string }
  /** Un mensaje directo (tipo MENSAJE): abre esa conversación, nunca con el contenido en el aviso. */
  | { tipo: 'CONVERSACION'; conversacionId: string };

export interface Notificacion {
  id: string;
  tenantId: string;
  /**
   * A quién va, si es a la familia. Un aviso va a un tutor O a un alumno con cuenta propia (A-01, migración
   * `20261205140000_aviso_para_alumno`, CHECK `Notificacion_un_destinatario`): exactamente uno de los dos.
   */
  tutorId: string | null;
  /** A quién va, si es al alumno con cuenta propia. */
  alumnoDestinoId?: string | null;
  canal: CanalNotificacion;
  tipo: TipoNotificacion;
  titulo: string;
  cuerpo: string;
  /** null = sin leer. Es el filtro del badge del portal familia. */
  leidaEn: FechaIso | null;
  enviadaEn: FechaIso | null;
  error: string | null;
  creadoEn: FechaIso;
  /** A qué registro lleva. Ausente en las filas que no son de este productor. */
  destino?: DestinoAviso | null;
}

export interface NivelAccesoLocal {
  id: string;
  tenantId: string;
  hctAccessLevelId: string;
  nombre: string;
}

export interface EntradaBitacora {
  id: string;
  ocurrioEn: FechaIso;
  usuarioId: string | null;
  usuarioEmail: string | null;
  usuarioRol: string | null;
  tenantId: string | null;
  accion: string;
  metodo: string;
  ruta: string;
  exito: boolean;
  codigo: number;
  duracionMs: number;
  /** Ya saneado: nunca contraseñas, tokens ni QRs. */
  detalle: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
}
