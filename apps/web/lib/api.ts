/** Cliente del backend propio. El navegador NUNCA habla con Hikvision. */
const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';
const LLAVE_TOKEN = 'token';

export const sesion = {
  token: () => (typeof window === 'undefined' ? null : localStorage.getItem(LLAVE_TOKEN)),
  guardar: (t: string) => localStorage.setItem(LLAVE_TOKEN, t),
  cerrar: () => localStorage.removeItem(LLAVE_TOKEN),
};

/** Se lanza cuando el token falta, venció o la cuenta se desactivó. */
export class NoAutenticado extends Error {
  constructor() {
    super('Tu sesión expiró. Vuelve a entrar.');
  }
}

export class ErrorApi extends Error {
  constructor(
    public status: number,
    message: string,
    /**
     * El cuerpo tal cual lo mandó la API. `normalizarError` sabe leerlo y
     * sacar de ahí `errorCode`, `subsistema` o el motivo del bloqueo de
     * consentimiento, cosas que no caben en un solo texto.
     */
    public cuerpo?: unknown,
  ) {
    super(message);
    this.name = 'ErrorApi';
  }
}

export function esProhibido(e: unknown): boolean {
  return e instanceof ErrorApi && e.status === 403;
}

async function pedir<T>(ruta: string, init?: RequestInit): Promise<T> {
  const token = sesion.token();
  const res = await fetch(`${BASE}${ruta}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });

  if (res.status === 401) {
    sesion.cerrar();
    throw new NoAutenticado();
  }
  if (!res.ok) {
    const cuerpo = await res.json().catch(() => ({}) as any);
    // `message` primero: en la forma de Nest, `error` es la etiqueta genérica
    // («Forbidden») y `message` el texto que de verdad explica qué pasó. Al
    // revés, «La contraseña actual no coincide» llegaba al usuario como
    // «Forbidden» y la pantalla lo traducía a «No tienes permiso», que es
    // falso. Hikvision solo manda `error`, así que ese caso sigue igual.
    const texto = Array.isArray(cuerpo?.message)
      ? cuerpo.message.join('. ')
      : (cuerpo?.message ?? cuerpo?.error ?? `HTTP ${res.status}`);
    throw new ErrorApi(res.status, String(texto), cuerpo);
  }
  return res.json();
}

export type Rol = 'SUPER_ADMIN' | 'ADMIN' | 'DIRECTOR' | 'DOCENTE' | 'TUTOR' | 'OPERADOR' | 'RECEPCION';

export interface UsuarioSesion {
  id: string;
  email: string;
  nombre?: string;
  rol: Rol;
  tenantId: string | null;
  tutorId?: string | null;
}

export interface Conexion {
  configurado: boolean;
  areaDomain?: string;
  userId?: string;
  tokenRenuevaEn?: string;
}

export type SentidoPuerta = 'ENTRADA' | 'SALIDA' | 'DESCONOCIDO';

export interface Puerta {
  id: string;
  nombre: string;
  hctResourceId: string;
  /** Config local (HCT no lo reporta). */
  sentido?: SentidoPuerta | null;
}

export interface Sitio {
  id: string;
  nombre: string;
  hctAreaId: string;
  puertas: Puerta[];
}

export interface EntradaBitacora {
  id: string;
  ocurrioEn: string;
  accion: string;
  metodo: string;
  ruta: string;
  codigo: number;
  exito: boolean;
  duracionMs: number;
  usuarioEmail: string | null;
  usuarioRol: string | null;
  ip: string | null;
  detalle: Record<string, unknown> | null;
}

export interface UsuarioPanel {
  id: string;
  email: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
  ultimoAcceso: string | null;
}

/** Helpers LMS — una sola implementación; se reutiliza en api.escuela y api.lms. */
const lmsApi = {
  cursos: (tenantId: string) => pedir<any[]>(`/tenants/${tenantId}/cursos`),
  curso: (tenantId: string, cursoId: string) =>
    pedir<any>(`/tenants/${tenantId}/cursos/${cursoId}`),
  grupos: (tenantId: string) => pedir<any[]>(`/tenants/${tenantId}/grupos`),
  crearCurso: (
    tenantId: string,
    datos: { grupoId: string; nombre: string; docenteUsuarioId?: string },
  ) =>
    pedir<any>(`/tenants/${tenantId}/cursos`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
  crearTarea: (
    tenantId: string,
    cursoId: string,
    datos: { titulo: string; descripcion?: string; venceEn?: string; rubricaId?: string },
  ) =>
    pedir<any>(`/tenants/${tenantId}/cursos/${cursoId}/tareas`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
  agregarMaterial: (
    tenantId: string,
    cursoId: string,
    datos: { titulo: string; url: string; tareaId?: string },
  ) =>
    pedir<any>(`/tenants/${tenantId}/cursos/${cursoId}/materiales`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
  comentarios: (tenantId: string, tareaId: string) =>
    pedir<any[]>(`/tenants/${tenantId}/tareas/${tareaId}/comentarios`),
  comentar: (
    tenantId: string,
    tareaId: string,
    datos: { cuerpo: string; autorUsuarioId?: string },
  ) =>
    pedir<any>(`/tenants/${tenantId}/tareas/${tareaId}/comentarios`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
  entregar: (tenantId: string, tareaId: string, alumnoId: string) =>
    pedir<any>(`/tenants/${tenantId}/tareas/${tareaId}/entregas`, {
      method: 'POST',
      body: JSON.stringify({ alumnoId }),
    }),
  calendario: (tenantId: string, desde?: string, hasta?: string) => {
    const q = new URLSearchParams();
    if (desde) q.set('desde', desde);
    if (hasta) q.set('hasta', hasta);
    const qs = q.toString();
    return pedir<any[]>(`/tenants/${tenantId}/calendario${qs ? `?${qs}` : ''}`);
  },
  crearEvento: (
    tenantId: string,
    datos: { titulo: string; inicia: string; termina: string; cursoId?: string },
  ) =>
    pedir<any>(`/tenants/${tenantId}/calendario`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
  rubricas: (tenantId: string, cursoId?: string) =>
    pedir<any[]>(`/tenants/${tenantId}/rubricas${cursoId ? `?cursoId=${cursoId}` : ''}`),
  crearRubrica: (tenantId: string, datos: { nombre: string; cursoId?: string }) =>
    pedir<any>(`/tenants/${tenantId}/rubricas`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
  agregarCriterio: (
    tenantId: string,
    rubricaId: string,
    datos: { nombre: string; maxPuntos: number },
  ) =>
    pedir<any>(`/tenants/${tenantId}/rubricas/${rubricaId}/criterios`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
  puntosMaximos: (tenantId: string, rubricaId: string) =>
    pedir<{ rubricaId: string; puntosMaximos: number }>(
      `/tenants/${tenantId}/rubricas/${rubricaId}/puntos-maximos`,
    ),
};

export const api = {
  async login(email: string, password: string) {
    const r = await pedir<{ accessToken: string; usuario: UsuarioSesion }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    sesion.guardar(r.accessToken);
    return r.usuario;
  },
  yo: () => pedir<UsuarioSesion>('/auth/yo'),
  cambiarPassword: (passwordActual: string, passwordNueva: string) =>
    pedir('/auth/cambiar-password', {
      method: 'POST',
      body: JSON.stringify({ passwordActual, passwordNueva }),
    }),
  saludEscuela: () =>
    pedir<{
      tenants: number;
      alumnosSinConsentimientoFacial: number;
      avisosVigentes: number;
      cargosPendiente: number;
      sitios: number;
      puertas: number;
      eventosHoy: number;
      marcajesHoy: number;
    }>('/health/escuela'),
  conexion: () => pedir<Conexion>('/plataforma/conexion'),
  sitios: () => pedir<Sitio[]>('/plataforma/sitios'),
  setSentidoPuerta: (puertaId: string, sentido: 'ENTRADA' | 'SALIDA') =>
    pedir<Puerta>(`/plataforma/puertas/${puertaId}`, {
      method: 'PATCH',
      body: JSON.stringify({ sentido }),
    }),
  abrirPuerta: (puertaIds: string[]) =>
    pedir('/accesos/abrir', { method: 'POST', body: JSON.stringify({ puertaIds }) }),
  eventos: () => pedir<any[]>('/accesos/eventos'),
  usuarios: {
    listar: (tenantId: string) => pedir<UsuarioPanel[]>(`/tenants/${tenantId}/usuarios`),
    crear: (
      tenantId: string,
      datos: { email: string; nombre: string; password: string; rol: Rol },
    ) =>
      pedir<UsuarioPanel>(`/tenants/${tenantId}/usuarios`, {
        method: 'POST',
        body: JSON.stringify(datos),
      }),
    actualizar: (tenantId: string, id: string, cambios: { rol?: Rol; activo?: boolean }) =>
      pedir<UsuarioPanel>(`/tenants/${tenantId}/usuarios/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(cambios),
      }),
    restablecerPassword: (tenantId: string, id: string, passwordNueva: string) =>
      pedir(`/tenants/${tenantId}/usuarios/${id}/password`, {
        method: 'POST',
        body: JSON.stringify({ passwordNueva }),
      }),
  },
  bitacora: (soloFallos = false) =>
    pedir<{ total: number; lista: EntradaBitacora[] }>(
      `/bitacora?porPagina=200${soloFallos ? '&soloFallos=true' : ''}`,
    ),
  escuela: {
    alumnos: (tenantId: string) => pedir<any[]>(`/tenants/${tenantId}/alumnos`),
    // ALUMNOS-UI
    crearAlumno: (
      tenantId: string,
      datos: {
        nombre: string;
        hctPersonId: string;
        familiaId: string;
        grupoId?: string;
        nivel: 'PREESCOLAR' | 'PRIMARIA' | 'SECUNDARIA' | 'PREPARATORIA';
        credencialAlterna?: boolean;
      },
    ) =>
      pedir<any>(`/tenants/${tenantId}/alumnos`, {
        method: 'POST',
        body: JSON.stringify(datos),
      }),
    resumen: (tenantId: string) =>
      pedir<{
        alumnos: number;
        tutores: number;
        cargosPendientes: number;
        marcajesHoy: number;
      }>(`/tenants/${tenantId}/resumen`),
    sembrarRecordatorios: (tenantId: string) =>
      pedir<{ enviados: number }>(`/tenants/${tenantId}/onboarding/recordatorios`, {
        method: 'POST',
      }),
    // FAMILIAS (staff; el portal del tutor es api.familia)
    familias: (tenantId: string) => pedir<any[]>(`/tenants/${tenantId}/familias`),
    crearFamilia: (tenantId: string, datos: { nombre: string }) =>
      pedir<any>(`/tenants/${tenantId}/familias`, {
        method: 'POST',
        body: JSON.stringify(datos),
      }),
    crearTutor: (
      tenantId: string,
      familiaId: string,
      datos: { nombre: string; email: string; telefono?: string; password: string },
    ) =>
      pedir<any>(`/tenants/${tenantId}/familias/${familiaId}/tutores`, {
        method: 'POST',
        body: JSON.stringify(datos),
      }),
    vincularTutorAlumno: (
      tenantId: string,
      familiaId: string,
      datos: {
        tutorId: string;
        alumnoId: string;
        parentesco: string;
        puedeConsentir?: boolean;
      },
    ) =>
      pedir<any>(`/tenants/${tenantId}/familias/${familiaId}/relaciones`, {
        method: 'POST',
        body: JSON.stringify(datos),
      }),
    asistencia: (tenantId: string, fecha: string) =>
      pedir<any[]>(`/tenants/${tenantId}/asistencia?fecha=${fecha}`),
    proyectarAsistencia: (tenantId: string) =>
      pedir(`/tenants/${tenantId}/asistencia/proyectar`, { method: 'POST' }),
    // F2-LMS (misma impl que api.lms)
    ...lmsApi,
    cobranza: (tenantId: string) => pedir<any>(`/tenants/${tenantId}/cobranza/resumen`),
    // WEB-COBRO
    ciclos: (tenantId: string) => pedir<any[]>(`/tenants/${tenantId}/ciclos`),
    // F3-PAGOS
    cargos: (tenantId: string) => pedir<any[]>(`/tenants/${tenantId}/cobranza/cargos`),
    emitirCargos: (tenantId: string, cicloId: string) =>
      pedir<{ emitidos: number; montoCentavos: number; moneda: string }>(
        `/tenants/${tenantId}/cobranza/ciclos/${cicloId}/emitir`,
        { method: 'POST' },
      ),
    checkout: (
      tenantId: string,
      cargoId: string,
      proveedor: 'DEMO' | 'STRIPE' | 'MERCADOPAGO' = 'DEMO',
    ) =>
      pedir<{
        modo?: string;
        proveedor?: string;
        mensaje?: string;
        checkoutUrl?: string;
      }>(`/tenants/${tenantId}/cobranza/cargos/${cargoId}/checkout`, {
        method: 'POST',
        body: JSON.stringify({ proveedor }),
      }),
    condonar: (tenantId: string, cargoId: string, motivo: string) =>
      pedir(`/tenants/${tenantId}/cobranza/cargos/${cargoId}/condonar`, {
        method: 'POST',
        body: JSON.stringify({ motivo }),
      }),
    // F2-BOLETAS
    calificaciones: (tenantId: string, alumnoId: string) =>
      pedir<any[]>(`/tenants/${tenantId}/alumnos/${alumnoId}/calificaciones`),
    upsertCalificacion: (
      tenantId: string,
      datos: {
        alumnoId: string;
        cursoId: string;
        periodo: string;
        valor: number;
        comentario?: string;
      },
    ) =>
      pedir<any>(`/tenants/${tenantId}/calificaciones`, {
        method: 'POST',
        body: JSON.stringify(datos),
      }),
    boletas: (tenantId: string, alumnoId?: string) =>
      pedir<any[]>(
        `/tenants/${tenantId}/boletas${alumnoId ? `?alumnoId=${alumnoId}` : ''}`,
      ),
    publicarBoletas: (tenantId: string, cicloId: string, periodo: string) =>
      pedir<any>(`/tenants/${tenantId}/ciclos/${cicloId}/boletas/publicar`, {
        method: 'POST',
        body: JSON.stringify({ periodo }),
      }),
    // F1-ACCESO
    consentimientoFacial: (tenantId: string, alumnoId: string) =>
      pedir<{ permitido: boolean; motivo?: string }>(
        `/tenants/${tenantId}/alumnos/${alumnoId}/consentimiento-facial`,
      ),
    otorgarConsentimiento: (
      tenantId: string,
      alumnoId: string,
      datos: {
        tutorId: string;
        proposito: string;
        medio?: 'FIRMA_ELECTRONICA' | 'FIRMA_AUTOGRAFA' | 'PORTAL_TUTOR';
      },
    ) =>
      pedir(`/tenants/${tenantId}/alumnos/${alumnoId}/consentimientos`, {
        method: 'POST',
        body: JSON.stringify({
          tutorId: datos.tutorId,
          proposito: datos.proposito,
          medio: datos.medio ?? 'FIRMA_ELECTRONICA',
        }),
      }),
    enrolarRostro: (
      tenantId: string,
      alumnoId: string,
      body: {
        personInfo: Record<string, unknown>;
        photoUrl?: string;
        photoData?: string;
        accessLevelList?: unknown[];
      },
    ) =>
      pedir(`/tenants/${tenantId}/alumnos/${alumnoId}/enrolar-rostro`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    qrAlumno: (tenantId: string, alumnoId: string) =>
      pedir<{ code?: string; personId: string; noPersistir: boolean }>(
        `/tenants/${tenantId}/alumnos/${alumnoId}/qr`,
      ),
    reenrolamientoPendiente: (tenantId: string) =>
      pedir<{
        ciclo: { id: string; nombre: string } | null;
        total: number;
        alumnos: Array<{
          id: string;
          nombre: string;
          nivel: string;
          credencialAlterna: boolean;
          rostroEnroladoEn: string | null;
        }>;
      }>(`/tenants/${tenantId}/reenrolamiento-pendiente`),
    nivelesAcceso: (tenantId: string) =>
      pedir<any[]>(`/tenants/${tenantId}/niveles-acceso`),
    espejarNiveles: (tenantId: string) =>
      pedir(`/tenants/${tenantId}/niveles-acceso/espejar`, { method: 'POST' }),
    asignarNivel: (tenantId: string, alumnoId: string, hctAccessLevelId: string) =>
      pedir(`/tenants/${tenantId}/alumnos/${alumnoId}/niveles-acceso`, {
        method: 'POST',
        body: JSON.stringify({ hctAccessLevelId }),
      }),
    quitarNivel: (tenantId: string, alumnoId: string, hctAccessLevelId: string) =>
      pedir(`/tenants/${tenantId}/alumnos/${alumnoId}/niveles-acceso/quitar`, {
        method: 'POST',
        body: JSON.stringify({ hctAccessLevelId }),
      }),
  },
  saludPuertas: () =>
    pedir<
      Array<{
        puertaId: string;
        nombre: string;
        sitioId: string;
        estado: 'ACTIVA' | 'SILENCIOSA' | 'SIN_DATOS';
        minutosSinEventos: number | null;
        motivo: string;
      }>
    >('/plataforma/salud-puertas'),
  sincronizarSitios: (tenantId: string) =>
    pedir(`/plataforma/sitios/${tenantId}/sincronizar`, { method: 'POST' }),
  visitas: {
    listar: (tenantId: string) => pedir<any[]>(`/tenants/${tenantId}/visitas`),
    crear: (
      tenantId: string,
      datos: {
        nombre: string;
        desde: string;
        hasta: string;
        accessLevelIds: string[];
        telefono?: string;
        email?: string;
        aperturas?: number;
      },
    ) =>
      pedir<any>(`/tenants/${tenantId}/visitas`, {
        method: 'POST',
        body: JSON.stringify(datos),
      }),
    cancelar: (tenantId: string, id: string) =>
      pedir(`/tenants/${tenantId}/visitas/${id}`, { method: 'DELETE' }),
  },
  /** Alias LMS — misma implementación que escuela.* LMS. */
  lms: lmsApi,
  familia: {
    hijos: (tenantId: string, tutorId?: string) =>
      pedir<any[]>(
        `/tenants/${tenantId}/familia/hijos${tutorId ? `?tutorId=${encodeURIComponent(tutorId)}` : ''}`,
      ),
    consentimientos: (tenantId: string, alumnoId?: string) =>
      pedir<any[]>(
        `/tenants/${tenantId}/familia/consentimientos${
          alumnoId ? `?alumnoId=${encodeURIComponent(alumnoId)}` : ''
        }`,
      ),
    otorgarConsentimiento: (
      tenantId: string,
      datos: {
        alumnoId: string;
        proposito: string;
        medio?: 'FIRMA_ELECTRONICA' | 'FIRMA_AUTOGRAFA' | 'PORTAL_TUTOR';
      },
    ) =>
      pedir(`/tenants/${tenantId}/familia/consentimientos`, {
        method: 'POST',
        body: JSON.stringify(datos),
      }),
    revocarConsentimiento: (tenantId: string, consentimientoId: string) =>
      pedir(`/tenants/${tenantId}/familia/consentimientos/${consentimientoId}/revocar`, {
        method: 'POST',
      }),
    notificaciones: (tenantId: string) =>
      pedir<any[]>(`/tenants/${tenantId}/familia/notificaciones`),
    marcarLeida: (tenantId: string, id: string) =>
      pedir(`/tenants/${tenantId}/familia/notificaciones/${id}/leer`, { method: 'PATCH' }),
  },
  // F4-ARCO
  privacidad: {
    aviso: (tenantId: string) =>
      pedir<{ aviso: string }>(`/tenants/${tenantId}/privacidad/aviso`),
    listar: (tenantId: string) =>
      pedir<any[]>(`/tenants/${tenantId}/privacidad/arco`),
    presentar: (
      tenantId: string,
      datos: {
        alumnoId: string;
        tipo: 'ACCESO' | 'RECTIFICACION' | 'CANCELACION' | 'OPOSICION';
        tutorId?: string;
      },
    ) =>
      pedir(`/tenants/${tenantId}/privacidad/arco`, {
        method: 'POST',
        body: JSON.stringify(datos),
      }),
    tramite: (tenantId: string, id: string) =>
      pedir(`/tenants/${tenantId}/privacidad/arco/${id}/tramite`, { method: 'PATCH' }),
    prorroga: (tenantId: string, id: string) =>
      pedir(`/tenants/${tenantId}/privacidad/arco/${id}/prorroga`, { method: 'POST' }),
    resolver: (tenantId: string, id: string, body: { concedida: boolean; motivo?: string }) =>
      pedir(`/tenants/${tenantId}/privacidad/arco/${id}/resolver`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    ejecutar: (tenantId: string, id: string) =>
      pedir(`/tenants/${tenantId}/privacidad/arco/${id}/ejecutar`, { method: 'POST' }),
  },
};

export type EscuelaApi = typeof api.escuela;
export type FamiliaApi = typeof api.familia;
export type PrivacidadApi = typeof api.privacidad;
export type LmsApi = typeof api.lms;

/* ══════════════════════════════════════════════════════════════════════════
   NORMALIZADOR DE ERRORES
   Añadido por F1-SISTEMA. Solo se agrega: nada de lo de arriba cambia.

   La API responde errores en TRES formas distintas, y el panel las trataba a
   todas como `(e as Error).message` metido en un `<Alert>`. El resultado más
   visible: cuando salta el bloqueo de consentimiento, `pedir()` toma
   `cuerpo.error` —que es el código, no el texto— y al tutor le aparece
   literalmente «consentimiento_requerido» en pantalla.

   Las tres formas, verificadas en apps/api:

   1. Nest, lo normal:      { statusCode, message, error }
      El 403 de `RolesGuard` ENUMERA los roles válidos en el mensaje:
      «Tu rol (DOCENTE) no puede hacer esto. Se requiere: ADMIN, DIRECTOR».
      Eso es información útil; se extrae en vez de tirarla.
   2. Hikvision, `HctExceptionFilter`:
      503 { error, causa: 'sin-credenciales' } → LO NUESTRO está sin
          configurar. Lo arregla un administrador en el .env, no reintentando.
      502 { error, errorCode, subsistema } → falló el PROVEEDOR. Aquí
          reintentar sí tiene sentido.
      La diferencia importa: son dos llamadas de teléfono distintas.
   3. Bloqueo de consentimiento, `ConsentimientoService`:
      403 { error: 'consentimiento_requerido', motivo, message }

   `normalizarError` acepta lo que sea: un `ErrorApi`, un `NoAutenticado`, un
   `TypeError` de red, o el cuerpo crudo de la respuesta si quien llama lo
   tiene a mano (así se recuperan `errorCode` y `motivo`, que `pedir()` no
   conserva porque se queda solo con el mensaje).
   ══════════════════════════════════════════════════════════════════════════ */

export type CausaError =
  | 'sesion'
  | 'permiso'
  | 'consentimiento'
  | 'no-encontrado'
  | 'validacion'
  | 'conflicto'
  | 'sin-configurar'
  | 'proveedor'
  | 'red'
  | 'servidor'
  | 'desconocido';

export interface ErrorNormalizado {
  causa: CausaError;
  /** Titular corto. Va en el AlertTitle. */
  titulo: string;
  /** Qué pasó, en una frase que pueda leer un tutor. */
  mensaje: string;
  /** Qué hacer al respecto. Vacío solo si de verdad no hay nada que hacer. */
  accion?: string;
  /** Si reintentar puede funcionar. Un 403 no; un 502 sí. */
  reintentable: boolean;
  status?: number;
  /** Roles que la API sí acepta, cuando el 403 los enumera. */
  rolesPermitidos?: Rol[];
  /** Código del bloqueo de consentimiento (SIN_CONSENTIMIENTO, REVOCADO…). */
  motivo?: string;
  /** Código y subsistema de Hikvision, para el parte de incidencia. */
  codigoProveedor?: string;
  subsistema?: string;
  /** El texto crudo, por si la pantalla quiere enseñarlo en un detalle. */
  original: string;
}

/** Los motivos del dominio de consentimiento, en cristiano. */
const MOTIVOS_CONSENTIMIENTO: Record<string, { mensaje: string; accion: string }> = {
  SIN_AVISO_VIGENTE: {
    mensaje: 'El colegio no tiene un aviso de privacidad publicado.',
    accion: 'Dirección tiene que publicarlo antes de poder enrolar a nadie.',
  },
  SIN_CONSENTIMIENTO: {
    mensaje: 'Ningún tutor ha autorizado el uso del rostro de este alumno.',
    accion: 'El tutor lo otorga desde el portal de familia, en Privacidad.',
  },
  REVOCADO: {
    mensaje: 'El tutor revocó la autorización del rostro.',
    accion: 'El alumno pasa con credencial alterna hasta que vuelva a otorgarse.',
  },
  AVISO_DESACTUALIZADO: {
    mensaje: 'La autorización se firmó sobre una versión anterior del aviso de privacidad.',
    accion: 'Hay que recabarla de nuevo con el aviso vigente.',
  },
  TUTOR_NO_PUEDE_CONSENTIR: {
    mensaje: 'Ese tutor no tiene facultad para consentir por el alumno.',
    accion: 'Debe hacerlo quien ejerza la patria potestad, marcado en la relación de familia.',
  },
  BIOMETRICO_NO_ESCRITO: {
    mensaje: 'El dato biométrico exige consentimiento por escrito y este se dio de otra forma.',
    accion: 'Recábalo por firma electrónica, autógrafa o portal del tutor.',
  },
};

const ROLES_CONOCIDOS: Rol[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'DIRECTOR',
  'DOCENTE',
  'TUTOR',
  'OPERADOR',
  'RECEPCION',
];

type CuerpoError = {
  statusCode?: number;
  status?: number;
  message?: string | string[];
  error?: string;
  errorCode?: string;
  subsistema?: string;
  causa?: string;
  motivo?: string;
};

function comoCuerpo(e: unknown): CuerpoError | null {
  if (!e || typeof e !== 'object') return null;
  // `ErrorApi` es un Error, pero desde que `pedir()` le adjunta la respuesta
  // entera es la mejor fuente que hay: trae `errorCode`, `subsistema` y el
  // motivo del bloqueo, que en un solo texto no caben.
  if (e instanceof ErrorApi) {
    const c = e.cuerpo;
    return c && typeof c === 'object' ? (c as CuerpoError) : null;
  }
  if (e instanceof Error) return null;
  return e as CuerpoError;
}

export function normalizarError(e: unknown): ErrorNormalizado {
  // La sesión se trata aparte porque no es un fallo: es el final normal de un
  // token. El chasis lo usa para volver al login sin ruido.
  if (e instanceof NoAutenticado) {
    return {
      causa: 'sesion',
      titulo: 'Tu sesión expiró',
      mensaje: 'Por seguridad la sesión se cierra sola tras un rato sin uso.',
      accion: 'Vuelve a entrar con tu correo y contraseña.',
      reintentable: false,
      status: 401,
      original: e.message,
    };
  }

  // Fetch no llegó a hablar con nadie: API caída, wifi del colegio, o
  // NEXT_PUBLIC_API_URL apuntando a un puerto que no escucha.
  if (
    e instanceof TypeError ||
    (e instanceof Error && !(e instanceof ErrorApi) && /fetch|network/i.test(e.message))
  ) {
    return {
      causa: 'red',
      titulo: 'No se pudo contactar con el servidor',
      mensaje: 'La petición no llegó a salir, o nadie respondió del otro lado.',
      accion: 'Revisa la conexión y vuelve a intentarlo. Si sigue igual, avisa a soporte.',
      reintentable: true,
      original: e.message,
    };
  }

  const cuerpo = comoCuerpo(e);
  const status = e instanceof ErrorApi ? e.status : (cuerpo?.statusCode ?? cuerpo?.status);
  const textoCrudo =
    e instanceof Error
      ? e.message
      : Array.isArray(cuerpo?.message)
        ? cuerpo.message.join('. ')
        : (cuerpo?.message ?? cuerpo?.error ?? String(e ?? ''));

  const base = { status, reintentable: false, original: textoCrudo };

  // Consentimiento (LFPDPPP). Se detecta por el código —que es lo que
  // `pedir()` deja en el mensaje— y también por el cuerpo si llegó entero.
  if (cuerpo?.error === 'consentimiento_requerido' || /consentimiento_requerido/.test(textoCrudo)) {
    const motivo = cuerpo?.motivo ?? textoCrudo.match(/\b([A-Z][A-Z_]{5,})\b/)?.[1];
    const conocido = motivo ? MOTIVOS_CONSENTIMIENTO[motivo] : undefined;
    return {
      ...base,
      causa: 'consentimiento',
      titulo: 'Falta el consentimiento del tutor',
      mensaje:
        conocido?.mensaje ??
        'No se puede tratar el dato biométrico de un menor sin autorización de su tutor.',
      accion: conocido?.accion ?? 'Recaba el consentimiento antes de continuar.',
      motivo,
    };
  }

  switch (status) {
    case 400:
    case 422:
      return {
        ...base,
        causa: 'validacion',
        titulo: 'Los datos no son válidos',
        mensaje: textoCrudo || 'El servidor rechazó lo que se envió.',
        accion: 'Revisa los campos y vuelve a enviar.',
      };

    case 401:
      return {
        ...base,
        causa: 'sesion',
        titulo: 'Tu sesión expiró',
        mensaje: 'Por seguridad la sesión se cierra sola tras un rato sin uso.',
        accion: 'Vuelve a entrar con tu correo y contraseña.',
      };

    case 403: {
      // El guard enumera los roles válidos. Decirle a alguien «no puedes» sin
      // decirle quién sí, obliga a preguntarlo por WhatsApp.
      const enumerados = textoCrudo.match(/Se requiere:\s*([A-Z_,\s]+)/i)?.[1];
      const rolesPermitidos = enumerados
        ? enumerados
            .split(',')
            .map((r) => r.trim().toUpperCase())
            .filter((r): r is Rol => (ROLES_CONOCIDOS as string[]).includes(r))
        : undefined;

      return {
        ...base,
        causa: 'permiso',
        titulo: 'No tienes permiso para esto',
        mensaje: rolesPermitidos?.length
          ? 'Esta acción está reservada a otros roles.'
          : textoCrudo || 'Tu rol no alcanza para esta operación.',
        accion: rolesPermitidos?.length
          ? `Lo puede hacer: ${rolesPermitidos.join(', ')}. Pídeselo a quien tenga ese rol.`
          : 'Si crees que deberías poder, pídeselo a administración.',
        rolesPermitidos,
      };
    }

    case 404:
      return {
        ...base,
        causa: 'no-encontrado',
        titulo: 'No se encontró',
        mensaje: textoCrudo || 'El registro que buscas ya no existe o cambió de sitio.',
        accion: 'Vuelve a la lista y recarga.',
      };

    case 409:
      return {
        ...base,
        causa: 'conflicto',
        titulo: 'Ya existe, o cambió mientras tanto',
        mensaje: textoCrudo || 'Otro usuario tocó lo mismo antes que tú.',
        accion: 'Recarga para ver el estado actual y repite el cambio si sigue haciendo falta.',
      };

    case 502:
      // El proveedor. Reintentable, y el código de Hikvision va al parte.
      return {
        ...base,
        causa: 'proveedor',
        titulo: 'Hik-Connect no respondió bien',
        mensaje: textoCrudo || 'El proveedor devolvió un error al procesar la petición.',
        accion: 'Vuelve a intentarlo. Si se repite, apunta el código y avisa a soporte.',
        reintentable: true,
        codigoProveedor: cuerpo?.errorCode,
        subsistema: cuerpo?.subsistema,
      };

    case 503:
      // NO es lo mismo que el 502, y confundirlos cuesta una llamada al
      // proveedor por algo que se arregla en el .env de nuestra propia API.
      return {
        ...base,
        causa: 'sin-configurar',
        titulo: 'Falta configurar Hik-Connect',
        mensaje:
          'El servidor no tiene las credenciales de Hikvision (HCT_APP_KEY / HCT_SECRET_KEY).',
        accion:
          'Lo resuelve un administrador en el .env de la API. Se generan en el portal HCT, ' +
          'en Team Management → Team Configuration → API Integration. Reintentar no sirve de nada.',
      };

    case 500:
      return {
        ...base,
        causa: 'servidor',
        titulo: 'Error del servidor',
        mensaje: textoCrudo || 'Algo falló del lado de la API.',
        accion: 'Vuelve a intentarlo. Queda registrado en la bitácora.',
        reintentable: true,
      };

    default:
      return {
        ...base,
        causa: 'desconocido',
        titulo: 'Algo salió mal',
        mensaje: textoCrudo || 'No se pudo completar la operación.',
        accion: 'Vuelve a intentarlo.',
        reintentable: true,
      };
  }
}

/** Atajo para los sitios donde solo hace falta la frase. */
export const mensajeDeError = (e: unknown): string => normalizarError(e).mensaje;

/* ══════════════════════════════════════════════════════════════════════════
   P5-FAMILIA — el portal del tutor, tipado
   Solo se AÑADE: nada de lo de arriba cambia.

   `api.familia.*` ya existía y devuelve `any[]`. El portal del papá es la
   pantalla que más cuesta equivocarse —si la hora de entrada se pinta mal, la
   familia llama al colegio— así que aquí se envuelven los mismos endpoints
   con los tipos reales de `@escuela/dominio`.

   Tres cosas que hay que saber para tocar esto:

   1. **`tutorId` viaja en la consulta.** El API lo resuelve solo cuando el rol
      es TUTOR (`portal-familia.service.ts`, `resolverTutorId`), pero pasarlo
      permite que ADMIN o DIRECTOR abran el portal de una familia concreta
      para reproducir lo que ve el papá. `api.familia.notificaciones` no lo
      admitía; aquí sí.
   2. **Las fechas son `string` ISO.** No hay un solo `Date` en las
      respuestas; convertir es trabajo de la pantalla.
   3. **Aquí no hay biométricos.** Ninguna de estas rutas devuelve ni acepta
      `photoData` (ADR-0005). Si algún día lo hiciera, es un bug.

   Los tipos se importan en línea (`import('@escuela/dominio')`) para no tocar
   la cabecera del archivo, que es de todos.
   ══════════════════════════════════════════════════════════════════════════ */

type HijoPortal = import('@escuela/dominio').HijoPortalFamilia;
type MarcajeDelDia = import('@escuela/dominio').MarcajeAsistencia;
type AvisoTutor = import('@escuela/dominio').Notificacion;
type ConsentimientoPortal = import('@escuela/dominio').ConsentimientoDelPortal;
type CargoDelHijo = import('@escuela/dominio').CargoConAlumno;
type CursoDelHijo = import('@escuela/dominio').CursoConTareas;
type BoletaDelHijo = import('@escuela/dominio').BoletaConSnapshot;
type PropositoDominio = import('@escuela/dominio').PropositoConsentimiento;

const conTutor = (base: string, tutorId?: string | null) =>
  tutorId ? `${base}${base.includes('?') ? '&' : '?'}tutorId=${encodeURIComponent(tutorId)}` : base;

export const portalFamilia = {
  /** GET /familia/hijos — `tutores` viene filtrado al tutor que pregunta. */
  hijos: (tenantId: string, tutorId?: string | null) =>
    pedir<HijoPortal[]>(conTutor(`/tenants/${tenantId}/familia/hijos`, tutorId)),

  /**
   * GET /asistencia?fecha=YYYY-MM-DD — al TUTOR le llegan solo los marcajes
   * de sus hijos; el filtro lo hace el servidor, no esta llamada.
   * `fecha` es día de calendario del colegio, no ISO con hora.
   */
  asistenciaDelDia: (tenantId: string, fecha: string) =>
    pedir<MarcajeDelDia[]>(`/tenants/${tenantId}/asistencia?fecha=${encodeURIComponent(fecha)}`),

  /** GET /familia/notificaciones — las últimas 100, leídas y sin leer. */
  avisos: (tenantId: string, tutorId?: string | null) =>
    pedir<AvisoTutor[]>(conTutor(`/tenants/${tenantId}/familia/notificaciones`, tutorId)),

  marcarAvisoLeido: (tenantId: string, avisoId: string, tutorId?: string | null) =>
    pedir<AvisoTutor>(
      conTutor(`/tenants/${tenantId}/familia/notificaciones/${avisoId}/leer`, tutorId),
      { method: 'PATCH' },
    ),

  consentimientos: (tenantId: string, tutorId?: string | null) =>
    pedir<ConsentimientoPortal[]>(
      conTutor(`/tenants/${tenantId}/familia/consentimientos`, tutorId),
    ),

  otorgarConsentimiento: (
    tenantId: string,
    datos: { alumnoId: string; proposito: PropositoDominio; tutorId?: string | null },
  ) =>
    pedir<ConsentimientoPortal>(`/tenants/${tenantId}/familia/consentimientos`, {
      method: 'POST',
      // PORTAL_TUTOR es el medio: quedó registrado que se firmó desde aquí.
      body: JSON.stringify({ ...datos, medio: 'PORTAL_TUTOR' }),
    }),

  revocarConsentimiento: (tenantId: string, consentimientoId: string) =>
    pedir<ConsentimientoPortal>(
      `/tenants/${tenantId}/familia/consentimientos/${consentimientoId}/revocar`,
      { method: 'POST' },
    ),

  /** GET /cobranza/cargos — el servidor recorta a los hijos del tutor. */
  cargos: (tenantId: string) => pedir<CargoDelHijo[]>(`/tenants/${tenantId}/cobranza/cargos`),

  /** GET /cursos — ya viene filtrado a los grupos de sus hijos. */
  cursos: (tenantId: string) => pedir<CursoDelHijo[]>(`/tenants/${tenantId}/cursos`),

  /** GET /boletas — al tutor solo le llegan las publicadas. */
  boletas: (tenantId: string, alumnoId?: string) =>
    pedir<BoletaDelHijo[]>(
      `/tenants/${tenantId}/boletas${alumnoId ? `?alumnoId=${encodeURIComponent(alumnoId)}` : ''}`,
    ),
};

/* ══════════════════════════════════════════════════════════════════════════
   P2-CASETA — la caseta y los pases de visitante, tipados
   Solo se AÑADE: nada de lo de arriba cambia.

   Dos pantallas comparten este bloque porque comparten el mismo problema: el
   que está de pie en la puerta. La caseta le dice quién acaba de pasar; las
   visitas le dan un pase a quien no tiene rostro enrolado.

   Tres cosas que hay que saber antes de tocarlo:

   1. **`/accesos/eventos` no pagina ni filtra.** Devuelve los 200 más
      recientes del plantel, ya ordenados de nuevo a viejo, con `persona` y
      `puerta` incluidas. Cualquier corte —por hora, por nombre, por puerta—
      se hace en el navegador sobre esos 200. Si un día el colegio pasa de
      200 eventos antes del recreo, la ventana se queda corta y hay que
      añadir un parámetro en el API; no hay forma de disimularlo desde aquí,
      y por eso la pantalla dice siempre «de los últimos 200».
   2. **El techo es 120 peticiones por minuto y por IP**, y en la caseta hay
      un navegador abierto todo el día. Sondear a 5 s son 12/min; la salud de
      los lectores va a 60 s porque cambia despacio. El resto —inventario y
      lista de alumnos— se pide UNA vez al entrar. Nada de esto se puede
      bajar sin revisar ese presupuesto.
   3. **`/accesos/abrir` abre y no existe cerrar** (ADR-0010). No es que falte
      el método: el software no cierra puertas nunca. Si alguien viene a
      añadir `cerrarPuerta` aquí, la respuesta está en el ADR.

   Los tipos se importan en línea, como hizo P5-FAMILIA, para no tocar la
   cabecera del archivo, que es de todos.
   ══════════════════════════════════════════════════════════════════════════ */

type EventoDeAcceso = import('@escuela/dominio').EventoAcceso;
type PersonaQuePasa = import('@escuela/dominio').Persona;
type PuertaDelPlantel = import('@escuela/dominio').Puerta;
type SaludDeLector = import('@escuela/dominio').SaludPuerta;
type SitioDelPlantel = import('@escuela/dominio').SitioConPuertas;
type AlumnoDelPadron = import('@escuela/dominio').AlumnoListado;
type VisitaGuardada = import('@escuela/dominio').Visita;
type NivelDeAcceso = import('@escuela/dominio').NivelAccesoLocal;

/**
 * Un paso por un torniquete, con la persona y la puerta ya resueltas.
 *
 * `personaNombre` y `puertaNombre` vienen desnormalizados en el propio evento
 * y pueden haberse quedado viejos —en la base sembrada dicen «Entrada» donde
 * la puerta ya se llama «Torniquete entrada»—. Para pintar, manda `puerta` y
 * `persona`; los campos planos son solo el respaldo de cuando el evento llegó
 * de una puerta que ya no está en el inventario.
 *
 * Aquí no hay foto ni plantilla facial, y nunca la habrá (ADR-0005).
 */
export interface PasoPorLaPuerta extends EventoDeAcceso {
  persona: PersonaQuePasa | null;
  puerta: PuertaDelPlantel | null;
}

export const caseta = {
  /** GET /accesos/eventos — los 200 últimos, de nuevo a viejo. Se sondea. */
  pasos: () => pedir<PasoPorLaPuerta[]>('/accesos/eventos'),

  /**
   * GET /plataforma/salud-puertas — qué lector lleva rato mudo.
   *
   * Ojo con el `motivo`: viene escrito para leerse tal cual y distingue el
   * silencio sospechoso del silencio normal. No lo sustituyas por un texto
   * propio, que es justo lo que convierte la alerta en ruido.
   */
  saludDeLectores: () => pedir<SaludDeLector[]>('/plataforma/salud-puertas'),

  /** GET /plataforma/sitios — inventario local. Da el sentido de cada puerta. */
  sitios: () => pedir<SitioDelPlantel[]>('/plataforma/sitios'),

  /**
   * GET /tenants/:id/alumnos — solo para saber el grupo de quien pasa y para
   * poder responder «ese alumno existe pero todavía no ha pasado».
   * RECEPCION no lo tiene: la pantalla se apaña sin grupo.
   */
  padron: (tenantId: string) => pedir<AlumnoDelPadron[]>(`/tenants/${tenantId}/alumnos`),

  /** POST /accesos/abrir — apertura remota. Se confirma antes, siempre. */
  abrir: (puertaIds: string[]) =>
    pedir<unknown>('/accesos/abrir', {
      method: 'POST',
      body: JSON.stringify({ puertaIds }),
    }),
};

/**
 * Lo que devuelve crear una visita: la fila guardada MÁS el QR.
 *
 * `qrBase64` es la única parte que no se guarda en ninguna base: HCT lo emite,
 * viaja una vez en esta respuesta y se pinta. Recargar la pantalla no lo trae
 * de vuelta, y eso es deliberado —guardar el QR sería guardar una credencial
 * de acceso al colegio—. `respaldoPin` sí queda en la fila, para el caso de
 * que el visitante no pueda enseñar el teléfono en la puerta.
 */
export interface VisitaCreada extends VisitaGuardada {
  qrBase64?: string | null;
}

export const pasesDeVisita = {
  /** GET /tenants/:id/visitas — las 200 últimas, de la más reciente. */
  listar: (tenantId: string) => pedir<VisitaGuardada[]>(`/tenants/${tenantId}/visitas`),

  /** GET /tenants/:id/niveles-acceso — por qué puertas va a servir el pase. */
  niveles: (tenantId: string) =>
    pedir<NivelDeAcceso[]>(`/tenants/${tenantId}/niveles-acceso`),

  /**
   * POST /tenants/:id/visitas.
   *
   * `desde` y `hasta` van en ISO 8601 **con offset local**. Mandar una «Z» a
   * secas hace que HCT devuelva un pase vacío, así que el selector de fecha
   * de la pantalla nunca produce UTC: ver `aIsoConOffset` en `app/visitas`.
   */
  crear: (
    tenantId: string,
    datos: {
      nombre: string;
      desde: string;
      hasta: string;
      accessLevelIds: string[];
      telefono?: string;
      email?: string;
      aperturas?: number;
    },
  ) =>
    pedir<VisitaCreada>(`/tenants/${tenantId}/visitas`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** DELETE — cancela la visita y revoca el pase en HCT. */
  cancelar: (tenantId: string, id: string) =>
    pedir<VisitaGuardada>(`/tenants/${tenantId}/visitas/${id}`, { method: 'DELETE' }),
};

/* ══════════════════════════════════════════════════════════════════════════
   P4-ASISTENCIA — el pase de lista del día, tipado
   Solo se AÑADE: nada de lo de arriba cambia.

   `api.escuela.asistencia` y `api.escuela.alumnos` ya existían y devuelven
   `any[]`. La pantalla de asistencia no puede vivir con eso porque su trabajo
   es CRUZAR tres listas —matrícula, marcajes y grupos— y un cruce con `any`
   se rompe en silencio: basta que un campo cambie de nombre para que todos
   los alumnos salgan como falta y nadie se entere.

   Cuatro cosas que hay que saber antes de tocar esto:

   1. **`/asistencia` devuelve UN día y solo quien SÍ pasó.** No hay fila para
      el ausente: la falta es la ausencia de dato. Quien quiera contar faltas
      tiene que traerse la matrícula y restar — y asumir el riesgo de que un
      lector caído se vea igual que un grupo entero que no vino.
   2. **No trae la clasificación del paso.** El dominio del servidor sabe
      distinguir ENTRADA de RETARDO (`escuela/dominio/acceso.ts`,
      `clasificarEntrada`), pero `AsistenciaMarcaje` no guarda el resultado y
      la respuesta no lo incluye. El retardo se calcula en la pantalla y ahí
      se dice que es un cálculo de la vista.
   3. **`proyectar` procesa 500 eventos por llamada** (`take: 500` en
      `asistencia.service.ts`). Devuelve cuántos creó; si devuelve 500 es que
      quedan más y hay que repetir. Por eso el tipo del retorno no es `void`.
   4. **El roster depende del rol.** `/alumnos` es de staff (403 al TUTOR) y
      `/familia/hijos` es del tutor (403 al DOCENTE). `/grupos` cuelga de
      `AulaController`, que NO incluye OPERADOR: la pantalla tiene que
      sobrevivir a ese 403 sin quedarse en blanco.

   Los tipos se importan en línea, como hizo P5, para no tocar la cabecera del
   archivo, que es de todos.
   ══════════════════════════════════════════════════════════════════════════ */

type MarcajeDelPase = import('@escuela/dominio').MarcajeAsistencia;
type AlumnoDelPlantel = import('@escuela/dominio').AlumnoListado;
type HijoDelTutor = import('@escuela/dominio').HijoPortalFamilia;
type GrupoDelCiclo = import('@escuela/dominio').GrupoConCiclo;

export const asistenciaEscolar = {
  /**
   * GET /asistencia?fecha=YYYY-MM-DD — marcajes de UN día del calendario del
   * colegio (la ventana la calcula el servidor en `ZONA_ESCOLAR`). Sin
   * paginar y sin filtro por grupo: el filtrado es cosa del navegador.
   */
  delDia: (tenantId: string, fecha: string) =>
    pedir<MarcajeDelPase[]>(`/tenants/${tenantId}/asistencia?fecha=${encodeURIComponent(fecha)}`),

  /**
   * POST /asistencia/proyectar — convierte eventos de torniquete en marcajes.
   * Máximo 500 por llamada; `creados === 500` significa «quedan más».
   */
  proyectar: (tenantId: string) =>
    pedir<{ creados: number }>(`/tenants/${tenantId}/asistencia/proyectar`, { method: 'POST' }),

  /** GET /alumnos — la matrícula completa, con bajas incluidas (`activo`). */
  alumnos: (tenantId: string) => pedir<AlumnoDelPlantel[]>(`/tenants/${tenantId}/alumnos`),

  /** GET /familia/hijos — el roster que sí puede pedir un TUTOR. */
  hijosDelTutor: (tenantId: string) =>
    pedir<HijoDelTutor[]>(`/tenants/${tenantId}/familia/hijos`),

  /** GET /grupos — 403 para OPERADOR; quien llame debe tener un plan B. */
  grupos: (tenantId: string) => pedir<GrupoDelCiclo[]>(`/tenants/${tenantId}/grupos`),
};

/* ══════════════════════════════════════════════════════════════════════════
   P1-PANEL — lo que necesita la portada, tipado
   Solo se AÑADE: nada de lo de arriba cambia.

   La portada es la pantalla que ve un director en una demo, y hasta hoy pedía
   seis cosas con `any` y se comía los 403 en silencio. Aquí se envuelven los
   mismos endpoints con los tipos de `@escuela/dominio`, y con una nota al lado
   de cada uno de QUÉ ROL puede pedirlo — porque la portada decide antes de
   llamar, en vez de llamar y tragarse el rechazo. Un 403 tragado sigue saliendo
   en la consola del navegador y en la bitácora del servidor, y en una demo eso
   se ve.

   Lo que NO se envuelve porque ya venía tipado arriba: `api.conexion`,
   `api.sitios`, `api.saludPuertas`, `api.saludEscuela` y `api.abrirPuerta`.
   ══════════════════════════════════════════════════════════════════════════ */

type ResumenDePortada = import('@escuela/dominio').ResumenTenant;
type SaludDelPlantel = import('@escuela/dominio').SaludEscuela;
type ArcoConReloj = import('@escuela/dominio').SolicitudArcoConReloj;
type VisitaDelPlantel = import('@escuela/dominio').Visita;
type CursoDelPlantel = import('@escuela/dominio').CursoConTareas;
type ReenrolamientoDelCiclo = import('@escuela/dominio').ReenrolamientoPendiente;

export const panelPortada = {
  /**
   * GET /tenants/:id/resumen — todos los roles con tenant, sin excepción
   * (`ResumenController` los enumera a los siete). Al TUTOR le llegan los
   * mismos cuatro números contados solo sobre su familia: no es que el
   * colegio tenga dos alumnos, es que él tiene dos hijos.
   */
  resumen: (tenantId: string) => pedir<ResumenDePortada>(`/tenants/${tenantId}/resumen`),

  /**
   * GET /health/escuela — cualquier rol con tenant, aunque los recuentos son
   * de trabajo interno y no todos deberían verlos.
   *
   * `api.saludEscuela()` (arriba) declara los ocho conteos pero se dejó fuera
   * `ok`, `tenantId` y sobre todo `advertencias`, que es lo único accionable
   * de la respuesta. Como ese método es de todos y ya tiene llamadores, aquí
   * va la versión completa en vez de cambiarlo.
   */
  salud: () => pedir<SaludDelPlantel>('/health/escuela'),

  /**
   * GET /tenants/:id/reenrolamiento-pendiente — ADMIN, DIRECTOR, OPERADOR.
   * Es una lista de trabajo, no una alarma: el rostro caduca al cambiar de
   * ciclo (ADR-0006) y mientras tanto el alumno pasa con credencial alterna.
   */
  reenrolamiento: (tenantId: string) =>
    pedir<ReenrolamientoDelCiclo>(`/tenants/${tenantId}/reenrolamiento-pendiente`),

  /**
   * GET /tenants/:id/privacidad/arco — ADMIN, DIRECTOR, TUTOR (el tutor solo
   * las suyas). `reloj.enRiesgo` cuenta DÍAS HÁBILES, que es lo que cuenta la
   * ley.
   *
   * OJO al filtrar: `relojArco()` no mira `ejecutadaEn`, así que una solicitud
   * ya EJECUTADA sigue llegando con `enRiesgo: true` para siempre. Quien
   * cuente vencimientos tiene que descartar los estados terminales él mismo
   * (ver `arcoAbierta` más abajo) o enseñará plazos de trámites cerrados.
   */
  arco: (tenantId: string) => pedir<ArcoConReloj[]>(`/tenants/${tenantId}/privacidad/arco`),

  /**
   * GET /tenants/:id/visitas — ADMIN, OPERADOR, RECEPCION. **El DIRECTOR no
   * está** en `VisitasController`, aunque la intuición diga lo contrario.
   */
  visitas: (tenantId: string) => pedir<VisitaDelPlantel[]>(`/tenants/${tenantId}/visitas`),

  /**
   * GET /tenants/:id/cursos — ADMIN, DIRECTOR, DOCENTE, TUTOR.
   *
   * Devuelve los cursos del PLANTEL entero, no los del docente que pregunta:
   * el `alcance` del servicio solo recorta al TUTOR. Si vas a escribir «mis
   * cursos», filtra por `docenteUsuarioId` en el cliente o estarás enseñando
   * los treinta y nueve del colegio con la etiqueta equivocada.
   */
  cursos: (tenantId: string) => pedir<CursoDelPlantel[]>(`/tenants/${tenantId}/cursos`),
};

/**
 * Una solicitud ARCO sigue viva y por tanto su plazo cuenta.
 *
 * NEGADA y EJECUTADA son finales: el expediente se cerró y da igual lo que
 * diga el reloj. CONCEDIDA sí cuenta, porque queda el plazo de ejecución.
 */
export function arcoAbierta(estado: ArcoConReloj['estado']): boolean {
  return estado === 'RECIBIDA' || estado === 'EN_TRAMITE' || estado === 'CONCEDIDA';
}
