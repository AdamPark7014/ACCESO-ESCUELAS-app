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
    throw new ErrorApi(res.status, cuerpo.error ?? cuerpo.message ?? `HTTP ${res.status}`);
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
