/**
 * Formas exactas que devuelven las pantallas críticas.
 *
 * Cada tipo está derivado del `include` de Prisma o del `return` del servicio
 * que lo produce, no de lo que uno se imagina que debería devolver. Junto a
 * cada uno va la ruta y el archivo del que sale: si cambias el servicio,
 * cambia el tipo, y al revés.
 */

import type {
  Alumno,
  AsistenciaMarcaje,
  Boleta,
  CargoPlataforma,
  CicloEscolar,
  ComentarioTarea,
  Consentimiento,
  ConstanciaCancelacion,
  Curso,
  Entrega,
  EventoCalendario,
  Familia,
  FechaCalendario,
  FechaIso,
  GrupoEscolar,
  JornadaEscolar,
  MaterialCurso,
  PagoIntento,
  Persona,
  Puerta,
  RubricaConCriterios,
  Sitio,
  SolicitudArco,
  Tarea,
  Tutor,
  UsuarioPublico,
} from './entidades';
import type {
  EstadoCargo,
  EstadoPuerta,
  MotivoBloqueo,
  NivelEscolar,
  RolUsuario,
} from './enums';

// ─── Sesión ─────────────────────────────────────────────────────────────────

/** POST /auth/login · GET /auth/yo */
export interface UsuarioSesion {
  id: string;
  email: string;
  nombre?: string;
  rol: RolUsuario;
  /** null solo para SUPER_ADMIN. */
  tenantId: string | null;
  /** Expediente de familia si el rol es TUTOR. */
  tutorId?: string | null;
}

export interface RespuestaLogin {
  accessToken: string;
  usuario: UsuarioSesion;
}

// ─── Portada ────────────────────────────────────────────────────────────────

/**
 * GET /tenants/:id/resumen — `escuela/resumen.service.ts`.
 *
 * Un TUTOR recibe los mismos cuatro números, pero contados solo sobre su
 * familia: no es que el colegio tenga 2 alumnos, es que él tiene 2 hijos.
 * `marcajesHoy` usa el día de ZONA_ESCOLAR, no el de UTC.
 */
export interface ResumenTenant {
  alumnos: number;
  tutores: number;
  cargosPendientes: number;
  marcajesHoy: number;
  /** Solo para quien ve el plantel entero: alumnos contratados y si los activos ya los rebasan (aviso, no candado). */
  alumnosContratados?: number | null;
  excedeContratados?: boolean;
}

/** GET /health/escuela — `health/escuela-salud.ts` + `health.controller.ts`. */
export interface SaludEscuela {
  ok: true;
  tenantId: string;
  tenants: number;
  /** Menores SIN consentimiento FACIAL_BIOMETRICO otorgado. Es una lista de trabajo. */
  alumnosSinConsentimientoFacial: number;
  avisosVigentes: number;
  cargosPendiente: number;
  sitios: number;
  puertas: number;
  /** Del día del colegio, no del día UTC. */
  eventosHoy: number;
  marcajesHoy: number;
  /** Nunca traen el valor del secreto, solo el hecho de que sigue en ejemplo. */
  advertencias: string[];
}

// ─── Acceso ─────────────────────────────────────────────────────────────────

/**
 * GET /plataforma/salud-puertas — `escuela/dominio/salud-puertas.ts`.
 *
 * SILENCIOSA solo aparece si el plantel sí registra pasos por otras puertas.
 * Con todo el colegio en calma (noche, domingo) nada se marca silencioso: esa
 * es la diferencia entre una alerta útil y una que se aprende a ignorar.
 */
export interface SaludPuerta {
  puertaId: string;
  nombre: string;
  sitioId: string;
  estado: EstadoPuerta;
  /** null cuando la puerta nunca ha visto un paso. */
  minutosSinEventos: number | null;
  motivo: string;
}

/** GET /plataforma/sitios — inventario local, no pega a Hikvision. */
export interface SitioConPuertas extends Sitio {
  puertas: Puerta[];
}

/**
 * GET /tenants/:id/alumnos/:alumnoId/consentimiento-facial —
 * `escuela/dominio/consentimiento.ts`.
 *
 * `permitido: false` es la respuesta normal, no un error: sin consentimiento
 * escrito del tutor no se enrola el rostro de un menor.
 */
export interface VeredictoConsentimiento {
  permitido: boolean;
  motivo?: MotivoBloqueo;
}

/** GET /tenants/:id/reenrolamiento-pendiente — `escuela/enrolamiento.service.ts`. */
export interface ReenrolamientoPendiente {
  ciclo: { id: string; nombre: string } | null;
  total: number;
  alumnos: Array<{
    id: string;
    nombre: string;
    nivel: NivelEscolar;
    credencialAlterna: boolean;
    rostroEnroladoEn: FechaIso | null;
  }>;
}

// ─── Asistencia ─────────────────────────────────────────────────────────────

/**
 * GET /tenants/:id/asistencia?fecha=YYYY-MM-DD — `escuela/asistencia.service.ts`.
 *
 * La ventana se calcula en la zona del colegio. Un TUTOR solo recibe marcajes
 * de sus hijos.
 */
export interface MarcajeAsistencia extends AsistenciaMarcaje {
  alumno: Alumno & {
    persona: Pick<Persona, 'id' | 'nombre'> & Partial<Persona>;
    grupo: Pick<GrupoEscolar, 'id' | 'nombre' | 'nivel'> | null;
  };
}

/**
 * GET /tenants/:id/jornada — `escuela/jornada.service.ts`.
 *
 * La hora límite de entrada, por nivel, decidida en el servidor. Existe para
 * que la pantalla de asistencia deje de calcular el retardo en el navegador
 * contra una hora que el usuario podía mover. Siempre trae los cuatro
 * niveles: los que la escuela no ha configurado salen con las horas de
 * fábrica y `configurada: false`.
 */
export interface JornadaDelPlantel {
  /** Zona IANA en la que se leen las horas, «America/Mexico_City». */
  zona: string;
  niveles: JornadaEscolar[];
}

/**
 * GET /tenants/:id/jornada/resumen?fecha=YYYY-MM-DD.
 *
 * Cuentas del día según el veredicto guardado. `sinClasificar` son los
 * marcajes que nunca pasaron por el motor: sin ese número, un día viejo se
 * ve como un día sin un solo retardo.
 */
export interface ResumenDeJornada {
  fecha: FechaCalendario;
  zona: string;
  entradas: number;
  retardos: number;
  salidas: number;
  ninguna: number;
  sinClasificar: number;
}

// ─── Alumnos y familias ─────────────────────────────────────────────────────

/** GET /tenants/:id/alumnos — `escuela/alumnos.service.ts`. */
export interface AlumnoListado extends Alumno {
  persona: Persona;
  grupo: GrupoEscolar | null;
  familia: Familia;
  tutores: Array<{
    id: string;
    tutorId: string;
    alumnoId: string;
    parentesco: string;
    puedeConsentir: boolean;
    tutor: Tutor;
  }>;
}

/** GET /tenants/:id/familias — `escuela/familias.service.ts`. */
export interface FamiliaListada extends Familia {
  tutores: Array<Tutor & { usuario: UsuarioPublico | null }>;
  alumnos: Array<
    Alumno & {
      persona: Persona;
      grupo?: Pick<GrupoEscolar, 'id' | 'nombre'> | null;
      tutores?: Array<{
        parentesco: string;
        puedeConsentir: boolean;
        tutor: Pick<Tutor, 'id' | 'nombre'>;
      }>;
    }
  >;
}

/**
 * GET /tenants/:id/familia/hijos — `escuela/portal-familia.service.ts`.
 *
 * `tutores` viene filtrado al tutor que pregunta: es una lista de un solo
 * elemento con SU parentesco, no la lista completa de tutores del alumno.
 */
export interface HijoPortalFamilia extends Alumno {
  persona: Pick<Persona, 'id' | 'nombre' | 'hctPersonId'>;
  grupo: Pick<GrupoEscolar, 'id' | 'nombre'> | null;
  tutores: Array<{ parentesco: string; puedeConsentir: boolean }>;
}

/** GET /tenants/:id/familia/consentimientos — `escuela/portal-familia.service.ts`. */
export interface ConsentimientoDelPortal extends Consentimiento {
  alumno: Alumno & { persona: Pick<Persona, 'nombre'> };
  aviso: { version: string; hash: string };
}

// ─── Cobranza ───────────────────────────────────────────────────────────────

/**
 * GET /tenants/:id/cobranza/cargos — `escuela/pagos.service.ts`.
 * `intentos` viene recortado a los 3 más recientes.
 */
export interface CargoConAlumno extends CargoPlataforma {
  alumno: Alumno & {
    persona: Persona;
    familia?: Pick<Familia, 'id' | 'nombre'> | null;
  };
  ciclo: CicloEscolar;
  intentos: PagoIntento[];
}

/** GET /tenants/:id/cobranza/resumen — `escuela/cobranza.service.ts`. */
export interface ResumenCobranza {
  total: number;
  /** Solo aparecen los estados que existen: no cuentes con las cuatro llaves. */
  porEstado: Partial<Record<EstadoCargo, number>>;
  /** En pesos, no en centavos. Ya viene dividido entre 100. */
  pesosPendientes: number;
  cicloVigente: CicloEscolar | null;
}

/** POST /tenants/:id/cobranza/cargos/:cargoId/checkout — `escuela/pagos.service.ts`. */
export interface RespuestaCheckout {
  modo: 'DEMO' | 'STRIPE' | 'MERCADOPAGO';
  proveedor: 'DEMO' | 'STRIPE' | 'MERCADOPAGO';
  intento: PagoIntento;
  /** Solo en DEMO: el cargo ya viene marcado PAGADO. */
  cargo?: CargoPlataforma;
  /** Solo con pasarela real: a dónde mandar al tutor. */
  checkoutUrl?: string;
  mensaje: string;
}

// ─── Privacidad / ARCO ──────────────────────────────────────────────────────

/**
 * Plazos en DÍAS HÁBILES (LFPDPPP art. 2 fr. VIII y art. 31). Se calculan, no
 * se teclean. Origen: `escuela/dominio/arco.ts`.
 */
export interface RelojArco {
  /** «YYYY-MM-DD». Ya incluye la prórroga si se usó. */
  venceRespuesta: string;
  /** null hasta que se concede. */
  venceEjecucion: string | null;
  /** Faltan 5 días hábiles o menos, o ya venció. Pinta esto en rojo. */
  enRiesgo: boolean;
}

/** GET /tenants/:id/privacidad/arco — `escuela/privacidad.service.ts`. */
export interface SolicitudArcoConReloj extends SolicitudArco {
  constancia: ConstanciaCancelacion | null;
  /** null tras ejecutar una CANCELACION: el alumno ya no existe. */
  alumno: (Alumno & { persona: Pick<Persona, 'nombre'> }) | null;
  tutor: Pick<Tutor, 'id' | 'nombre' | 'email'> | null;
  reloj: RelojArco;
  /** Descargo fijo: la plataforma no afirma cumplimiento de la LFPDPPP. */
  aviso: string;
}

// ─── Aula / LMS ─────────────────────────────────────────────────────────────

/**
 * GET /tenants/:id/cursos — `escuela/lms.service.ts`.
 * Un TUTOR solo recibe los cursos de los grupos de sus hijos.
 */
export interface CursoConTareas extends Curso {
  grupo: GrupoEscolar;
  tareas: Array<Tarea & { _count: { entregas: number; comentarios: number } }>;
  materiales: MaterialCurso[];
  _count: { materiales: number; tareas: number };
}

/** GET /tenants/:id/cursos/:cursoId — `escuela/lms.service.ts`. */
export interface CursoDetalle extends Curso {
  grupo: GrupoEscolar;
  materiales: MaterialCurso[];
  tareas: Array<
    Tarea & {
      comentarios: ComentarioTarea[];
      entregas: Entrega[];
      rubrica: RubricaConCriterios | null;
    }
  >;
  rubricas: RubricaConCriterios[];
}

/** GET /tenants/:id/tareas/:tareaId/comentarios — `escuela/lms.service.ts`. */
export interface ComentarioConAutor extends ComentarioTarea {
  autorUsuario: Pick<UsuarioPublico, 'id' | 'nombre' | 'email' | 'rol'> | null;
  autorTutor: Pick<Tutor, 'id' | 'nombre' | 'email'> | null;
}

/**
 * GET /tenants/:id/calendario — `escuela/lms.service.ts`.
 * Un TUTOR ve los eventos de los cursos de sus hijos MÁS los de todo el
 * plantel (`cursoId: null`).
 */
export interface EventoCalendarioConCurso extends EventoCalendario {
  curso: Pick<Curso, 'id' | 'nombre'> | null;
}

// ─── Boletas ────────────────────────────────────────────────────────────────

/**
 * GET /tenants/:id/boletas — `escuela/calificaciones.service.ts`.
 * Un TUTOR solo recibe las que están `publicada: true`. No afirma formato SEP.
 */
export interface BoletaConSnapshot extends Boleta {
  /**
   * Solo lo que se pinta: nombre, nivel y grupo. La API ya no manda CURP,
   * `familiaId`, correo ni teléfono con la boleta (`ALUMNO_DE_BOLETA` en
   * `calificaciones.service.ts`).
   */
  alumno: Pick<Alumno, 'id' | 'nivel' | 'grupoId'> & {
    persona: Pick<Persona, 'nombre'>;
    grupo: { id: string; nombre: string; grado: number | null } | null;
  };
  ciclo: CicloEscolar;
}

/** GET /tenants/:id/alumnos/:alumnoId/calificaciones. */
export interface CalificacionConCurso {
  id: string;
  tenantId: string;
  alumnoId: string;
  cursoId: string;
  periodo: string;
  valor: number;
  comentario: string;
  curso: Curso;
}

// ─── Errores ────────────────────────────────────────────────────────────────

/**
 * Cuerpo de error del API. `pedir()` en la web ya lo desempaqueta, pero los
 * 403 de consentimiento y de entrega traen `error`/`motivo` con el código
 * exacto: úsalo para el mensaje, no el `message` en prosa.
 */
export interface ErrorApi {
  statusCode?: number;
  error?: string;
  motivo?: MotivoBloqueo | string;
  message?: string | string[];
}
