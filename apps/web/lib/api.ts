/** Cliente del backend propio. El navegador NUNCA habla con Hikvision. */
export const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';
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

/**
 * El correo y la contraseña estaban bien pero la cuenta tiene la verificación en dos pasos: el servidor no abrió
 * sesión, entregó un desafío de 5 minutos. `SesionGuard` lo guarda y lleva a `/verificar`.
 */
export class RequiereDosPasos extends Error {
  constructor(public desafio: string) {
    super('Falta el segundo paso: escribe el código de tu aplicación.');
    this.name = 'RequiereDosPasos';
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

export const CREDENCIALES_MAL =
  'El correo o la contraseña no coinciden. Tras 5 intentos fallidos la cuenta se bloquea 15 minutos.';

export const ENLACE_SOPORTE_MAL =
  'El enlace de la consola ya se usó o venció (duran 5 minutos). Pide otro desde la consola.';

export function esProhibido(e: unknown): boolean {
  return e instanceof ErrorApi && e.status === 403;
}

export async function pedir<T>(ruta: string, init?: RequestInit): Promise<T> {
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

export type Rol =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'DIRECTOR'
  | 'DOCENTE'
  | 'TUTOR'
  | 'OPERADOR'
  | 'RECEPCION'
  | 'ALUMNO'
  | 'PREFECTO'
  | 'ORIENTADOR'
  | 'CONTROL_ESCOLAR'
  | 'CAJA'
  | 'RECTOR'
  | 'DIRECTOR_ACADEMICO';

export interface UsuarioSesion {
  id: string;
  email: string;
  nombre?: string;
  rol: Rol;
  tenantId: string | null;
  tutorId?: string | null;
  /** Solo en cuentas ALUMNO: su nivel (decide si paga su colegiatura). */
  nivelAlumno?: string | null;
  /**
   * Solo en cuentas de dirección: qué parte del plantel ve (`TODO`, `RECORTADO` por nivel o carrera, o
   * `SIN_ASIGNAR`). Decide si se le ofrece cobrar y las colegiaturas: con nivel o carrera lee en Cobranza solo
   * los adeudos de su recorte (decisión a, 05-12-2026).
   */
  direccionAlcance?: 'TODO' | 'RECORTADO' | 'SIN_ASIGNAR';
  /**
   * Solo cuando `DOS_PASOS_OBLIGATORIO` está encendida en el servidor y esta cuenta es de un rol que la exige sin tener
   * la verificación en dos pasos: `SesionGuard` la lleva al alta guiada y la API cierra todo lo demás hasta terminarla.
   */
  debeActivar2fa?: true;
  /** Solo cuando la cuenta entra «como» otro rol (rectoría o dirección académica como administración). */
  rolReal?: Rol;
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
    // Un 401 aquí no es una sesión vencida: es correo o contraseña mal escritos
    // (o la cuenta bloqueada por intentos). Antes salía «Tu sesión expiró» y la
    // persona no sabía que solo había tecleado mal (03-12-2026, primer ingreso).
    const r = await pedir<
      | { accessToken: string; usuario: UsuarioSesion; debeActivar2fa?: boolean }
      | { requiere2fa: true; desafio: string }
    >('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }).catch((e: unknown) => {
      if (e instanceof NoAutenticado) throw new ErrorApi(400, CREDENCIALES_MAL, { message: CREDENCIALES_MAL });
      throw e;
    });
    // Con 2FA la contraseña sola no abre sesión: no hay token que guardar (antes se guardaba «undefined»).
    if ('requiere2fa' in r) throw new RequiereDosPasos(r.desafio);
    sesion.guardar(r.accessToken);
    return r.debeActivar2fa ? { ...r.usuario, debeActivar2fa: true as const } : r.usuario;
  },
  /** Enlace de la consola central: un solo uso, 5 minutos. */
  async canjearSoporte(token: string) {
    const r = await pedir<{ accessToken: string; usuario: UsuarioSesion }>('/auth/soporte/canjear', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }).catch((e: unknown) => {
      if (e instanceof NoAutenticado) throw new ErrorApi(400, ENLACE_SOPORTE_MAL, { message: ENLACE_SOPORTE_MAL });
      throw e;
    });
    sesion.guardar(r.accessToken);
    return r.usuario;
  },
  yo: () => pedir<UsuarioSesion>('/auth/yo'),
  cambiarPassword: async (passwordActual: string, passwordNueva: string) => {
    const r = await pedir<{ ok: true; accessToken?: string }>('/auth/cambiar-password', {
      method: 'POST',
      body: JSON.stringify({ passwordActual, passwordNueva }),
    });
    // Cambiar la contraseña cierra las demás sesiones; esta sigue con el token que manda el servidor.
    if (r.accessToken) sesion.guardar(r.accessToken);
    return r;
  },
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
        nivel: 'PREESCOLAR' | 'PRIMARIA' | 'SECUNDARIA' | 'PREPARATORIA' | 'UNIVERSIDAD';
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
      pedir<any[]>(`/tenants/${tenantId}/boletas${alumnoId ? `?alumnoId=${alumnoId}` : ''}`),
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
    nivelesAcceso: (tenantId: string) => pedir<any[]>(`/tenants/${tenantId}/niveles-acceso`),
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
    aviso: (tenantId: string) => pedir<{ aviso: string }>(`/tenants/${tenantId}/privacidad/aviso`),
    listar: (tenantId: string) => pedir<any[]>(`/tenants/${tenantId}/privacidad/arco`),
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
  if (e instanceof ErrorApi && e.message === ENLACE_SOPORTE_MAL) {
    return {
      causa: 'validacion',
      titulo: 'El enlace ya no sirve',
      mensaje: 'Los enlaces de la consola se usan una sola vez y duran 5 minutos.',
      accion: 'Vuelve a la consola y pulsa otra vez «Entrar».',
      reintentable: false,
      status: 401,
      original: e.message,
    };
  }
  if (e instanceof ErrorApi && e.message === CREDENCIALES_MAL) {
    return {
      causa: 'validacion',
      titulo: 'No pudimos entrar',
      mensaje: 'El correo o la contraseña no coinciden.',
      accion: 'Revisa que estén bien escritos. Tras 5 intentos fallidos la cuenta se bloquea 15 minutos.',
      reintentable: false,
      status: 401,
      original: e.message,
    };
  }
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

/**
 * GET /familia/acumulado — lo que lleva cada hijo en el periodo.
 *
 * La cifra que de verdad mueve algo, y no es la de hoy. Ver
 * `apps/api/src/escuela/dominio/acumulado.ts` para las fuentes.
 *
 * `faltasTipicasDelGrupo` puede ser `null` y hay que respetarlo: significa
 * «no se compara» —grupo de menos de cinco, o hijo sin grupo—, nunca cero.
 */
export interface AcumuladoDelHijo {
  alumnoId: string;
  nombre: string;
  nivel: import('@escuela/dominio').NivelEscolar;
  grupoId: string | null;
  grupoNombre: string | null;
  /**
   * `clave` es el `PeriodoEvaluacion.nombre`, que es la cadena con la que se
   * guardan `Calificacion.periodo` y `Boleta.periodo`. `null` = el plantel no
   * tiene catálogo de periodos, así que no se puede filtrar nada con esto.
   */
  periodo: { nombre: string; clave: string | null; desde: string; hasta: string };
  diasHabiles: number;
  presentes: number;
  faltas: number;
  faltasJustificadas: number;
  retardos: number;
  faltasTipicasDelGrupo: number | null;
}

export const portalFamilia = {
  /** GET /familia/acumulado — solo el tutor de la sesión; no admite `?tutorId=`. */
  acumulado: (tenantId: string) =>
    pedir<AcumuladoDelHijo[]>(`/tenants/${tenantId}/familia/acumulado`),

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
   * GET /asistencia/roster — matrícula mínima (persona.id + grupo). La caseta
   * solo necesita enriquecer pases; el padrón gordo de `/alumnos` sobra.
   * El enrolamiento facial sigue pidiendo `/alumnos` por su lado.
   */
  padron: (tenantId: string) =>
    pedir<
      Array<{
        id: string;
        activo: boolean;
        nivel: string;
        grupoId: string | null;
        persona: { id?: string; nombre: string };
        grupo: { id: string; nombre: string } | null;
      }>
    >(`/tenants/${tenantId}/asistencia/roster`),

  /** POST /accesos/abrir — apertura remota. Se confirma antes, siempre. */
  abrir: (puertaIds: string[]) =>
    pedir<unknown>('/accesos/abrir', {
      method: 'POST',
      body: JSON.stringify({ puertaIds }),
    }),
};

/* ══════════════════════════════════════════════════════════════════════════
   ORQUESTACIÓN DE ACCESO (ADR-0011) — reglas del plantel y alertas de puerta.
   El evaluador vive en el servidor; aquí solo se configura, se simula y se
   atiende. Ninguna regla cierra una salida: lo más fuerte es una alerta.
   ══════════════════════════════════════════════════════════════════════════ */

export type EfectoRegla =
  | 'TOLERANCIA_ENTRADA'
  | 'EXIMIR_RETARDO'
  | 'ALERTA_SALIDA'
  | 'AUTORIZAR_SALIDA'
  | 'ALERTA_PASO'
  | 'SILENCIAR_AVISO_TUTOR';
export type SeveridadAlerta = 'INFO' | 'ATENCION' | 'URGENTE';
export type TipoPersonaRegla = 'ALUMNO' | 'DOCENTE' | 'STAFF';
export type NivelRegla = 'PREESCOLAR' | 'PRIMARIA' | 'SECUNDARIA' | 'PREPARATORIA' | 'UNIVERSIDAD';

export interface CamposRegla {
  nombre: string;
  descripcion?: string | null;
  activa: boolean;
  prioridad: number;
  efecto: EfectoRegla;
  tiposPersona: TipoPersonaRegla[];
  niveles: NivelRegla[];
  grupoIds: string[];
  personaIds: string[];
  puertaIds: string[];
  sentido: 'ENTRADA' | 'SALIDA' | 'CUALQUIERA';
  diasSemana: number[];
  horaDesde: string | null;
  horaHasta: string | null;
  vigenteDesde: string | null;
  vigenteHasta: string | null;
  calendario: 'SIEMPRE' | 'SOLO_LABORABLES' | 'SOLO_NO_LABORABLES';
  toleranciaMin: number | null;
  severidad: SeveridadAlerta;
  mensaje: string | null;
}

export interface ReglaGuardada extends CamposRegla {
  id: string;
  plantilla: string | null;
  creadoEn: string;
  actualizadoEn: string;
  alertasAbiertas: number;
}

export interface PlantillaRegla {
  clave: string;
  titulo: string;
  explicacion: string;
  yaUsada: boolean;
  regla: Omit<CamposRegla, 'activa'>;
}

export interface TrazaRegla {
  reglaId: string;
  reglaNombre: string;
  efecto: EfectoRegla;
  aplico: boolean;
  motivo: string;
}

export interface ResultadoSimulacion {
  paso: {
    fecha: string;
    hora: string;
    diaSemana: number;
    diaNoLaborable: boolean;
    clasificacionBase: 'ENTRADA' | 'RETARDO' | 'SALIDA' | 'NINGUNA' | null;
    minutosTarde: number | null;
    personaNombre: string | null;
    tipoPersona: TipoPersonaRegla;
  };
  dictamen: {
    clasificacion: 'ENTRADA' | 'RETARDO' | 'SALIDA' | 'NINGUNA' | null;
    clasificacionAjustada: boolean;
    avisarTutor: boolean;
    alertas: Array<{
      reglaId: string;
      reglaNombre: string;
      severidad: SeveridadAlerta;
      codigo: string;
      mensaje: string;
    }>;
    reglasAplicadas: string[];
    traza: TrazaRegla[];
  };
}

export interface PasoASimular {
  tipoPersona: TipoPersonaRegla;
  personaId?: string;
  nivel?: NivelRegla;
  grupoId?: string;
  puertaId?: string;
  sentido: 'ENTRADA' | 'SALIDA';
  fecha: string;
  hora: string;
  incluirInactivas?: boolean;
  borrador?: Partial<CamposRegla>;
}

export interface AlertaDePuerta {
  id: string;
  personaId: string | null;
  personaNombre: string | null;
  puertaNombre: string | null;
  reglaId: string | null;
  reglaNombre: string;
  codigo: 'SALIDA_NO_AUTORIZADA' | 'PASO_VIGILADO' | string;
  severidad: SeveridadAlerta;
  mensaje: string;
  ocurrioEn: string;
  estado: 'ABIERTA' | 'ATENDIDA' | 'DESCARTADA';
  atendidaEn: string | null;
  atendidaPorNombre: string | null;
  nota: string | null;
}

export interface ResumenAlertas {
  abiertas: Record<SeveridadAlerta, number>;
  totalAbiertas: number;
  hoy: number;
}

export const reglasDeAcceso = {
  listar: (tenantId: string) => pedir<ReglaGuardada[]>(`/tenants/${tenantId}/reglas-acceso`),
  plantillas: (tenantId: string) =>
    pedir<PlantillaRegla[]>(`/tenants/${tenantId}/reglas-acceso/plantillas`),
  desdePlantilla: (tenantId: string, clave: string) =>
    pedir<ReglaGuardada>(
      `/tenants/${tenantId}/reglas-acceso/plantillas/${encodeURIComponent(clave)}`,
      {
        method: 'POST',
      },
    ),
  crear: (tenantId: string, regla: Partial<CamposRegla>) =>
    pedir<ReglaGuardada>(`/tenants/${tenantId}/reglas-acceso`, {
      method: 'POST',
      body: JSON.stringify(regla),
    }),
  actualizar: (tenantId: string, id: string, cambios: Partial<CamposRegla>) =>
    pedir<ReglaGuardada>(`/tenants/${tenantId}/reglas-acceso/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(cambios),
    }),
  eliminar: (tenantId: string, id: string) =>
    pedir<{ ok: true }>(`/tenants/${tenantId}/reglas-acceso/${id}`, { method: 'DELETE' }),
  simular: (tenantId: string, paso: PasoASimular) =>
    pedir<ResultadoSimulacion>(`/tenants/${tenantId}/reglas-acceso/simular`, {
      method: 'POST',
      body: JSON.stringify(paso),
    }),
};

export const alertasDePuerta = {
  listar: (
    tenantId: string,
    f: {
      estado?: 'ABIERTA' | 'ATENDIDA' | 'DESCARTADA' | 'TODAS';
      severidad?: SeveridadAlerta;
      desde?: string;
      hasta?: string;
      limite?: number;
    } = {},
  ) => {
    const q = new URLSearchParams(
      Object.entries(f)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => [k, String(v)]),
    ).toString();
    return pedir<{ alertas: AlertaDePuerta[]; total: number }>(
      `/tenants/${tenantId}/alertas-acceso${q ? `?${q}` : ''}`,
    );
  },
  resumen: (tenantId: string) =>
    pedir<ResumenAlertas>(`/tenants/${tenantId}/alertas-acceso/resumen`),
  atender: (tenantId: string, id: string, estado: 'ATENDIDA' | 'DESCARTADA', nota?: string) =>
    pedir<AlertaDePuerta>(`/tenants/${tenantId}/alertas-acceso/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ estado, ...(nota ? { nota } : {}) }),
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
  niveles: (tenantId: string) => pedir<NivelDeAcceso[]>(`/tenants/${tenantId}/niveles-acceso`),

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

  /** POST :id/consumir — «ya salió»: queda CONSUMIDA y el código deja de abrir. */
  consumir: (tenantId: string, id: string) =>
    pedir<VisitaGuardada>(`/tenants/${tenantId}/visitas/${id}/consumir`, { method: 'POST' }),

  /**
   * POST :id/reintentar — vuelve a pedir el código a HCT para un pase que se
   * quedó «Programada, sin código». `zona` es el offset local («-06:00»).
   */
  reintentar: (tenantId: string, id: string, datos: { accessLevelIds: string[]; zona?: string }) =>
    pedir<VisitaCreada>(`/tenants/${tenantId}/visitas/${id}/reintentar`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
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
   * GET /asistencia?fecha=YYYY-MM-DD[&grupoId=] — marcajes de UN día.
   * Con grupoId el servidor recorta matrícula y pasos a ese grupo.
   */
  delDia: (tenantId: string, fecha: string, grupoId?: string) => {
    const q = new URLSearchParams({ fecha });
    if (grupoId) q.set('grupoId', grupoId);
    return pedir<MarcajeDelPase[]>(`/tenants/${tenantId}/asistencia?${q}`);
  },

  /**
   * POST /asistencia/proyectar — convierte eventos de torniquete en marcajes.
   * Máximo 500 por llamada; `creados === 500` significa «quedan más».
   */
  proyectar: (tenantId: string) =>
    pedir<{ creados: number }>(`/tenants/${tenantId}/asistencia/proyectar`, { method: 'POST' }),

  /** GET /alumnos — la matrícula completa (legacy). Preferí `roster`. */
  alumnos: (tenantId: string) => pedir<AlumnoDelPlantel[]>(`/tenants/${tenantId}/alumnos`),

  /**
   * GET /asistencia/roster — id/nombre/activo/nivel/grupo sin familia ni tutores.
   */
  roster: (tenantId: string, grupoId?: string) => {
    const q = grupoId ? `?grupoId=${encodeURIComponent(grupoId)}` : '';
    return pedir<
      Array<{
        id: string;
        activo: boolean;
        nivel: AlumnoDelPlantel['nivel'];
        grupoId: string | null;
        persona: { id?: string; nombre: string };
        grupo: { id: string; nombre: string } | null;
      }>
    >(`/tenants/${tenantId}/asistencia/roster${q}`);
  },

  /** GET /familia/hijos — el roster que sí puede pedir un TUTOR. */
  hijosDelTutor: (tenantId: string) => pedir<HijoDelTutor[]>(`/tenants/${tenantId}/familia/hijos`),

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
  resumen: (tenantId: string, opciones: { mios?: boolean } = {}) =>
    pedir<ResumenDePortada>(`/tenants/${tenantId}/resumen${opciones.mios ? '?mios=1' : ''}`),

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
   * T0-DOCENTE-ALCANCE — **ya viene recortado**. Esto decía lo contrario y era
   * verdad hasta S3-ACADEMICO; desde entonces `alcanceDe()` de
   * `aula.controller.ts` recorta también al DOCENTE, con `DocenteCurso` y su
   * vigencia. A un DOCENTE esta ruta le devuelve exactamente los cursos que da
   * hoy; al TUTOR, los de los grupos de sus hijos; a dirección, el plantel.
   *
   * O sea: **no vuelvas a filtrar por `docenteUsuarioId` aquí**. Ese campo
   * admite un solo titular congelado, así que el filtro le borraba sus cursos
   * al auxiliar, al suplente y al co-titular. Si necesitas saber cuáles das tú
   * teniendo además el plantel delante (el caso de dirección), pregúntaselo a
   * `docentesEscolares.misCursos`, más abajo.
   *
   * A-21 — **«viene recortado» es a lo que VE, no a lo que DA.** El docente
   * ve además los cursos de los grupos donde es titular o coordina (lectura).
   * Quien cuente «mis cursos» —el panel de entrada— pasa `{ mios: true }` y el
   * servidor responde solo con los que da hoy.
   */
  cursos: (tenantId: string, opciones: { mios?: boolean } = {}) =>
    pedir<CursoDelPlantel[]>(`/tenants/${tenantId}/cursos${opciones.mios ? '?mios=1' : ''}`),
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

/* ══════════════════════════════════════════════════════════════════════════
   P6-AULA — aula, boletas y calendario, tipados
   Solo se AÑADE: nada de lo de arriba cambia.

   Las tres pantallas de este bloque comparten los controladores
   `AulaController` y `CalificacionesController`, así que comparten también
   las cinco trampas que hay que conocer antes de tocarlas:

   1. **`GET /cursos` ya viene recortado por docente.** (Corregido por
      T0-DOCENTE-ALCANCE; antes decía justo lo contrario y mandaba filtrar en
      el cliente por `docenteUsuarioId`.) Desde S3-ACADEMICO `alcanceDe()` de
      `aula.controller.ts:52-68` resuelve el alcance de un DOCENTE con
      `cursoIdsVigentes()`, que lee `DocenteCurso` con su `desde`/`hasta`. Un
      docente recibe SUS cursos, no los treinta y nueve del colegio. Dirección
      sí recibe el plantel entero, a propósito.

      Quien necesite distinguir «mías» de «del plantel» —el caso de dirección,
      o el de un docente que además dirige— llama a
      `docentesEscolares.misCursos` y cruza por id con `misCursos()`. **Nunca
      por `docenteUsuarioId`**: ese campo guarda un solo titular congelado, así
      que el auxiliar, el suplente y el co-titular salían con cero cursos y sin
      poder escribir en su propia materia.

   2. **`POST /calificaciones` guarda UNA calificación.** Un alumno, un curso,
      un periodo. No hay ruta para capturar un grupo entero, así que capturar
      treinta alumnos son treinta peticiones. `guardarCalificaciones` las manda
      en tandas cortas y devuelve el resultado fila por fila, porque el
      servidor puede aceptar veintiocho y rechazar dos.

   3. **La escala es 0–100, no 0–10.** Las 1 534 calificaciones sembradas van
      de 55 a 100 (`prisma/seed-escala.ts`). El esquema declara `valor Float`
      sin validar rango, así que nada impide guardar un 8 donde el resto del
      grupo tiene 85: la única defensa es la de la pantalla.

   4. **El docente solo captura en SUS cursos.** `calificaciones.service.ts`
      pregunta a `DocentesService.puedeConCurso()` —`DocenteCurso` vigente, no
      `docenteUsuarioId`, que es lo que comparaba antes de S3-ACADEMICO— y
      devuelve 403 si el curso no es suyo hoy; ADMIN y DIRECTOR pasan libres.
      Se sabe antes de llamar, así que la pantalla no debe ofrecer la captura
      de un curso ajeno. La misma pregunta, en el cliente, es
      `misCursos(cursos, idsDeMisCursos(alcance))`.

   5. **Publicar es del CICLO, no de un alumno.** `POST /ciclos/:id/boletas/
      publicar` recorre a todos los alumnos con grupo en ese ciclo y congela un
      `snapshot` por cada uno. Doscientos dos alumnos son doscientas dos
      boletas de golpe, y una publicada ya la ve el tutor.

   6. **Calificar una entrega ya no vive aquí.** Este bloque decía que no había
      endpoint para escribir `Entrega.calificacion` y que la nota solo se
      podía leer. Dejó de ser cierto: T1-CALIFICAR añadió
      `PATCH /tareas/:tareaId/entregas/:entregaId` y su pantalla. Lo que hay
      que saber —que la lista es la matrícula y no las entregas, y que la
      retroalimentación **no** es el comentario público de la tarea— está en
      el bloque `T1-CALIFICAR`, al final del archivo.

   Los tipos se importan en línea, como hicieron P5-FAMILIA y P2-CASETA, para
   no tocar la cabecera del archivo, que es de todos.
   ══════════════════════════════════════════════════════════════════════════ */

type CursoDelAula = import('@escuela/dominio').CursoConTareas;
type CursoAbierto = import('@escuela/dominio').CursoDetalle;
type GrupoDelAula = import('@escuela/dominio').GrupoConCiclo;
type ComentarioDelHilo = import('@escuela/dominio').ComentarioConAutor;
type TareaDelCurso = import('@escuela/dominio').Tarea;
type MaterialDelCurso = import('@escuela/dominio').MaterialCurso;
type EntregaDeTarea = import('@escuela/dominio').Entrega;
type RubricaDelCurso = import('@escuela/dominio').RubricaConCriterios;
type EventoDelCalendario = import('@escuela/dominio').EventoCalendarioConCurso;
type AlumnoDeLaLista = import('@escuela/dominio').AlumnoListado;
type CicloDelPlantel = import('@escuela/dominio').CicloEscolar;
type CalificacionDelAlumno = import('@escuela/dominio').CalificacionConCurso;
type CalificacionGuardada = import('@escuela/dominio').Calificacion;
type BoletaDelAlumno = import('@escuela/dominio').BoletaConSnapshot;
type MarcaDelColegio = import('@escuela/dominio').MarcaColegio;

/** La escala real del plantel. Vive aquí para que las tres pantallas coincidan. */
export const CALIFICACION_MINIMA = 0;
export const CALIFICACION_MAXIMA = 100;
/** Debajo de esto la boleta lo marca como materia a recuperar. */
export const CALIFICACION_APROBATORIA = 60;

export const aulaEscolar = {
  /**
   * GET /tenants/:id/cursos — ADMIN, DIRECTOR, DOCENTE, TUTOR.
   * Plantel entero salvo para el TUTOR. Ver trampa 1 de la cabecera.
   */
  cursos: (tenantId: string) => pedir<CursoDelAula[]>(`/tenants/${tenantId}/cursos`),

  /** GET /tenants/:id/cursos/:cursoId — trae tareas con entregas, comentarios y rúbrica. */
  curso: (tenantId: string, cursoId: string) =>
    pedir<CursoAbierto>(`/tenants/${tenantId}/cursos/${cursoId}`),

  /** GET /tenants/:id/grupos — al TUTOR solo los grupos de sus hijos. */
  grupos: (tenantId: string) => pedir<GrupoDelAula[]>(`/tenants/${tenantId}/grupos`),

  /**
   * POST /tenants/:id/cursos — ADMIN y DIRECTOR.
   *
   * `docenteUsuarioId` es el único sitio del cliente donde ese campo sigue
   * teniendo sentido, y no como criterio: `LmsService.crearCurso`
   * (`lms.service.ts:110-134`) lo usa para crear de paso la asignación TITULAR
   * en `DocenteCurso`, que es lo que de verdad da el acceso. Sin él el curso
   * nace y nadie puede darlo. Para añadir un segundo docente, cambiarle el
   * papel o ponerle fin está `POST /cursos/:id/docentes`, que todavía no tiene
   * pantalla.
   */
  crearCurso: (
    tenantId: string,
    datos: { grupoId: string; nombre: string; docenteUsuarioId?: string },
  ) =>
    pedir<CursoDelAula>(`/tenants/${tenantId}/cursos`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  crearTarea: (
    tenantId: string,
    cursoId: string,
    datos: { titulo: string; descripcion?: string; venceEn?: string; rubricaId?: string },
  ) =>
    pedir<TareaDelCurso>(`/tenants/${tenantId}/cursos/${cursoId}/tareas`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /**
   * POST /cursos/:id/materiales — **solo URL, y es a propósito** (ADR-0005 y
   * el comentario de `lms.service.ts`): no se suben binarios de menores al
   * API. El campo se llama `url` porque no hay ningún otro.
   */
  agregarMaterial: (
    tenantId: string,
    cursoId: string,
    datos: { titulo: string; url: string; tareaId?: string },
  ) =>
    pedir<MaterialDelCurso>(`/tenants/${tenantId}/cursos/${cursoId}/materiales`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** GET /tareas/:id/comentarios — orden ascendente, con el autor resuelto. */
  comentarios: (tenantId: string, tareaId: string) =>
    pedir<ComentarioDelHilo[]>(`/tenants/${tenantId}/tareas/${tareaId}/comentarios`),

  /**
   * POST /tareas/:id/comentarios — el servidor pone el autor a partir del
   * token: si es TUTOR resuelve su `tutorId`. No hace falta mandar autor.
   */
  comentar: (tenantId: string, tareaId: string, cuerpo: string) =>
    pedir<ComentarioDelHilo>(`/tenants/${tenantId}/tareas/${tareaId}/comentarios`, {
      method: 'POST',
      body: JSON.stringify({ cuerpo }),
    }),

  /** POST /tareas/:id/entregas — sin adjuntos: marca que la tarea se entregó. */
  entregar: (tenantId: string, tareaId: string, alumnoId: string) =>
    pedir<EntregaDeTarea>(`/tenants/${tenantId}/tareas/${tareaId}/entregas`, {
      method: 'POST',
      body: JSON.stringify({ alumnoId }),
    }),

  /** GET /rubricas?cursoId= — **el TUTOR recibe 403 aquí**, al revés que el resto del aula. */
  rubricas: (tenantId: string, cursoId?: string) =>
    pedir<RubricaDelCurso[]>(
      `/tenants/${tenantId}/rubricas${cursoId ? `?cursoId=${encodeURIComponent(cursoId)}` : ''}`,
    ),
};

/* ══════════════════════════════════════════════════════════════════════════
   T0-DOCENTE-ALCANCE — quién da un curso lo dice `DocenteCurso`

   Aquí vivía un filtro por `Curso.docenteUsuarioId`. Se escribió cuando era
   verdad que el servidor no recortaba, y dejó de serlo en S3-ACADEMICO sin que
   nadie bajara a borrarlo. Lo que hacía, en la práctica:

   - `docenteUsuarioId` (`schema.prisma:675`) admite UN titular y para siempre.
     No tiene papel ni vigencia. Es el testigo contra el que se comprueba la
     migración a `DocenteCurso`, y **ya no decide ningún acceso en el servidor**
     (`docentes.service.ts`, cabecera).
   - Un AUXILIAR, un SUPLENTE o un co-titular no figuran nunca en ese campo, así
     que el filtro les devolvía cero: portada con «Mis cursos: 0», aula con «Mis
     materias (0)» y el aviso «De otro docente» sobre su propia materia, boletas
     con «No tienes ninguna materia asignada en este grupo», y sin poder crear
     una tarea ni capturar una calificación en su propio curso.
   - El servidor ya le había mandado sus cursos. El navegador los tiraba.

   La autoridad es `GET /tenants/:id/docentes/mis-cursos` (`docentes.controller.
   ts:22`, ADMIN/DIRECTOR/DOCENTE/SUPER_ADMIN), que responde con los cursos que
   ese usuario da HOY según `DocenteCurso` y su `desde`/`hasta`.

   Regla para quien venga detrás: **la pertenencia la contesta el servidor**.
   Estas funciones solo cruzan ids y leen el papel para etiquetar. Ninguna
   vuelve a decidir por su cuenta quién da qué.
   ══════════════════════════════════════════════════════════════════════════ */

type PapelDelDocente = import('@escuela/dominio').PapelDocente;

/** Una fila de `DocenteCurso` tal como la manda `docentes.service.ts`. */
export interface AsignacionDocente {
  id: string;
  usuarioId: string;
  papel: PapelDelDocente;
  desde: string;
  /** `null` = sigue dándolo. Con fecha, deja de verlo ese día. */
  hasta: string | null;
  usuario?: { id: string; nombre: string | null; email: string } | null;
}

/** Un curso de `GET /docentes/mis-cursos`, con su grupo, su materia y sus docentes. */
export interface CursoQueDoy {
  id: string;
  tenantId: string;
  grupoId: string;
  nombre: string;
  /** Legado. Está en la respuesta porque es una fila de `Curso`; no lo leas para decidir nada. */
  docenteUsuarioId: string | null;
  materiaId: string | null;
  grupo: { id: string; nombre: string; nivel: string } | null;
  materia: { id: string; nombre: string } | null;
  docentes: AsignacionDocente[];
}

/** La respuesta entera de `GET /docentes/mis-cursos`. */
export interface AlcanceDocente {
  usuarioId: string;
  vigenteAl: string;
  cursos: CursoQueDoy[];
  total: number;
}

export const docentesEscolares = {
  /**
   * GET /tenants/:id/docentes/mis-cursos — ADMIN, DIRECTOR, DOCENTE, SUPER_ADMIN.
   *
   * **El TUTOR recibe 403**: no lo pidas desde una pantalla que también abren
   * los padres sin comprobar el rol antes.
   *
   * A dirección le contesta lo que dirección da de clase, que puede ser nada:
   * es la única forma de distinguir «mi materia» de «materia del colegio» en
   * una pantalla que enseña el plantel entero.
   */
  misCursos: (tenantId: string) =>
    pedir<AlcanceDocente>(`/tenants/${tenantId}/docentes/mis-cursos`),

  /**
   * GET /tenants/:id/docentes/mi-bandeja — mismos roles que `misCursos`.
   * Las tareas de los cursos que da HOY con entregas, pendientes de calificar
   * y matrícula. Cuatro consultas en el servidor, ninguna por tarea.
   */
  miBandeja: (tenantId: string) =>
    pedir<{ vigenteAl: string; tareas: TareaDeBandeja[] }>(
      `/tenants/${tenantId}/docentes/mi-bandeja`,
    ),
};

/** Una tarea de «Mi jornada»: solo cuentas, sin nombres de alumnos. */
export interface TareaDeBandeja {
  id: string;
  titulo: string;
  venceEn: string | null;
  cursoId: string;
  curso: string;
  grupo: string | null;
  entregas: number;
  /** Entregaron y siguen sin nota. */
  porCalificar: number;
  /** Alumnos activos del grupo. */
  alumnos: number;
}

/** De más a menos mando, para cuando alguien figura dos veces en el mismo curso. */
const ORDEN_PAPEL: readonly PapelDelDocente[] = ['TITULAR', 'AUXILIAR', 'SUPLENTE'];

/**
 * ¿Esta asignación está viva a esta hora?
 *
 * Mismo criterio, palabra por palabra, que `docenteVigente()` de
 * `apps/api/src/escuela/dominio/lms.ts` y que el `where` de
 * `DocentesService.cursoIdsVigentes`: `desde <= ahora AND (hasta IS NULL OR
 * hasta > ahora)`. Si allá cambia, aquí también.
 *
 * Hace falta en el cliente porque el `include` de `docentes` en la respuesta
 * del servidor solo descarta las vencidas, no las que todavía no empiezan: una
 * suplencia dada de alta para mayo llega en la respuesta de marzo. El curso sí
 * viene bien recortado; lo que puede venir de más es la lista de colegas.
 *
 * Una fecha ilegible se trata como NO vigente. Un maestro que sigue viendo un
 * grupo que ya no da es una fuga de datos de menores; quedarse fuera un rato
 * de un grupo que sí da, no.
 */
export function asignacionVigente(
  asignacion: { desde: string | Date; hasta: string | Date | null },
  ahora: Date = new Date(),
): boolean {
  const t = ahora.getTime();
  const desde = new Date(asignacion.desde).getTime();
  if (Number.isNaN(desde) || desde > t) return false;
  if (asignacion.hasta == null) return true;
  const hasta = new Date(asignacion.hasta).getTime();
  return !Number.isNaN(hasta) && hasta > t;
}

/**
 * Con qué papel da este usuario este curso HOY, o `null` si hoy no lo da.
 *
 * Es para la ETIQUETA, no para el permiso: quién da qué ya lo contestó el
 * servidor con la lista de cursos. Aquí solo se elige qué decir en la tarjeta
 * cuando alguien es titular de una y suplente de otra.
 */
export function papelEnCurso(
  curso: { docentes?: readonly AsignacionDocente[] },
  usuarioId: string | undefined,
  ahora: Date = new Date(),
): PapelDelDocente | null {
  if (!usuarioId) return null;
  const mias = (curso.docentes ?? []).filter(
    (d) => d.usuarioId === usuarioId && asignacionVigente(d, ahora),
  );
  if (mias.length === 0) return null;
  return mias.reduce((mejor, d) =>
    ORDEN_PAPEL.indexOf(d.papel) < ORDEN_PAPEL.indexOf(mejor.papel) ? d : mejor,
  ).papel;
}

/**
 * Los ids de los cursos que da quien preguntó, según el servidor.
 *
 * Sin alcance —todavía cargando, o la petición falló— devuelve un conjunto
 * vacío. **Vacío significa «no sé», no «ninguno»**: la pantalla que lo use
 * tiene que mirar si el alcance llegó antes de escribir un cero, o repetirá el
 * defecto que este bloque viene a matar con otra excusa.
 *
 * Deliberadamente NO se vuelve a filtrar por vigencia: `cursoIdsVigentes()` ya
 * lo hizo en SQL. Recortar otra vez aquí sería volver a la costumbre de que el
 * navegador tire lo que el servidor le mandó.
 */
export function idsDeMisCursos(alcance: AlcanceDocente | null | undefined): Set<string> {
  return new Set((alcance?.cursos ?? []).map((c) => c.id));
}

/** El papel con el que doy ESE curso, buscándolo en el alcance. `null` si no es mío. */
export function miPapelEnCurso(
  alcance: AlcanceDocente | null | undefined,
  cursoId: string | null | undefined,
  ahora: Date = new Date(),
): PapelDelDocente | null {
  if (!alcance || !cursoId) return null;
  const curso = alcance.cursos.find((c) => c.id === cursoId);
  if (!curso) return null;
  // Es suyo porque el servidor lo mandó; si el papel no se puede leer, TITULAR
  // es el valor por defecto de la columna (`schema.prisma:1032`).
  return papelEnCurso(curso, alcance.usuarioId, ahora) ?? 'TITULAR';
}

/**
 * Recorta una lista de cursos a los que da quien pregunta.
 *
 * `mios` sale de `idsDeMisCursos`. Se cruza por `id` y nada más: ni
 * `docenteUsuarioId`, ni nombres, ni el rol de quien mira.
 */
export function misCursos<T extends { id: string }>(
  cursos: readonly T[],
  mios: ReadonlySet<string>,
): T[] {
  if (mios.size === 0) return [];
  return cursos.filter((c) => mios.has(c.id));
}

export const boletasEscolares = {
  /** GET /tenants/:id/alumnos — ADMIN, DIRECTOR, DOCENTE, OPERADOR. El TUTOR recibe 403. */
  alumnos: (tenantId: string) => pedir<AlumnoDeLaLista[]>(`/tenants/${tenantId}/alumnos`),

  /**
   * GET /tenants/:id/ciclos — ADMIN, DIRECTOR y SUPER_ADMIN, y nadie más:
   * `escuela.controller.ts:317` declara su propio `@Roles`, más estrecho que
   * el de la clase. **Un DOCENTE recibe 403 aquí.** El comentario anterior
   * decía que heredaba del controlador y no era cierto; la pantalla de boletas
   * no se rompe de milagro, porque solo lo pide tras `puedePublicar`.
   *
   * Es lo que sustituye al campo «ID ciclo escolar» que se tecleaba a mano.
   */
  ciclos: (tenantId: string) => pedir<CicloDelPlantel[]>(`/tenants/${tenantId}/ciclos`),

  /** GET /alumnos/:id/calificaciones — el TUTOR solo las de sus hijos. */
  calificaciones: (tenantId: string, alumnoId: string) =>
    pedir<CalificacionDelAlumno[]>(`/tenants/${tenantId}/alumnos/${alumnoId}/calificaciones`),

  /**
   * POST /calificaciones — UNA calificación (trampa 2). Es un upsert por la
   * clave `(alumnoId, cursoId, periodo)`: volver a mandarla corrige la
   * anterior en vez de duplicarla.
   */
  guardarCalificacion: (
    tenantId: string,
    datos: {
      alumnoId: string;
      cursoId: string;
      periodo: string;
      valor: number;
      comentario?: string;
    },
  ) =>
    pedir<CalificacionGuardada>(`/tenants/${tenantId}/calificaciones`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** GET /boletas — al TUTOR solo las `publicada: true` de sus hijos. */
  boletas: (tenantId: string, alumnoId?: string) =>
    pedir<BoletaDelAlumno[]>(
      `/tenants/${tenantId}/boletas${alumnoId ? `?alumnoId=${encodeURIComponent(alumnoId)}` : ''}`,
    ),

  /** POST /ciclos/:id/boletas/publicar — ADMIN y DIRECTOR. Publica el ciclo entero (trampa 5). */
  publicar: (tenantId: string, cicloId: string, periodo: string) =>
    pedir<{ periodo: string; cicloId: string; total: number }>(
      `/tenants/${tenantId}/ciclos/${cicloId}/boletas/publicar`,
      { method: 'POST', body: JSON.stringify({ periodo }) },
    ),

  /**
   * GET /tenants/:id/marca — cualquier rol del plantel.
   * La boleta impresa necesita el nombre y el escudo del colegio: una hoja que
   * sale de la impresora sin membrete no es el documento de nadie.
   */
  marca: (tenantId: string) => pedir<MarcaDelColegio>(`/tenants/${tenantId}/marca`),
};

/** Cómo le fue a una fila de la captura por grupo. */
export interface ResultadoCalificacion {
  alumnoId: string;
  ok: boolean;
  /** Solo si `ok` es falso. Ya normalizado: se puede enseñar tal cual. */
  error?: string;
}

/**
 * Captura de un grupo entero contra un API que solo sabe de una calificación.
 *
 * Va en tandas de seis y no de golpe por el techo de 120 peticiones por minuto
 * y por IP: un grupo de treinta lanzado en paralelo se come una cuarta parte
 * del presupuesto de la caseta, que comparte IP con dirección.
 *
 * Nunca lanza. Devuelve una fila por alumno con lo que pasó, porque el fallo
 * normal aquí es parcial —veintiocho guardadas y dos rechazadas— y un `throw`
 * haría perder el saldo de las veintiocho.
 */
export async function guardarCalificaciones(
  tenantId: string,
  periodo: string,
  cursoId: string,
  filas: ReadonlyArray<{ alumnoId: string; valor: number; comentario?: string }>,
  alAvanzar?: (hechas: number, total: number) => void,
): Promise<ResultadoCalificacion[]> {
  const TANDA = 6;
  const resultados: ResultadoCalificacion[] = [];

  for (let i = 0; i < filas.length; i += TANDA) {
    const tanda = filas.slice(i, i + TANDA);
    const hechas = await Promise.all(
      tanda.map(async (f): Promise<ResultadoCalificacion> => {
        try {
          await boletasEscolares.guardarCalificacion(tenantId, {
            alumnoId: f.alumnoId,
            cursoId,
            periodo,
            valor: f.valor,
            comentario: f.comentario,
          });
          return { alumnoId: f.alumnoId, ok: true };
        } catch (e) {
          return { alumnoId: f.alumnoId, ok: false, error: normalizarError(e).mensaje };
        }
      }),
    );
    resultados.push(...hechas);
    alAvanzar?.(resultados.length, filas.length);
  }

  return resultados;
}

export const calendarioEscolar = {
  /**
   * GET /tenants/:id/calendario?desde&hasta — **el filtro mira solo `inicia`**
   * (`lms.service.ts`). Un evento que empieza antes de `desde` y termina
   * dentro NO llega, así que la rejilla pide con holgura: desde el primer día
   * de la cuadrícula del mes hasta el último, no del 1 al 30.
   *
   * Las fechas son ISO con hora. El día en que cae un evento es su día LOCAL:
   * un examen guardado como `2026-09-21T00:00:00Z` es del 20 de septiembre en
   * el horario del centro de México, y en la rejilla tiene que salir el 20.
   */
  eventos: (tenantId: string, desde?: string, hasta?: string) => {
    const q = new URLSearchParams();
    if (desde) q.set('desde', desde);
    if (hasta) q.set('hasta', hasta);
    const qs = q.toString();
    return pedir<EventoDelCalendario[]>(`/tenants/${tenantId}/calendario${qs ? `?${qs}` : ''}`);
  },

  /** POST /calendario — ADMIN, DIRECTOR, DOCENTE. Sin `cursoId` es evento del plantel. */
  crearEvento: (
    tenantId: string,
    datos: { titulo: string; inicia: string; termina: string; cursoId?: string },
  ) =>
    pedir<EventoDelCalendario>(`/tenants/${tenantId}/calendario`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /**
   * PATCH /calendario/:id — corrige título u horario. Mismas reglas que el
   * alta: uno del plantel solo dirección; uno de materia, quien la da.
   */
  actualizarEvento: (
    tenantId: string,
    eventoId: string,
    cambios: { titulo?: string; inicia?: string; termina?: string },
  ) =>
    pedir<EventoDelCalendario>(`/tenants/${tenantId}/calendario/${eventoId}`, {
      method: 'PATCH',
      body: JSON.stringify(cambios),
    }),

  /** DELETE /calendario/:id */
  borrarEvento: (tenantId: string, eventoId: string) =>
    pedir<{ id: string; borrado: true }>(`/tenants/${tenantId}/calendario/${eventoId}`, {
      method: 'DELETE',
    }),

  /**
   * POST /calendario-no-laborables — ADMIN, DIRECTOR. Escribe en la tabla que
   * decide qué día cuenta como falta (se lee con `diasNoLaborablesEscolares`).
   */
  crearDiaNoLaborable: (
    tenantId: string,
    datos: {
      fecha: string;
      tipo: import('@escuela/dominio').TipoDiaNoLaborable;
      motivo?: string;
      nivel?: import('@escuela/dominio').NivelEscolar | null;
    },
  ) =>
    pedir<DiaNoLaborable>(`/tenants/${tenantId}/calendario-no-laborables`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** DELETE /calendario-no-laborables/:id — ADMIN, DIRECTOR. */
  borrarDiaNoLaborable: (tenantId: string, diaId: string) =>
    pedir<{ id: string; borrado: true }>(`/tenants/${tenantId}/calendario-no-laborables/${diaId}`, {
      method: 'DELETE',
    }),
};

/* ══════════════════════════════════════════════════════════════════════════
   P3-ACCESO — enrolamiento del rostro y credenciales, tipado
   Solo se AÑADE: nada de lo de arriba cambia.

   Esta pantalla tenía el peor problema de presupuesto de peticiones de todo
   el panel, y merece la pena dejarlo escrito porque es fácil reintroducirlo:

   1. **No existe un veredicto de consentimiento en lote.** Solo hay
      `GET /alumnos/:id/consentimiento-facial`, uno por alumno. La pantalla
      anterior lo pedía para TODOS al entrar —un `Promise.all` sobre la lista
      entera—, y con 202 alumnos sembrados eso son 202 peticiones de golpe
      contra un techo de 120 por minuto (`ThrottlerModule.forRoot([{ ttl:
      60_000, limit: 120 }])`, `app.module.ts`). La pantalla se autolimitaba:
      pedía, la API cortaba en la 120, y el resto de los alumnos aparecían
      como «bloqueados» sin estarlo.

      Aquí el veredicto se pide **de uno en uno y solo del alumno con el que
      se está trabajando**, al abrir el flujo de enrolamiento. Si alguien
      vuelve a escribir un `Promise.all` sobre el padrón, está reintroduciendo
      exactamente este fallo.

   2. **El estado de la lista sale de datos que ya vinieron.** `GET /alumnos`
      incluye `persona.consintioBiometricos`, `persona.rostroEnroladoEn` y
      `persona.rostroCicloId`, que el servidor mantiene al día al otorgar y al
      revocar (`consentimiento.service.ts`). Con eso la tabla pinta el estado
      de los 202 sin una sola petición extra. Es un **espejo**, no el
      veredicto: no sabe de avisos desactualizados ni de medios no escritos.
      Por eso la pantalla lo llama «según el registro del colegio» y la
      decisión de verdad sigue siendo el 403 del servidor.

   3. **`GET /niveles-acceso` ya trae las asignaciones.** `listarLocales` hace
      `include: { asignaciones: true }`, así que saber qué alumno tiene nivel
      asignado tampoco cuesta una petición por alumno. El tipo del dominio no
      lo declara —solo la fila—, y se extiende aquí.

   Presupuesto de la pantalla al entrar: **cinco peticiones fijas**, no una
   por alumno. Padrón, pendientes de re-enrolar, niveles, inventario y salud
   de lectores. Más una, y solo una, al elegir a alguien para enrolar.

   Los tipos se importan en línea, como hicieron P5 y P2, para no tocar la
   cabecera del archivo, que es de todos.
   ══════════════════════════════════════════════════════════════════════════ */

type AlumnoParaEnrolar = import('@escuela/dominio').AlumnoListado;
type VeredictoFacial = import('@escuela/dominio').VeredictoConsentimiento;
type MotivoDelBloqueo = import('@escuela/dominio').MotivoBloqueo;
type NivelLocal = import('@escuela/dominio').NivelAccesoLocal;
type MedioDelConsentimiento = import('@escuela/dominio').MedioConsentimiento;

export type { AlumnoParaEnrolar, VeredictoFacial, MotivoDelBloqueo, MedioDelConsentimiento };

/**
 * Un nivel de acceso con la lista de a quién se le asignó.
 *
 * `NivelAccesoLocal` del dominio describe la fila de la base y para ahí. Lo
 * que devuelve `GET /niveles-acceso` es la fila MÁS `asignaciones`, porque
 * `NivelesService.listarLocales` las incluye. Sin declararlo, la única forma
 * de saber si un alumno ya tiene nivel es preguntarlo alumno por alumno, que
 * es justo lo que esta pantalla vino a quitar.
 */
export interface NivelDeAccesoConAsignados extends NivelLocal {
  asignaciones: Array<{ id: string; alumnoId: string; nivelId: string }>;
}

/** Lo que devuelve espejar niveles desde Hik-Connect. */
export interface EspejadoDeNiveles {
  upserts: number;
  locales: NivelDeAccesoConAsignados[];
}

/**
 * La foto del enrolamiento: en tránsito y nada más (ADR-0005).
 *
 * Dos formas de darla, y el servidor pasa la que llegue tal cual a
 * `person/v1/persons/quick/add`:
 *
 * - `direccion`: una URL donde el colegio ya tiene la foto. Es la preferida,
 *   porque así la imagen ni siquiera pasa por el navegador de quien enrola.
 * - `imagen`: el contenido en Base64, para cuando la foto se acaba de tomar y
 *   no está publicada en ningún sitio.
 *
 * Ninguna de las dos se guarda: ni en Postgres, ni en el estado de la pantalla
 * más allá del envío. Lo que queda en el colegio es la fecha del enrolamiento
 * y el ciclo en que se hizo; nunca la imagen ni la plantilla.
 */
export interface FotoDeEnrolamiento {
  direccion?: string;
  imagen?: string;
}

export const enrolamientoFacial = {
  /**
   * GET /tenants/:id/alumnos — ADMIN, DIRECTOR, DOCENTE, OPERADOR.
   * RECEPCION recibe 403 y la pantalla tiene que sobrevivir a eso.
   *
   * Necesita el padrón completo (familia, tutores, consentimiento). La caseta
   * ya no reutiliza este GET: usa el roster ligero.
   */
  padron: (tenantId: string) => pedir<AlumnoDelPadron[]>(`/tenants/${tenantId}/alumnos`),

  /** GET /plataforma/sitios — inventario local de sitios y puertas. */
  inventario: caseta.sitios,

  /** GET /plataforma/salud-puertas — qué lector lleva rato mudo. */
  saludDeLectores: caseta.saludDeLectores,

  /**
   * GET /tenants/:id/reenrolamiento-pendiente — ADMIN, DIRECTOR, OPERADOR.
   *
   * El rostro caduca al cambiar de ciclo (ADR-0006). Es una lista de trabajo,
   * no una alarma: mientras tanto el alumno pasa con credencial alterna. Un
   * DOCENTE recibe 403 aquí aunque sí pueda ver el padrón.
   */
  pendientesDelCiclo: (tenantId: string) =>
    pedir<ReenrolamientoDelCiclo>(`/tenants/${tenantId}/reenrolamiento-pendiente`),

  /**
   * GET /tenants/:id/alumnos/:alumnoId/consentimiento-facial —
   * ADMIN, DIRECTOR, DOCENTE, OPERADOR.
   *
   * **De uno en uno, del alumno con el que se está trabajando.** Lee el punto
   * 1 de la cabecera de este bloque antes de llamarlo dentro de un bucle.
   *
   * `permitido: false` es una respuesta normal, no un fallo: sin autorización
   * escrita del tutor no se enrola el rostro de un menor.
   */
  veredicto: (tenantId: string, alumnoId: string) =>
    pedir<VeredictoFacial>(`/tenants/${tenantId}/alumnos/${alumnoId}/consentimiento-facial`),

  /**
   * POST /tenants/:id/alumnos/:alumnoId/consentimientos — ADMIN, DIRECTOR.
   *
   * La autorización que el tutor firma en ventanilla. Exige un tutor con
   * facultad para consentir (`puedeConsentir` en la relación de familia); con
   * cualquier otro la API responde 403, y hace bien.
   */
  autorizarEnVentanilla: (
    tenantId: string,
    alumnoId: string,
    datos: { tutorId: string; medio?: MedioDelConsentimiento },
  ) =>
    pedir<unknown>(`/tenants/${tenantId}/alumnos/${alumnoId}/consentimientos`, {
      method: 'POST',
      body: JSON.stringify({
        tutorId: datos.tutorId,
        proposito: 'FACIAL_BIOMETRICO',
        medio: datos.medio ?? 'FIRMA_ELECTRONICA',
      }),
    }),

  /**
   * POST /tenants/:id/alumnos/:alumnoId/enrolar-rostro — ADMIN, DIRECTOR.
   *
   * El servidor vuelve a comprobar la autorización antes de tocar a Hikvision
   * (`ConsentimientoService.exigirEnrolamiento`) y responde 403 con
   * `{ error: 'consentimiento_requerido', motivo }` si falta. Ese motivo lo
   * traduce `normalizarError`; no lo enseñes a pelo.
   *
   * La foto va en el cuerpo y se descarta: no vuelve, no se guarda y no hay
   * forma de recuperarla después.
   */
  enrolar: (tenantId: string, alumnoId: string, nombre: string, foto: FotoDeEnrolamiento) =>
    pedir<unknown>(`/tenants/${tenantId}/alumnos/${alumnoId}/enrolar-rostro`, {
      method: 'POST',
      body: JSON.stringify({
        personInfo: { firstName: nombre },
        photoUrl: foto.direccion,
        photoData: foto.imagen,
      }),
    }),

  /**
   * GET /tenants/:id/alumnos/:alumnoId/qr — ADMIN, DIRECTOR.
   *
   * Se emite una vez y viaja una vez. No se escribe en Postgres, porque
   * guardarlo sería guardar una credencial de acceso al colegio. Si el
   * colegio lo tiene configurado como dinámico, caduca en torno a un minuto.
   */
  credencialQr: (tenantId: string, alumnoId: string) =>
    pedir<{ code?: string; personId: string; noPersistir: boolean }>(
      `/tenants/${tenantId}/alumnos/${alumnoId}/qr`,
    ),

  /**
   * GET /tenants/:id/niveles-acceso — ADMIN, DIRECTOR, OPERADOR, RECEPCION.
   * Lectura local, no pega a Hikvision. Trae las asignaciones incluidas.
   */
  niveles: (tenantId: string) =>
    pedir<NivelDeAccesoConAsignados[]>(`/tenants/${tenantId}/niveles-acceso`),

  /** POST /tenants/:id/niveles-acceso/espejar — ADMIN, DIRECTOR. Sí pega a HCT. */
  espejarNiveles: (tenantId: string) =>
    pedir<EspejadoDeNiveles>(`/tenants/${tenantId}/niveles-acceso/espejar`, { method: 'POST' }),

  /** POST /tenants/:id/alumnos/:alumnoId/niveles-acceso — ADMIN, DIRECTOR. */
  asignarNivel: (tenantId: string, alumnoId: string, hctAccessLevelId: string) =>
    pedir<unknown>(`/tenants/${tenantId}/alumnos/${alumnoId}/niveles-acceso`, {
      method: 'POST',
      body: JSON.stringify({ hctAccessLevelId }),
    }),

  /** POST /tenants/:id/alumnos/:alumnoId/niveles-acceso/quitar — ADMIN, DIRECTOR. */
  quitarNivel: (tenantId: string, alumnoId: string, hctAccessLevelId: string) =>
    pedir<unknown>(`/tenants/${tenantId}/alumnos/${alumnoId}/niveles-acceso/quitar`, {
      method: 'POST',
      body: JSON.stringify({ hctAccessLevelId }),
    }),

  /** POST /plataforma/sitios/:tenantId/sincronizar — ADMIN, DIRECTOR. Pega a HCT. */
  sincronizarInventario: (tenantId: string) =>
    pedir<unknown>(`/plataforma/sitios/${tenantId}/sincronizar`, { method: 'POST' }),

  /** PATCH /plataforma/puertas/:id — ADMIN, DIRECTOR. Config local; HCT no la reporta. */
  fijarSentido: (puertaId: string, sentido: 'ENTRADA' | 'SALIDA') =>
    pedir<PuertaDelPlantel>(`/plataforma/puertas/${puertaId}`, {
      method: 'PATCH',
      body: JSON.stringify({ sentido }),
    }),
};

/**
 * El motivo del bloqueo, en una frase que pueda leer quien atiende ventanilla.
 *
 * `normalizarError` ya traduce estos códigos cuando llegan dentro de un 403,
 * pero el veredicto de `GET /consentimiento-facial` **no es un error**: llega
 * con 200 y un `motivo` desnudo. Sin esto, la pantalla enseña
 * «SIN_CONSENTIMIENTO» en la cara de una persona, que es exactamente el
 * vocabulario de programador que la oleada prohíbe.
 */
export function motivoDelBloqueoEnCristiano(motivo: MotivoDelBloqueo | undefined): {
  titulo: string;
  queHacer: string;
} {
  switch (motivo) {
    case 'SIN_AVISO_VIGENTE':
      return {
        titulo: 'El colegio no tiene aviso de privacidad publicado',
        queHacer: 'Dirección debe publicarlo antes de poder enrolar a nadie.',
      };
    case 'SIN_CONSENTIMIENTO':
      return {
        titulo: 'Ningún tutor ha autorizado el uso del rostro',
        queHacer:
          'El tutor puede otorgarlo desde el portal de familia, o firmarlo aquí en ventanilla.',
      };
    case 'REVOCADO':
      return {
        titulo: 'El tutor retiró la autorización',
        queHacer: 'El alumno pasa con credencial alterna hasta que vuelva a otorgarla.',
      };
    case 'AVISO_DESACTUALIZADO':
      return {
        titulo: 'La autorización se firmó sobre un aviso anterior',
        queHacer: 'Hay que recabarla de nuevo con el aviso de privacidad vigente.',
      };
    case 'TUTOR_NO_PUEDE_CONSENTIR':
      return {
        titulo: 'Quien autorizó no tiene facultad para hacerlo',
        queHacer: 'Debe firmarlo quien ejerza la patria potestad o la tutela legal.',
      };
    case 'BIOMETRICO_NO_ESCRITO':
      return {
        titulo: 'La autorización no consta por escrito',
        queHacer: 'El rostro exige firma electrónica, autógrafa o el portal del tutor.',
      };
    default:
      return {
        titulo: 'No se puede usar el rostro de este alumno',
        queHacer: 'Revisa la autorización del tutor antes de continuar.',
      };
  }
}

/* ══════════════════════════════════════════════════════════════════════════
   P8-GOBIERNO — privacidad, usuarios, bitácora, padrón, familias y alta
   Solo se AÑADE: nada de lo de arriba cambia.

   Las seis pantallas administrativas comparten un problema: son las únicas
   que BORRAN, que dan de alta credenciales y que dejan constancia legal. Un
   `any` aquí no es deuda estética; es un `estado` mal escrito que habilita el
   botón de ejecutar una cancelación.

   Seis cosas que hay que saber antes de tocar esto:

   1. **`/bitacora` es el único endpoint paginado de verdad de todo el
      sistema** (`pagina`, `porPagina`, `total`; tope 500). Todos los demás
      devuelven la lista entera y el corte se hace en el navegador. Aquí no:
      pedir 200 filas «por si acaso» tira medio megabyte para pintar 25.
   2. **`arco/:id/ejecutar` devuelve dos formas distintas.** Una CANCELACION
      responde el acta de borrado (`inventario`, `huellaSha256`, `hctBorrado`);
      los otros tres tipos responden la solicitud actualizada, sin acta. Se
      distinguen por `'inventario' in respuesta`, que es lo que hace
      `esActaDeBorrado`.
   3. **Las transiciones ARCO las valida el servidor y se rechazan con 400.**
      Están replicadas en `puedeArco()` para no ofrecer el botón: prórroga solo
      si no se respondió, no se usó ya y no venció el plazo original; ejecutar
      solo desde CONCEDIDA. El servidor sigue mandando.
   4. **Tres reglas de usuarios viven en `usuarios.service.ts` y devuelven
      400**: nadie cambia su propio rol, nadie se desactiva a sí mismo, y no se
      puede dejar el plantel sin ADMIN activo. `puedeUsuario()` calcula las
      tres con la lista que ya está en pantalla.
   5. **El alta de alumno exige `hctPersonId`** y es obligatorio en el
      controlador. No es un dato que una secretaria conozca: es el
      identificador de la persona en Hik-Connect. `sugerirHctPersonId()` genera
      uno con la convención de la semilla para que nadie tenga que teclearlo,
      y la pantalla deja escribirlo a mano solo si la persona ya existe allá.
   6. **`niveles-acceso/espejar` y `sitios/:t/sincronizar` pegan contra HCT.**
      Con el servidor sin credenciales devuelven 503 con `causa:
      'sin-credenciales'`, que `normalizarError` ya distingue de una caída del
      proveedor. El asistente de alta tiene que sobrevivir a las dos.

   Los tipos se importan en línea, como hicieron P5 y P2, para no tocar la
   cabecera del archivo, que es de todos.
   ══════════════════════════════════════════════════════════════════════════ */

type SolicitudDeGobierno = import('@escuela/dominio').SolicitudArcoConReloj;
type TipoDeArco = import('@escuela/dominio').TipoArco;
type EstadoDeArco = import('@escuela/dominio').EstadoArco;
type FilaDeBitacora = import('@escuela/dominio').EntradaBitacora;
type AlumnoDelPadronGob = import('@escuela/dominio').AlumnoListado;
type FamiliaDelPlantel = import('@escuela/dominio').FamiliaListada;
type GrupoDelPlantel = import('@escuela/dominio').GrupoConCiclo;
type NivelDelPlantel = import('@escuela/dominio').NivelEscolar;
type NivelDeAccesoLocal = import('@escuela/dominio').NivelAccesoLocal;
type SitioConSusPuertas = import('@escuela/dominio').SitioConPuertas;
// `VeredictoFacial` ya lo declaró P3-ACCESO más arriba; este alias es el mío
// para no depender de un nombre que no me pertenece.
type VeredictoFacialGob = import('@escuela/dominio').VeredictoConsentimiento;
type TutorDelPlantel = import('@escuela/dominio').Tutor;
type RelacionDeTutor = import('@escuela/dominio').RelacionTutorAlumno;
type FamiliaSimple = import('@escuela/dominio').Familia;
type AlumnoSimple = import('@escuela/dominio').Alumno;
type SaludDelPlantelGob = import('@escuela/dominio').SaludEscuela;

/* ── Privacidad (ARCO) ───────────────────────────────────────────────────── */

/**
 * Lo que devuelve ejecutar una CANCELACION: el acta de lo que se borró.
 *
 * `inventario` son CONTEOS, nunca el contenido — y `photoData` sale siempre en
 * 0 porque esta plataforma no lo guarda jamás (ADR-0005). `huellaSha256` es la
 * prueba de integridad del acta. Junto con la bitácora es lo único que
 * sobrevive al borrado, y es a propósito: sin constancia no hay forma de
 * demostrar que se cumplió.
 */
export interface ActaDeBorradoArco {
  solicitudId: string;
  estado: 'EJECUTADA';
  inventario: Record<string, number>;
  huellaSha256: string;
  /** Si además se borró la persona en Hik-Connect. `false` no invalida el acta. */
  hctBorrado: boolean;
  hctError: string | null;
  conservado: { bitacora: string; constanciaCancelacion: string };
  aviso: string;
}

/** Ejecutar responde el acta solo cuando el tipo era CANCELACION. */
export type ResultadoEjecutarArco = ActaDeBorradoArco | SolicitudDeGobierno;

export function esActaDeBorrado(r: ResultadoEjecutarArco): r is ActaDeBorradoArco {
  return typeof r === 'object' && r !== null && 'inventario' in r;
}

export const gobiernoPrivacidad = {
  /** GET /privacidad/aviso — el descargo fijo. No afirma cumplimiento. */
  aviso: (tenantId: string) => pedir<{ aviso: string }>(`/tenants/${tenantId}/privacidad/aviso`),

  /**
   * GET /privacidad/arco — ADMIN, DIRECTOR, TUTOR (el tutor solo las suyas).
   * Sin paginar: son unidades, no miles. Trae el reloj ya calculado en días
   * hábiles por el servidor; **la vista nunca recalcula un plazo legal**.
   */
  listar: (tenantId: string) =>
    pedir<SolicitudDeGobierno[]>(`/tenants/${tenantId}/privacidad/arco`),

  /** POST /privacidad/arco — recibir no es conceder. */
  presentar: (tenantId: string, datos: { alumnoId: string; tipo: TipoDeArco; tutorId?: string }) =>
    pedir<SolicitudDeGobierno>(`/tenants/${tenantId}/privacidad/arco`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** PATCH .../tramite — solo desde RECIBIDA. */
  tramite: (tenantId: string, id: string) =>
    pedir<SolicitudDeGobierno>(`/tenants/${tenantId}/privacidad/arco/${id}/tramite`, {
      method: 'PATCH',
    }),

  /** POST .../prorroga — una sola vez y dentro del plazo original (art. 31). */
  prorroga: (tenantId: string, id: string) =>
    pedir<SolicitudDeGobierno>(`/tenants/${tenantId}/privacidad/arco/${id}/prorroga`, {
      method: 'POST',
    }),

  /** POST .../resolver — conceder o negar. El motivo queda en el expediente. */
  resolver: (tenantId: string, id: string, datos: { concedida: boolean; motivo?: string }) =>
    pedir<SolicitudDeGobierno>(`/tenants/${tenantId}/privacidad/arco/${id}/resolver`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** POST .../ejecutar — irreversible si el tipo es CANCELACION. */
  ejecutar: (tenantId: string, id: string) =>
    pedir<ResultadoEjecutarArco>(`/tenants/${tenantId}/privacidad/arco/${id}/ejecutar`, {
      method: 'POST',
    }),
};

/**
 * Qué transiciones admite una solicitud AHORA MISMO.
 *
 * Espejo de `privacidad.service.ts`. No es la autoridad —el servidor rechaza
 * con 400 igual— pero evita ofrecer cinco botones de los que tres van a
 * rebotar, que es lo que hacía la pantalla anterior.
 *
 * `venceRespuestaOriginal` hace falta porque la prórroga debe AVISARSE dentro
 * del plazo original: pasado ese día ya no se puede prorrogar aunque nadie
 * haya respondido. `reloj.venceRespuesta` no sirve para comprobarlo porque ya
 * viene sumado cuando la prórroga se usó.
 */
export function puedeArco(s: {
  estado: EstadoDeArco;
  respondidaEn: string | null;
  ejecutadaEn: string | null;
  prorrogaUsada: boolean;
  /** «YYYY-MM-DD» del vencimiento SIN prórroga. */
  venceRespuestaOriginal: string;
  /** «YYYY-MM-DD» de hoy, para no leer el reloj del sistema aquí dentro. */
  hoy: string;
}): { tramitar: boolean; prorrogar: boolean; resolver: boolean; ejecutar: boolean } {
  const respondida =
    Boolean(s.respondidaEn) ||
    s.estado === 'CONCEDIDA' ||
    s.estado === 'NEGADA' ||
    s.estado === 'EJECUTADA';
  return {
    tramitar: s.estado === 'RECIBIDA',
    prorrogar: !respondida && !s.prorrogaUsada && s.hoy <= s.venceRespuestaOriginal,
    resolver: !respondida,
    ejecutar: s.estado === 'CONCEDIDA' && !s.ejecutadaEn,
  };
}

/* ── Usuarios del panel ──────────────────────────────────────────────────── */

/**
 * Un usuario del panel. Igual que `UsuarioPanel` de arriba pero con
 * `tenantId` y `creadoEn`, que el servicio sí devuelve (`CAMPOS` en
 * `usuarios.service.ts`) y la pantalla de gobierno necesita.
 *
 * Aquí nunca viaja el hash de la contraseña. Ni siquiera a un SUPER_ADMIN.
 */
export interface UsuarioDelPanel {
  id: string;
  email: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
  tenantId: string | null;
  ultimoAcceso: string | null;
  creadoEn: string;
  /** Cuándo salió la última invitación (null: nunca se le mandó una). */
  invitadoEn?: string | null;
  /** La invitación más reciente todavía sirve (no se usó ni venció). */
  invitacionVigente?: boolean;
  /** Tiene la verificación en dos pasos: solo entonces administración puede restablecerla. */
  totpActivo?: boolean;
}

/**
 * Las tres pantallas sin sesión (`/olvide`, `/bienvenida`, `/restablecer`). Ninguna manda token de
 * sesión: `pedir` solo lo agrega si existe, y aquí quien llega no tiene.
 */
export type EstadoDeEnlace =
  | { valido: false }
  | { valido: true; tipo: 'INVITACION' | 'RECUPERACION'; nombre: string; correo: string };

export const accesoPublico = {
  /** POST /auth/recuperar — contesta lo mismo exista o no el correo (5 por minuto por IP). */
  olvide: (email: string) =>
    pedir<{ ok: true }>('/auth/recuperar', { method: 'POST', body: JSON.stringify({ email }) }),

  /** POST /auth/enlace/comprobar — ¿el enlace todavía sirve? Todo lo que no sirve contesta igual. */
  comprobarEnlace: (token: string) =>
    pedir<EstadoDeEnlace>('/auth/enlace/comprobar', { method: 'POST', body: JSON.stringify({ token }) }),

  /** POST /auth/fijar-password — canjea el enlace (una sola vez) y fija la contraseña. */
  fijarPassword: (token: string, password: string) =>
    pedir<{ ok: true; cuentaActiva: boolean }>('/auth/fijar-password', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }),
};

/** Lo que dice el servidor de una invitación: salió, quedó registrada (modo bitácora) o falló. */
export interface ResultadoInvitacion {
  enviado: boolean;
  registrada: boolean;
  motivo: string | null;
}

export interface ResultadoLoteInvitaciones {
  elegibles: number;
  enviadas: number;
  registradas: number;
  omitidasRecientes: number;
  fallidas: number;
  restantes: number;
}

/** PATCH /tenants/:id/marca — ADMIN y DIRECTOR. `null` limpia el campo; el servidor valida color y logo. */
export const gobiernoMarca = {
  actualizar: (
    tenantId: string,
    cambios: {
      marcaNombreCorto?: string | null;
      marcaColorPrimario?: string | null;
      marcaLogoUrl?: string | null;
    },
  ) =>
    pedir<import('@escuela/dominio').MarcaColegio>(`/tenants/${tenantId}/marca`, {
      method: 'PATCH',
      body: JSON.stringify(cambios),
    }),
};

/* ── Estructura del colegio: ciclos y grupos (B-3) ───────────────────────── */

export interface CicloDeEstructura {
  id: string;
  /** Un ciclo vigente por calendario: básica y media superior (SEP) y universidad llevan cada uno el suyo. */
  calendario: import('@escuela/dominio').Calendario;
  nombre: string;
  /** `YYYY-MM-DD` (el servidor devuelve un ISO; la pantalla toma los primeros diez caracteres). */
  inicia: string;
  termina: string;
  vigente: boolean;
  /** Cuándo se cerró: un ciclo cerrado no se edita ni vuelve a abrirse. */
  cerradoEn: string | null;
  /** Grupos vivos (sin archivar) que cuenta quien mira. */
  grupos: number;
}

export interface GrupoDeEstructura {
  id: string;
  cicloId: string;
  nombre: string;
  nivel: import('@escuela/dominio').NivelEscolar;
  /** Null en los grupos anteriores a la estructura del colegio. */
  grado: number | null;
  letra: string | null;
  cupo: number | null;
  programaId: string | null;
  programa: string | null;
  archivadoEn: string | null;
  alumnos: number;
  cursos: number;
}

export interface ResumenDeEstructura {
  /** `false` para una dirección acotada a su nivel o carrera: ve sus grupos, pero no abre ni cierra ciclos. */
  puedeGestionarCiclos: boolean;
  /** `null` = sin recorte. Con recorte, los niveles y carreras donde quien mira puede crear grupos. */
  alcance: { niveles: import('@escuela/dominio').NivelEscolar[]; programaIds: string[] } | null;
  /** Las pestañas: los calendarios que usa el colegio (uno solo en un colegio sin universidad). */
  calendarios?: Array<{ calendario: import('@escuela/dominio').Calendario; nombre: string }>;
  ciclos: CicloDeEstructura[];
  grupos: GrupoDeEstructura[];
  programas: Array<{ id: string; nombre: string; clave: string | null }>;
}

export interface DatosDeGrupo {
  nivel: import('@escuela/dominio').NivelEscolar;
  grado: number;
  letra?: string | null;
  programaId?: string | null;
  cupo?: number | null;
}

/** /tenants/:t/estructura — administración, rectoría y control escolar; una dirección con alcance, solo sus grupos. */
export const estructuraEscolar = {
  resumen: (tenantId: string) => pedir<ResumenDeEstructura>(`/tenants/${tenantId}/estructura`),

  crearCiclo: (
    tenantId: string,
    d: { nombre: string; inicia: string; termina: string; calendario?: import('@escuela/dominio').Calendario },
  ) =>
    pedir<CicloDeEstructura>(`/tenants/${tenantId}/estructura/ciclos`, { method: 'POST', body: JSON.stringify(d) }),
  editarCiclo: (tenantId: string, id: string, d: { nombre?: string; inicia?: string; termina?: string }) =>
    pedir<CicloDeEstructura>(`/tenants/${tenantId}/estructura/ciclos/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(d),
    }),
  /** Hace vigente a este ciclo y cierra el que lo era: `cerrados` trae el nombre de los que se cerraron. */
  activarCiclo: (tenantId: string, id: string) =>
    pedir<{ ciclo: CicloDeEstructura; cerrados: string[] }>(`/tenants/${tenantId}/estructura/ciclos/${id}/activar`, {
      method: 'POST',
    }),
  cerrarCiclo: (tenantId: string, id: string) =>
    pedir<CicloDeEstructura>(`/tenants/${tenantId}/estructura/ciclos/${id}/cerrar`, { method: 'POST' }),

  crearGrupo: (tenantId: string, d: DatosDeGrupo & { cicloId: string }) =>
    pedir<GrupoDeEstructura>(`/tenants/${tenantId}/estructura/grupos`, { method: 'POST', body: JSON.stringify(d) }),
  editarGrupo: (tenantId: string, id: string, d: Partial<DatosDeGrupo>) =>
    pedir<GrupoDeEstructura>(`/tenants/${tenantId}/estructura/grupos/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(d),
    }),
  archivarGrupo: (tenantId: string, id: string) =>
    pedir<GrupoDeEstructura>(`/tenants/${tenantId}/estructura/grupos/${id}/archivar`, { method: 'POST' }),
  restaurarGrupo: (tenantId: string, id: string) =>
    pedir<GrupoDeEstructura>(`/tenants/${tenantId}/estructura/grupos/${id}/restaurar`, { method: 'POST' }),
};

export const gobiernoUsuarios = {
  /** GET /tenants/:t/usuarios — @Roles('ADMIN'). Activos primero, luego alfabético. */
  listar: (tenantId: string) => pedir<UsuarioDelPanel[]>(`/tenants/${tenantId}/usuarios`),

  /**
   * POST — sin `password` sale una invitación por correo y la persona elige la suya; con ella (10
   * caracteres mínimo, `CrearUsuarioDto`) se entrega en persona. Una cuenta TUTOR no se crea aquí.
   */
  crear: (tenantId: string, datos: { email: string; nombre: string; password?: string; rol: Rol }) =>
    pedir<UsuarioDelPanel & { invitacion: ResultadoInvitacion | null }>(`/tenants/${tenantId}/usuarios`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** POST .../:id/invitacion — manda o reenvía el enlace para elegir contraseña (429 si hace menos de un minuto). */
  invitar: (tenantId: string, id: string) =>
    pedir<ResultadoInvitacion>(`/tenants/${tenantId}/usuarios/${id}/invitacion`, { method: 'POST' }),

  /**
   * POST .../invitaciones — reenvía a todas las cuentas activas que nunca han entrado, del ámbito
   * pedido. El servidor exige `confirmar: true`; la pantalla lo pone solo tras el diálogo.
   */
  invitarVarios: (
    tenantId: string,
    body: { ambito: 'personal' | 'familias'; usuarioIds?: string[] },
  ) =>
    pedir<ResultadoLoteInvitaciones>(`/tenants/${tenantId}/usuarios/invitaciones`, {
      method: 'POST',
      body: JSON.stringify({ ...body, confirmar: true }),
    }),

  /** PATCH — nombre, rol o estado. Ver las tres barandillas de `puedeUsuario`. */
  actualizar: (
    tenantId: string,
    id: string,
    cambios: { nombre?: string; rol?: Rol; activo?: boolean },
  ) =>
    pedir<UsuarioDelPanel>(`/tenants/${tenantId}/usuarios/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(cambios),
    }),

  /**
   * POST .../password — reset por un ADMIN, sin pedir la anterior.
   * El cambio de la PROPIA contraseña es `api.cambiarPassword`, que sí la pide.
   */
  restablecerPassword: (tenantId: string, id: string, passwordNueva: string) =>
    pedir<{ ok: true }>(`/tenants/${tenantId}/usuarios/${id}/password`, {
      method: 'POST',
      body: JSON.stringify({ passwordNueva }),
    }),
};

/**
 * Qué parte del plantel ve cada dirección (decisión de Adam, 05-12-2026, a): su nivel o su carrera. Sin
 * ninguno asignado, la dirección no ve datos de alumnos. Solo administración y rectoría los asignan.
 * GET/POST/DELETE /tenants/:t/alcances (`AlcancesController`).
 */
export type AlcanceAsignado = {
  id: string;
  usuarioId: string;
  papel: 'COORDINADOR_NIVEL' | 'TITULAR_GRUPO' | 'COORDINADOR_PROGRAMA';
  nivel: string | null;
  programa: { id: string; nombre: string; clave: string } | null;
  grupo: { id: string; nombre: string; nivel: string } | null;
  desde: string;
  hasta: string | null;
};

export const alcancesDeDireccion = {
  /** Las asignaciones vigentes de todo el plantel; el que mira filtra por usuario. */
  listar: (tenantId: string) => pedir<AlcanceAsignado[]>(`/tenants/${tenantId}/alcances`),

  asignar: (
    tenantId: string,
    body: { usuarioId: string; papel: 'COORDINADOR_NIVEL' | 'COORDINADOR_PROGRAMA'; nivel?: string; programaId?: string },
  ) =>
    pedir<AlcanceAsignado>(`/tenants/${tenantId}/alcances`, { method: 'POST', body: JSON.stringify(body) }),

  /** Termina la asignación hoy (no la borra: el historial de quién vio qué se conserva). */
  terminar: (tenantId: string, id: string) =>
    pedir<AlcanceAsignado>(`/tenants/${tenantId}/alcances/${id}`, { method: 'DELETE' }),

  /** Las carreras del plantel (universidad), para elegir una. */
  programas: (tenantId: string) =>
    pedir<Array<{ id: string; nombre: string; clave: string; activo: boolean }>>(`/tenants/${tenantId}/programas`),
};

/** Mínimo que exige `CrearUsuarioDto`. Se valida antes de enviar, no después. */
export const MINIMO_PASSWORD = 10;

/**
 * Qué se le puede hacer a un usuario, según quién mira y cómo está el plantel.
 *
 * Las tres reglas salen de `usuarios.service.ts` y todas responden 400. Se
 * anticipan aquí porque un interruptor que se apaga y vuelve solo con un
 * mensaje rojo es peor que un interruptor deshabilitado que dice por qué.
 */
export function puedeUsuario(
  destino: Pick<UsuarioDelPanel, 'id' | 'rol' | 'activo'>,
  quien: { id: string; rol: Rol },
  todos: ReadonlyArray<Pick<UsuarioDelPanel, 'id' | 'rol' | 'activo'>>,
): { cambiarRol: boolean; desactivar: boolean; restablecer: boolean; porQueNo: string | null } {
  const esUnoMismo = destino.id === quien.id;
  const esSuperAjeno = destino.rol === 'SUPER_ADMIN' && quien.rol !== 'SUPER_ADMIN';
  // «Último ADMIN activo» se cuenta sobre la lista que ya está en pantalla,
  // que es la misma que consulta el servidor: usuarios del tenant, no globales.
  const otrosAdmins = todos.filter(
    (u) => u.id !== destino.id && u.rol === 'ADMIN' && u.activo,
  ).length;
  const esUltimoAdmin = destino.rol === 'ADMIN' && destino.activo && otrosAdmins === 0;

  const porQueNo = esSuperAjeno
    ? 'Solo otro superadministrador puede modificar esta cuenta.'
    : esUnoMismo
      ? 'Es tu propia cuenta: nadie puede cambiarse el rol ni desactivarse a sí mismo.'
      : esUltimoAdmin
        ? 'Es el último administrador activo del plantel. Nombra a otro antes de tocarlo.'
        : null;

  return {
    cambiarRol: !esUnoMismo && !esSuperAjeno && !esUltimoAdmin,
    desactivar: !esUnoMismo && !esSuperAjeno && !esUltimoAdmin,
    restablecer: !esSuperAjeno,
    porQueNo,
  };
}

/* ── Bitácora ────────────────────────────────────────────────────────────── */

/** Una página de la bitácora. `total` es el conteo del filtro, no de la tabla. */
export interface PaginaDeBitacora {
  total: number;
  pagina: number;
  porPagina: number;
  lista: FilaDeBitacora[];
}

export interface FiltrosDeBitacora {
  /** Se compara por PREFIJO: «accesos» trae `accesos.abrir` y los demás. */
  accion?: string;
  usuarioId?: string;
  /** ISO 8601 con offset local. El servidor compara contra `ocurrioEn`. */
  desde?: string;
  hasta?: string;
  soloFallos?: boolean;
  /** Base 1. */
  pagina?: number;
  /** Tope del servidor: 500. */
  porPagina?: number;
}

/** Tope duro de `ConsultarBitacoraDto`. Pedir más no falla: el servidor recorta. */
export const MAX_POR_PAGINA_BITACORA = 500;

export const gobiernoBitacora = {
  /**
   * GET /bitacora — @Roles('ADMIN'), y un ADMIN queda encerrado en su tenant
   * lo pida o no. El ÚNICO endpoint del sistema con paginación de servidor.
   */
  consultar: (f: FiltrosDeBitacora = {}) => {
    const q = new URLSearchParams();
    if (f.accion?.trim()) q.set('accion', f.accion.trim());
    if (f.usuarioId) q.set('usuarioId', f.usuarioId);
    if (f.desde) q.set('desde', f.desde);
    if (f.hasta) q.set('hasta', f.hasta);
    if (f.soloFallos) q.set('soloFallos', 'true');
    q.set('pagina', String(Math.max(f.pagina ?? 1, 1)));
    q.set('porPagina', String(Math.min(f.porPagina ?? 25, MAX_POR_PAGINA_BITACORA)));
    return pedir<PaginaDeBitacora>(`/bitacora?${q.toString()}`);
  },
};

/* ── Padrón de alumnos ───────────────────────────────────────────────────── */

export const gobiernoPadron = {
  /**
   * GET /tenants/:t/alumnos — ADMIN, DIRECTOR, DOCENTE, OPERADOR. Sin paginar:
   * llegan los 202 con persona, grupo, familia y tutores. El corte es local.
   *
   * Preferí `listasPaginadas.alumnos` + `resumen` en pantallas nuevas: este
   * método sigue para flujos que aún necesitan la matrícula completa.
   *
   * `persona.consintioBiometricos` ya viene aquí: **no hace falta una petición
   * de veredicto por alumno**.
   */
  alumnos: (tenantId: string) => pedir<AlumnoDelPadronGob[]>(`/tenants/${tenantId}/alumnos`),

  /** GET /alumnos/resumen — conteos y grupos sin fichas. */
  resumen: (tenantId: string) =>
    pedir<{
      total: number;
      activos: number;
      bajas: number;
      grupos: number;
      sinGrupo: number;
      sinTutor: number;
      sinQuienAutorice: number;
      /** `null` para quien no ve el estado del rostro (caja y prefectura; Adam, 05-12-2026, b). */
      sinAutorizacion: number | null;
      gruposConAlumnos: Array<{
        id: string;
        nombre: string;
        alumnos: number;
        nivel?: string | null;
      }>;
      niveles: string[];
    }>(`/tenants/${tenantId}/alumnos/resumen`),

  /** GET /grupos — cuelga de AulaController: **403 para OPERADOR**. Plan B obligatorio. */
  grupos: (tenantId: string) => pedir<GrupoDelPlantel[]>(`/tenants/${tenantId}/grupos`),

  /** GET /familias — para el desplegable del alta. RECEPCION incluida. */
  familias: (tenantId: string) => pedir<FamiliaDelPlantel[]>(`/tenants/${tenantId}/familias`),

  /**
   * GET .../consentimiento-facial — el veredicto razonado de UN alumno, con
   * el motivo del bloqueo. Se pide bajo demanda, al abrir la ficha; nunca en
   * bucle sobre la lista.
   */
  veredictoFacial: (tenantId: string, alumnoId: string) =>
    pedir<VeredictoFacialGob>(`/tenants/${tenantId}/alumnos/${alumnoId}/consentimiento-facial`),

  /** POST /alumnos — ADMIN, DIRECTOR. `hctPersonId` es obligatorio en el servidor. */
  crearAlumno: (
    tenantId: string,
    datos: {
      nombre: string;
      hctPersonId: string;
      familiaId: string;
      grupoId?: string;
      nivel: NivelDelPlantel;
      credencialAlterna?: boolean;
    },
  ) =>
    pedir<AlumnoSimple & { persona: { id: string; nombre: string; hctPersonId: string } }>(
      `/tenants/${tenantId}/alumnos`,
      { method: 'POST', body: JSON.stringify(datos) },
    ),
};

/**
 * Un identificador de persona para Hik-Connect, generado.
 *
 * El controlador lo exige y no lo genera, así que hasta hoy la pantalla se lo
 * pedía tecleado a la secretaria: «HCT personId». Nadie que dé de alta a un
 * niño de primero sabe qué es eso, y equivocarse enrola el rostro contra la
 * ficha de otra persona.
 *
 * La convención es la de la semilla (`sd-hct-0042`): un prefijo estable y un
 * consecutivo. Aquí se usa la marca de tiempo en base 36 más azar, porque el
 * navegador no puede consultar el último consecutivo sin traerse el padrón
 * entero — y aunque lo trajera, dos altas simultáneas chocarían igual. La
 * unicidad la garantiza el índice `tenantId_hctPersonId` de la base.
 */
export function sugerirHctPersonId(): string {
  const marca = Date.now().toString(36);
  const azar = Math.floor(Math.random() * 1296)
    .toString(36)
    .padStart(2, '0');
  return `ae-${marca}${azar}`;
}

/* ── Familias ────────────────────────────────────────────────────────────── */

export const gobiernoFamilias = {
  /** GET /familias — con tutores (y su usuario) y alumnos ya incluidos. */
  listar: (tenantId: string) => pedir<FamiliaDelPlantel[]>(`/tenants/${tenantId}/familias`),

  /** GET /familias/resumen — indicadores sin el censo entero. */
  resumen: (tenantId: string) =>
    pedir<{
      familias: number;
      tutores: number;
      conPortal: number;
      sinPortal: number;
      portalDesactivado: number;
      sinTutores: number;
      sinHijos: number;
      hijos: number;
      hijosSinTutor: number;
    }>(`/tenants/${tenantId}/familias/resumen`),

  /**
   * GET /tutores — adultos con familia, portal e hijos. Con `pagina`/`porPagina`
   * responde sobre; sin ellos, el arreglo completo (compat).
   */
  tutores: (
    tenantId: string,
    f: { pagina?: number; porPagina?: number; q?: string; sinPortal?: boolean } = {},
  ) =>
    pedir<{
      total: number;
      pagina: number;
      porPagina: number;
      lista: Array<{
        id: string;
        nombre: string;
        email: string;
        telefono: string | null;
        familia: { id: string; nombre: string };
        usuario: { id: string; activo: boolean; ultimoAcceso?: string | null } | null;
        relaciones: Array<{
          parentesco: string;
          puedeConsentir: boolean;
          alumno: {
            id: string;
            activo: boolean;
            nivel: string;
            persona: { nombre: string };
            grupo: { id: string; nombre: string } | null;
          };
        }>;
      }>;
    }>(
      `/tenants/${tenantId}/tutores${consultaW2([
        ['pagina', String(Math.max(f.pagina ?? 1, 1))],
        ['porPagina', String(Math.min(f.porPagina ?? 50, POR_PAGINA_MAXIMO))],
        ['q', f.q?.trim() || undefined],
        ['sinPortal', f.sinPortal ? 'true' : undefined],
      ])}`,
    ),

  /** POST /familias — ADMIN, DIRECTOR, OPERADOR. */
  crear: (tenantId: string, nombre: string) =>
    pedir<FamiliaSimple>(`/tenants/${tenantId}/familias`, {
      method: 'POST',
      body: JSON.stringify({ nombre }),
    }),

  /**
   * POST /familias/:id/tutores — crea el tutor Y su usuario de rol TUTOR en la
   * misma transacción. La contraseña es temporal y no se devuelve nunca.
   */
  crearTutor: (
    tenantId: string,
    familiaId: string,
    datos: { nombre: string; email: string; telefono?: string; password: string },
  ) =>
    pedir<TutorDelPlantel & { usuario: { id: string; email: string; rol: Rol } | null }>(
      `/tenants/${tenantId}/familias/${familiaId}/tutores`,
      { method: 'POST', body: JSON.stringify(datos) },
    ),

  /**
   * POST /familias/:id/relaciones — vincula tutor y alumno.
   * `puedeConsentir` por omisión es `true` en el servidor, y es lo que decide
   * quién puede autorizar el uso del rostro de un menor: no es una casilla
   * cosmética.
   */
  vincular: (
    tenantId: string,
    familiaId: string,
    datos: { tutorId: string; alumnoId: string; parentesco: string; puedeConsentir?: boolean },
  ) =>
    pedir<RelacionDeTutor>(`/tenants/${tenantId}/familias/${familiaId}/relaciones`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
};

/* ── Alta del plantel (onboarding) ───────────────────────────────────────── */

export const gobiernoAlta = {
  /** GET /plataforma/conexion — si el SERVIDOR tiene sesión con HCT. */
  conexion: () => pedir<Conexion>('/plataforma/conexion'),

  /** GET /plataforma/sitios — el inventario local ya espejado. Prueba del paso 2. */
  sitios: () => pedir<SitioConSusPuertas[]>('/plataforma/sitios'),

  /** GET /tenants/:t/niveles-acceso — los niveles ya espejados. Prueba del paso 3. */
  niveles: (tenantId: string) => pedir<NivelDeAccesoLocal[]>(`/tenants/${tenantId}/niveles-acceso`),

  /** GET /health/escuela — de aquí sale cuántos alumnos siguen sin consentimiento. */
  salud: () => pedir<SaludDelPlantelGob>('/health/escuela'),

  /** POST /plataforma/sitios/:t/sincronizar — ADMIN, DIRECTOR. Pega contra HCT. */
  sincronizarSitios: (tenantId: string) =>
    pedir<{ sitios: number; puertas: number; ms: number }>(
      `/plataforma/sitios/${tenantId}/sincronizar`,
      { method: 'POST' },
    ),

  /** POST /niveles-acceso/espejar — copia los niveles de HCT a la base local. */
  espejarNiveles: (tenantId: string) =>
    pedir<{ upserts: number; locales: NivelDeAccesoLocal[] }>(
      `/tenants/${tenantId}/niveles-acceso/espejar`,
      { method: 'POST' },
    ),

  /** POST /onboarding/recordatorios — un aviso in-app por tutor. Repetible. */
  sembrarRecordatorios: (tenantId: string) =>
    pedir<{ enviados: number }>(`/tenants/${tenantId}/onboarding/recordatorios`, {
      method: 'POST',
    }),
};

/* ══════════════════════════════════════════════════════════════════════════
   P7-DINERO — la cobranza del colegio, tipada
   Solo se AÑADE: nada de lo de arriba cambia.

   `api.escuela.cargos` y `api.escuela.cobranza` ya existían y devuelven `any`.
   En una pantalla de dinero eso no se puede sostener: un `montoCentavos` que
   el compilador cree que puede ser cualquier cosa acaba concatenado en vez de
   sumado, y el total que ve la administradora del colegio es una cadena.

   Cinco cosas que hay que saber antes de tocar esto:

   1. **Los importes son ENTEROS DE CENTAVOS.** `montoCentavos: 30000` son
      trescientos pesos. La única excepción del sistema es
      `ResumenCobranza.pesosPendientes`, que el servidor ya divide entre 100 —y
      por eso esta pantalla no lo usa para pintar: ver el punto 5.
   2. **`/cobranza/cargos` pagina solo si se lo pides** (5-sep-2026: antes no
      paginaba nunca). Sin `pagina` ni `porPagina` responde el arreglo entero,
      como siempre; con ellos devuelve `{ total, pagina, porPagina, paginas,
      lista, totales }`. **Filtra por rol en el servidor.** Al
      TUTOR le llegan solo los cargos de sus hijos (`listarCargos` resuelve su
      `tutorId` y recorta por `RelacionTutorAlumno`); a todo lo demás le llega
      el plantel entero, doscientos y pico hoy. El corte por estado, ciclo o
      nombre se hace en el navegador.
   3. **El checkout ya NO cae a DEMO en silencio** (5-sep-2026). Esto decía lo
      contrario y era verdad: sin credenciales, pedir tarjeta se sustituía por
      DEMO y el cargo quedaba **PAGADO sin cobrar nada**, indistinguible de un
      cobro real, en el estado en que está todo colegio recién instalado.
      Ahora pedir pasarela sin llaves es **503** para todos; la simulación hay
      que pedirla por su nombre, la enciende `PAGOS_SIMULACION`, no existe en
      producción, exige motivo y deja rastro propio en bitácora. Para un TUTOR
      no existe en ningún caso. Aun así, sigue valiendo la obligación de mirar
      `modo` en la respuesta: es la señal de que un cargo se dio por pagado sin
      dinero detrás.
   4. **Solo se cobra lo PENDIENTE.** `assertPuedeCheckout` responde 400 para
      cualquier otro estado, VENCIDO incluido — y en la base sembrada hay
      veinticuatro cargos vencidos. Condonar sí acepta VENCIDO; lo que rechaza
      es condonar algo ya PAGADO.
   5. **`/cobranza/resumen` no se envuelve aquí, a propósito.** Devuelve
      conteos por estado y un `pesosPendientes` en flotante, y todo eso se
      deriva de la lista de cargos que la pantalla ya tiene entera y en
      centavos. Sumar enteros localmente da un total que cuadra con los
      filtros y con la caja; mezclar las dos fuentes daría dos cifras
      distintas en la misma pantalla. **Ese día llegó**: en cuanto la pantalla
      pida una página, sumar lo que tiene deja de dar el total del plantel. Ya
      no hace falta volver a `/resumen`, porque la respuesta paginada trae
      `totales` —y sus agregados ignoran a propósito el filtro de estado, para
      que el indicador «cobrado / por cobrar» no se mueva al filtrar la tabla.

   Los tipos se importan en línea, como hicieron P5, P2 y P8, para no tocar la
   cabecera del archivo, que es de todos.
   ══════════════════════════════════════════════════════════════════════════ */

type CargoDelCobro = import('@escuela/dominio').CargoConAlumno;
type CargoTrasCondonar = import('@escuela/dominio').CargoPlataforma;
type CicloDelCobro = import('@escuela/dominio').CicloEscolar;
type FamiliaDelCobro = import('@escuela/dominio').FamiliaListada;
type RespuestaDelCobro = import('@escuela/dominio').RespuestaCheckout;

/** Los tres que acepta el cuerpo del checkout. DEMO no cobra: simula. */
export type ProveedorDePago = import('@escuela/dominio').ProveedorPago;

/**
 * Lo que devuelve emitir los cargos de un ciclo.
 *
 * OJO con `emitidos`: `emitirCargosDelCiclo` hace un `upsert` por cada alumno
 * activo e incrementa el contador SIEMPRE, cree o no cree la fila. Así que no
 * son «cargos nuevos», son «alumnos revisados» —emitir dos veces seguidas
 * devuelve el mismo número las dos—. La pantalla que lo use tiene que contar
 * los cargos antes y después si quiere decir cuántos son nuevos, o no decirlo.
 * `montoCentavos` es el importe unitario del tenant, no el total emitido.
 */
export interface ResultadoEmision {
  emitidos: number;
  montoCentavos: number;
  moneda: string;
}

export const cobranzaEscolar = {
  /**
   * GET /cobranza/cargos — ADMIN, DIRECTOR, OPERADOR, DOCENTE, TUTOR.
   * Trae `alumno.persona`, `ciclo` y los 3 intentos de pago más recientes.
   * Sin paginar: es la lista completa, de la más reciente a la más vieja.
   */
  cargos: (tenantId: string) => pedir<CargoDelCobro[]>(`/tenants/${tenantId}/cobranza/cargos`),

  /**
   * GET /ciclos — ADMIN, DIRECTOR, DOCENTE, OPERADOR (403 al TUTOR).
   * Hace falta para emitir: un ciclo recién creado todavía no aparece en
   * ningún cargo, así que no se puede deducir de la lista de cargos.
   */
  ciclos: (tenantId: string) => pedir<CicloDelCobro[]>(`/tenants/${tenantId}/ciclos`),

  /**
   * GET /familias — todo el staff, 403 al TUTOR.
   *
   * Se pide solo por el NOMBRE de la familia: el cargo trae `alumno.familiaId`
   * pero no cómo se llama, y «a quién hay que llamar» es la pregunta de una
   * pantalla de cobranza. Son ~190 KB para 138 familias porque el endpoint
   * incluye tutores y alumnos completos.
   *
   * PENDIENTE (F2-DATOS): con que `listarCargos` incluyera
   * `alumno.familia.nombre` esta petición desaparecería entera. No se toca el
   * API en esta oleada.
   */
  familias: (tenantId: string) => pedir<FamiliaDelCobro[]>(`/tenants/${tenantId}/familias`),

  /**
   * POST /cobranza/ciclos/:cicloId/emitir — ADMIN, DIRECTOR.
   * Es idempotente por `(alumnoId, cicloId)`: no duplica ni reabre cargos.
   */
  emitir: (tenantId: string, cicloId: string) =>
    pedir<ResultadoEmision>(`/tenants/${tenantId}/cobranza/ciclos/${cicloId}/emitir`, {
      method: 'POST',
    }),

  /**
   * POST /cobranza/cargos/:cargoId/checkout — ADMIN, DIRECTOR, OPERADOR, TUTOR.
   *
   * Compara SIEMPRE `respuesta.modo` con el proveedor que pediste: si no
   * coinciden, el cargo se dio por pagado sin cobrar (ver punto 3 de arriba).
   * Con pasarela real viene `checkoutUrl` y hay que mandar allí al navegador;
   * el cargo NO queda pagado hasta que el webhook confirme.
   *
   * ── `motivo`: solo para DEMO, y ahí es obligatorio ──
   *
   * Con `proveedor: 'DEMO'` el motivo no es adorno: el 5-sep-2026 el
   * endurecimiento del cobro lo hizo obligatorio, y un checkout DEMO sin él es
   * **400** («Dar un cargo por pagado sin cobrarlo exige un motivo de al menos
   * 8 caracteres»). Comprobado contra la API viva, no leído del código.
   *
   * Lo que hoy exige `pagos.service.ts` para simular, en este orden:
   *
   *   · TUTOR                    → 403 siempre. Una familia no simula nunca.
   *   · ni ADMIN ni DIRECTOR     → 403. Es el mismo conjunto que condona, y
   *                                por el mismo motivo: cancela deuda.
   *   · en producción            → 403. Ahí la simulación no existe.
   *   · sin `PAGOS_SIMULACION=1` → 403. Se enciende a propósito.
   *   · motivo de menos de 8     → 400.
   *
   * El motivo NO se tira: `assertSimulacionPermitida` lo devuelve ya recortado,
   * `registrarSimulacion` lo escribe en la bitácora y desde el 5-sep-2026 queda
   * también en la propia fila (`CargoPlataforma.motivoPago`, junto a
   * `pagoSimulado` y `registradoPorId`). Con los tres proveedores de pasarela
   * el servidor lo ignora, así que mandarlo de más no rompe nada.
   */
  checkout: (tenantId: string, cargoId: string, proveedor: ProveedorDePago, motivo?: string) =>
    pedir<RespuestaDelCobro>(`/tenants/${tenantId}/cobranza/cargos/${cargoId}/checkout`, {
      method: 'POST',
      body: JSON.stringify(
        motivo === undefined ? { proveedor } : { proveedor, motivo: motivo.trim() },
      ),
    }),

  /**
   * POST /cobranza/cargos/:cargoId/condonar — ADMIN, DIRECTOR.
   * El motivo es obligatorio y el servidor exige 8 caracteres ya recortados.
   * Queda en la fila (`motivoCondonacion`, `condonadoPorId`) y en la bitácora.
   */
  condonar: (tenantId: string, cargoId: string, motivo: string) =>
    pedir<CargoTrasCondonar>(`/tenants/${tenantId}/cobranza/cargos/${cargoId}/condonar`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),
};

/** Lo que el servidor exige en `pagos.service.ts`. No inventamos un mínimo mayor. */
export const MINIMO_MOTIVO_CONDONACION = 8;

/* ══════════════════════════════════════════════════════════════════════════
   COORDINACION — el aviso de privacidad del colegio

   Ojo con los dos «avisos», porque el nombre engaña y ya confundió a alguien:

     `gobiernoPrivacidad.aviso()`   → el DESCARGO de la plataforma. «Esta
                                       plataforma no afirma cumplimiento de la
                                       LFPDPPP.» Es un texto para el colegio.
     `avisoDePrivacidad.vigente()`  → el AVISO DE PRIVACIDAD del plantel: el
                                       documento que el papá lee antes de
                                       autorizar el rostro de su hijo.

   El segundo no existía como endpoint hasta ahora, aunque el documento sí
   estaba en la base y a cada firma se le sella su hash. Un tutor firmaba algo
   que no podía abrir.
   ══════════════════════════════════════════════════════════════════════════ */

export interface AvisoDePrivacidadVigente {
  version: string;
  /** sha256 del cuerpo. Es lo que se sella en cada consentimiento. */
  hash: string;
  cuerpo: string;
  publicadoEn: string;
}

export const avisoDePrivacidad = {
  /** GET /privacidad/aviso-vigente — cualquier rol del plantel, tutor incluido. */
  vigente: (tenantId: string) =>
    pedir<AvisoDePrivacidadVigente>(`/tenants/${tenantId}/privacidad/aviso-vigente`),
};

/*
   B3-RELOJ dejó aquí `cobranzaAuditada.checkoutConMotivo`, un duplicado de
   `checkout` que solo añadía `motivo` al cuerpo. No era diseño: aquel turno no
   podía cambiar una línea existente de este archivo y lo dijo en su propio
   comentario —«lo correcto es un cuarto argumento opcional en
   `cobranzaEscolar.checkout` y borrar esto de aquí»—. Hecho el 5-sep-2026: dos
   funciones para la misma ruta se desincronizan, y la que se queda sin
   mantener es siempre la de la simulación, que es justo la delicada. Lo que
   explicaba de las reglas del servidor no se perdió: vive en el docblock de
   `checkout`, que es donde lo busca quien la llama.
*/

/**
 * Lo que el servidor exige para dar un cargo por pagado sin cobrarlo.
 *
 * El mismo número que `MINIMO_MOTIVO` en `pagos.service.ts` y que la
 * condonación, y por el mismo motivo: «ok» y «prueba» no explican nada dentro
 * de un año. Aquí está duplicado para poder validar antes de mandar y no
 * gastar un 400 en decirle al usuario lo que ya se sabía.
 */
export const MINIMO_MOTIVO_PAGO_SIMULADO = 8;

/* ══════════════════════════════════════════════════════════════════════════
   W1-JORNADA — la jornada del plantel, y la reclasificación del histórico
   Solo se AÑADE: ni una línea de arriba se toca.

   Contexto de por qué esto llega tarde: el bloque P4-ASISTENCIA de arriba dice
   —y en su día era cierto— que `/asistencia` «no trae la clasificación del
   paso». **Ya la trae.** `AsistenciaMarcaje.clasificacion` viaja en cada
   marcaje y el servidor publica la jornada por nivel. Ese comentario quedó
   como aviso histórico de dónde estábamos; lo vigente es esto.

   Cuatro cosas que hay que saber antes de tocar esto:

   1. **`clasificacion: null` no es «puntual».** Es «este paso nunca pasó por
      el motor». La diferencia es todo el sentido de este trabajo: pintar un
      null como puntual devuelve un colegio sin un solo retardo. Se distingue
      en el pase de lista y se cuenta aparte en el resumen.
   2. **Leer la jornada lo puede hacer todo el plantel, TUTOR incluido**
      (`jornada.controller.ts`, `@Roles(...)` con los siete). Escribirla y
      reclasificar es solo ADMIN y DIRECTOR.
   3. **No hay simulacro.** `POST reclasificar` escribe: no existe un
      `dryRun`. Para poder decir cuántos marcajes se van a tocar ANTES de
      tocarlos, la pantalla suma el `/resumen` de cada día del rango. De ahí
      `MAX_DIAS_RECLASIFICACION`: es un tope de la interfaz, no del servidor.
   4. **`deshacer` no es el inverso exacto de `reclasificar`.** `limpiar()`
      pone a `null` TODO el rango, incluidos los marcajes que ya venían
      clasificados de antes. Es un «volver a cero», no un «volver a como
      estaba». La pantalla lo dice con esas palabras antes de confirmar.
   ══════════════════════════════════════════════════════════════════════════ */

type JornadaDelPlantelApi = import('@escuela/dominio').JornadaDelPlantel;
type JornadaDeNivelApi = import('@escuela/dominio').JornadaEscolar;
type ResumenDeJornadaApi = import('@escuela/dominio').ResumenDeJornada;
type NivelDeJornada = import('@escuela/dominio').NivelEscolar;
type VeredictoDelPaso = import('@escuela/dominio').ClasificacionPaso;

/** Cuerpo de `PATCH /jornada/:nivel`. Los tres campos son opcionales. */
export interface CambioDeJornada {
  /** «HH:MM» con cero a la izquierda. El servidor rechaza «7:30». */
  entradaDesde?: string;
  entradaHasta?: string;
  /** Minutos enteros, de 0 (apagado) a 720. */
  antiPassbackMin?: number;
}

/** Respuesta de `POST /jornada/reclasificar` — `jornada.service.ts`. */
export interface ResultadoReclasificacion {
  desde: string;
  hasta: string;
  soloSinClasificar: boolean;
  /** Marcajes que el servidor miró. Los que ya coincidían no se escriben. */
  evaluados: number;
  sinCambio: number;
  /** Cuántos quedaron en cada veredicto. Solo aparecen los que cambiaron. */
  cambiados: Partial<Record<VeredictoDelPaso, number>>;
  /** `true` = se llenó el tope y queda pasado por reclasificar. */
  truncado: boolean;
}

/** Respuesta de `POST /jornada/reclasificar/deshacer`. */
export interface ResultadoDeshacer {
  desde: string;
  hasta: string;
  limpiados: number;
}

/**
 * Tope de marcajes por llamada. El mismo `LIMITE_MAXIMO` de
 * `jornada.service.ts`; pedirlo entero evita que un colegio con 23 mil pasos
 * tenga que reclasificar en cinco tandas sin saberlo.
 */
export const LIMITE_RECLASIFICACION = 50_000;

/**
 * Días de rango que la pantalla acepta contar antes de reclasificar.
 *
 * No es un límite del servidor: es el precio del recuento honesto. Sin
 * simulacro en la API, saber cuántos marcajes hay en el rango cuesta una
 * llamada a `/resumen` por día. Un trimestre son 92 llamadas cortas, y es
 * también el horizonte real de la operación: se reclasifica un periodo, no
 * la historia entera de un colegio.
 */
export const MAX_DIAS_RECLASIFICACION = 92;

export const jornadaEscolar = {
  /**
   * GET /jornada — los CUATRO niveles siempre, con `configurada: false` en
   * los que nadie ha revisado. Lo puede pedir cualquier rol del plantel.
   */
  leer: (tenantId: string) => pedir<JornadaDelPlantelApi>(`/tenants/${tenantId}/jornada`),

  /** GET /jornada/resumen?fecha= — cuentas del día, con `sinClasificar` aparte. */
  resumen: (tenantId: string, fecha: string) =>
    pedir<ResumenDeJornadaApi>(
      `/tenants/${tenantId}/jornada/resumen?fecha=${encodeURIComponent(fecha)}`,
    ),

  /** PATCH /jornada/:nivel — ADMIN y DIRECTOR. Auditado como `jornada.actualizar`. */
  actualizar: (tenantId: string, nivel: NivelDeJornada, cambios: CambioDeJornada) =>
    pedir<JornadaDeNivelApi>(`/tenants/${tenantId}/jornada/${nivel}`, {
      method: 'PATCH',
      body: JSON.stringify(cambios),
    }),

  /**
   * POST /jornada/reclasificar — reescribe el veredicto de un rango de días.
   *
   * `soloSinClasificar` por omisión en `true` en el servidor; aquí se manda
   * siempre explícito porque la diferencia entre rellenar huecos y pisar
   * veredictos ya emitidos es demasiado grande para dejarla en un valor por
   * omisión que no se ve en la llamada.
   */
  reclasificar: (
    tenantId: string,
    rango: { desde: string; hasta: string; soloSinClasificar: boolean },
  ) =>
    pedir<ResultadoReclasificacion>(`/tenants/${tenantId}/jornada/reclasificar`, {
      method: 'POST',
      body: JSON.stringify({ ...rango, limite: LIMITE_RECLASIFICACION }),
    }),

  /** POST /jornada/reclasificar/deshacer — deja el rango entero sin clasificar. */
  deshacer: (tenantId: string, rango: { desde: string; hasta: string }) =>
    pedir<ResultadoDeshacer>(`/tenants/${tenantId}/jornada/reclasificar/deshacer`, {
      method: 'POST',
      body: JSON.stringify(rango),
    }),
};

/* ══════════════════════════════════════════════════════════════════════════
   W3-DINERO — la cobranza paginada, y el pago que no cobró nada
   Solo se AÑADE. La única línea de arriba que se tocó es `checkout`, y fue
   por encargo expreso: absorber el `checkoutConMotivo` de B3-RELOJ.

   ── Qué cambia respecto al punto 2 del bloque P7-DINERO ──

   `cargos()` sigue existiendo y sigue devolviendo el arreglo pelado: es lo que
   necesita el estado de cuenta de una familia, que tiene dos cargos y no
   quiere un sobre alrededor. Lo que se añade es `cargosPaginados()`, que pide
   el sobre y con él los DOS datos que la pantalla del colegio no podía tener:

   1. **`totales`**, agregados por el servidor sobre el alcance COMPLETO. La
      pantalla los sumaba en el navegador sobre los 201 cargos enteros; en
      cuanto se pide una página esa suma es la de la página y miente sin
      avisar. Y hay un matiz que no se puede perder de vista: **`totales`
      ignora a propósito el filtro por estado**. Filtrar la tabla por
      «vencidos» no debe mover el indicador «cobrado», porque lo cobrado del
      plantel no cambia por mirar otra cosa. Comprobado contra la API viva:
      `?estado=VENCIDO` devuelve `total: 24` y `totales.cargos: 201`.

   2. **`simulado`** por cargo — más `pagoSimulado`, `motivoPago` y
      `registradoPorId`, que la fila ya trae y `@escuela/dominio` todavía no
      declara. Un cargo dado por pagado sin que entrara un peso es, en la base,
      idéntico a uno cobrado: mismo estado PAGADO, misma `pagadoEn`. Es dinero
      que la escuela cree tener y no tiene, y la pantalla no puede pintarlo
      igual que un cobro.

   ── Lo que el endpoint NO acepta, y por qué importa ──

   `GET /cobranza/cargos` acepta `pagina`, `porPagina` (tope 500) y `estado`.
   **No acepta búsqueda por nombre ni filtro por ciclo**: comprobado mandando
   `?q=`, `?busqueda=`, `?ciclo=` y `?cicloId=` contra la API viva —los cuatro
   se ignoran en silencio y siguen devolviendo los 201—. Así que esos dos
   filtros solo pueden aplicarse sobre lo que el navegador tenga cargado, y una
   pantalla honesta tiene que decirlo cuando no lo tenga todo. De ahí que
   `cargosPaginados` pida por omisión el tope de 500: mientras el plantel quepa
   —201 hoy, y 500 niños son $150,000 al año— el navegador tiene la colección
   entera y buscar por nombre sigue significando «en todo el plantel».

   PENDIENTE para quien mande en la API: con que `/cargos` aceptara `q` y
   `cicloId` la pantalla podría paginar de verdad en planteles grandes sin
   apagar el buscador. Hoy no puede.
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * El cargo tal y como lo manda hoy `listarCargos`, con los cuatro campos del
 * pago simulado que `@escuela/dominio` todavía no declara.
 *
 * No se toca el paquete de dominio desde aquí: se ensancha en el borde, que es
 * donde se sabe qué contesta de verdad el servidor. Los cuatro campos están
 * comprobados en la respuesta viva, no deducidos del esquema de Prisma.
 */
export type CargoDelCobroConSimulado = CargoDelCobro & {
  /**
   * La respuesta a «¿entró dinero por este cargo?». La calcula el servidor
   * (`esSimulado`) como `pagoSimulado || algún intento DEMO pagado`: la
   * columna es el hecho, y el intento DEMO es el respaldo para los cargos que
   * se saldaron antes de que la columna existiera. Usa esto y no `pagoSimulado`
   * a secas, o los cargos viejos se cuelan como cobros de verdad.
   */
  simulado?: boolean;
  pagoSimulado?: boolean;
  /** Por qué se dio por pagado sin cobrar. Ocho caracteres mínimo, del staff. */
  motivoPago?: string | null;
  /** Quién lo registró. Es un id de usuario: la API no publica su nombre. */
  registradoPorId?: string | null;
};

/**
 * Los agregados del servidor sobre el alcance completo del que pregunta.
 *
 * `porEstado` **solo trae los estados que existen**: es un `groupBy`, y un
 * plantel sin condonaciones no tiene la clave `CONDONADO`. Leerlo con índice
 * directo da `undefined` y lo que se pinta es «$NaN». Va con `Partial` para
 * que el compilador obligue a poner el cero.
 */
export interface TotalesDeCobranza {
  cargos: number;
  emitidoCentavos: number;
  cobradoCentavos: number;
  /** Pendiente + vencido: la deuda no se borra al vencer. */
  porCobrarCentavos: number;
  condonadoCentavos: number;
  /** De lo «cobrado», lo que en realidad no cobró nada. */
  simuladoCentavos: number;
  simuladoCargos: number;
  porEstado: Partial<
    Record<import('@escuela/dominio').EstadoCargo, { cargos: number; centavos: number }>
  >;
}

/** El sobre de `GET /cobranza/cargos` cuando se le pide paginación. */
export interface PaginaDeCargos {
  total: number;
  pagina: number;
  porPagina: number;
  paginas: number;
  lista: CargoDelCobroConSimulado[];
  totales: TotalesDeCobranza;
}

/**
 * El tope del servidor (`porPagina` > 500 es un 400, comprobado).
 *
 * Se pide el tope a propósito: ver el bloque de arriba sobre por qué la
 * pantalla necesita la colección entera mientras quepa.
 */
export const CARGOS_POR_PAGINA_MAXIMO = 500;

export const cobranzaPaginada = {
  /**
   * GET /cobranza/cargos con sobre. Mismos roles que `cargos()`.
   *
   * `estado`, `cicloId` y `q` viajan al servidor. `totales` del sobre NO aplican
   * esos filtros (son KPIs del plantel).
   */
  cargos: (
    tenantId: string,
    opciones: {
      pagina?: number;
      porPagina?: number;
      estado?: string;
      cicloId?: string;
      q?: string;
    } = {},
  ) => {
    const p = new URLSearchParams();
    p.set('pagina', String(opciones.pagina ?? 1));
    p.set('porPagina', String(opciones.porPagina ?? 25));
    if (opciones.estado) p.set('estado', opciones.estado);
    if (opciones.cicloId) p.set('cicloId', opciones.cicloId);
    if (opciones.q?.trim()) p.set('q', opciones.q.trim());
    return pedir<PaginaDeCargos>(`/tenants/${tenantId}/cobranza/cargos?${p}`);
  },
};

/* ══════════════════════════════════════════════════════════════════════════
   W4-PRIVACIDAD — publicar una versión nueva del aviso, y lo que cuesta

   Solo se AÑADE al final: ni una línea de arriba se toca.

   Arriba, el bloque COORDINACION ya expuso `avisoDePrivacidad.vigente()` —el
   documento que el papá lee antes de autorizar— y explica la trampa de los dos
   «avisos». **Eso se reutiliza tal cual, no se duplica.** Lo que faltaba son
   las dos mitades de la otra pregunta: cuánto cuesta publicar una versión
   nueva, y cómo se publica.

   ── Por qué publicar no es guardar un texto ──

   Cada consentimiento guarda el **hash** del aviso vigente en el momento de
   firmar (`Consentimiento.avisoHash`, ADR-0005). La firma dice «autoricé, y el
   documento decía exactamente esto». En cuanto se publica una versión nueva,
   el hash vigente deja de coincidir con el sellado y `puedeEnrolarRostro`
   contesta `AVISO_DESACTUALIZADO`: **todas las autorizaciones para enrolar
   quedan sin efecto de golpe**.

   Lo que NO pasa, y hay que decirlo en la misma frase porque si no la primera
   mitad asusta sola: **no deja a ningún niño fuera del torniquete**. El paso se
   decide con `Persona.consintioBiometricos`, que esto no toca. Lo que se
   bloquea es enrolar rostros nuevos —y volver a enrolar los que caducan por
   ciclo— hasta que la familia vuelva a firmar.

   ── El 409 es un paso del flujo, no un fallo ──

   `POST /privacidad/aviso` sin `confirmoReconsentimiento` responde **409 con
   las cifras dentro**. Eso es deliberado del lado del servidor: es el freno que
   impide publicar a ciegas. La pantalla lo usa como paso de confirmación —pide
   sin confirmar, lee el impacto del 409, lo enseña, y solo entonces vuelve a
   pedir confirmando—, así que las cifras que se enseñan son las del servidor en
   el instante de publicar y no una foto de hace cinco minutos. De paso, esa
   misma llamada valida versión repetida y cuerpo corto antes de tiempo.

   Por eso `esConflictoDeReconsentimiento()` existe: sin ella, `normalizarError`
   pinta el 409 como «conflicto» en rojo y se pierde justamente la información
   que la persona necesita para decidir.
   ══════════════════════════════════════════════════════════════════════════ */

/** El aviso vigente tal como lo resume `aviso/impacto` (sin `cuerpo`). */
export interface ResumenAvisoVigente {
  version: string;
  hash: string;
  publicadoEn: string;
}

/**
 * GET /privacidad/aviso/impacto — ADMIN, DIRECTOR, SUPER_ADMIN.
 *
 * Ojo con los dos recuentos de menores, que se parecen y no son lo mismo:
 *
 * - `alumnosPorReconsentir`  → los que YA están desactualizados hoy. Es la
 *                              lista de trabajo pendiente del colegio.
 * - `alumnosSiSePublicaHoy`  → los que lo estarían si se publicara ahora, o
 *                              sea todos los que tienen alguna firma viva. Es
 *                              el precio de publicar, no una deuda actual.
 */
export interface ImpactoDelAviso {
  /** `null` si el plantel todavía no tiene ningún aviso publicado. */
  vigente: ResumenAvisoVigente | null;
  autorizaciones: {
    total: number;
    /** Firmadas sobre el hash vigente. */
    alDia: number;
    /** Firmadas sobre una versión anterior: no sirven para enrolar. */
    desactualizadas: number;
  };
  alumnosPorReconsentir: number;
  alumnosSiSePublicaHoy: number;
  /** La frase del servidor sobre el torniquete. Se enseña, no se reescribe. */
  nota: string;
}

/** Lo que devuelve `POST /privacidad/aviso` cuando sí publica. */
export interface AvisoRecienPublicado {
  version: string;
  hash: string;
  publicadoEn: string;
  /** Firmas que acaban de dejar de valer para enrolar. */
  autorizacionesQueQuedaronDesactualizadas: number;
  /** Menores a los que hay que volver a pedir la autorización. */
  alumnosPorReconsentir: number;
  publicadoPor: string;
}

/**
 * Mínimo que exige `privacidad.service.ts` para el cuerpo del aviso.
 *
 * Duplicado aquí a propósito, igual que el mínimo del motivo de condonación:
 * permite avisar mientras se escribe en vez de gastar un 400 en decir lo que ya
 * se sabía. El número no es mágico —lo explica el servidor—: un aviso de
 * privacidad real no cabe en dos líneas, y publicar relleno con hash válido es
 * peor que no tener aviso, porque parece cumplimiento y no lo es.
 */
export const MINIMO_CUERPO_AVISO = 200;

export const publicacionDelAviso = {
  /** GET /privacidad/aviso/impacto — solo dirección y administración. */
  impacto: (tenantId: string) =>
    pedir<ImpactoDelAviso>(`/tenants/${tenantId}/privacidad/aviso/impacto`),

  /**
   * POST /privacidad/aviso — ADMIN, DIRECTOR, SUPER_ADMIN.
   *
   * Con `confirmoReconsentimiento` en falso (o ausente) **no publica nada**:
   * responde 409 con el impacto. Es la forma de preguntar «¿qué pasaría?» sin
   * arriesgarse a que la respuesta sea «ya pasó».
   */
  publicar: (
    tenantId: string,
    datos: { version: string; cuerpo: string; confirmoReconsentimiento?: boolean },
  ) =>
    pedir<AvisoRecienPublicado>(`/tenants/${tenantId}/privacidad/aviso`, {
      method: 'POST',
      body: JSON.stringify({
        version: datos.version.trim(),
        cuerpo: datos.cuerpo,
        ...(datos.confirmoReconsentimiento ? { confirmoReconsentimiento: true } : {}),
      }),
    }),
};

/**
 * ¿Este error es el freno del re-consentimiento? Devuelve las cifras, no `true`.
 *
 * El 409 de `publicar()` no es un fallo que enseñar en rojo: es la información
 * que la persona necesita para decidir. Se reconoce por `error:
 * 'reconsentimiento_requerido'` y trae el impacto completo en `impacto`.
 */
export function esConflictoDeReconsentimiento(e: unknown): ImpactoDelAviso | null {
  if (!(e instanceof ErrorApi) || e.status !== 409) return null;
  const cuerpo = e.cuerpo as { error?: string; impacto?: ImpactoDelAviso } | null | undefined;
  if (!cuerpo || cuerpo.error !== 'reconsentimiento_requerido') return null;
  return cuerpo.impacto ?? null;
}

/**
 * ¿El servidor rechazó lo que se escribió? Devuelve su explicación.
 *
 * Versión repetida y cuerpo corto llegan como 400 con el motivo escrito en
 * castellano por `privacidad.service.ts`. Pertenecen al campo del formulario,
 * no a un aviso flotante que se va solo a los cuatro segundos.
 */
export function motivoDeRedaccionRechazada(e: unknown): string | null {
  if (!(e instanceof ErrorApi) || e.status !== 400) return null;
  return e.message;
}

/**
 * «1» → «2», «2026.3» → «2026.4», «v1» → «v2». Sin número al final, nada.
 *
 * Una sugerencia, no una regla: la versión la nombra el colegio y el servidor
 * solo exige que no se repita. Adivinar mal es barato —el campo se edita—;
 * obligar a teclear otra vez lo que ya se sabe, no.
 */
export function siguienteVersionSugerida(actual: string | undefined): string {
  if (!actual) return '';
  const m = /^(.*?)(\d+)$/.exec(actual.trim());
  if (!m) return '';
  return `${m[1]}${Number(m[2]) + 1}`;
}

/* ══════════════════════════════════════════════════════════════════════════
   W2-FAMILIA — abrir el portal, corregir el expediente y paginar de verdad
   Solo se AÑADE: ni una línea de arriba se toca.

   Once endpoints que la API publica desde el 5-sep-2026 y que ninguna pantalla
   llamaba. El más caro es el primero:

   **232 adultos en el plantel y una sola cuenta de portal.** Hasta hoy crear
   tutor y crear cuenta eran la misma operación (`gobiernoFamilias.crearTutor`),
   así que los 231 que ya estaban en el padrón antes de que existiera el portal
   se quedaban fuera para siempre. El servidor ya sabe abrirles la cuenta; no
   había pantalla que se lo pidiera.

   ── La contraseña ──

   `POST .../acceso-portal` la recibe en el cuerpo y **no la devuelve nunca**.
   Eso no es un descuido del servidor: es la decisión. Quien da el alta la
   teclea, la ve una vez y se la entrega al papá por el canal que ya usa con
   él. Esta plataforma **no manda correos de bienvenida** —no hay proveedor de
   correo configurado, ni cola, ni plantilla—, y una pantalla que insinúe lo
   contrario deja 231 cuentas abiertas cuyo dueño nunca se entera.

   Por eso aquí no hay ninguna función que «envíe» nada, y por eso el valor
   viaja solo en el cuerpo de un POST: nunca en la barra de direcciones, nunca
   en un `router.replace`, nunca en el historial del navegador.
   ══════════════════════════════════════════════════════════════════════════ */

type AlumnoDelPadronW2 = import('@escuela/dominio').AlumnoListado;
type FamiliaDelCensoW2 = import('@escuela/dominio').FamiliaListada;
type TutorW2 = import('@escuela/dominio').Tutor;
type RelacionW2 = import('@escuela/dominio').RelacionTutorAlumno;
type UsuarioW2 = import('@escuela/dominio').UsuarioPublico;
type NivelW2 = import('@escuela/dominio').NivelEscolar;

/* ── El sobre de la paginación ──────────────────────────────────────────── */

/**
 * Lo que devuelven `/alumnos` y `/familias` **cuando se les manda `pagina`**.
 *
 * Sin `pagina` ni `porPagina` siguen devolviendo el arreglo pelado de siempre,
 * y eso no cambia: `gobiernoPadron.alumnos()` y `gobiernoFamilias.listar()` lo
 * usan y se quedan como están. El sobre es la forma nueva, y `total` es lo que
 * hace dibujable el paginador: sin él no se sabe cuántas páginas hay.
 */
export interface PaginaDe<T> {
  total: number;
  pagina: number;
  porPagina: number;
  lista: T[];
}

/** Tope del servidor en las dos rutas (`porPagina` > 500 es un 400). */
export const POR_PAGINA_MAXIMO = 500;

/** El valor con el que `grupoId` deja de ser un grupo y pasa a ser «ninguno». */
export const GRUPO_SIN_ASIGNAR = 'sin-grupo';

export interface FiltrosDelPadron {
  pagina?: number;
  porPagina?: number;
  /** Texto libre. El servidor ya ignora mayúsculas y acentos (y mira tutores). */
  q?: string;
  /** Un grupo, o `GRUPO_SIN_ASIGNAR` para los que no tienen. */
  grupoId?: string;
  nivel?: NivelW2 | '';
  /** `true` solo inscritos, `false` solo bajas. Sin él, los dos. */
  activo?: boolean;
  /** Pendientes operativos: sin-tutor | sin-autorizacion | sin-grupo. */
  pendiente?: 'sin-tutor' | 'sin-autorizacion' | 'sin-grupo';
}

export interface FiltrosDelCenso {
  pagina?: number;
  porPagina?: number;
  q?: string;
  /**
   * `true` deja solo las familias con algún adulto sin cuenta —o con la cuenta
   * apagada—. **`false` no filtra nada**: comprobado contra la base real, el
   * servidor devuelve las 138 igual. Por eso aquí solo se escribe cuando es
   * `true`, y nunca `sinPortal=false`.
   */
  sinPortal?: boolean;
  falta?: 'sin-portal' | 'sin-tutores' | 'sin-hijos' | 'hijos-sin-tutor';
}

function consultaW2(pares: Array<[string, string | undefined]>): string {
  const p = new URLSearchParams();
  for (const [k, v] of pares) if (v !== undefined && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}

export const listasPaginadas = {
  /** GET /alumnos con sobre. Mismos roles que `gobiernoPadron.alumnos`. */
  alumnos: (tenantId: string, f: FiltrosDelPadron = {}) =>
    pedir<PaginaDe<AlumnoDelPadronW2>>(
      `/tenants/${tenantId}/alumnos${consultaW2([
        ['pagina', String(Math.max(f.pagina ?? 1, 1))],
        ['porPagina', String(Math.min(f.porPagina ?? 25, POR_PAGINA_MAXIMO))],
        ['q', f.q?.trim() || undefined],
        ['grupoId', f.grupoId || undefined],
        ['nivel', f.nivel || undefined],
        ['activo', f.activo === undefined ? undefined : String(f.activo)],
        ['pendiente', f.pendiente || undefined],
      ])}`,
    ),

  /** GET /familias con sobre. Mismos roles que `gobiernoFamilias.listar`. */
  familias: (tenantId: string, f: FiltrosDelCenso = {}) =>
    pedir<PaginaDe<FamiliaDelCensoW2>>(
      `/tenants/${tenantId}/familias${consultaW2([
        ['pagina', String(Math.max(f.pagina ?? 1, 1))],
        ['porPagina', String(Math.min(f.porPagina ?? 25, POR_PAGINA_MAXIMO))],
        ['q', f.q?.trim() || undefined],
        ['sinPortal', f.sinPortal ? 'true' : undefined],
        ['falta', f.falta && f.falta !== 'sin-portal' ? f.falta : undefined],
      ])}`,
    ),
};

/* ── El acceso al portal ────────────────────────────────────────────────── */

/**
 * `CREADA` es una cuenta nueva. `REACTIVADA` es una que existía apagada y
 * vuelve: **conserva el mismo usuario y su `ultimoAcceso`**, así que la
 * pantalla puede decir «ya había entrado antes» en vez de tratarlo como alta.
 */
export type EstadoDelAlta = 'CREADA' | 'REACTIVADA';

export interface AccesoAbierto {
  estado: EstadoDelAlta;
  usuario: UsuarioW2 & { ultimoAcceso: string | null };
  /**
   * A cuántos hijos está vinculado el adulto. **Cero es un caso real**: la
   * cuenta se abre igual, el papá entra y no ve un solo alumno. El servidor
   * lo avisa en `advertencia` y la pantalla lo dice ANTES de abrirla.
   */
  alumnosVinculados: number;
  advertencia: string | null;
}

export interface AccesoRevocado {
  estado: 'REVOCADA';
  usuario: UsuarioW2 & { ultimoAcceso: string | null };
}

export const accesoAlPortal = {
  /**
   * POST .../acceso-portal — ADMIN, DIRECTOR, OPERADOR.
   *
   * Choques posibles, todos comprobados contra la base real:
   * - 409 «ya tiene acceso» si la cuenta está activa (para eso está `reponer`).
   * - 409 «Ese correo ya está registrado» si otro usuario lo ocupa.
   * - 400 si el tutor no tiene correo, o si la contraseña baja de 10.
   */
  abrir: (tenantId: string, familiaId: string, tutorId: string, password: string) =>
    pedir<AccesoAbierto>(
      `/tenants/${tenantId}/familias/${familiaId}/tutores/${tutorId}/acceso-portal`,
      { method: 'POST', body: JSON.stringify({ password }) },
    ),

  /** POST .../acceso-portal/password — repone. La cuenta tiene que existir. */
  reponer: (tenantId: string, familiaId: string, tutorId: string, password: string) =>
    pedir<{ ok: boolean; usuarioId: string }>(
      `/tenants/${tenantId}/familias/${familiaId}/tutores/${tutorId}/acceso-portal/password`,
      { method: 'POST', body: JSON.stringify({ password }) },
    ),

  /**
   * DELETE .../acceso-portal — apaga la cuenta. No borra al tutor ni su
   * historia. Surte efecto **de inmediato**: el guard del servidor comprueba
   * `usuario.activo` en cada petición, así que una sesión ya abierta se cae
   * en su siguiente llamada, no al caducar el token.
   */
  revocar: (tenantId: string, familiaId: string, tutorId: string) =>
    pedir<AccesoRevocado>(
      `/tenants/${tenantId}/familias/${familiaId}/tutores/${tutorId}/acceso-portal`,
      { method: 'DELETE' },
    ),
};

/* ── Corregir y desvincular ─────────────────────────────────────────────── */

export interface TutorCorregido {
  tutor: TutorW2;
  usuario: UsuarioW2 | null;
  /** `true` si el tutor tenía cuenta y el correo nuevo es su nuevo login. */
  correoDeAccesoCambio: boolean;
  /** El correo con el que entraba hasta ahora, para poder decírselo. */
  correoAnterior: string | null;
}

export interface TutorBorrado {
  eliminado: boolean;
  tutorId: string;
  cuentaEliminada: boolean;
}

export interface Desvinculacion {
  desvinculado: boolean;
  tutorId: string;
  alumnoId: string;
  parentesco: string;
  /**
   * Consentimientos que este adulto había firmado por ese menor y que dejan de
   * tener efecto al romperse el vínculo. **No es un detalle contable**: si era
   * quien autorizaba el rostro, el niño se queda sin autorización.
   */
  consentimientosSinEfecto: number;
}

export const correccionesDelExpediente = {
  /** PATCH /familias/:f — ADMIN, DIRECTOR, OPERADOR. Solo el nombre. */
  renombrarFamilia: (tenantId: string, familiaId: string, nombre: string) =>
    pedir<{ id: string; tenantId: string; nombre: string }>(
      `/tenants/${tenantId}/familias/${familiaId}`,
      { method: 'PATCH', body: JSON.stringify({ nombre }) },
    ),

  /**
   * PATCH /familias/:f/tutores/:tu — ADMIN, DIRECTOR, OPERADOR.
   *
   * **Cambiar el correo de un tutor con cuenta le cambia el inicio de sesión.**
   * La respuesta trae `correoAnterior` justamente para poder avisarle; si no se
   * le dice, la próxima vez no entra y nadie sabe por qué.
   */
  corregirTutor: (
    tenantId: string,
    familiaId: string,
    tutorId: string,
    datos: { nombre?: string; email?: string; telefono?: string | null },
  ) =>
    pedir<TutorCorregido>(`/tenants/${tenantId}/familias/${familiaId}/tutores/${tutorId}`, {
      method: 'PATCH',
      body: JSON.stringify(datos),
    }),

  /**
   * DELETE /familias/:f/tutores/:tu — **solo ADMIN y DIRECTOR**, y solo sobre
   * expediente virgen. Con historia responde 409 y el `message` ya viene
   * escrito en cristiano y enumerado: «1 alumno(s) vinculado(s), 4
   * consentimiento(s), ya entró al portal alguna vez». Se enseña tal cual.
   */
  borrarTutor: (tenantId: string, familiaId: string, tutorId: string) =>
    pedir<TutorBorrado>(`/tenants/${tenantId}/familias/${familiaId}/tutores/${tutorId}`, {
      method: 'DELETE',
    }),

  /** PATCH .../tutores/:tu/alumnos/:al — parentesco y facultad de consentir. */
  corregirRelacion: (
    tenantId: string,
    familiaId: string,
    tutorId: string,
    alumnoId: string,
    datos: { parentesco?: string; puedeConsentir?: boolean },
  ) =>
    pedir<RelacionW2>(
      `/tenants/${tenantId}/familias/${familiaId}/tutores/${tutorId}/alumnos/${alumnoId}`,
      { method: 'PATCH', body: JSON.stringify(datos) },
    ),

  /**
   * DELETE .../tutores/:tu/alumnos/:al — rompe el vínculo. **No borra al
   * adulto**: sigue en el padrón y puede seguir entrando al portal. Es la
   * distinción que la pantalla tiene que dejar clarísima.
   */
  desvincular: (tenantId: string, familiaId: string, tutorId: string, alumnoId: string) =>
    pedir<Desvinculacion>(
      `/tenants/${tenantId}/familias/${familiaId}/tutores/${tutorId}/alumnos/${alumnoId}`,
      { method: 'DELETE' },
    ),

  /** PATCH /alumnos/:al — **ADMIN y DIRECTOR**, no OPERADOR. */
  corregirAlumno: (
    tenantId: string,
    alumnoId: string,
    datos: {
      nombre?: string;
      grupoId?: string | null;
      nivel?: NivelW2;
      curp?: string | null;
      credencialAlterna?: boolean;
      activo?: boolean;
      familiaId?: string;
    },
  ) =>
    pedir<AlumnoDelPadronW2>(`/tenants/${tenantId}/alumnos/${alumnoId}`, {
      method: 'PATCH',
      body: JSON.stringify(datos),
    }),

  /**
   * DELETE /alumnos/:al — baja lógica. Conserva asistencia, calificaciones y
   * cargos; el alumno deja de contar como inscrito. Se deshace con
   * `corregirAlumno(..., { activo: true })`.
   */
  darDeBaja: (tenantId: string, alumnoId: string) =>
    pedir<{ estado: 'DE_BAJA'; alumnoId: string }>(`/tenants/${tenantId}/alumnos/${alumnoId}`, {
      method: 'DELETE',
    }),
};

/* ── La contraseña que hay que dictar por teléfono ──────────────────────── */

/**
 * Una contraseña que se pueda **decir en voz alta sin deletrear**.
 *
 * El caso real no es un gestor de contraseñas: es una secretaria con 231
 * pendientes que tiene al papá delante del mostrador o al teléfono. Una cadena
 * como `xK7#pQ2!vZ` es más fuerte y no sirve: se dicta mal, se copia peor y
 * acaba escrita en un pósit pegado al monitor.
 *
 * Dos palabras del plantel y cuatro cifras dan de 13 a 18 caracteres —el
 * servidor exige 10— y se dictan en cuatro segundos. Sin acentos y sin eñes a
 * propósito: el papá la va a teclear en el móvil. Es temporal y se cambia al
 * entrar; quien quiera otra cosa, borra el campo y escribe la suya.
 */
const PALABRAS_DICTABLES = [
  'Escuela',
  'Puerta',
  'Salon',
  'Patio',
  'Cuaderno',
  'Ventana',
  'Camino',
  'Puente',
  'Montana',
  'Naranja',
  'Semilla',
  'Bandera',
  'Musica',
  'Bosque',
  'Estrella',
  'Colibri',
  'Maestra',
  'Campana',
  'Sendero',
  'Girasol',
] as const;

export function sugerirPasswordDictable(): string {
  const azar = (n: number) => Math.floor(Math.random() * n);
  const a = PALABRAS_DICTABLES[azar(PALABRAS_DICTABLES.length)]!;
  let b = PALABRAS_DICTABLES[azar(PALABRAS_DICTABLES.length)]!;
  while (b === a) b = PALABRAS_DICTABLES[azar(PALABRAS_DICTABLES.length)]!;
  // Sin ceros ni unos: al dictar se confunden con la O y con la L.
  const cifras = String(2000 + azar(8000)).replace(/[01]/g, () => String(2 + azar(8)));
  return `${a}-${b}-${cifras}`;
}

/* ══════════════════════════════════════════════════════════════════════════
   Cola de avisos + preferencias de canal (familia / dirección)
   ══════════════════════════════════════════════════════════════════════════ */

export type PreferenciaDeCanal = {
  tipo: import('@escuela/dominio').TipoNotificacion;
  canales: import('@escuela/dominio').CanalNotificacion[];
  origen: 'preferencia' | 'omision';
  bajaVoluntaria: boolean;
  permitidos: import('@escuela/dominio').CanalNotificacion[];
};

export type ResumenColaAvisos = {
  conteos: Array<{
    estado: string;
    canal: string;
    total: number;
  }>;
  ultimosProblemas: Array<{
    id: string;
    tipo: string;
    canal: string;
    estado: string;
    intentos: number;
    error: string | null;
    creadoEn: string;
  }>;
};

export const avisosEscolares = {
  preferencias: (tenantId: string, tutorId?: string | null) =>
    pedir<PreferenciaDeCanal[]>(conTutor(`/tenants/${tenantId}/avisos/preferencias`, tutorId)),

  guardarPreferencia: (
    tenantId: string,
    tipo: string,
    canales: string[],
    tutorId?: string | null,
  ) =>
    pedir<PreferenciaDeCanal>(
      conTutor(`/tenants/${tenantId}/avisos/preferencias/${encodeURIComponent(tipo)}`, tutorId),
      { method: 'PUT', body: JSON.stringify({ canales }) },
    ),

  restablecerPreferencia: (tenantId: string, tipo: string, tutorId?: string | null) =>
    pedir<PreferenciaDeCanal>(
      conTutor(`/tenants/${tenantId}/avisos/preferencias/${encodeURIComponent(tipo)}`, tutorId),
      { method: 'DELETE' },
    ),

  cola: (tenantId: string) => pedir<ResumenColaAvisos>(`/tenants/${tenantId}/avisos/cola`),

  despachar: (tenantId: string) =>
    pedir<{ procesados?: number }>(`/tenants/${tenantId}/avisos/cola/despachar`, {
      method: 'POST',
    }),

  reintentar: (tenantId: string, id: string) =>
    pedir<{ id: string; estado: string; intentos: number }>(
      `/tenants/${tenantId}/avisos/cola/${encodeURIComponent(id)}/reintentar`,
      { method: 'POST' },
    ),
};

/* ══════════════════════════════════════════════════════════════════════════
   Inasistencia — previsualizar / resumen / encolar
   ══════════════════════════════════════════════════════════════════════════ */

/* ── T1-DIRECCION: las tres rutas NO devuelven la misma forma ──────────────

   Aquí había un solo tipo para tres respuestas distintas y dos de las tres
   estaban mal declaradas. Comprobado contra `inasistencia.service.ts`, no
   deducido:

   · `GET /inasistencia/resumen` → lo agregado para dirección (`resumen()`,
     líneas 306-390). Es la única de las tres que tiene `ausencias`,
     `avisadas`, `noAvisadas`, `cola` y `detalle`.
   · `GET /inasistencia` → el informe CRUDO (`detectar()`, que devuelve
     `ResultadoInasistencia` del dominio): trae `ausentes`, `avisables` y
     `bloqueados` como arreglos de objetos, y **ninguno** de los campos de
     arriba. Estaba tipado como el resumen; nadie lo llama, y por eso no había
     saltado.
   · `POST /inasistencia/ejecutar` → ese mismo informe crudo más `encolados` y
     `duplicadosEvitados`. Estaba declarado como «resumen + dos números», así
     que el compilador dejaba leer `out.ausencias` de una respuesta que no la
     tiene.

   Lo único que las tres comparten es la cabecera del cálculo. */
export type CabeceraInasistencia = {
  fecha: string;
  zona: string;
  toleranciaMin: number;
};

/**
 * Una fila de la lista nominal: **un menor ausente, con su nombre**.
 *
 * El servidor la manda desde siempre (`inasistencia.service.ts`, comentada
 * como «lista corta para que dirección pueda llamar por teléfono») y este tipo
 * no la declaraba, así que la web la tiraba a la basura y dirección se quedaba
 * con un conteo. Es dato sensible: la ruta no admite TUTOR y a un DOCENTE el
 * servidor le recorta la lista a sus grupos vigentes.
 */
export type AusenteDelDia = {
  alumnoId: string;
  nombre: string;
  /** `NivelEscolar` del dominio del servidor; aquí llega como texto. */
  nivel: string;
  /** Nombre del grupo, o `null` si el alumno no está asignado a ninguno. */
  grupo: string | null;
  /** Hora local del plantel a la que se le dio por ausente, «HH:MM». */
  horaCorte: string;
  /**
   * **No significa «ya se le avisó»**: significa que esta ausencia pasa los
   * tres candados y entraría en la cola si alguien pulsa «Encolar avisos» (o
   * si el cron estuviera encendido, que por omisión no lo está). Lo que de
   * verdad salió es `cola`.
   */
  avisado: boolean;
  /**
   * Por qué se retuvo el aviso, cuando se retuvo. `MotivoNoAvisado` del
   * dominio: `PUERTAS_EN_RIESGO`, `CONCENTRACION_PLANTEL`,
   * `CONCENTRACION_GRUPO`, `YA_AVISADO` o `SIN_TUTOR`.
   *
   * `YA_AVISADO` es el caso que se lee al revés si uno se fía del nombre del
   * campo de arriba: `avisado: false` + `YA_AVISADO` quiere decir que el aviso
   * **ya existe** y no se manda dos veces.
   */
  motivoRetencion: string | null;
  /**
   * A2-EXPEDIENTE — a quién llamar y a qué número.
   *
   * Es el dato para el que existe esta lista («lista corta para que dirección
   * pueda llamar por teléfono», dicho en el servidor) y que durante meses no
   * viajaba. **Es dato personal de un adulto**, y llega con el mismo recorte
   * que el resto de la fila: `resumen()` resuelve los teléfonos DESPUÉS de
   * filtrar por `grupoIdsVigentes()`, así que un docente solo recibe los de
   * las familias de sus grupos —los mismos que su expediente ya le enseña—.
   *
   * Dos nulos distintos, y la pantalla los dice distinto:
   *  - `tutor: null` → el expediente del niño no tiene ningún adulto. Es el
   *    mismo caso que `motivoRetencion: 'SIN_TUTOR'`.
   *  - `tutor.telefono: null` → hay a quién llamar, pero nadie capturó el
   *    número.
   */
  tutor: { id: string; nombre: string; telefono: string | null } | null;
};

export type ResumenInasistencia = CabeceraInasistencia & {
  ausencias: number;
  avisadas: number;
  retenidas: number;
  noAvisadas: Array<{
    motivo: string;
    cuantos: number;
    detalle: string;
    /** Tope de 50 nombres. Para la lista completa, `detalle`. */
    alumnos: string[];
  }>;
  /**
   * La cola de avisos de ESE día, contada por estado.
   *
   * El cliente declaraba `colaDelDia?: Array<{estado, total}>` y el servidor
   * manda `cola: { total, porEstado }` —un `Object.fromEntries` de un
   * `groupBy`—. Ni el nombre ni la forma coincidían, así que el campo era
   * siempre `undefined` y no se pintaba nunca.
   */
  cola: {
    total: number;
    /** `EstadoAviso` → cuántos: PENDIENTE, ENVIADO, FALLIDO, DESCARTADO. */
    porEstado: Record<string, number>;
  };
  /** Por qué un alumno no llegó ni a contar como ausente (`MotivoNoAusente`). */
  descartes: Record<string, number>;
  /** La lista nominal. Ver `AusenteDelDia`. */
  detalle: AusenteDelDia[];
  alumnos: {
    evaluados: number;
    evaluables: number;
    conMarcaje: number;
  };
};

/**
 * `GET /inasistencia` — el informe crudo. Se declara solo lo que esta web
 * consume hoy (nada) más la cabecera, en vez de mentir con la forma del
 * resumen. Si algún día hace falta `ausentes`/`avisables`/`bloqueados`, se
 * copian de `apps/api/src/escuela/dominio/inasistencia.ts`.
 */
export type InformeInasistenciaCrudo = CabeceraInasistencia & {
  evaluados: number;
  evaluables: number;
  conEntrada: number;
};

export type ResultadoEjecucionInasistencia = CabeceraInasistencia & {
  encolados: number;
  duplicadosEvitados: number;
};

export type CandadosInasistencia = {
  puertasIgnoradas: string[];
};

export const inasistenciaEscolar = {
  resumen: (tenantId: string, fecha?: string, opciones: { mios?: boolean } = {}) => {
    const q = new URLSearchParams();
    if (fecha) q.set('fecha', fecha);
    // A-21: al docente, solo los alumnos de los grupos donde da clase hoy.
    if (opciones.mios) q.set('mios', 'true');
    const texto = q.toString();
    return pedir<ResumenInasistencia>(
      `/tenants/${tenantId}/inasistencia/resumen${texto ? `?${texto}` : ''}`,
    );
  },

  /** Previsualiza sin encolar. Devuelve el informe CRUDO, no el resumen. */
  detectar: (tenantId: string, fecha?: string) => {
    const q = fecha ? `?fecha=${encodeURIComponent(fecha)}` : '';
    return pedir<InformeInasistenciaCrudo>(`/tenants/${tenantId}/inasistencia${q}`);
  },

  ejecutar: (tenantId: string, body: { fecha?: string; puertasIgnoradas?: string[] } = {}) =>
    pedir<ResultadoEjecucionInasistencia>(`/tenants/${tenantId}/inasistencia/ejecutar`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  candados: (tenantId: string) =>
    pedir<CandadosInasistencia>(`/tenants/${tenantId}/inasistencia/candados`),

  guardarCandados: (tenantId: string, puertasIgnoradas: string[]) =>
    pedir<CandadosInasistencia>(`/tenants/${tenantId}/inasistencia/candados`, {
      method: 'PUT',
      body: JSON.stringify({ puertasIgnoradas }),
    }),
};

/* ══════════════════════════════════════════════════════════════════════════
   Justificantes — ausencias avisadas que apagan la cola de inasistencia
   GET/POST/DELETE /tenants/:id/justificantes → ADMIN, DIRECTOR, RECEPCION,
   TUTOR, SUPER_ADMIN. DOCENTE no lista (usa resumen de inasistencia).
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * Un justificante vale SOLO cuando prefectura o control escolar lo aprueba (Adam, 05-12-2026, e):
 * hasta entonces no justifica la falta ni apaga el aviso «no llegó».
 */
export type RevisionDeJustificante = 'PENDIENTE' | 'APROBADO' | 'RECHAZADO';

export type Justificante = {
  id: string;
  alumnoId: string;
  alumno: string | null;
  desde: string;
  hasta: string;
  dias: number;
  /**
   * La etiqueta de la categoría («Enfermedad»…). Dato de salud de un menor: la API solo la manda a prefectura,
   * control escolar, administración, la familia del alumno y el propio alumno; a los demás roles llega `null` y el
   * justificante trae solo fechas y estado (pedido de la coordinación, 05-12-2026). Nunca sale en avisos.
   */
  motivo: string | null;
  /** Categoría de lista cerrada del motivo (Adam, 05-12-2026, e). `null` para quien no puede leerla, igual que `motivo`. */
  categoria: 'ENFERMEDAD' | 'CITA_MEDICA' | 'OTRO' | null;
  /** Nota libre y reservada, con la misma regla de quién la recibe; nunca en avisos ni bitácora. */
  notaReservada: string | null;
  registradoPorId: string | null;
  tutorId: string | null;
  tutor: string | null;
  creadoEn: string;
  /** Pendiente hasta que prefectura o control escolar lo revisa. */
  estado: RevisionDeJustificante;
  revisadoEn: string | null;
  /** Quién lo aprobó o lo rechazó (nombre); `null` si sigue pendiente. */
  revisadoPor: string | null;
  /** Por qué se rechazó; `null` si no se rechazó. */
  motivoRechazo: string | null;
  /** Comprobante opcional (nota del médico…). Nunca viaja la llave del almacén. */
  comprobante: { nombre: string; tipo: string; bytes: number; version: string } | null;
};

export type RegistrarJustificanteBody = {
  alumnoId: string;
  desde: string;
  hasta: string;
  categoria: 'ENFERMEDAD' | 'CITA_MEDICA' | 'OTRO';
  /** Obligatoria con `OTRO`; opcional con las demás. */
  notaReservada?: string;
  tutorId?: string;
};

export type ListarJustificantesQuery = {
  alumnoId?: string;
  desde?: string;
  hasta?: string;
  vigentes?: boolean;
  /** Solo los que están en ese punto de la revisión. */
  estado?: RevisionDeJustificante;
};

export type QuitarJustificanteResult = { quitado: true } & Justificante;

export const justificantesEscolares = {
  listar: (tenantId: string, q: ListarJustificantesQuery = {}) => {
    const params = new URLSearchParams();
    if (q.alumnoId) params.set('alumnoId', q.alumnoId);
    if (q.desde) params.set('desde', q.desde);
    if (q.hasta) params.set('hasta', q.hasta);
    if (q.vigentes !== undefined) params.set('vigentes', String(q.vigentes));
    if (q.estado) params.set('estado', q.estado);
    const qs = params.toString();
    return pedir<Justificante[]>(`/tenants/${tenantId}/justificantes${qs ? `?${qs}` : ''}`);
  },

  /** POST …/:id/aprobar — solo prefectura y control escolar. Apaga los avisos «no llegó» que no salieron. */
  aprobar: (tenantId: string, id: string, j?: Pick<Justificante, 'comprobante'>) =>
    pedir<Justificante>(`/tenants/${tenantId}/justificantes/${id}/aprobar`, {
      method: 'POST',
      // Se aprueba el comprobante que se tuvo a la vista; si la familia lo cambió mientras tanto, 409.
      ...(j ? { body: JSON.stringify({ comprobanteVersion: j.comprobante?.version ?? null }) } : {}),
    }),

  /** POST …/:id/rechazar — el motivo es obligatorio: la familia lo lee. */
  rechazar: (tenantId: string, id: string, motivo: string) =>
    pedir<Justificante>(`/tenants/${tenantId}/justificantes/${id}/rechazar`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  /** POST …/:id/comprobante — multipart `archivo` (PDF o imagen). Solo mientras está pendiente. */
  subirComprobante: (tenantId: string, id: string, archivo: File) => {
    const fd = new FormData();
    fd.append('archivo', archivo, archivo.name);
    return pedirFormulario<Justificante>(`/tenants/${tenantId}/justificantes/${id}/comprobante`, fd);
  },

  /** Un `<a href>` no manda el token: el comprobante se baja como blob con su nombre. */
  descargarComprobante: async (tenantId: string, j: Pick<Justificante, 'id' | 'comprobante'>) => {
    const token = sesion.token();
    const res = await fetch(`${BASE}/tenants/${tenantId}/justificantes/${encodeURIComponent(j.id)}/comprobante`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store',
    });
    if (res.status === 401) {
      sesion.cerrar();
      throw new NoAutenticado();
    }
    if (!res.ok) {
      const c = await res.json().catch(() => ({}) as Record<string, unknown>);
      throw new ErrorApi(res.status, String((c as { message?: unknown }).message ?? `HTTP ${res.status}`), c);
    }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = j.comprobante?.nombre ?? 'comprobante';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },

  registrar: (tenantId: string, body: RegistrarJustificanteBody) =>
    pedir<Justificante>(`/tenants/${tenantId}/justificantes`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  quitar: (tenantId: string, id: string) =>
    pedir<QuitarJustificanteResult>(`/tenants/${tenantId}/justificantes/${id}`, {
      method: 'DELETE',
    }),

  /**
   * GET /tenants/:id/justificantes/alumnos?q= — ADMIN, DIRECTOR, RECEPCION.
   * Para quien registra justificantes sin ver el padrón: nombre, grupo y
   * tutores por nombre. Mínimo 2 letras, 15 resultados.
   */
  buscarAlumnos: (tenantId: string, q: string) =>
    pedir<
      Array<{
        id: string;
        activo: true;
        persona: { nombre: string } | null;
        grupo: { nombre: string } | null;
        tutores: Array<{ tutorId: string; parentesco: string; tutor: { id: string; nombre: string } }>;
      }>
    >(`/tenants/${tenantId}/justificantes/alumnos?q=${encodeURIComponent(q)}`),
};

/* ══════════════════════════════════════════════════════════════════════════
   T1-PUESTA-EN-MARCHA — el espinazo académico: materias, periodos y quién da
   cada curso

   Veinticinco endpoints construidos en S3-ACADEMICO que hasta hoy no llamaba
   nadie. No se inventa ninguno: cada función de aquí abajo apunta a una ruta
   que ya existe en `apps/api/src/escuela/{materias,periodos,docentes}.
   controller.ts`, con los mismos `@Roles` anotados al lado.

   ── Las cuatro cosas que hay que saber antes de tocar esto ──

   1. **`DocenteCurso` es lo que enciende el aula de un maestro.** `alcanceDe()`
      (`aula.controller.ts`) resuelve lo que ve un DOCENTE leyendo esa tabla, y
      NO hay respaldo al campo viejo `Curso.docenteUsuarioId`. Cero filas = cero
      grupos, cero alumnos, cero calificaciones que capturar. Por eso
      `asignacionDeDocentes` no es un CRUD más: es el interruptor.

   2. **El nombre del periodo es la clave con la que se captura.**
      `Calificacion.periodo` y `Boleta.periodo` guardan esa cadena tal cual, así
      que renombrar un periodo con calificaciones dentro devuelve 409. No es un
      capricho del servidor: es que las filas se quedarían huérfanas.

   3. **Los pesos que no suman 1 no se normalizan solos, y es a propósito.**
      El servidor avisa en cada lectura (`ponderacion` viaja en toda respuesta)
      y se niega a calcular la calificación final del ciclo, pero nunca reparte
      por su cuenta: «se me olvidó el tercer trimestre» no puede convertirse en
      silencio en «los dos que puse valen la mitad». Normalizar es una acción
      que alguien pulsa y que queda en bitácora.

   4. **Los tres migradores son reversibles por construcción**, y cada uno lo es
      porque NO toca el dato viejo: `materias/derivar` no toca `Curso.nombre`,
      `periodos/migrar` no toca `Boleta.periodo`, `docentes/migrar` no toca
      `Curso.docenteUsuarioId`. El testigo sigue ahí, así que deshacer devuelve
      el estado exacto. Los tres tienen `/vista-previa` que no escribe nada:
      **ninguna pantalla debe ofrecer «aplicar» sin haber podido enseñar antes
      lo que va a pasar.**

   ── El hueco que este turno NO tapó, dicho en voz alta ──

   No existe ningún endpoint que le dé a un DIRECTOR la lista de maestros del
   plantel: `GET /tenants/:id/usuarios` es `@Roles('ADMIN')` a secas
   (`usuarios.controller.ts:15`), y no hay ningún `GET /docentes` que liste
   personas. Así que para asignar un maestro a un curso hace falta o bien una
   cuenta de administración, o bien que el maestro ya figure en algún curso.
   `plantillaDeDocentes()` de abajo hace lo que se puede con lo que hay; lo que
   falta es un endpoint, y no se inventa aquí.
   ══════════════════════════════════════════════════════════════════════════ */

type NivelDeMateria = import('@escuela/dominio').NivelEscolar;
type PapelDeDocente = import('@escuela/dominio').PapelDocente;

/* ── Los cursos, vistos desde la puesta en marcha ────────────────────────── */

/**
 * Un curso con los dos campos que la puesta en marcha necesita y que
 * `CursoConTareas` no declara: `materiaId` —para saber cuáles están sin
 * enlazar— y `docenteUsuarioId` —el testigo de migración, que aquí se lee para
 * explicar de dónde saldría una asignación, y para nada más—.
 *
 * Es el MISMO endpoint que `aulaEscolar.cursos`; lo que cambia es la
 * proyección. El servidor devuelve la fila entera de `Curso` y el tipo del aula
 * solo declara la parte que el aula usa.
 *
 * El nombre lleva a quién sirve y no a lo que es, como el resto del archivo
 * (`CursoDelHijo`, `CursoDelPlantel`), porque `CursoDelPlantel` ya está tomado
 * unas tres mil líneas más arriba por el alias del panel y son proyecciones
 * distintas del mismo endpoint.
 */
export interface CursoDeLaPuestaEnMarcha {
  id: string;
  tenantId: string;
  grupoId: string;
  nombre: string;
  materiaId: string | null;
  docenteUsuarioId: string | null;
  grupo: { id: string; nombre: string; nivel: string } | null;
}

/** GET /tenants/:t/cursos — a un DOCENTE le llega recortado a los suyos. */
export const listarCursosDelPlantel = (tenantId: string) =>
  pedir<CursoDeLaPuestaEnMarcha[]>(`/tenants/${tenantId}/cursos`);

/* ── Materias ────────────────────────────────────────────────────────────── */

/** Un curso tal como lo cuelga el catálogo de su materia. */
export interface CursoDeLaMateria {
  id: string;
  nombre: string;
  grupo: { id: string; nombre: string; nivel: string } | null;
}

/** Una fila de `Materia` con lo que `materias.service.ts` le incluye. */
export interface MateriaDelCatalogo {
  id: string;
  tenantId: string;
  nombre: string;
  clave: string | null;
  nivel: NivelDeMateria | null;
  activa: boolean;
  _count?: { cursos: number };
  cursos?: CursoDeLaMateria[];
}

export interface CatalogoDeMaterias {
  materias: MateriaDelCatalogo[];
  /**
   * Cursos del plantel sin materia enlazada. **A un DOCENTE le llega recortado
   * a los suyos**, así que no lo pintes como cifra del colegio sin mirar el rol.
   */
  cursosSinMateria: number;
}

/** Una materia que saldría de los nombres de curso, antes de escribir nada. */
export interface MateriaPropuesta {
  nombre: string;
  clave: string;
  cursos: number;
  variantes: string[];
  yaExiste: boolean;
}

export interface VistaPreviaDeMaterias {
  cursosLeidos: number;
  cursosYaEnlazados: number;
  materiasQueSaldrian: number;
  materias: MateriaPropuesta[];
  cursosSinNombre: number;
  /** Parejas que probablemente son la misma materia escrita distinto. NO se fusionan solas. */
  sospechosas: unknown[];
  criterio: string;
}

export interface ResultadoDerivarMaterias {
  criterio: string;
  cursosLeidos: number;
  materiasCreadas: number;
  materiasReutilizadas: number;
  materiasEnCatalogo: number;
  cursosEnlazados: number;
  cursosSinMateria: number;
  cursosSinNombre: number;
  sospechosas: unknown[];
  reversible: string;
}

export interface PromedioDeMateria {
  materia: { id: string; nombre: string };
  periodo?: string | null;
  cursos: number;
  calificaciones: number;
  promedio: number | null;
  porGrupo: Array<{
    cursoId: string;
    cursoNombre: string;
    grupo: string | null;
    calificaciones: number;
    promedio: number | null;
  }>;
}

export const catalogoDeMaterias = {
  /** GET /tenants/:t/materias — ADMIN, DIRECTOR, DOCENTE, SUPER_ADMIN. */
  listar: (tenantId: string, soloActivas = false) =>
    pedir<CatalogoDeMaterias>(
      `/tenants/${tenantId}/materias${soloActivas ? '?soloActivas=true' : ''}`,
    ),

  /**
   * POST /tenants/:t/materias — ADMIN y DIRECTOR.
   *
   * Devuelve 409 cuando el nombre pliega igual que uno del catálogo:
   * «matematicas» y «Matemáticas» son la misma materia y el servidor lo dice
   * con el nombre de la que ya existe dentro del mensaje.
   */
  crear: (tenantId: string, datos: { nombre: string; clave?: string; nivel?: NivelDeMateria }) =>
    pedir<MateriaDelCatalogo>(`/tenants/${tenantId}/materias`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** PATCH /materias/:id — `activa: false` la da de baja sin borrarla ni soltar sus cursos. */
  actualizar: (
    tenantId: string,
    materiaId: string,
    cambios: { nombre?: string; clave?: string; nivel?: NivelDeMateria; activa?: boolean },
  ) =>
    pedir<MateriaDelCatalogo>(`/tenants/${tenantId}/materias/${materiaId}`, {
      method: 'PATCH',
      body: JSON.stringify(cambios),
    }),

  /** GET /materias/:id/promedio?periodo= — la pregunta que el texto libre no dejaba hacer. */
  promedio: (tenantId: string, materiaId: string, periodo?: string) =>
    pedir<PromedioDeMateria>(
      `/tenants/${tenantId}/materias/${materiaId}/promedio${
        periodo ? `?periodo=${encodeURIComponent(periodo)}` : ''
      }`,
    ),

  /** PATCH /cursos/:id/materia — `null` desenlaza. `Curso.nombre` no se toca nunca. */
  enlazarCurso: (tenantId: string, cursoId: string, materiaId: string | null) =>
    pedir<{ id: string; materiaId: string | null }>(
      `/tenants/${tenantId}/cursos/${cursoId}/materia`,
      { method: 'PATCH', body: JSON.stringify({ materiaId }) },
    ),

  /** GET .../derivar-de-cursos/vista-previa — no escribe nada; se puede pedir mil veces. */
  vistaPreviaDerivacion: (tenantId: string) =>
    pedir<VistaPreviaDeMaterias>(`/tenants/${tenantId}/materias/derivar-de-cursos/vista-previa`),

  /** POST .../derivar-de-cursos — crea el catálogo desde los nombres y enlaza los cursos. */
  derivar: (tenantId: string) =>
    pedir<ResultadoDerivarMaterias>(`/tenants/${tenantId}/materias/derivar-de-cursos`, {
      method: 'POST',
    }),

  /**
   * POST .../derivar-de-cursos/deshacer — desenlaza TODOS los cursos del plantel
   * y borra las materias que queden sin uso. Ojo: no distingue las que se
   * enlazaron a mano de las que salieron del migrador.
   */
  deshacerDerivacion: (tenantId: string) =>
    pedir<{ cursosDesenlazados: number; materiasBorradas: number }>(
      `/tenants/${tenantId}/materias/derivar-de-cursos/deshacer`,
      { method: 'POST' },
    ),
};

/* ── Periodos de evaluación ──────────────────────────────────────────────── */

/** El veredicto de ponderación que viaja en toda respuesta de periodos. */
export interface VeredictoDePesos {
  periodos: number;
  suma: number;
  cuadra: boolean;
  /** Lo que falta (positivo) o lo que sobra (negativo) para llegar a 1. */
  faltante: number;
  tolerancia: number;
  /** Pesos fuera de [0,1]. Eso nunca es redondeo: es un dato mal capturado. */
  invalidos: Array<{ id: string; nombre: string; peso: number }>;
}

export interface PeriodoDelCiclo {
  id: string;
  nombre: string;
  orden: number;
  inicia: string;
  termina: string;
  peso: number;
  /** Con fecha, la captura de calificaciones está cerrada. */
  cerradoEn: string | null;
  /** `2026-T1` y compañía. Falso no es un error: es un nombre libre. */
  claveCanonica: boolean;
  boletas: number;
}

export interface PeriodosDelCiclo {
  cicloId: string;
  periodos: PeriodoDelCiclo[];
  ponderacion: VeredictoDePesos;
}

export interface PeriodoGuardado {
  periodo: PeriodoDelCiclo;
  ponderacion: VeredictoDePesos;
  /** Ya redactado por el servidor cuando los pesos no cuadran. `null` si cuadran. */
  aviso: string | null;
}

export interface PeriodoCerrado {
  periodo: PeriodoDelCiclo;
  cerradoPor: { id: string; email: string; rol: string };
  motivo: string | null;
}

export interface PeriodoReabierto {
  periodo: PeriodoDelCiclo;
  cerradoAntesEn: string | null;
  reabiertoPor: { id: string; email: string; rol: string };
  motivo: string;
  /** Boletas ya publicadas de ese periodo: si se recapturan, hay que republicar. */
  boletasPublicadasAfectadas: number;
  aviso: string | null;
}

export interface PesosNormalizados {
  cicloId: string;
  antes: VeredictoDePesos;
  periodos: PeriodoDelCiclo[];
  ponderacion: VeredictoDePesos;
  normalizadoPor: { id: string; email: string; rol: string };
}

export interface VistaPreviaDePeriodos {
  cicloId: string;
  ciclo: { nombre: string; inicia: string; termina: string };
  criterio: string;
  periodos: Array<{
    nombre: string;
    orden: number;
    yaExiste: boolean;
    claveCanonica: boolean;
    inicia: string;
    termina: string;
    boletasQueEmpareja: number;
    calificacionesQueCubre: number;
  }>;
  boletasQueQuedaranSinPeriodo: number;
  supuestos: string[];
}

export interface ResultadoMigrarPeriodos {
  cicloId: string;
  criterio: string;
  periodosCreados: number;
  periodosTotales: number;
  boletasEnlazadas: number;
  boletasTotales: number;
  boletasSinPeriodo: number;
  ponderacion: VeredictoDePesos;
  periodos: PeriodoDelCiclo[];
  reversible: string;
}

/** Lo que exige `ReabrirPeriodoDto`: sin motivo la bitácora no sirve para auditar. */
export const MINIMO_MOTIVO_REABRIR = 10;

export const periodosDelCiclo = {
  /** GET /ciclos/:c/periodos — ADMIN, DIRECTOR, DOCENTE, SUPER_ADMIN. */
  listar: (tenantId: string, cicloId: string) =>
    pedir<PeriodosDelCiclo>(`/tenants/${tenantId}/ciclos/${cicloId}/periodos`),

  /**
   * POST /ciclos/:c/periodos — ADMIN y DIRECTOR.
   * `nombre` es la clave de captura y `orden` es único dentro del ciclo: los
   * dos devuelven 409 si chocan, con el nombre del que ya lo ocupa.
   */
  crear: (
    tenantId: string,
    cicloId: string,
    datos: { nombre: string; orden: number; inicia: string; termina: string; peso?: number },
  ) =>
    pedir<PeriodoGuardado & { ciclo: { id: string; nombre: string } }>(
      `/tenants/${tenantId}/ciclos/${cicloId}/periodos`,
      { method: 'POST', body: JSON.stringify(datos) },
    ),

  /** PATCH /periodos/:id — renombrar da 409 si ya hay calificaciones con esa clave. */
  actualizar: (
    tenantId: string,
    periodoId: string,
    cambios: { nombre?: string; orden?: number; inicia?: string; termina?: string; peso?: number },
  ) =>
    pedir<PeriodoGuardado>(`/tenants/${tenantId}/periodos/${periodoId}`, {
      method: 'PATCH',
      body: JSON.stringify(cambios),
    }),

  /** POST /periodos/:id/cerrar — deja de aceptar calificaciones. No publica boletas. */
  cerrar: (tenantId: string, periodoId: string, motivo?: string) =>
    pedir<PeriodoCerrado>(`/tenants/${tenantId}/periodos/${periodoId}/cerrar`, {
      method: 'POST',
      body: JSON.stringify(motivo ? { motivo } : {}),
    }),

  /** POST /periodos/:id/reabrir — **el motivo es obligatorio** y va a la bitácora. */
  reabrir: (tenantId: string, periodoId: string, motivo: string) =>
    pedir<PeriodoReabierto>(`/tenants/${tenantId}/periodos/${periodoId}/reabrir`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  /** POST /ciclos/:c/periodos/normalizar-pesos — reparto a partes iguales que suma 1 exacto. */
  normalizarPesos: (tenantId: string, cicloId: string) =>
    pedir<PesosNormalizados>(`/tenants/${tenantId}/ciclos/${cicloId}/periodos/normalizar-pesos`, {
      method: 'POST',
    }),

  /** GET /ciclos/:c/periodos/migrar/vista-previa — no escribe nada. */
  vistaPreviaMigracion: (tenantId: string, cicloId: string) =>
    pedir<VistaPreviaDePeriodos>(
      `/tenants/${tenantId}/ciclos/${cicloId}/periodos/migrar/vista-previa`,
    ),

  /** POST /ciclos/:c/periodos/migrar — `pesoEquitativo` reparte; por omisión quedan en 0. */
  migrar: (tenantId: string, cicloId: string, pesoEquitativo = false) =>
    pedir<ResultadoMigrarPeriodos>(`/tenants/${tenantId}/ciclos/${cicloId}/periodos/migrar`, {
      method: 'POST',
      body: JSON.stringify({ pesoEquitativo }),
    }),

  /**
   * POST /ciclos/:c/periodos/migrar/deshacer — desenlaza las boletas y borra los
   * periodos que queden vacíos. Los cerrados a mano se conservan: eso es
   * trabajo humano, no residuo del migrador.
   */
  deshacerMigracion: (tenantId: string, cicloId: string) =>
    pedir<{
      cicloId: string;
      boletasDesenlazadas: number;
      periodosBorrados: number;
      periodosConservados: number;
    }>(`/tenants/${tenantId}/ciclos/${cicloId}/periodos/migrar/deshacer`, { method: 'POST' }),
};

/* ── Quién da cada curso ─────────────────────────────────────────────────── */

/** Una fila de `DocenteCurso` con el usuario resuelto y el veredicto de vigencia. */
export interface AsignacionDeCurso {
  id: string;
  usuario: { id: string; nombre: string | null; email: string; rol?: Rol } | null;
  papel: PapelDeDocente;
  desde: string;
  /** `null` = sigue dándolo. Con fecha, ese día deja de ver el curso. */
  hasta: string | null;
  vigente: boolean;
}

export interface DocentesDelCurso {
  cursoId: string;
  vigenteAl: string;
  docentes: AsignacionDeCurso[];
}

export interface VistaPreviaDeDocentes {
  cursosTotales: number;
  cursosConDocente: number;
  cursosSinDocente: number;
  yaMigrados: number;
  /** Cursos con maestro anotado en el campo viejo que hoy NO pueden entrar al aula. */
  seCrearian: number;
  docenteInexistente: Array<{ cursoId: string; nombre: string; docenteUsuarioId: string | null }>;
  criterio: string;
}

export interface ResultadoMigrarDocentes {
  cursosConDocente: number;
  asignacionesCreadas: number;
  yaExistian: number;
  omitidos: Array<{ cursoId: string; motivo: string }>;
  asignacionesTotales: number;
  reversible: string;
}

export const asignacionDeDocentes = {
  /** GET /cursos/:id/docentes — ADMIN, DIRECTOR, DOCENTE (solo en los suyos). */
  deCurso: (tenantId: string, cursoId: string) =>
    pedir<DocentesDelCurso>(`/tenants/${tenantId}/cursos/${cursoId}/docentes`),

  /**
   * POST /cursos/:id/docentes — ADMIN y DIRECTOR.
   *
   * Esta es la llamada que enciende el aula de un maestro. Sin una fila aquí,
   * `alcanceDe()` le devuelve `{grupoIds: [], cursoIds: []}` y no ve nada.
   *
   * 409 si ya tiene ese MISMO papel en ese curso (`@@unique(cursoId, usuarioId,
   * papel)`): la respuesta dice desde cuándo, para poder editar en vez de
   * duplicar. Y trae `aviso` cuando la persona no tiene rol DOCENTE.
   */
  asignar: (
    tenantId: string,
    cursoId: string,
    datos: { usuarioId: string; papel?: PapelDeDocente; desde?: string; hasta?: string | null },
  ) =>
    pedir<AsignacionDeCurso & { aviso: string | null }>(
      `/tenants/${tenantId}/cursos/${cursoId}/docentes`,
      { method: 'POST', body: JSON.stringify(datos) },
    ),

  /** PATCH /docentes/asignaciones/:id — papel o vigencia. `hasta: null` la revive. */
  actualizar: (
    tenantId: string,
    asignacionId: string,
    cambios: { papel?: PapelDeDocente; desde?: string; hasta?: string | null },
  ) =>
    pedir<AsignacionDeCurso>(`/tenants/${tenantId}/docentes/asignaciones/${asignacionId}`, {
      method: 'PATCH',
      body: JSON.stringify(cambios),
    }),

  /**
   * POST /docentes/asignaciones/:id/terminar — le pone `hasta`. **La fila NO se
   * borra**: el curso tiene que poder recordar quién lo daba en marzo cuando
   * alguien pregunte quién capturó una calificación.
   */
  terminar: (tenantId: string, asignacionId: string, hasta?: string) =>
    pedir<AsignacionDeCurso & { nota: string }>(
      `/tenants/${tenantId}/docentes/asignaciones/${asignacionId}/terminar`,
      { method: 'POST', body: JSON.stringify(hasta ? { hasta } : {}) },
    ),

  /** GET /docentes/migrar/vista-previa — no escribe nada. */
  vistaPreviaMigracion: (tenantId: string) =>
    pedir<VistaPreviaDeDocentes>(`/tenants/${tenantId}/docentes/migrar/vista-previa`),

  /** POST /docentes/migrar — pasa `Curso.docenteUsuarioId` a `DocenteCurso` como TITULAR. */
  migrar: (tenantId: string) =>
    pedir<ResultadoMigrarDocentes>(`/tenants/${tenantId}/docentes/migrar`, { method: 'POST' }),

  /** POST /docentes/migrar/deshacer — borra solo las TITULAR que salieron de ahí. */
  deshacerMigracion: (tenantId: string) =>
    pedir<{ asignacionesBorradas: number; asignacionesQueQuedan: number; nota: string }>(
      `/tenants/${tenantId}/docentes/migrar/deshacer`,
      { method: 'POST' },
    ),
};

/** Lo que se sabe de un curso después de preguntar quién lo da. */
export interface CursoConSusDocentes {
  cursoId: string;
  docentes: AsignacionDeCurso[];
  /** El curso no se pudo consultar. **No es lo mismo que «no tiene maestro».** */
  error?: string;
}

/**
 * Quién da cada curso, curso por curso.
 *
 * No hay endpoint que conteste esto de una vez: `GET /cursos` no incluye
 * `docentes` y `GET /cursos/:id/docentes` es de uno en uno. Así que se
 * pregunta en tandas de seis, igual que `guardarCalificaciones` y por el mismo
 * motivo: el techo es de 120 peticiones por minuto y por IP, y la caseta
 * comparte IP con dirección.
 *
 * Nunca lanza. Un curso que falla vuelve con `error` puesto, porque «no se
 * pudo preguntar» y «no tiene maestro» son cosas distintas, y una pantalla que
 * las confunda le va a decir a un director que su colegio está roto cuando lo
 * que se cayó fue la red.
 */
export async function censoDeAsignaciones(
  tenantId: string,
  cursoIds: readonly string[],
  alAvanzar?: (hechos: number, total: number) => void,
): Promise<CursoConSusDocentes[]> {
  const TANDA = 6;
  const censo: CursoConSusDocentes[] = [];

  for (let i = 0; i < cursoIds.length; i += TANDA) {
    const tanda = cursoIds.slice(i, i + TANDA);
    const hechos = await Promise.all(
      tanda.map(async (cursoId): Promise<CursoConSusDocentes> => {
        try {
          const r = await asignacionDeDocentes.deCurso(tenantId, cursoId);
          return { cursoId, docentes: r.docentes };
        } catch (e) {
          return { cursoId, docentes: [], error: normalizarError(e).mensaje };
        }
      }),
    );
    censo.push(...hechos);
    alAvanzar?.(censo.length, cursoIds.length);
  }

  return censo;
}

/** Una persona a la que se le puede dar un curso. */
export interface PersonaAsignable {
  id: string;
  nombre: string;
  email: string;
  /** Si no tiene rol DOCENTE, la asignación se guarda pero el aula filtra por rol. */
  esDocente: boolean;
}

/**
 * La lista de personas a las que se puede asignar un curso.
 *
 * `GET /tenants/:id/usuarios` es `@Roles('ADMIN')`, así que un DIRECTOR —que sí
 * puede asignar— no puede leerla. En ese caso se arma con quien ya figura en
 * algún curso del censo, que es lo único que el servidor le deja ver.
 *
 * Devuelve también `completa`, y no es un detalle: con `completa: false` la
 * pantalla tiene que decir en voz alta que la lista puede estar corta, en vez
 * de dejar creer que el maestro que falta no existe.
 */
export function plantillaDeDocentes(
  usuarios: readonly UsuarioDelPanel[] | null,
  censo: readonly CursoConSusDocentes[],
): { personas: PersonaAsignable[]; completa: boolean } {
  const por = new Map<string, PersonaAsignable>();

  for (const c of censo) {
    for (const d of c.docentes) {
      if (!d.usuario) continue;
      por.set(d.usuario.id, {
        id: d.usuario.id,
        nombre: d.usuario.nombre?.trim() || d.usuario.email,
        email: d.usuario.email,
        esDocente: d.usuario.rol === 'DOCENTE',
      });
    }
  }

  if (usuarios) {
    for (const u of usuarios) {
      // Las cuentas apagadas no se ofrecen: asignarle un curso a quien no puede
      // entrar deja el curso igual de huérfano, pero con una fila que dice que no.
      if (!u.activo) continue;
      por.set(u.id, {
        id: u.id,
        nombre: u.nombre?.trim() || u.email,
        email: u.email,
        esDocente: u.rol === 'DOCENTE',
      });
    }
  }

  return {
    personas: [...por.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    completa: usuarios !== null,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   T1-DIRECCION — el dinero del panel, en pesos y sin reimplementarlo
   Solo se AÑADE al final: ni una línea de arriba cambia.

   ── El problema ──

   El panel enseñaba «Cargos pendientes: 77 · sobre 202 alumnos». Setenta y
   siete es un CONTEO DE FILAS: un director no sabe si son veintitrés mil pesos
   o setecientos setenta mil, y esa es justo la pregunta que abre el panel para
   contestar. `GET /tenants/:id/resumen` (`ResumenTenant`) son cuatro enteros y
   `cargosPendientes` es un `count()`; no hay ni un centavo en esa respuesta.

   ── Por qué el importe se pide aquí y no se añade a `/resumen` ──

   El importe ya está calculado, y bien, en `GET /cobranza/cargos` cuando se le
   pide paginación: el sobre trae `totales`, que el servidor agrega sobre el
   alcance COMPLETO de quien pregunta (`totalesDeCargos` en `pagos.service.ts`)
   e ignora a propósito los filtros de la tabla. Y trae la distinción que hace
   falta para no mentir: `simuladoCentavos`, lo que figura pagado sin que
   entrara un peso.

   Esa cifra se decide con un `OR` —`pagoSimulado` o un intento DEMO pagado—
   que tiene que coincidir EXACTAMENTE con `esSimulado()` fila a fila, o la
   tabla de cobranza y el panel se contradicen. Sumar centavos otra vez en
   `ResumenService` sería una segunda opinión sobre el mismo hecho, y el día que
   una de las dos mitades se quedara atrás el descuadre solo se notaría contando
   a mano. Así que el panel pregunta por la MISMA puerta que `/cobranza`, y las
   dos pantallas no pueden discrepar por construcción.

   ── El truco de `porPagina: 1` ──

   `totales` no depende de la página: se calcula sobre el alcance entero. Pedir
   una sola fila trae los agregados del plantel con una fila de lastre en vez de
   con quinientas, que es lo que pide `/cobranza` porque allí SÍ necesita la
   colección para buscar por nombre. El panel no busca nada.

   ── Roles ──

   `GET /cobranza/cargos` es ADMIN, DIRECTOR, SUPER_ADMIN, OPERADOR y TUTOR
   (`PagosController`), o sea `permisos.puedeVerCargos`. Al TUTOR el servidor le
   recorta a sus hijos, así que el mismo indicador le contesta «cuánto debo yo».
   DOCENTE y RECEPCION reciben 403: el panel no lo pide y lo dice.
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * Los agregados de cobranza del alcance de quien pregunta, sin traerse la
 * colección. Devuelve el mismo `TotalesDeCobranza` que consume
 * `app/cobranza/_piezas/dinero.ts` con `desdeSobre()`.
 */
export const panelDinero = {
  totales: (tenantId: string) =>
    cobranzaPaginada.cargos(tenantId, { pagina: 1, porPagina: 1 }).then((sobre) => sobre.totales),
};

/* ══════════════════════════════════════════════════════════════════════════
   T1-PORTAL — lo que el padre ya pagó y no ve
   Solo se AÑADE: nada de lo de arriba cambia.

   Todo lo que hay aquí abajo llama a rutas que YA EXISTEN y que YA admiten al
   TUTOR. No se inventó un endpoint. Lo que faltaba era el cable.

   ── Las cuatro cosas que hay que saber antes de tocar este bloque ──

   1. **El TUTOR no puede pedir `GET /ciclos`** (`calificaciones.controller.ts`
      declara ADMIN/DIRECTOR/SUPER_ADMIN y nada más), pero `GET /ciclos/:c/
      alumnos/:a/promedios` sí lo admite. O sea: el padre puede pedir el
      promedio ponderado de un ciclo **pero no puede preguntar qué ciclos hay**.
      El `cicloId` sale de un dato que ya vino por otra puerta: la boleta
      (`boleta.cicloId`) o el cargo (`cargo.cicloId`). Si no hay ni boleta ni
      cargo, no hay promedio ponderado y la pantalla lo dice en vez de fingir.

   2. **`Notificacion.alumnoId` existe en la base y el tipo del dominio lo
      omite.** `notificaciones.service.ts → listarDeTutor` devuelve la fila
      entera de Prisma, así que el campo VIAJA; simplemente nadie lo declaró.
      `packages/dominio` no es de este agente, así que se declara aquí. Sin él
      una familia de tres hijos recibe una bandeja donde no se sabe de quién es
      cada aviso.

   3. **Si el hijo entregó una tarea solo se sabe abriendo su curso.** No hay
      ruta que devuelva las entregas de un alumno: `GET /cursos` trae
      `_count.entregas`, que es del GRUPO —publicarlo como del alumno le diría
      a una madre que su hijo entregó cuando entregaron sus compañeros—, y
      `GET /cursos/:id` trae `entregas` de verdad, con `alumnoId`, pero de
      **un** curso. Con tres hijos de secundaria eso son muchas peticiones, y
      por eso están las tandas y el tope de abajo. El servidor ya sabe cruzarlo
      —`digest-semanal.service.ts` lo hace para el correo semanal— y el día que
      exponga esa cuenta por alumno, esto se borra y se llama a esa ruta.

   4. **El techo sigue siendo 120 peticiones por minuto y por IP.** La portada
      del portal cuesta ONCE peticiones fijas —no una más por hijo, que era el
      defecto— más como mucho `MAX_CURSOS_ENTREGAS` para saber quién entregó.
      La pantalla de un hijo cuesta lo suyo y solo cuando se abre. Nada de esto
      sondea: todo se pide una vez al entrar.

   Los tipos se importan en línea, como hicieron P5, P2 y P3, para no tocar la
   cabecera del archivo, que es de todos.
   ══════════════════════════════════════════════════════════════════════════ */

type AvisoDelTutor = import('@escuela/dominio').Notificacion;
type BoletaConCiclo = import('@escuela/dominio').BoletaConSnapshot;
type CursoDelHijoDetalle = import('@escuela/dominio').CursoDetalle;
type TipoDeDiaSinClases = import('@escuela/dominio').TipoDiaNoLaborable;
// `NivelDelPlantel` ya lo declaró el bloque de gobierno más arriba; este es el
// mío, con otro nombre, para no chocar en un archivo que es de varias manos.
type NivelDelHijo = import('@escuela/dominio').NivelEscolar;
type PapelEnElCurso = import('@escuela/dominio').PapelDocente;

/**
 * Un aviso del portal con el hijo al que se refiere.
 *
 * `alumnoId` es `null` en los avisos que son de la familia entera —un cobro
 * del ciclo, un comunicado— y eso no es un fallo: hay avisos que no son de
 * ningún hijo en concreto. La bandeja los agrupa aparte, no los reparte.
 */
export interface AvisoDelPortal extends AvisoDelTutor {
  alumnoId: string | null;
}

/**
 * Una boleta publicada, con lo que el servidor deriva al leerla.
 *
 * `promedio` NO está guardado en ninguna columna: `calificaciones.service.ts →
 * conPromedio` lo calcula del `snapshot` en cada lectura, para que no pueda
 * quedarse viejo. `null` = la boleta se publicó sin ninguna materia dentro.
 *
 * Y `periodo` es la cadena del tramo: el promedio de esta boleta es el de ESE
 * periodo, no el de la vida escolar. Enseñarlo sin decir de qué periodo es, es
 * el error que ya se corrigió una vez en el digest semanal.
 */
export interface BoletaDelPortal extends BoletaConCiclo {
  promedio: number | null;
  materias: number;
  aprobado: boolean | null;
  periodoEval: { id: string; nombre: string; orden: number } | null;
}

/** Un maestro del curso, tal como lo manda `lms.service.ts → curso()`. */
export interface MaestroDelCurso {
  id: string;
  usuarioId: string;
  papel: PapelEnElCurso;
  desde: string;
  /** Con fecha pasada ya no lo da. El servidor manda la fila entera. */
  hasta: string | null;
  usuario: { id: string; nombre: string | null; email: string } | null;
}

/**
 * `GET /cursos/:id` visto desde el portal.
 *
 * El tipo del dominio (`CursoDetalle`) no declara `docentes` ni `materia`, y el
 * servidor los incluye desde S3-ACADEMICO. Aquí se declaran porque son
 * exactamente las dos cosas que el padre no podía ver: cómo se llama la materia
 * y quién se la da.
 *
 * **Ojo con `tareas[].entregas`**: viene con las entregas de TODO el grupo, con
 * el `alumnoId` de cada compañero. El portal filtra por el hijo y no enseña ni
 * cuenta las de los demás.
 */
export interface CursoDelPortal extends CursoDelHijoDetalle {
  materia: { id: string; nombre: string } | null;
  docentes: MaestroDelCurso[];
}

/** Un día en que el plantel no abre. `nivel` a `null` = todo el colegio. */
export interface DiaSinClases {
  id: string;
  /** «YYYY-MM-DD», día de calendario del colegio. */
  fecha: string;
  tipo: TipoDeDiaSinClases;
  motivo: string;
  nivel: NivelDelHijo | null;
}

/** Un periodo del ciclo con lo que el alumno lleva en él. */
export interface PromedioDePeriodo {
  periodoId: string;
  nombre: string;
  orden: number;
  peso: number;
  cerrado: boolean;
  materias: number;
  /** `null` = todavía no le han capturado ninguna calificación en ese tramo. */
  promedio: number | null;
}

/**
 * `GET /ciclos/:c/alumnos/:a/promedios` — el promedio del ciclo, ponderado.
 *
 * El campo que importa y que nadie enseñaba es `final.valor`: no es la media de
 * los promedios, es la media **pesada** por el peso de cada periodo. Y cuando
 * los pesos del plantel no suman 1, el servidor se niega a calcularlo y dice
 * por qué en `final.motivo` en vez de inventar un número.
 */
export interface PromediosDelCiclo {
  alumnoId: string;
  cicloId: string;
  periodos: PromedioDePeriodo[];
  ponderacion: { cuadra: boolean; suma: number };
  final: { valor: number | null; motivo?: string | null };
  parcial: { valor: number | null };
}

/**
 * Cuántos cursos como mucho se abren para saber si el hijo entregó.
 *
 * Seis, y no «los que hagan falta». Con tres hijos de secundaria y la ventana
 * de tres semanas, «los que hagan falta» pasan de veinte, y el portal se
 * autolimitaría igual que se autolimitaba la pantalla de enrolamiento cuando
 * pedía el veredicto de los 202 alumnos: la API corta en la 120 y el resto
 * aparece como si nada, que es peor que no enseñarlo.
 *
 * Lo que queda fuera del tope NO se pinta como «no entregada»: se queda sin
 * decir. Un `false` inventado aquí es una madre regañando a un niño que sí
 * entregó.
 */
export const MAX_CURSOS_ENTREGAS = 6;

/** De cuántos en cuántos se piden. Mismo criterio que `guardarCalificaciones`. */
const TANDA_PORTAL = 3;

/** Lo que se sabe de las entregas tras consultar unos cuantos cursos. */
export interface EntregasConsultadas {
  /** Cursos que sí se abrieron. Fuera de aquí no se afirma nada. */
  cursosConsultados: ReadonlySet<string>;
  /** Claves «alumnoId:tareaId» con `Entrega`. Igual que el digest semanal. */
  entregadas: ReadonlySet<string>;
}

export const portalDelHijo = {
  /**
   * GET /familia/notificaciones — igual que `portalFamilia.avisos`, con el
   * `alumnoId` declarado. Ver la nota 2 de la cabecera.
   */
  avisos: (tenantId: string) =>
    pedir<AvisoDelPortal[]>(`/tenants/${tenantId}/familia/notificaciones`),

  /** GET /boletas — al TUTOR solo las publicadas, de todos sus hijos de una vez. */
  boletas: (tenantId: string, alumnoId?: string) =>
    pedir<BoletaDelPortal[]>(
      `/tenants/${tenantId}/boletas${alumnoId ? `?alumnoId=${encodeURIComponent(alumnoId)}` : ''}`,
    ),

  /** GET /cursos/:id — con la materia, los maestros y las entregas del grupo. */
  curso: (tenantId: string, cursoId: string) =>
    pedir<CursoDelPortal>(`/tenants/${tenantId}/cursos/${cursoId}`),

  /**
   * GET /inasistencia/calendario — los días que el plantel no abre.
   * ADMIN, DIRECTOR, DOCENTE, RECEPCION, **TUTOR** y SUPER_ADMIN.
   */
  diasSinClases: (tenantId: string, desde?: string, hasta?: string) => {
    const q = new URLSearchParams();
    if (desde) q.set('desde', desde);
    if (hasta) q.set('hasta', hasta);
    const qs = q.toString();
    return pedir<DiaSinClases[]>(
      `/tenants/${tenantId}/inasistencia/calendario${qs ? `?${qs}` : ''}`,
    );
  },

  /** GET /ciclos/:c/alumnos/:a/promedios — ver la nota 1 de la cabecera. */
  promedios: (tenantId: string, cicloId: string, alumnoId: string) =>
    pedir<PromediosDelCiclo>(
      `/tenants/${tenantId}/ciclos/${cicloId}/alumnos/${alumnoId}/promedios`,
    ),
};

/**
 * Abre unos cuantos cursos para saber qué entregó cada hijo.
 *
 * Nunca lanza y nunca miente: un curso que falla se queda fuera de
 * `cursosConsultados`, así que la pantalla no afirma nada sobre sus tareas. Es
 * la diferencia entre «no lo sé» y «no la entregó», y con una tarea de por
 * medio esa diferencia es una discusión en casa.
 *
 * `cursoIds` viene ya ordenado por urgencia desde la pantalla; aquí solo se
 * corta por el tope y se pide en tandas.
 */
export async function consultarEntregas(
  tenantId: string,
  cursoIds: readonly string[],
  alumnoIds: readonly string[],
  tope = MAX_CURSOS_ENTREGAS,
): Promise<EntregasConsultadas> {
  const consultados = new Set<string>();
  const entregadas = new Set<string>();
  const deInteres = new Set(alumnoIds);
  const objetivo = [...new Set(cursoIds)].slice(0, tope);

  for (let i = 0; i < objetivo.length; i += TANDA_PORTAL) {
    const tanda = objetivo.slice(i, i + TANDA_PORTAL);
    const respuestas = await Promise.allSettled(
      tanda.map((id) => portalDelHijo.curso(tenantId, id)),
    );
    respuestas.forEach((r, j) => {
      if (r.status !== 'fulfilled') return;
      consultados.add(tanda[j]!);
      for (const tarea of r.value.tareas ?? []) {
        for (const e of tarea.entregas ?? []) {
          // Las entregas de los compañeros llegan en la misma respuesta y aquí
          // se tiran: el portal no cuenta ni enseña lo de otros niños.
          if (deInteres.has(e.alumnoId)) entregadas.add(`${e.alumnoId}:${tarea.id}`);
        }
      }
    });
  }

  return { cursosConsultados: consultados, entregadas };
}

/** Cómo fue el «marcar todos como leídos». */
export interface ResultadoLoteAvisos {
  leidos: number;
  fallidos: number;
}

/**
 * Marca varios avisos como leídos.
 *
 * **No hay ruta de lote** —`PATCH /familia/notificaciones/:id/leer` es de uno
 * en uno— y la respuesta trae hasta 100 avisos, así que un `Promise.all` sobre
 * la bandeja entera son 100 peticiones simultáneas contra un techo de 120 por
 * minuto: la propia pantalla se gana el 429 y el papá ve la mitad marcados sin
 * saber cuáles. Va en tandas y cuenta los que fallaron en vez de tirarlo todo:
 * marcar 97 de 100 es mejor resultado que un error rojo.
 */
export async function marcarAvisosLeidos(
  tenantId: string,
  ids: readonly string[],
  alAvanzar?: (hechos: number, total: number) => void,
): Promise<ResultadoLoteAvisos> {
  let leidos = 0;
  let fallidos = 0;

  for (let i = 0; i < ids.length; i += TANDA_PORTAL) {
    const tanda = ids.slice(i, i + TANDA_PORTAL);
    const r = await Promise.allSettled(
      tanda.map((id) => portalFamilia.marcarAvisoLeido(tenantId, id)),
    );
    for (const uno of r) {
      if (uno.status === 'fulfilled') leidos += 1;
      else fallidos += 1;
    }
    alAvanzar?.(leidos + fallidos, ids.length);
  }

  return { leidos, fallidos };
}

/* ══════════════════════════════════════════════════════════════════════════
   T1-EXPEDIENTE — el expediente del alumno, tipado
   Solo se AÑADE al final: nada de lo de arriba cambia.

   Un endpoint, no ocho. Antes había que llamar a `/alumnos/:id/calificaciones`,
   `/boletas`, `/consentimiento-facial` y `/ciclos/:c/alumnos/:a/promedios`, y
   ninguno contestaba «¿debe dinero?» ni «¿entregó la tarea?».

   Tres cosas que hay que saber para tocar esto:

   1. **Las fechas llegan como cadena ISO.** No hay un solo `Date` en la
      respuesta; convertir es trabajo de la pantalla.
   2. **Apartados que pueden venir `null`.** `dinero` y `privacidad` no los ve
      un DOCENTE, y no es un fallo de carga: el porqué viaja escrito en
      `quienPregunta.omitido`, listo para pintar.
   3. **Aquí no hay biométricos ni CURP** (ADR-0005). El servidor no los manda.
      Si algún día aparecen en esta respuesta, es un defecto.
   ══════════════════════════════════════════════════════════════════════════ */

/** Hasta dónde llega quien abre el expediente. Lo decide el servidor. */
export type AlcanceDelExpediente = 'PLANTEL' | 'MIS_GRUPOS' | 'MIS_HIJOS';

export interface TutorDelExpediente {
  id: string;
  nombre: string;
  /** `null` para quien no ve el correo de los tutores (prefectura; Adam, 05-12-2026, b). */
  email: string | null;
  telefono: string | null;
  parentesco: string;
  /** Solo quien tiene facultad para firmar por el menor. */
  puedeConsentir: boolean;
}

export interface MateriaDelExpediente {
  cursoId: string;
  curso: string;
  /** Del catálogo del plantel. `null` = el curso no está enlazado a ninguna. */
  materia: string | null;
  valor: number;
  aprobatoria: boolean;
  comentario: string;
}

export interface TareaDelExpediente {
  id: string;
  titulo: string;
  curso: string;
  materia: string | null;
  venceEn: string | null;
  entregada: boolean;
  enviadaEn: string | null;
  /** `null` con `entregada: true` = entregada y todavía sin revisar. */
  calificacion: number | null;
  observacion: string | null;
  calificadaEn: string | null;
  vencidaSinEntregar: boolean;
}

export interface CargoColegiaturaDelExpediente {
  id: string;
  descripcion: string;
  periodo: string;
  venceEn: string;
  estado: 'PENDIENTE' | 'VENCIDO' | 'PAGADO' | 'CONDONADO';
  montoCentavos: number;
  pagadoEn: string | null;
}

export interface CargoDelExpediente {
  id: string;
  ciclo: string;
  estado: 'PENDIENTE' | 'PAGADO' | 'CONDONADO' | 'VENCIDO';
  quienPaga: 'ESCUELA' | 'FAMILIA';
  montoCentavos: number;
  moneda: string;
  pagadoEn: string | null;
  condonadoEn: string | null;
  motivoCondonacion: string | null;
  /** Se dio por pagado sin que entrara dinero. */
  pagoSimulado: boolean;
}

export interface ConsentimientoDelExpediente {
  id: string;
  proposito: import('@escuela/dominio').PropositoConsentimiento;
  estado: 'OTORGADO' | 'REVOCADO';
  medio: MedioDelConsentimiento;
  otorgadoEn: string;
  revocadoEn: string | null;
  tutor: { id: string; nombre: string };
  avisoVersion: string;
}

export interface ExpedienteDelAlumno {
  alumno: {
    id: string;
    nombre: string;
    nivel: import('@escuela/dominio').NivelEscolar;
    activo: boolean;
    credencialAlterna: boolean;
    grupo: { id: string; nombre: string } | null;
    ciclo: { id: string; nombre: string } | null;
    inscritoEn: string;
  };
  quienPregunta: {
    rol: Rol;
    alcance: AlcanceDelExpediente;
    /** Por qué falta un apartado, en una frase que se puede pintar tal cual. */
    omitido: { dinero: string | null; privacidad: string | null };
  };
  /** El tramo al que se refieren las faltas Y el promedio. Es el mismo. */
  periodo: { nombre: string; clave: string | null; desde: string; hasta: string };
  asistencia: {
    diasHabiles: number;
    presentes: number;
    faltas: number;
    faltasJustificadas: number;
    /** Un retardo NO es una falta. Nunca los sumes. */
    retardos: number;
    /** `null` = no se compara (salón de menos de cinco, o sin grupo). Jamás cero. */
    faltasTipicasDelGrupo: number | null;
    /** Días presentes que solo constan por una captura a mano. */
    diasSoloConMarcajeManual: number;
    /** `motivo` solo llega a quien puede leer la categoría del justificante; para los demás es `null`. */
    justificantes: Array<{ id: string; desde: string; hasta: string; motivo: string | null }>;
  };
  academico: {
    promedioDelPeriodo: number | null;
    materias: MateriaDelExpediente[];
    porPeriodo: Array<{ periodo: string; materias: number; promedio: number | null }>;
    boletas: Array<{
      id: string;
      periodo: string;
      publicada: boolean;
      publicadaEn: string | null;
      promedio: number | null;
      materias: number;
    }>;
  };
  tareas: {
    total: number;
    entregadas: number;
    sinEntregar: number;
    vencidasSinEntregar: number;
    sinCalificar: number;
    /** Cuántas de las `total` viajan en `lista`. */
    listadas: number;
    lista: TareaDelExpediente[];
  };
  dinero: {
    /** Las colegiaturas (lo que cobra el colegio). Neto de beca, sin recargos. */
    colegiaturas: {
      vencidoCentavos: number;
      porVencerCentavos: number;
      vencidos: number;
      cargos: CargoColegiaturaDelExpediente[];
    };
    /** La cuota anual de la plataforma, aparte. */
    saldoPendienteCentavos: number;
    moneda: string;
    pendientes: number;
    pagados: number;
    cargos: CargoDelExpediente[];
  } | null;
  familia: {
    id: string;
    nombre: string;
    tutores: TutorDelExpediente[];
    sinTutor: boolean;
    sinQuienAutorice: boolean;
  };
  privacidad: {
    autorizacionRegistrada: boolean;
    veredictoFacial: VeredictoFacial;
    consentimientos: ConsentimientoDelExpediente[];
    /** `true` para un TUTOR: solo constan sus firmas, no las del otro adulto. */
    soloLosTuyos: boolean;
  } | null;
}

export const expedienteDelAlumno = {
  /**
   * GET /tenants/:t/alumnos/:a/expediente
   *
   * ADMIN, DIRECTOR, DOCENTE (sus grupos vigentes), TUTOR (sus hijos) y
   * SUPER_ADMIN. OPERADOR y RECEPCION reciben 403 del guard.
   */
  leer: (tenantId: string, alumnoId: string) =>
    pedir<ExpedienteDelAlumno>(
      `/tenants/${tenantId}/alumnos/${encodeURIComponent(alumnoId)}/expediente`,
    ),
};

/* ── Reglas de la tarea y notas en borrador (entregas.controller.ts) ───── */

export interface ReglasDeTarea {
  abreEn?: string | null;
  venceEn?: string | null;
  cierraEn?: string | null;
  intentosMax?: number | null;
  aceptaTarde?: boolean;
  cuentaIntento?: string;
  tipoEntrega?: string;
  puntos?: number | null;
  notasEnBorrador?: boolean;
}

export const reglasDeTarea = {
  /** 400 con la regla que no cuadra; 409 si se quita el borrador con notas sin publicar. */
  fijar: (tenantId: string, tareaId: string, r: ReglasDeTarea) =>
    pedir<unknown>(`/tenants/${tenantId}/tareas/${encodeURIComponent(tareaId)}/reglas`, {
      method: 'PATCH',
      body: JSON.stringify(r),
    }),
  publicarNotas: (tenantId: string, tareaId: string) =>
    pedir<{ publicadas: number }>(`/tenants/${tenantId}/tareas/${encodeURIComponent(tareaId)}/notas/publicar`, {
      method: 'POST',
    }),
};

/* ── Material con archivo y comentarios privados (aula.controller.ts) ── */

export interface MensajePrivado {
  id: string;
  cuerpo: string;
  creadoEn: string;
  autor: { id: string; nombre: string; rol: string } | null;
}

export const clase = {
  /** Material con archivo: 25 MB, tipo real y antivirus como las entregas. */
  subirMaterial: (tenantId: string, cursoId: string, datos: { titulo: string; tareaId?: string; archivo: File }) => {
    const fd = new FormData();
    fd.append('titulo', datos.titulo);
    if (datos.tareaId) fd.append('tareaId', datos.tareaId);
    fd.append('archivo', datos.archivo, datos.archivo.name);
    return pedirFormulario<MaterialDelCurso>(`/tenants/${tenantId}/cursos/${encodeURIComponent(cursoId)}/materiales/archivo`, fd);
  },
  /** Un `<a href>` no manda el token: se baja como blob con su nombre. */
  descargarMaterial: async (tenantId: string, material: { id: string; nombreArchivo?: string | null; titulo: string }) => {
    const token = sesion.token();
    const res = await fetch(`${BASE}/tenants/${tenantId}/materiales/${encodeURIComponent(material.id)}/archivo`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store',
    });
    if (res.status === 401) {
      sesion.cerrar();
      throw new NoAutenticado();
    }
    if (!res.ok) {
      const c = await res.json().catch(() => ({}) as Record<string, unknown>);
      throw new ErrorApi(res.status, String((c as { message?: unknown }).message ?? `HTTP ${res.status}`), c);
    }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = material.nombreArchivo ?? material.titulo;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
  privados: (tenantId: string, tareaId: string, alumnoId?: string) =>
    pedir<MensajePrivado[]>(
      `/tenants/${tenantId}/tareas/${encodeURIComponent(tareaId)}/privados${alumnoId ? `?alumnoId=${encodeURIComponent(alumnoId)}` : ''}`,
    ),
  escribirPrivado: (tenantId: string, tareaId: string, cuerpo: string, alumnoId?: string) =>
    pedir<MensajePrivado[]>(`/tenants/${tenantId}/tareas/${encodeURIComponent(tareaId)}/privados`, {
      method: 'POST',
      body: JSON.stringify({ cuerpo, alumnoId }),
    }),
};

/* ── Horario y pase por clase (horario.controller.ts) ─────────────────── */

export type EstadoClase = 'PRESENTE' | 'RETARDO' | 'FALTA' | 'JUSTIFICADA';

export interface BloqueDelHorario {
  id: string;
  /** 1 = lunes … 7 = domingo. */
  dia: number;
  inicio: string;
  fin: string;
  aula: string;
  curso: { id: string; nombre: string };
  grupo: { id: string; nombre: string };
  docentes: string[];
}

export interface PaseDeClase {
  curso: { id: string; nombre: string };
  fecha: string;
  enHorario: boolean;
  tomado: boolean;
  /** Tanda 1: solo hoy y si alguien del grupo pasó el torniquete. Sin puerta, la pantalla se ve como antes. */
  conPuerta?: boolean;
  alumnos: Array<{
    id: string;
    nombre: string;
    estado: EstadoClase | null;
    puerta?: EstadoEnPuerta | null;
    horaEntrada?: string | null;
    horaSalida?: string | null;
    /** Lo que propone la puerta; nunca se guarda solo. */
    sugerido?: 'PRESENTE' | 'FALTA' | null;
  }>;
}

/** Lo que dijo el torniquete de un alumno hoy (`dominio/puerta-y-clase.ts` de la API). */
export type EstadoEnPuerta = 'DENTRO' | 'SALIO' | 'SIN_ENTRADA' | 'INCIERTO';

export interface FaltasDeMateria {
  cursoId: string;
  materia: string;
  clases: number;
  faltas: number;
  retardos: number;
  justificadas: number;
}

export const horario = {
  listar: (tenantId: string, f: { grupoId?: string; mio?: boolean } = {}) => {
    const q = new URLSearchParams();
    if (f.grupoId) q.set('grupoId', f.grupoId);
    if (f.mio) q.set('mio', '1');
    const qs = q.toString();
    return pedir<BloqueDelHorario[]>(`/tenants/${tenantId}/horario${qs ? `?${qs}` : ''}`);
  },
  /** 409 con `errores` (los choques de grupo o de maestro). */
  crear: (tenantId: string, b: { cursoId: string; dia: number; inicio: string; fin: string; aula: string }) =>
    pedir<BloqueDelHorario>(`/tenants/${tenantId}/horario`, { method: 'POST', body: JSON.stringify(b) }),
  borrar: (tenantId: string, id: string) =>
    pedir<{ borrado: true }>(`/tenants/${tenantId}/horario/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  /** Grupos y materias que puede ver quien pregunta (recortados por la API). */
  grupos: (tenantId: string) => pedir<Array<{ id: string; nombre: string }>>(`/tenants/${tenantId}/grupos`),
  cursos: (tenantId: string) =>
    pedir<Array<{ id: string; nombre: string; grupoId: string; grupo?: { nombre: string } }>>(`/tenants/${tenantId}/cursos`),
  pase: (tenantId: string, cursoId: string, fecha: string) =>
    pedir<PaseDeClase>(`/tenants/${tenantId}/cursos/${encodeURIComponent(cursoId)}/pase/${fecha}`),
  guardarPase: (tenantId: string, cursoId: string, fecha: string, marcas: Array<{ alumnoId: string; estado: EstadoClase }>) =>
    pedir<PaseDeClase>(`/tenants/${tenantId}/cursos/${encodeURIComponent(cursoId)}/pase/${fecha}`, {
      method: 'PUT',
      body: JSON.stringify({ marcas }),
    }),
  porMateria: (tenantId: string, alumnoId: string) =>
    pedir<FaltasDeMateria[]>(`/tenants/${tenantId}/alumnos/${encodeURIComponent(alumnoId)}/asistencia-por-materia`),
};

/* ── Conducta e incidencias (incidencias.controller.ts) ───────────────── */

export type TipoIncidencia = 'CONDUCTA' | 'ACOSO' | 'DANO_MATERIAL' | 'ACADEMICA' | 'SALUD' | 'OTRA';
export type GravedadIncidencia = 'LEVE' | 'MODERADA' | 'GRAVE';
export type EstadoIncidencia = 'ABIERTA' | 'EN_SEGUIMIENTO' | 'CERRADA';

export interface Incidencia {
  id: string;
  alumno: { id: string; nombre: string; grupo: string | null };
  tipo: TipoIncidencia;
  gravedad: GravedadIncidencia;
  ocurrioEn: string;
  lugar: string;
  descripcion: string;
  medidas: string;
  estado: EstadoIncidencia;
  reportadaPor: string | null;
  creadaEn: string;
  avisadaEn: string | null;
  enteradoEn: string | null;
  cerradaEn: string | null;
  cierre: string;
  /** Vacío para la familia: el seguimiento es trabajo interno de la escuela. */
  seguimientos: Array<{ id: string; texto: string; autor: string | null; creadoEn: string }>;
  puede: { seguimiento: boolean; cerrar: boolean; avisar: boolean; enterado: boolean };
}

export interface NuevaIncidencia {
  alumnoId: string;
  tipo: TipoIncidencia;
  gravedad: GravedadIncidencia;
  ocurrioEn: string;
  lugar: string;
  descripcion: string;
  medidas: string;
}

export const incidencias = {
  /** Maestro: las suyas. Tutor: las avisadas de sus hijos. 403 a recepción, operación y caja. */
  listar: (tenantId: string, f: { estado?: EstadoIncidencia; alumnoId?: string } = {}) => {
    const q = new URLSearchParams();
    if (f.estado) q.set('estado', f.estado);
    if (f.alumnoId) q.set('alumnoId', f.alumnoId);
    const qs = q.toString();
    return pedir<Incidencia[]>(`/tenants/${tenantId}/incidencias${qs ? `?${qs}` : ''}`);
  },
  detalle: (tenantId: string, id: string) =>
    pedir<Incidencia>(`/tenants/${tenantId}/incidencias/${encodeURIComponent(id)}`),
  crear: (tenantId: string, datos: NuevaIncidencia) =>
    pedir<Incidencia>(`/tenants/${tenantId}/incidencias`, { method: 'POST', body: JSON.stringify(datos) }),
  seguimiento: (tenantId: string, id: string, texto: string) =>
    pedir<Incidencia>(`/tenants/${tenantId}/incidencias/${encodeURIComponent(id)}/seguimiento`, {
      method: 'POST',
      body: JSON.stringify({ texto }),
    }),
  cerrar: (tenantId: string, id: string, cierre: string) =>
    pedir<Incidencia>(`/tenants/${tenantId}/incidencias/${encodeURIComponent(id)}/cerrar`, {
      method: 'POST',
      body: JSON.stringify({ cierre }),
    }),
  /** Una sola vez (409 si ya se avisó). El aviso no lleva la descripción. */
  avisar: (tenantId: string, id: string) =>
    pedir<Incidencia & { tutoresAvisados: number }>(`/tenants/${tenantId}/incidencias/${encodeURIComponent(id)}/avisar`, {
      method: 'POST',
    }),
  enterado: (tenantId: string, id: string) =>
    pedir<Incidencia>(`/tenants/${tenantId}/incidencias/${encodeURIComponent(id)}/enterado`, { method: 'POST' }),
};

/* ── Ficha médica y de emergencia (ficha-medica.controller.ts) ─────────── */

export type GravedadAlergia = 'LEVE' | 'MODERADA' | 'GRAVE';

export interface FichaMedica {
  alumnoId: string;
  tipoSangre: string | null;
  alergias: Array<{ sustancia: string; reaccion: string; gravedad: GravedadAlergia }>;
  padecimientos: string;
  medicamentos: Array<{ nombre: string; dosis: string; horario: string }>;
  indicaciones: string;
  contactos: Array<{ nombre: string; parentesco: string; telefono: string; puedeRecoger: boolean }>;
  /** `null` para el maestro: no lo necesita en el salón. */
  seguroAseguradora: string | null;
  seguroPoliza: string | null;
  medicoNombre: string | null;
  medicoTelefono: string | null;
  /** `null` si nunca se ha llenado. Se manda de vuelta al guardar (409 si otro guardó). */
  version: string | null;
  actualizadaEn: string | null;
  actualizadaPor: string | null;
  alerta: boolean;
  puedeEditar: boolean;
  motivoNoEdita: 'ES_DOCENTE' | 'SIN_CONSENTIMIENTO_SALUD' | null;
}

export type FichaMedicaEntrada = Omit<
  FichaMedica,
  'alumnoId' | 'actualizadaEn' | 'actualizadaPor' | 'alerta' | 'puedeEditar' | 'motivoNoEdita'
>;

export const fichaMedica = {
  /** ADMIN, DIRECTOR, DOCENTE (recortada, sus grupos), TUTOR (sus hijos). Cada lectura queda en la bitácora. */
  leer: (tenantId: string, alumnoId: string) =>
    pedir<FichaMedica>(`/tenants/${tenantId}/alumnos/${encodeURIComponent(alumnoId)}/ficha-medica`),
  /** 400 con `errores` (todos juntos), 403 sin permiso o sin DATOS_SALUD, 409 si alguien guardó antes. */
  guardar: (tenantId: string, alumnoId: string, ficha: FichaMedicaEntrada) =>
    pedir<FichaMedica>(`/tenants/${tenantId}/alumnos/${encodeURIComponent(alumnoId)}/ficha-medica`, {
      method: 'PUT',
      body: JSON.stringify(ficha),
    }),
};

/* ══════════════════════════════════════════════════════════════════════════
   T1-CALIFICAR — calificar una entrega, y las rúbricas que llevaban meses
   construidas y sin puerta

   Lo que había: `Entrega.calificacion` en el modelo, 1 316 de 1 640 entregas
   con nota puesta por el sembrado, y **ni un solo endpoint que la escribiera**.
   El aula enseñaba dos contadores —«N entregas», «N con calificación»— y un
   aviso que le confesaba al maestro que desde ahí no se podía hacer nada.

   Cuatro cosas que hay que saber antes de tocar este bloque:

   1. **La lista es la matrícula, no las entregas.** `GET /tareas/:id/entregas`
      devuelve una fila por alumno del grupo, entregara o no. La pregunta del
      maestro es «¿quién NO me entregó?», y un contador no la contesta. Trae
      también a quien entregó y ya no está en el grupo, marcado con
      `enElGrupo: false`: un alumno que cambió de grupo en marzo dejó su
      entrega de febrero y su nota sigue siendo suya.

   2. **La retroalimentación NO es el comentario de la tarea.** Son dos campos
      distintos en dos tablas distintas, a propósito:

      | | quién lo lee | dónde vive |
      |---|---|---|
      | Comentario de tarea | el docente y **todas** las familias del grupo | `ComentarioTarea` |
      | Retroalimentación | ese alumno y su familia | `Entrega.observacion` |

      Confundirlos es publicarle a treinta familias lo que se le dijo a un
      niño. La pantalla los enseña separados y lo dice en los dos sitios.

   3. **El fallo normal es parcial.** Treinta alumnos son treinta peticiones:
      el API guarda una entrega por llamada. `guardarEntregas` las manda en
      tandas de seis —el mismo techo de 120 peticiones/minuto por IP que
      obligó a `guardarCalificaciones` a hacerlo— y **nunca lanza**: devuelve
      una fila por alumno con lo que pasó. Un `throw` con veintiocho guardadas
      y dos rechazadas haría perder el saldo de las veintiocho, y el maestro
      no sabría cuáles repetir.

   4. **A quien no entregó hay que registrarle la entrega antes.** No es un
      apaño: es lo que pasa de verdad cuando el trabajo se entrega en mano y
      el maestro lo califica sobre el papel. `guardarEntregas` hace el
      `POST /tareas/:id/entregas` y luego el `PATCH`, y el servidor anota en
      `registradaPorId` que fue el maestro quien lo registró, no la familia.

   Permisos, que aquí no son los del resto del aula: **el TUTOR recibe 403** en
   todo este bloque. La lista nominal de un grupo con sus notas es el
   expediente de treinta menores. Un docente solo entra en los cursos que da
   HOY (`puedeConCurso()`, que resuelve la vigencia); dirección, en todos.
   ══════════════════════════════════════════════════════════════════════════ */

/** Quién puso la nota. Sin esto una calificación no se puede defender ante un padre. */
export interface AutorDeLaNota {
  id: string;
  nombre: string | null;
  email: string;
}

/** Una fila de `GET /tareas/:tareaId/entregas`: un alumno del grupo. */
export interface FilaDeEntrega {
  alumnoId: string;
  nombre: string;
  /** Falso = entregó y ya no está en el grupo (cambio de grupo o baja). */
  enElGrupo: boolean;
  /** `null` = no ha entregado. Sin esto no hay nada que calificar todavía. */
  entregaId: string | null;
  entrego: boolean;
  enviadaEn: string | null;
  /** `null` = la tarea no vence, así que nadie puede llegar tarde. */
  fueraDePlazo: boolean | null;
  calificacion: number | null;
  /** Nota sin publicar (tarea con notas en borrador): solo la ve quien califica. */
  calificacionBorrador?: number | null;
  /** Privada del alumno. No es el comentario del hilo. */
  observacion: string | null;
  calificadaEn: string | null;
  calificadaPor: AutorDeLaNota | null;
  registradaPor: (AutorDeLaNota & { rol: string }) | null;
  /** Entregó por la plataforma: se califica abriendo la entrega, no aquí. */
  conIntentos?: boolean;
  /** Su último intento está devuelto: espera la corrección del alumno. */
  devuelta?: boolean;
}

export interface ResumenDeEntregas {
  /** Los que están HOY en el grupo. Los de fuera se listan pero no se cuentan. */
  matriculados: number;
  entregadas: number;
  sinEntregar: number;
  calificadas: number;
  /** Entregó y sigue sin nota: la cola de trabajo del maestro. */
  porCalificar: number;
  fueraDePlazo: number;
  promedio: number | null;
}

export interface EntregasDeTarea {
  tareaId: string;
  titulo: string;
  venceEn: string | null;
  curso: {
    id: string;
    nombre: string;
    grupoId: string;
    grupo: { id: string; nombre: string } | null;
  };
  rubrica: RubricaDelCurso | null;
  resumen: ResumenDeEntregas;
  filas: FilaDeEntrega[];
}

/** Lo que hay que escribir en una entrega. Ausente = no lo toques; `null` = bórralo. */
export interface CalificacionDeEntrega {
  calificacion?: number | null;
  observacion?: string | null;
}

export const calificarEntregas = {
  /**
   * GET /tenants/:t/tareas/:tareaId/entregas — ADMIN, DIRECTOR, DOCENTE.
   * El TUTOR recibe 403: no lo llames desde una pantalla que abren los padres.
   */
  lista: (tenantId: string, tareaId: string) =>
    pedir<EntregasDeTarea>(`/tenants/${tenantId}/tareas/${tareaId}/entregas`),

  /**
   * PATCH /tenants/:t/tareas/:tareaId/entregas/:entregaId.
   *
   * Manda solo lo que cambia: un campo ausente se conserva y un `null`
   * explícito lo borra. Si al final no queda ni nota ni texto, el servidor
   * devuelve la entrega a «sin revisar» y borra la autoría con ella.
   */
  calificar: (tenantId: string, tareaId: string, entregaId: string, datos: CalificacionDeEntrega) =>
    pedir<FilaDeEntrega & { id: string }>(
      `/tenants/${tenantId}/tareas/${tareaId}/entregas/${entregaId}`,
      { method: 'PATCH', body: JSON.stringify(datos) },
    ),

  /** POST /tenants/:t/rubricas — `cursoId` la ata a la materia; sin él es plantilla del plantel. */
  crearRubrica: (tenantId: string, nombre: string, cursoId?: string) =>
    pedir<RubricaDelCurso>(`/tenants/${tenantId}/rubricas`, {
      method: 'POST',
      body: JSON.stringify({ nombre, cursoId }),
    }),

  /** POST /tenants/:t/rubricas/:id/criterios — devuelve el criterio y el total de puntos. */
  agregarCriterio: (tenantId: string, rubricaId: string, nombre: string, maxPuntos: number) =>
    pedir<{
      criterio: { id: string; rubricaId: string; nombre: string; maxPuntos: number };
      puntosMaximos: number;
    }>(`/tenants/${tenantId}/rubricas/${rubricaId}/criterios`, {
      method: 'POST',
      body: JSON.stringify({ nombre, maxPuntos }),
    }),

  /**
   * PATCH /tenants/:t/tareas/:tareaId/rubrica — cuelga la rúbrica de una tarea
   * que ya existe, o se la quita con `null`.
   *
   * `POST /cursos/:id/tareas` acepta `rubricaId` desde siempre, pero la
   * rúbrica casi nunca está escrita cuando se publica la tarea: se escribe
   * después, mirando los trabajos.
   */
  fijarRubrica: (tenantId: string, tareaId: string, rubricaId: string | null) =>
    pedir<{ id: string; rubricaId: string | null; rubrica: RubricaDelCurso | null }>(
      `/tenants/${tenantId}/tareas/${tareaId}/rubrica`,
      { method: 'PATCH', body: JSON.stringify({ rubricaId }) },
    ),
};

/** Cómo le fue a una fila de la captura por grupo. */
export interface ResultadoEntrega {
  alumnoId: string;
  ok: boolean;
  /** Solo si `ok` es falso. Ya normalizado: se puede enseñar tal cual. */
  error?: string;
  /** El id que se acaba de crear, cuando la fila no tenía entrega. */
  entregaId?: string;
}

/**
 * Calificar un grupo entero contra un API que solo sabe de una entrega.
 *
 * Tandas de seis, igual que `guardarCalificaciones` y por lo mismo: el techo
 * es de 120 peticiones por minuto y por IP, y la caseta comparte IP con
 * dirección. Un grupo de treinta lanzado en paralelo se come una cuarta parte
 * del presupuesto de quien está abriendo la puerta.
 *
 * **Nunca lanza.** Devuelve una fila por alumno, porque el fallo normal aquí
 * es parcial y el maestro tiene que saber cuáles se guardaron y cuáles no.
 *
 * A quien no había entregado se le registra la entrega primero: es lo que pasa
 * cuando el trabajo se entrega en mano. Si ese primer paso falla, la fila se
 * devuelve fallada y no se intenta el segundo.
 */
export async function guardarEntregas(
  tenantId: string,
  tareaId: string,
  filas: ReadonlyArray<{ alumnoId: string; entregaId: string | null } & CalificacionDeEntrega>,
  alAvanzar?: (hechas: number, total: number) => void,
): Promise<ResultadoEntrega[]> {
  const TANDA = 6;
  const resultados: ResultadoEntrega[] = [];

  for (let i = 0; i < filas.length; i += TANDA) {
    const tanda = filas.slice(i, i + TANDA);
    const hechas = await Promise.all(
      tanda.map(async (f): Promise<ResultadoEntrega> => {
        try {
          let entregaId = f.entregaId;
          if (!entregaId) {
            const creada = await aulaEscolar.entregar(tenantId, tareaId, f.alumnoId);
            entregaId = creada.id;
          }
          await calificarEntregas.calificar(tenantId, tareaId, entregaId, {
            ...('calificacion' in f ? { calificacion: f.calificacion } : {}),
            ...('observacion' in f ? { observacion: f.observacion } : {}),
          });
          return { alumnoId: f.alumnoId, ok: true, entregaId };
        } catch (e) {
          return { alumnoId: f.alumnoId, ok: false, error: normalizarError(e).mensaje };
        }
      }),
    );
    resultados.push(...hechas);
    alAvanzar?.(resultados.length, filas.length);
  }

  return resultados;
}

/**
 * ¿Este curso lo da alguien HOY?
 *
 * Un curso sin fila vigente en `DocenteCurso` no aparece en el aula de ningún
 * maestro: `alcanceDe()` recorta por esa tabla y no hay respaldo al campo
 * viejo. Es el agujero que deja el alta de curso cuando quien la hace no da
 * clase, y hasta ahora nadie lo decía en pantalla.
 *
 * Se pregunta con las asignaciones que ya vienen en el detalle del curso, no
 * con `docenteUsuarioId`: ese campo guarda un titular congelado que puede
 * llevar dos años sin dar la materia.
 */
export function cursoSinDocenteVigente(
  curso: { id: string; docentes?: readonly AsignacionDocente[] } | null | undefined,
  ahora: Date = new Date(),
): boolean {
  // Sin la lista no se afirma la falta: «no sé» no es «no tiene». Es la misma
  // regla que `elAlcanceDecide` en el aula, y por el mismo motivo.
  if (!curso?.docentes) return false;
  return !curso.docentes.some((d) => asignacionVigente(d, ahora));
}

/**
 * Quiénes dan el curso HOY, para poder decir su nombre en pantalla.
 *
 * `GET /cursos/:id` manda `docentes` con su `usuario` resuelto, pero
 * `CursoDetalle` de `@escuela/dominio` no lo declara —el tipo compartido se
 * quedó corto y no es de este turno arreglarlo—, así que la forma se acepta
 * como opcional en vez de mentir con un `as`.
 */
export function docentesVigentesDelCurso(
  curso: { id: string; docentes?: readonly AsignacionDocente[] } | null | undefined,
  ahora: Date = new Date(),
): AsignacionDocente[] {
  return (curso?.docentes ?? []).filter((d) => asignacionVigente(d, ahora));
}

/* ══════════════════════════════════════════════════════════════════════════
   T1-DOCENTE — la jornada del maestro, y el pase de lista a mano

   Tres cosas que no estaban y que la portada del docente necesita. Ninguna
   inventa un endpoint: las dos primeras apuntan a rutas que ya existían y no
   llamaba nadie, y la tercera es la única que nace en este turno.

   ── 1. `GET /inasistencia/calendario` no tenía cliente ──

   La ruta admite DOCENTE y TUTOR (`inasistencia.controller.ts`) y en la base
   sembrada tiene 40 días cargados. Nadie la llamaba, así que un maestro abría
   el panel un día de consejo técnico y veía «cero pasos» sin saber que el
   colegio no había abierto.

   ── 2. El marcaje viaja con `origen` y el tipo del cliente no lo declaraba ──

   `AsistenciaMarcaje` de `@escuela/dominio` (`entidades.ts`) se quedó en la
   forma anterior a la migración `20260907120000`: no tiene `origen`,
   `registradoPorId` ni `motivo`, aunque el servidor los manda en cada fila —
   `asistencia.service.ts` devuelve la fila entera, sin `select`—. Aquí se
   ensancha el tipo en lugar de tocar el paquete compartido; lo que falta es
   que esos tres campos suban a `entidades.ts`, y eso lo hará quien sea dueño
   de ese archivo.

   **Por qué importa leer el origen en el navegador:** porque `clasificacion`
   es `null` tanto en un paso que el motor no ha juzgado como en un marcaje
   manual, y no son lo mismo. Sin `origen`, la pantalla no puede distinguir
   «nadie ha mirado este paso» de «el maestro escribió que sí vino», y acabaría
   contando lo segundo como puntualidad desconocida en vez de como lo que es.

   ── 3. `POST /asistencia/manual` ──

   Es el segundo —y único otro— escritor de `AsistenciaMarcaje`. La regla que
   lo gobierna está escrita en el esquema, en el «No tocar» del RELEVO y en
   `asistencia-manual.service.ts`, y se repite aquí porque quien llame a esto
   desde una pantalla nueva tiene que leerla:

   > Un marcaje MANUAL **no** cuenta como puntualidad de torniquete. La
   > asistencia (¿vino?) se cuenta con todos los orígenes; la puntualidad (¿a
   > qué hora?) solo con TORNIQUETE, y el informe dice cuántos dejó fuera.
   ══════════════════════════════════════════════════════════════════════════ */

type OrigenDelMarcaje = import('@escuela/dominio').OrigenMarcaje;
// `MarcajeDelDia` ya está declarado arriba, en el bloque del portal de familia:
// es el mismo alias a `MarcajeAsistencia` y este archivo tiene un solo ámbito.

/**
 * El marcaje tal como lo manda hoy el servidor, con las tres columnas que la
 * migración `20260907120000` añadió y `@escuela/dominio` todavía no declara.
 *
 * Opcionales a propósito: una respuesta de un servidor anterior a la migración
 * no las trae, y `origen` ausente hay que leerlo como TORNIQUETE —que es el
 * valor por omisión de la columna y lo que son las 22 802 filas sembradas—.
 * Para eso está `origenDelMarcaje()`: no repartas ese `?? 'TORNIQUETE'` por
 * las pantallas.
 */
export type MarcajeConOrigen = MarcajeDelDia & {
  origen?: OrigenDelMarcaje;
  registradoPorId?: string | null;
  motivo?: string | null;
};

/** El origen de un marcaje, con el valor por omisión de la columna resuelto. */
export function origenDelMarcaje(m: { origen?: OrigenDelMarcaje | null }): OrigenDelMarcaje {
  return m.origen ?? 'TORNIQUETE';
}

/**
 * ¿Este paso sirve para medir puntualidad?
 *
 * La única función del cliente que debe contestar esa pregunta. Se escribe una
 * vez aquí para que ninguna pantalla vuelva a decidirlo por su cuenta — que es
 * exactamente cómo el retardo acabó calculándose en el navegador la vez
 * anterior.
 */
export function midePuntualidad(m: { origen?: OrigenDelMarcaje | null }): boolean {
  return origenDelMarcaje(m) === 'TORNIQUETE';
}

/* ── El calendario de días no laborables ─────────────────────────────────── */

export type TipoDiaNoLaborable =
  'FESTIVO_OFICIAL' | 'VACACIONES' | 'CONSEJO_TECNICO' | 'SUSPENSION' | 'ASUETO_DEL_PLANTEL';

export interface DiaNoLaborable {
  id: string;
  /** «YYYY-MM-DD». */
  fecha: string;
  tipo: TipoDiaNoLaborable;
  motivo: string | null;
  /** `null` = el plantel no abre para nadie. Con nivel, solo cierra ese. */
  nivel: import('@escuela/dominio').NivelEscolar | null;
}

/**
 * Los días que el colegio NO abre.
 *
 * No se llama `calendarioEscolar` —que ya existe más arriba— porque no son lo
 * mismo y confundirlos sale caro: aquel sirve `/calendario`, que son los
 * eventos que alguien programó (juntas, exámenes, ceremonias); esto sirve
 * `/inasistencia/calendario`, que es `DiaNoLaborable`, **la tabla que decide
 * qué día cuenta como falta**. Un evento de más es un renglón de más en la
 * rejilla; un día no laborable de menos son doscientos avisos de «su hijo no
 * llegó» un día de consejo técnico.
 */
export const diasNoLaborablesEscolares = {
  /**
   * GET /tenants/:t/inasistencia/calendario — ADMIN, DIRECTOR, DOCENTE,
   * RECEPCION, TUTOR, SUPER_ADMIN. No lleva nombres de alumnos, de ahí que la
   * pueda ver hasta un padre.
   */
  dias: (tenantId: string, rango: { desde?: string; hasta?: string } = {}) => {
    const q = new URLSearchParams();
    if (rango.desde) q.set('desde', rango.desde);
    if (rango.hasta) q.set('hasta', rango.hasta);
    const qs = q.toString();
    return pedir<DiaNoLaborable[]>(
      `/tenants/${tenantId}/inasistencia/calendario${qs ? `?${qs}` : ''}`,
    );
  },
};

/* ── El pase de lista a mano ─────────────────────────────────────────────── */

export interface PaseDeListaManual {
  alumnoIds: string[];
  /** «YYYY-MM-DD». Por omisión hoy; ni futuro ni más de 30 días atrás. */
  fecha?: string;
  sentido?: 'ENTRADA' | 'SALIDA';
  /** Obligatorio y con al menos 3 caracteres. El servidor lo exige. */
  motivo: string;
}

export interface ResultadoPaseManual {
  fecha: string;
  zona: string;
  sentido: 'ENTRADA' | 'SALIDA';
  origen: 'MANUAL';
  motivo: string;
  registradoPor: { id: string; email: string };
  /** La hora que se guardó. **Es una convención**, no una observación. */
  ocurrioEn: string;
  horaEsConvencion: true;
  creados: number;
  marcajes: Array<{ id: string; alumnoId: string; alumno: string }>;
  /** Idempotencia: quién ya tenía un paso ese día, y de qué origen era. */
  yaTenianPaso: Array<{
    alumnoId: string;
    alumno: string;
    origen: OrigenDelMarcaje;
    ocurrioEn: string;
  }>;
  bajasOmitidas: Array<{ alumnoId: string; alumno: string }>;
  advertencia: string;
}

/** El mínimo que exige `PaseDeListaManualDto`. La pantalla no debe ir más floja. */
export const MINIMO_MOTIVO_MARCAJE = 3;
/** Tope por llamada del servidor. Un grupo, no el plantel. */
export const MAXIMO_ALUMNOS_POR_PASE = 200;

export const asistenciaManual = {
  /**
   * POST /tenants/:t/asistencia/manual — ADMIN, DIRECTOR, DOCENTE, SUPER_ADMIN.
   *
   * Un DOCENTE solo puede marcar en los grupos que da HOY (`DocenteCurso`
   * vigente); si cuela un alumno ajeno, la petición ENTERA se rechaza con 403 y
   * no se escribe nada — no se guardan «los que sí».
   *
   * Idempotente por alumno, día y sentido: pulsar dos veces no duplica, y a
   * quien el torniquete ya vio no se le añade una segunda fila. Lo que no se
   * creó vuelve en `yaTenianPaso`, con su origen, para poder decirlo.
   */
  registrar: (tenantId: string, datos: PaseDeListaManual) =>
    pedir<ResultadoPaseManual>(`/tenants/${tenantId}/asistencia/manual`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
};

/* ══════════════════════════════════════════════════════════════════════════
   COLEGIATURAS — lo que el colegio cobra a las familias (colegiaturas.controller.ts)

   La plataforma cobra a nombre del colegio (Stripe Connect / Mercado Pago
   Marketplace) y se queda con su comisión. Todo monto viaja en centavos y lo
   calcula el servidor: aquí solo se eligen cargos y pasarela.
   ══════════════════════════════════════════════════════════════════════════ */

export type TipoConceptoCobro =
  | 'COLEGIATURA'
  | 'INSCRIPCION'
  | 'REINSCRIPCION'
  | 'MATERIALES'
  | 'UNIFORME'
  | 'TRANSPORTE'
  | 'EXAMEN'
  | 'OTRO';
export type MedioColegio = 'STRIPE' | 'MERCADOPAGO' | 'EFECTIVO' | 'TRANSFERENCIA' | 'TERMINAL';
export type MedioEnLinea = 'STRIPE' | 'MERCADOPAGO';
export type MedioEnCaja = 'EFECTIVO' | 'TRANSFERENCIA' | 'TERMINAL';

export interface DesgloseColegio {
  baseCentavos: number;
  descuentoCentavos: number;
  recargoCentavos: number;
  totalCentavos: number;
  vencido: boolean;
  mesesRecargo: number;
}

export interface PendienteColegio extends DesgloseColegio {
  id: string;
  descripcion: string;
  tipo: TipoConceptoCobro;
  venceEn: string;
  moneda: string;
  parcialidad: number | null;
}

export interface PagadoColegio {
  id: string;
  descripcion: string;
  pagadoEn: string | null;
  pagoId: string | null;
  montoCentavos: number;
}

export interface EstadoDeCuentaColegio {
  hijos: Array<{
    alumnoId: string;
    nombre: string | null;
    grupo: string | null;
    pendientes: PendienteColegio[];
    pagados: PagadoColegio[];
  }>;
  totalHoyCentavos: number;
  vencidoCentavos: number;
  mediosEnLinea: MedioEnLinea[];
  regla: { recargo: boolean; diasGracia: number };
}

export interface ReciboColegio {
  folio: string;
  /** Un cobro anulado se sigue pudiendo ver y reimprimir, con su sello. */
  estado: 'PAGADO' | 'ANULADO';
  colegio: string;
  pagadoEn: string | null;
  medio: MedioColegio;
  referencia: string | null;
  moneda: string;
  totalCentavos: number;
  /** Quién cobró en la ventanilla (null en un pago en línea). */
  cajero: string | null;
  /** Lo que entregó quien pagó y el cambio: null si la cajera no lo anotó. */
  recibidoCentavos: number | null;
  cambioCentavos: number | null;
  anulacion: { en: string | null; por: string | null; motivo: string | null } | null;
  lineas: Array<{
    alumno: string | null;
    descripcion: string;
    baseCentavos: number;
    descuentoCentavos: number;
    recargoCentavos: number;
    totalCentavos: number;
  }>;
  leyenda: string;
}

export type EstadoPagoCaja = 'PAGADO' | 'ANULADO';

/** Un cobro en el historial y en el corte. */
export interface PagoDeCaja {
  id: string;
  folio: string | null;
  medio: MedioColegio;
  estado: EstadoPagoCaja | 'PENDIENTE' | 'CANCELADO' | 'FALLIDO';
  montoCentavos: number;
  recibidoCentavos: number | null;
  pagadoEn: string | null;
  creadoEn: string;
  referencia: string | null;
  /** Quién cobró (solo en ventanilla). */
  cajero: { id: string; nombre: string | null } | null;
  alumnos: string[];
  conceptos: string[];
  anulacion: {
    en: string | null;
    por: { id: string; nombre: string | null } | null;
    motivo: string | null;
  } | null;
  /** El servidor ya decidió si ESTA persona puede anularlo (y por qué no). */
  puedeAnular: boolean;
  razonNoAnular: string | null;
}

export interface FiltrosPagosCaja {
  desde?: string;
  hasta?: string;
  /** Vacío: lo cobrado y lo anulado. */
  estado?: EstadoPagoCaja | '';
  medio?: MedioColegio | '';
  q?: string;
  cajeroId?: string;
  pagina?: number;
  porPagina?: number;
}

export interface PaginaDePagosCaja {
  items: PagoDeCaja[];
  total: number;
  pagina: number;
  porPagina: number;
  paginas: number;
  totales: {
    cobrados: { pagos: number; centavos: number };
    anulados: { pagos: number; centavos: number };
  };
  cajeros: Array<{ id: string; nombre: string }>;
}

export interface CorteDeCaja {
  dia: string;
  desde: string;
  hasta: string;
  colegio: string;
  cajeroId: string | null;
  /** Quienes han cobrado en la ventanilla del plantel (para elegir de quién es el corte). */
  cajeros: Array<{ id: string; nombre: string }>;
  generadoEn: string;
  generadoPor: { id: string; nombre: string | null };
  /** El día traía más de 2,000 cobros y la lista se recortó. */
  truncado: boolean;
  porMedio: Array<{
    medio: MedioColegio;
    pagos: number;
    centavos: number;
    /** Lo devuelto hoy por cobros de otros días que se anularon hoy. */
    devueltoCentavos: number;
    netoCentavos: number;
  }>;
  porCajero: Array<{
    cajeroId: string | null;
    nombre: string;
    pagos: number;
    centavos: number;
    efectivoCentavos: number;
  }>;
  totales: {
    pagos: number;
    cobradoCentavos: number;
    enCajaCentavos: number;
    enLineaCentavos: number;
    devueltoCentavos: number;
    netoCajaCentavos: number;
    anulados: { pagos: number; centavos: number };
  };
  /** Cobrado ese día. `anuladoDespues`: se anuló otro día, pero ese día sí entró. */
  pagos: Array<PagoDeCaja & { anuladoDespues: boolean }>;
  /** Anulado ese día. `deOtroDia`: se cobró antes y hoy se devolvió. */
  anulados: Array<PagoDeCaja & { deOtroDia: boolean }>;
}

export interface ConceptoCobro {
  id: string;
  nombre: string;
  tipo: TipoConceptoCobro;
  montoCentavos: number;
  moneda: string;
  nivel: string | null;
  aplicaRecargo: boolean;
  becable: boolean;
  activo: boolean;
}

export interface CargoColegioAdmin {
  id: string;
  alumnoId: string;
  alumnoNombre: string | null;
  grupo: string | null;
  descripcion: string;
  periodo: string;
  estado: 'PENDIENTE' | 'PAGADO' | 'CANCELADO' | 'CONDONADO';
  montoCentavos: number;
  descuentoCentavos: number;
  venceEn: string;
  pagadoEn: string | null;
  concepto: { nombre: string; tipo: TipoConceptoCobro };
  desglose: DesgloseColegio | null;
}

export interface BecaColegio {
  id: string;
  alumnoId: string;
  nombre: string;
  tipo: 'PORCENTAJE' | 'MONTO';
  valor: number;
  tipos: TipoConceptoCobro[];
  desde: string;
  hasta: string | null;
  activa: boolean;
  motivo: string | null;
  alumno: { persona: { nombre: string } | null };
}

export interface ReporteColegio {
  cobrado: Array<{
    medio: MedioColegio;
    pagos: number;
    centavos: number;
    comisionCentavos: number;
  }>;
  porConcepto: Partial<Record<TipoConceptoCobro, number>>;
  recargosCentavos: number;
  morosidad: Array<{ grupo: string; alumnos: number; centavos: number }>;
}

export interface ConfigCobroColegio {
  comisionBps: number;
  recargoModo: 'NINGUNO' | 'FIJO' | 'PORCENTAJE';
  recargoValor: number;
  recargoDiasGracia: number;
  recargoMensual: boolean;
  recargoTopeBps: number;
}

export interface CuentasCobroColegio {
  comisionBps: number;
  cuentas: Array<{
    proveedor: MedioEnLinea;
    estado: 'PENDIENTE' | 'ACTIVA' | 'RESTRINGIDA' | 'DESCONECTADA';
    cobrosHabilitados: boolean;
    conectadaEn: string;
  }>;
}

const rutaCol = (t: string) => `/tenants/${t}/colegiaturas`;
const conCuerpo = (cuerpo: unknown, method = 'POST'): RequestInit => ({
  method,
  body: JSON.stringify(cuerpo),
});

export const colegiaturas = {
  estadoDeCuenta: (t: string, alumnoId?: string) =>
    pedir<EstadoDeCuentaColegio>(
      `${rutaCol(t)}/estado-de-cuenta${alumnoId ? `?alumnoId=${encodeURIComponent(alumnoId)}` : ''}`,
    ),
  pagar: (t: string, cargoIds: string[], medio: MedioEnLinea) =>
    pedir<{ pagoId: string; checkoutUrl: string; reutilizada: boolean }>(
      `${rutaCol(t)}/pagar`,
      conCuerpo({ cargoIds, medio }),
    ),
  estadoDePago: (t: string, pagoId: string) =>
    pedir<{ pagoId: string; estado: string; montoCentavos: number; folio: number | null }>(
      `${rutaCol(t)}/pagos/${encodeURIComponent(pagoId)}`,
    ),
  recibo: (t: string, pagoId: string) =>
    pedir<ReciboColegio>(`${rutaCol(t)}/pagos/${encodeURIComponent(pagoId)}/recibo`),
  config: (t: string) => pedir<ConfigCobroColegio>(`${rutaCol(t)}/config`),
  guardarConfig: (t: string, c: Partial<ConfigCobroColegio>) =>
    pedir<ConfigCobroColegio>(`${rutaCol(t)}/config`, conCuerpo(c, 'PUT')),
  cuentas: (t: string) => pedir<CuentasCobroColegio>(`${rutaCol(t)}/cuentas`),
  conectarStripe: (t: string) =>
    pedir<{ url: string }>(`${rutaCol(t)}/cuentas/stripe`, conCuerpo({})),
  autorizarMercadoPago: (t: string) =>
    pedir<{ url: string }>(`${rutaCol(t)}/cuentas/mercadopago/autorizar`),
  conectarMercadoPago: (t: string, code: string, state: string) =>
    pedir<{ conectada: boolean }>(
      `${rutaCol(t)}/cuentas/mercadopago/conectar`,
      conCuerpo({ code, state }),
    ),
  conceptos: (t: string) => pedir<ConceptoCobro[]>(`${rutaCol(t)}/conceptos`),
  crearConcepto: (t: string, c: Partial<ConceptoCobro>) =>
    pedir<ConceptoCobro>(`${rutaCol(t)}/conceptos`, conCuerpo(c)),
  editarConcepto: (t: string, id: string, c: Partial<ConceptoCobro>) =>
    pedir<ConceptoCobro>(
      `${rutaCol(t)}/conceptos/${encodeURIComponent(id)}`,
      conCuerpo(c, 'PATCH'),
    ),
  generar: (
    t: string,
    d: {
      conceptoId: string;
      periodos: Array<{ periodo: string; venceEn: string }>;
      grupoId?: string;
      nivel?: string;
    },
  ) =>
    pedir<{ creados: number; omitidos: number; alumnos: number }>(
      `${rutaCol(t)}/cargos/generar`,
      conCuerpo(d),
    ),
  cargos: (t: string, f: { alumnoId?: string; estado?: string; vencidos?: boolean } = {}) => {
    const q = new URLSearchParams();
    if (f.alumnoId) q.set('alumnoId', f.alumnoId);
    if (f.estado) q.set('estado', f.estado);
    if (f.vencidos) q.set('vencidos', '1');
    const s = q.toString();
    return pedir<CargoColegioAdmin[]>(`${rutaCol(t)}/cargos${s ? `?${s}` : ''}`);
  },
  condonar: (t: string, id: string, motivo: string) =>
    pedir<{ condonado: boolean }>(
      `${rutaCol(t)}/cargos/${encodeURIComponent(id)}/condonar`,
      conCuerpo({ motivo }),
    ),
  plan: (t: string, id: string, parcialidades: number, primerVence: string) =>
    pedir<{ planId: string }>(
      `${rutaCol(t)}/cargos/${encodeURIComponent(id)}/plan`,
      conCuerpo({ parcialidades, primerVence, cada: 'MES' }),
    ),
  becas: (t: string) => pedir<BecaColegio[]>(`${rutaCol(t)}/becas`),
  crearBeca: (
    t: string,
    b: {
      alumnoId: string;
      nombre: string;
      tipo: 'PORCENTAJE' | 'MONTO';
      valor: number;
      tipos: TipoConceptoCobro[];
      desde: string;
      hasta?: string | null;
      motivo?: string;
      aplicarAPendientes?: boolean;
    },
  ) => pedir<BecaColegio>(`${rutaCol(t)}/becas`, conCuerpo(b)),
  desactivarBeca: (t: string, id: string) =>
    pedir<{ desactivada: boolean }>(`${rutaCol(t)}/becas/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  caja: (
    t: string,
    d: { cargoIds: string[]; medio: MedioEnCaja; referencia?: string; recibidoCentavos?: number },
  ) =>
    pedir<{ pagoId: string; folio: string; totalCentavos: number; cambioCentavos: number }>(
      `${rutaCol(t)}/caja`,
      conCuerpo(d),
    ),
  pagos: (t: string, f: FiltrosPagosCaja = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') q.set(k, String(v).trim());
    }
    const s = q.toString();
    return pedir<PaginaDePagosCaja>(`${rutaCol(t)}/pagos${s ? `?${s}` : ''}`);
  },
  corte: (t: string, f: { dia?: string; cajeroId?: string } = {}) => {
    const q = new URLSearchParams();
    if (f.dia) q.set('dia', f.dia);
    if (f.cajeroId) q.set('cajeroId', f.cajeroId);
    const s = q.toString();
    return pedir<CorteDeCaja>(`${rutaCol(t)}/corte${s ? `?${s}` : ''}`);
  },
  anular: (t: string, pagoId: string, motivo: string) =>
    pedir<{ anulado: boolean; folio: string | null; cargosReabiertos: number }>(
      `${rutaCol(t)}/pagos/${encodeURIComponent(pagoId)}/anular`,
      conCuerpo({ motivo }),
    ),
  reporte: (t: string, desde: string, hasta: string) =>
    pedir<ReporteColegio>(
      `${rutaCol(t)}/reporte?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`,
    ),
  conciliar: (t: string) =>
    pedir<{ revisados: number; aplicados: number; sinPago: number; errores: number }>(
      `${rutaCol(t)}/conciliar`,
      conCuerpo({}),
    ),
};

/* ══════════════════════════════════════════════════════════════════════════
   CONSOLA DE ESCUELAS — el operador de la plataforma maneja todos los planteles (consola.controller.ts)
   Solo SUPER_ADMIN.
   ══════════════════════════════════════════════════════════════════════════ */

export type PoliticaCobroPlataforma = 'ESCUELA' | 'FAMILIA' | 'HIBRIDO';

export interface EscuelaDeConsola {
  id: string;
  slug: string;
  nombre: string;
  activo: boolean;
  creadoEn: string;
  politicaCobro: PoliticaCobroPlataforma;
  montoAnualCentavos: number;
  moneda: string;
  marcaNombreCorto: string | null;
  marcaColorPrimario: string | null;
  cicloVigente: string | null;
  alumnosActivos: number;
  /** Alumnos que contrató la escuela (null = sin tope pactado) y si los activos ya los rebasan: aviso, no candado. */
  alumnosContratados?: number | null;
  excedeContratados?: boolean;
  usuariosActivos: number;
  comisionBps: number;
  cuentasCobro: Array<{ proveedor: MedioEnLinea; estado: string; cobrosHabilitados: boolean }>;
  mes: { cobradoCentavos: number; comisionCentavos: number };
  cuotaPlataforma: { pagadoCentavos: number; pendienteCentavos: number };
}

export interface DetalleEscuelaConsola {
  id: string;
  slug: string;
  nombre: string;
  activo: boolean;
  politicaCobro: PoliticaCobroPlataforma;
  montoAnualCentavos: number;
  marcaNombreCorto: string | null;
  marcaColorPrimario: string | null;
  configCobro: { comisionBps: number; comisionMinCentavos: number } | null;
  cuentasCobro: Array<{ proveedor: MedioEnLinea; estado: string; cobrosHabilitados: boolean }>;
  ciclos: Array<{ id: string; nombre: string; vigente: boolean }>;
  usuarios: Array<{
    id: string;
    nombre: string;
    email: string;
    rol: Rol;
    activo: boolean;
    ultimoAcceso: string | null;
  }>;
  sitios: Array<{ id: string; nombre: string }>;
}

type NivelEscolar = import('@escuela/dominio').NivelEscolar;
type TipoInstitucion = import('@escuela/dominio').TipoInstitucion;

export interface AltaEscuelaConsola {
  nombre: string;
  slug: string;
  nombreCorto?: string;
  colorPrimario?: string;
  politicaCobro: PoliticaCobroPlataforma;
  montoAnualCentavos: number;
  comisionBps: number;
  ciclo: { nombre: string; inicia: string; termina: string };
  admin: { nombre: string; email: string };
  /** Alta sin código (07-12-2026): sin plantilla, la escuela nace vacía como antes. */
  plantilla?: TipoInstitucion | null;
  niveles?: Array<{ nivel: NivelEscolar; grados?: number; gruposPorGrado?: number; cupo?: number | null }>;
  alumnosContratados?: number | null;
  cct?: string | null;
  controlEscolar?: { nombre: string; email: string } | null;
}

/** Lo que crearía el alta, sin escribir nada (`POST /consola/escuelas/vista-previa`). */
export interface VistaPreviaAlta {
  plantilla: TipoInstitucion | null;
  alumnosContratados: number | null;
  cct: string | null;
  conteos: { niveles: number; grupos: number; materias: number; cuentas: number };
  niveles: Array<{
    nivel: NivelEscolar;
    organizacion: 'GRUPO_FIJO' | 'OFERTA_LIBRE';
    periodicidad: 'ANUAL' | 'SEMESTRAL' | 'CUATRIMESTRAL';
    grados: number;
    gruposPorGrado: number;
    cupo: number | null;
    turno: string;
    grupos: string[];
    materiasPorGrado: Record<string, string[]>;
  }>;
  materias: Array<{ nombre: string; nivel: NivelEscolar; grados: number[] }>;
  cuentas: Array<{ rol: string; nombre: string | null }>;
}

export const consola = {
  escuelas: () => pedir<EscuelaDeConsola[]>('/consola/escuelas'),
  escuela: (id: string) =>
    pedir<DetalleEscuelaConsola>(`/consola/escuelas/${encodeURIComponent(id)}`),
  alta: (d: AltaEscuelaConsola) =>
    pedir<{
      tenantId: string;
      slug: string;
      adminId: string;
      invitacion: { enviado: boolean; motivo: string | null };
      controlEscolar?: { usuarioId: string; invitacion: { enviado: boolean; motivo: string | null } | null };
      creado?: { niveles: number; grupos: number; materias: number; cuentas: number };
    }>('/consola/escuelas', { method: 'POST', body: JSON.stringify(d) }),
  vistaPrevia: (d: Partial<AltaEscuelaConsola>) =>
    pedir<VistaPreviaAlta>('/consola/escuelas/vista-previa', {
      method: 'POST',
      body: JSON.stringify(d),
    }),
  editar: (
    id: string,
    d: Partial<{
      nombre: string;
      activo: boolean;
      politicaCobro: PoliticaCobroPlataforma;
      montoAnualCentavos: number;
      comisionBps: number;
      comisionMinCentavos: number;
      nombreCorto: string | null;
      colorPrimario: string | null;
    }>,
  ) =>
    pedir<DetalleEscuelaConsola>(`/consola/escuelas/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(d),
    }),
  reinvitar: (id: string, usuarioId: string) =>
    pedir<{ enviado: boolean; motivo: string | null }>(
      `/consola/escuelas/${encodeURIComponent(id)}/usuarios/${encodeURIComponent(usuarioId)}/invitar`,
      { method: 'POST' },
    ),
};

/* ══════════════════════════════════════════════════════════════════════════
   MIS CLASES — lo que ve el alumno con su propia cuenta (MiAulaController,
   EntregasController, CuestionariosController)
   ══════════════════════════════════════════════════════════════════════════ */

/** Como `pedir`, pero con `FormData` (archivos): el navegador pone el boundary. */
async function pedirFormulario<T>(ruta: string, cuerpo: FormData): Promise<T> {
  const token = sesion.token();
  const res = await fetch(`${BASE}${ruta}`, {
    method: 'POST',
    body: cuerpo,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
  });
  if (res.status === 401) {
    sesion.cerrar();
    throw new NoAutenticado();
  }
  if (!res.ok) {
    const c = await res.json().catch(() => ({}) as Record<string, unknown>);
    const m = (c as { message?: unknown }).message;
    throw new ErrorApi(
      res.status,
      String(Array.isArray(m) ? m.join('. ') : (m ?? `HTTP ${res.status}`)),
      c,
    );
  }
  return res.json();
}

export interface ItemQueSigue {
  tareaId: string;
  titulo: string;
  curso: string;
  /** Con él se abre la tarea exacta: `/aula?curso=…&tarea=…`. */
  cursoId?: string;
  venceEn: string | null;
  grupo: 'VENCIDA' | 'HOY' | 'PRONTO' | 'SIN_FECHA';
  seAcepta: boolean;
  aceptaHasta: string | null;
  devuelta: boolean;
  tipoEntrega: 'ARCHIVO' | 'TEXTO' | 'AMBOS' | 'PAPEL' | string;
  cuestionario?: { minutos: number | null };
  intentosUsados: number;
  intentosMax: number | null;
  /** Intentos que le quedan (con prórroga); null = sin límite o ya no se acepta. */
  restantes: number | null;
  /** Si está devuelta: qué le pidió corregir el maestro. */
  observacion: string | null;
}

export interface LoQueSigueAlumno {
  vencidas: ItemQueSigue[];
  hoy: ItemQueSigue[];
  pronto: ItemQueSigue[];
  sinFecha: ItemQueSigue[];
  recientes: Array<{
    tareaId: string;
    titulo: string;
    curso: string;
    cursoId?: string;
    calificacion: number;
    calificadaEn: string;
    observacion: string | null;
  }>;
}

export interface PromediosAlumno {
  periodo: { id: string; nombre: string } | null;
  cursos: Array<{
    cursoId: string;
    curso: string;
    /** Calificación sugerida del periodo con las categorías y sus pesos. */
    total: number | null;
    porCategoria: Array<{ nombre: string; peso: number; promedio: number | null }>;
  }>;
}

/**
 * «Mis calificaciones» (A-03): por materia, cada tarea del periodo con lo que el alumno SÍ puede ver y el
 * promedio en vivo. `GET /mi-aula/calificaciones`.
 *
 * El `total` es el del libro del maestro (la misma función que «Mis clases»): se actualiza con cada nota que
 * se publica. **No es la calificación de la boleta**, que el maestro captura por periodo: la pantalla lo dice.
 */
export type EstadoDeMiTarea =
  | 'CALIFICADA'
  | 'POR_CALIFICAR'
  | 'DEVUELTA'
  | 'EXENTA'
  | 'SIN_ENTREGAR'
  | 'CON_PRORROGA'
  | 'PENDIENTE';

export interface TareaDeMisCalificaciones {
  tareaId: string;
  titulo: string;
  venceEn: string | null;
  categoria: string | null;
  puntos: number | null;
  estado: EstadoDeMiTarea;
  /** Solo la publicada; nunca el borrador. */
  calificacion: number | null;
  observacion: string | null;
  calificadaEn: string | null;
  /** Lo que esta tarea aporta al promedio en vivo; `null` = todavía no cuenta. */
  valor: number | null;
}

export interface CalificacionesDelAlumno {
  periodo: { id: string; nombre: string } | null;
  cursos: Array<{
    cursoId: string;
    curso: string;
    total: number | null;
    porCategoria: Array<{ nombre: string; peso: number; promedio: number | null }>;
    tareas: TareaDeMisCalificaciones[];
  }>;
}

/** Un aviso de «Mis avisos» del alumno: el mismo del portal de la familia, pero para su cuenta (A-01). */
export type AvisoDelAlumno = import('@escuela/dominio').Notificacion;

export interface PreguntaParaContestar {
  id: string;
  tipo: TipoPreguntaCuestionario;
  enunciado: string;
  puntos: number;
  /** Opción múltiple y ordenar (ya revueltas). */
  opciones?: Array<{ id: string; texto: string }>;
  variasCorrectas?: boolean;
  /** Relacionar: la columna de la izquierda y la derecha revuelta. */
  izquierda?: Array<{ id: string; texto: string }>;
  derecha?: Array<{ id: string; texto: string }>;
  /** Completar: cuántos espacios (`___`) tiene el enunciado. */
  espacios?: number;
}

/** Cómo se contesta este examen (lo decide el maestro). */
export interface ReglasDelExamen {
  nivel: NivelExamen;
  alSalir: 'PAUSAR' | 'ANOTAR' | 'ENTREGAR';
  unaPorPantalla: boolean;
  sinRegresar: boolean;
  calculadora: boolean;
}

export type TipoIncidenteExamen =
  | 'SALIO_PANTALLA_COMPLETA'
  | 'CAMBIO_PESTANA'
  | 'PERDIO_FOCO'
  | 'PEGAR';

export type RespuestaCuestionario = string | string[] | boolean;

export const miAula = {
  loQueSigue: (t: string) => pedir<LoQueSigueAlumno>(`/tenants/${t}/mi-aula/lo-que-sigue`),
  promedios: (t: string) => pedir<PromediosAlumno>(`/tenants/${t}/mi-aula/promedios`),
  /** GET /mi-aula/calificaciones — cada tarea del periodo con lo publicado y el promedio en vivo. */
  calificaciones: (t: string) =>
    pedir<CalificacionesDelAlumno>(`/tenants/${t}/mi-aula/calificaciones`),
  /** GET /mi-aula/avisos — los de mi cuenta (no los de mi familia). */
  avisos: (t: string) => pedir<AvisoDelAlumno[]>(`/tenants/${t}/mi-aula/avisos`),
  /** PATCH /mi-aula/avisos/:id/leer — uno ajeno es un 404. */
  marcarAvisoLeido: (t: string, avisoId: string) =>
    pedir<AvisoDelAlumno>(`/tenants/${t}/mi-aula/avisos/${encodeURIComponent(avisoId)}/leer`, {
      method: 'PATCH',
    }),
  entregar: (t: string, tareaId: string, archivos: File[], texto?: string) => {
    const f = new FormData();
    for (const a of archivos) f.append('archivos', a);
    if (texto) f.append('texto', texto);
    return pedirFormulario<{
      id: string;
      recibo: string;
      numero: number;
      tarde: boolean;
      restantes: number | null;
    }>(`/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/intentos`, f);
  },
  iniciarCuestionario: (t: string, tareaId: string) =>
    pedir<{
      intentoId: string;
      limiteEn: string | null;
      /** Falta en servidores viejos: entonces es un cuestionario abierto. */
      examen?: ReglasDelExamen;
      preguntas: PreguntaParaContestar[];
    }>(
      `/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/cuestionario/intentos`,
      { method: 'POST' },
    ),
  enviarCuestionario: (
    t: string,
    intentoId: string,
    respuestas: Record<string, RespuestaCuestionario>,
  ) =>
    pedir<{
      recibo: string;
      calificacion: number;
      puntos: number;
      posibles: number;
      detalle?: Array<{ preguntaId: string; correcta: boolean; puntos: number }>;
    }>(`/tenants/${t}/cuestionario-intentos/${encodeURIComponent(intentoId)}/enviar`, {
      method: 'POST',
      body: JSON.stringify({ respuestas }),
    }),
  /** POST /cuestionario-intentos/:id/incidentes — el servidor dice qué sigue. */
  reportarIncidente: (
    t: string,
    intentoId: string,
    datos: { tipo: TipoIncidenteExamen; segundos?: number; ocurrioEn?: string },
  ) =>
    pedir<{ accion: 'ANOTADO' | 'PAUSADO' | 'ENTREGAR' | 'ANULADO' }>(
      `/tenants/${t}/cuestionario-intentos/${encodeURIComponent(intentoId)}/incidentes`,
      { method: 'POST', body: JSON.stringify(datos) },
    ),
  /** GET /cuestionario-intentos/:id — para saber cómo quedó uno que ya se envió (409). */
  resultadoCuestionario: (t: string, intentoId: string) =>
    pedir<{ calificacion: number; puntos: number; posibles: number }>(
      `/tenants/${t}/cuestionario-intentos/${encodeURIComponent(intentoId)}`,
    ),
};

/* ── Intentos vistos por el maestro (EntregasController) ─────────────────── */

export interface ArchivoDeIntento {
  id: string;
  nombre: string;
  tipo: string;
  bytes: number;
  /** LIMPIO = lo revisó el antivirus; SIN_REVISAR = no había antivirus al subirlo. */
  revision: 'LIMPIO' | 'SIN_REVISAR' | string;
}

export interface IntentoDeEntrega {
  id: string;
  numero: number;
  texto: string | null;
  enviadoEn: string;
  tarde: boolean;
  recibo: string;
  estado: 'ENVIADO' | 'CALIFICADO' | 'DEVUELTO' | string;
  calificacion: number | null;
  observacion: string | null;
  calificadoEn: string | null;
  archivos: ArchivoDeIntento[];
  evaluaciones: Array<{
    criterioId: string;
    nivelId: string | null;
    puntos: number | null;
    comentario: string | null;
    criterio: { nombre: string; maxPuntos: number };
    nivel: { nombre: string } | null;
  }>;
}

export interface IntentosDelAlumno {
  intentos: IntentoDeEntrega[];
  /** Prórroga o intentos extra que le dio el maestro a este alumno. */
  excepcion: { venceEn: string | null; intentosExtra: number; motivo: string } | null;
  /** `null` = la tarea se entrega en papel. */
  puede:
    | { permitido: true; tarde: boolean; numero: number; restantes: number | null }
    | { permitido: false; motivo: string }
    | null;
}

export const intentosDeTarea = {
  /**
   * GET /tareas/:id/intentos — los míos (el alumno de la sesión: el servidor ignora cualquier `alumnoId`),
   * con archivos, recibo, si fue tarde y, solo si ya se publicó, la nota, el comentario y la rúbrica.
   */
  mios: (t: string, tareaId: string) =>
    pedir<IntentosDelAlumno>(`/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/intentos`),
  /** GET /tareas/:id/intentos?alumnoId= — todos los intentos de un alumno, con archivos y rúbrica. */
  lista: (t: string, tareaId: string, alumnoId: string) =>
    pedir<IntentosDelAlumno>(
      `/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/intentos?alumnoId=${encodeURIComponent(alumnoId)}`,
    ),
  /** PATCH /intentos/:id — `devolver` lo regresa al alumno para que mande otro. */
  calificar: (
    t: string,
    intentoId: string,
    datos: { calificacion?: number | null; observacion?: string | null; devolver?: boolean },
  ) =>
    pedir<IntentoDeEntrega>(`/tenants/${t}/intentos/${encodeURIComponent(intentoId)}`, {
      method: 'PATCH',
      body: JSON.stringify(datos),
    }),
  /** PUT /intentos/:id/rubrica — lo enviado se suma a lo ya evaluado. */
  rubrica: (
    t: string,
    intentoId: string,
    criterios: Array<{ criterioId: string; nivelId: string; comentario?: string | null }>,
  ) =>
    pedir<{ completa: boolean; calificacion: number | null }>(
      `/tenants/${t}/intentos/${encodeURIComponent(intentoId)}/rubrica`,
      { method: 'PUT', body: JSON.stringify({ criterios }) },
    ),
  /**
   * GET /archivos-entrega/:id con la sesión: un `<a href>` no manda el token,
   * así que se baja como blob y se entrega al navegador con su nombre.
   */
  descargar: async (t: string, archivo: { id: string; nombre: string }) => {
    const token = sesion.token();
    const res = await fetch(`${BASE}/tenants/${t}/archivos-entrega/${encodeURIComponent(archivo.id)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store',
    });
    if (res.status === 401) {
      sesion.cerrar();
      throw new NoAutenticado();
    }
    if (!res.ok) {
      const c = await res.json().catch(() => ({}) as Record<string, unknown>);
      const m = (c as { message?: unknown }).message;
      throw new ErrorApi(res.status, String(m ?? `HTTP ${res.status}`), c);
    }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = archivo.nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};

/* ══════════════════════════════════════════════════════════════════════════
   LIBRO DE CALIFICACIONES — alumnos × tareas del periodo (LibroController)
   ══════════════════════════════════════════════════════════════════════════ */

export interface CategoriaDelLibro {
  id: string;
  nombre: string;
  /** Porcentaje del total (1 a 100); entre todas no pasan de 100. */
  peso: number;
  orden: number;
}

export interface LibroDelCurso {
  periodo: { id: string; nombre: string; inicia: string; termina: string | null } | null;
  categorias: CategoriaDelLibro[];
  sumaPesos: number;
  /** Con categorías, cuántas tareas no tienen ninguna (no cuentan para el total). */
  sinCategoria: number;
  tareas: Array<{
    id: string;
    titulo: string;
    venceEn: string | null;
    puntos: number | null;
    categoriaId: string | null;
  }>;
  alumnos: Array<{
    alumnoId: string;
    nombre: string;
    celdas: Array<{
      tareaId: string;
      calificacion: number | null;
      exenta: boolean;
      entregada: boolean;
      /** Lo que cuenta para el promedio (con la prórroga del alumno); null = no cuenta. */
      valor: number | null;
      estado:
        | 'CALIFICADA'
        | 'POR_CALIFICAR'
        | 'DEVUELTA'
        | 'EXENTA'
        | 'SIN_ENTREGAR'
        | 'CON_PRORROGA'
        | 'PENDIENTE';
    }>;
    porCategoria: Array<{
      categoriaId: string | null;
      nombre: string;
      peso: number;
      promedio: number | null;
    }>;
    /** Calificación sugerida del periodo: lo vencido sin entregar cuenta como 0. */
    sugerida: number | null;
  }>;
}

export const libroDeCalificaciones = {
  /** GET /cursos/:id/libro — DOCENTE del curso, ADMIN, DIRECTOR. */
  libro: (t: string, cursoId: string, periodoId?: string) =>
    pedir<LibroDelCurso>(
      `/tenants/${t}/cursos/${encodeURIComponent(cursoId)}/libro${periodoId ? `?periodoId=${encodeURIComponent(periodoId)}` : ''}`,
    ),
  /** POST /cursos/:id/categorias — con `id` la edita; sin él la crea. */
  guardarCategoria: (
    t: string,
    cursoId: string,
    datos: { id?: string; nombre: string; peso: number; orden?: number },
  ) =>
    pedir<CategoriaDelLibro>(`/tenants/${t}/cursos/${encodeURIComponent(cursoId)}/categorias`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
  borrarCategoria: (t: string, cursoId: string, id: string) =>
    pedir<unknown>(
      `/tenants/${t}/cursos/${encodeURIComponent(cursoId)}/categorias/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
  /** PATCH /tareas/:id/categoria — `null` la deja sin categoría. */
  asignarCategoria: (t: string, tareaId: string, categoriaId: string | null) =>
    pedir<unknown>(`/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/categoria`, {
      method: 'PATCH',
      body: JSON.stringify({ categoriaId }),
    }),
  /** PUT /tareas/:id/exentas/:alumnoId — exenta no cuenta ni como 0. */
  exentar: (t: string, tareaId: string, alumnoId: string, exenta: boolean) =>
    pedir<unknown>(
      `/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/exentas/${encodeURIComponent(alumnoId)}`,
      { method: 'PUT', body: JSON.stringify({ exenta }) },
    ),
};

/* ══════════════════════════════════════════════════════════════════════════
   CONSTRUCTOR DE CUESTIONARIOS — lo arma el maestro (CuestionariosController)
   ══════════════════════════════════════════════════════════════════════════ */

export type TipoPreguntaCuestionario =
  | 'OPCION_MULTIPLE'
  | 'VERDADERO_FALSO'
  | 'RESPUESTA_CORTA'
  | 'NUMERICA'
  | 'RELACIONAR'
  | 'ORDENAR'
  | 'COMPLETAR';

export type NivelExamen = 'ABIERTO' | 'VIGILADO' | 'BLOQUEADO' | 'BLOQUEADO_SALON';
export type DificultadPregunta = 'FACIL' | 'MEDIA' | 'DIFICIL';

/** Lo que el maestro manda para crear una pregunta (en el cuestionario o en un banco). */
export interface PreguntaNueva {
  tipo: TipoPreguntaCuestionario;
  enunciado: string;
  puntos: number;
  opciones?: Array<{ id: string; texto: string; lado?: 'izq' | 'der' }>;
  correcta: unknown;
}

export interface PreguntaDelDocente {
  id: string;
  tipo: TipoPreguntaCuestionario;
  enunciado: string;
  puntos: number;
  opciones: Array<{ id: string; texto: string; lado?: 'izq' | 'der' }> | null;
  /**
   * Opción múltiple: ids; V/F: boolean; corta: textos aceptados; numérica: {valor, tolerancia};
   * relacionar: {idIzq: idDer}; ordenar: ids en orden; completar: aceptadas por espacio.
   */
  correcta: unknown;
  orden: number;
}

export interface ReglaSorteoDelDocente {
  id: string;
  bancoId: string;
  cantidad: number;
  dificultad: DificultadPregunta | null;
  tema: string | null;
  banco: { id: string; nombre: string };
}

export interface CuestionarioDelDocente {
  id: string;
  tareaId: string;
  minutos: number | null;
  mezclar: boolean;
  mostrarRespuestas: 'AL_ENVIAR' | 'AL_CERRAR' | 'NUNCA';
  /** Exámenes (07-12-2026). Faltan en servidores viejos. */
  nivel?: NivelExamen;
  alSalir?: 'PAUSAR' | 'ANOTAR' | 'ENTREGAR';
  anularSiIA?: boolean;
  unaPorPantalla?: boolean;
  sinRegresar?: boolean;
  calculadora?: boolean;
  preguntas: PreguntaDelDocente[];
  sorteos?: ReglaSorteoDelDocente[];
}

export interface AjustesDelExamen {
  minutos: number | null;
  mezclar: boolean;
  mostrarRespuestas: string;
  nivel?: NivelExamen;
  alSalir?: 'PAUSAR' | 'ANOTAR' | 'ENTREGAR';
  unaPorPantalla?: boolean;
  sinRegresar?: boolean;
}

export interface IntentoEnVivo {
  intentoId: string;
  alumno: { id: string; nombre: string };
  iniciadoEn: string;
  limiteEn: string | null;
  enviadoEn: string | null;
  estado: 'CONTESTANDO' | 'PAUSADO' | 'ANULADO' | 'ENTREGO';
  motivoAnulado: string | null;
  incidentes: Array<{ tipo: string; ocurrioEn: string; segundos: number | null; detalle: string | null }>;
}

export const constructorCuestionario = {
  /** GET — `null` si la tarea todavía no es cuestionario. */
  ver: (t: string, tareaId: string) =>
    pedir<CuestionarioDelDocente | null>(
      `/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/cuestionario`,
    ).catch((e: unknown) => {
      // Nest contesta `null` con el cuerpo vacío: eso es «todavía no es cuestionario».
      if (e instanceof SyntaxError) return null;
      throw e;
    }),
  /** PUT — lo crea o lo ajusta. Con alumnos dentro solo cambia cuándo ven las respuestas. */
  configurar: (
    t: string,
    tareaId: string,
    datos: AjustesDelExamen,
  ) =>
    pedir<Omit<CuestionarioDelDocente, 'preguntas'>>(
      `/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/cuestionario`,
      { method: 'PUT', body: JSON.stringify(datos) },
    ),
  agregarPregunta: (
    t: string,
    tareaId: string,
    datos: PreguntaNueva & { orden: number },
  ) =>
    pedir<PreguntaDelDocente>(
      `/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/cuestionario/preguntas`,
      { method: 'POST', body: JSON.stringify(datos) },
    ),
  borrarPregunta: (t: string, tareaId: string, preguntaId: string) =>
    pedir<{ borrada: true }>(
      `/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/cuestionario/preguntas/${encodeURIComponent(preguntaId)}`,
      { method: 'DELETE' },
    ),
  /** PUT — «a cada alumno le tocan N de este banco». Reemplaza las reglas. */
  definirSorteo: (
    t: string,
    tareaId: string,
    reglas: Array<{ bancoId: string; cantidad: number; dificultad: DificultadPregunta | null; tema: string | null }>,
  ) =>
    pedir<CuestionarioDelDocente>(
      `/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/cuestionario/sorteo`,
      { method: 'PUT', body: JSON.stringify({ reglas }) },
    ),
  /** GET — quién contesta, quién está en pausa o anulado, quién entregó. */
  enVivo: (t: string, tareaId: string) =>
    pedir<IntentoEnVivo[]>(`/tenants/${t}/tareas/${encodeURIComponent(tareaId)}/cuestionario/en-vivo`),
  dejarContinuar: (t: string, intentoId: string) =>
    pedir<{ continua: true }>(
      `/tenants/${t}/cuestionario-intentos/${encodeURIComponent(intentoId)}/continuar`,
      { method: 'POST' },
    ),
  anular: (t: string, intentoId: string, motivo?: string) =>
    pedir<{ anulado: true }>(`/tenants/${t}/cuestionario-intentos/${encodeURIComponent(intentoId)}/anular`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),
};

/* ── Bancos de preguntas (BancosPreguntasController) ─────────────────────── */

export interface BancoResumen {
  id: string;
  nombre: string;
  materiaId: string | null;
  compartido: boolean;
  mio: boolean;
  preguntas: number;
  actualizadoEn: string;
}

export interface PreguntaDeBanco extends Omit<PreguntaDelDocente, 'orden'> {
  bancoId: string;
  tema: string | null;
  dificultad: DificultadPregunta;
}

export interface BancoCompleto {
  id: string;
  nombre: string;
  materiaId: string | null;
  compartido: boolean;
  mio: boolean;
  preguntas: PreguntaDeBanco[];
}

export const bancosPreguntas = {
  listar: (t: string) => pedir<BancoResumen[]>(`/tenants/${t}/bancos-preguntas`),
  crear: (t: string, datos: { nombre: string; compartido?: boolean }) =>
    pedir<{ id: string }>(`/tenants/${t}/bancos-preguntas`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
  ver: (t: string, bancoId: string) =>
    pedir<BancoCompleto>(`/tenants/${t}/bancos-preguntas/${encodeURIComponent(bancoId)}`),
  cambiar: (t: string, bancoId: string, datos: { nombre?: string; compartido?: boolean }) =>
    pedir<{ id: string }>(`/tenants/${t}/bancos-preguntas/${encodeURIComponent(bancoId)}`, {
      method: 'PATCH',
      body: JSON.stringify(datos),
    }),
  borrar: (t: string, bancoId: string) =>
    pedir<{ borrado: true }>(`/tenants/${t}/bancos-preguntas/${encodeURIComponent(bancoId)}`, {
      method: 'DELETE',
    }),
  agregarPregunta: (
    t: string,
    bancoId: string,
    datos: PreguntaNueva & { tema?: string | null; dificultad: DificultadPregunta },
  ) =>
    pedir<PreguntaDeBanco>(`/tenants/${t}/bancos-preguntas/${encodeURIComponent(bancoId)}/preguntas`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),
  borrarPregunta: (t: string, bancoId: string, preguntaId: string) =>
    pedir<{ borrada: true }>(
      `/tenants/${t}/bancos-preguntas/${encodeURIComponent(bancoId)}/preguntas/${encodeURIComponent(preguntaId)}`,
      { method: 'DELETE' },
    ),
};

/**
 * Bajas y rostros revocados que siguen en Hik-Connect (crítica 7, auditoría 04-12-2026).
 * ADMIN, DIRECTOR y SUPER_ADMIN (`puedeGestionarAlumnos`). La baja se reintenta sola;
 * el rostro revocado se quita a mano en Hik-Connect porque la API no trae cómo.
 */
export interface RetirosHikConnect {
  hikConnectConfigurado: boolean;
  total: number;
  bajas: Array<{ alumnoId: string; nombre: string; accion: string }>;
  rostros: Array<{ alumnoId: string; nombre: string; enroladoEn: string | null; accion: string }>;
}

export const retirosHikConnect = {
  pendientes: (tenantId: string) => pedir<RetirosHikConnect>(`/tenants/${tenantId}/hik-connect/retiros-pendientes`),
  reintentar: (tenantId: string) =>
    pedir<{ intentados: number; retirados: number; pendientes: number }>(
      `/tenants/${tenantId}/hik-connect/retiros-pendientes/reintentar`,
      { method: 'POST' },
    ),
  hecho: (tenantId: string, alumnoId: string, tipo: 'BAJA' | 'ROSTRO') =>
    pedir(`/tenants/${tenantId}/hik-connect/retiros-pendientes/${alumnoId}/hecho`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo }),
    }),
};
