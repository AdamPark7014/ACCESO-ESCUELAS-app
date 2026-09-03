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
    throw new Error(cuerpo.error ?? cuerpo.message ?? `HTTP ${res.status}`);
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
}

export interface Conexion {
  configurado: boolean;
  areaDomain?: string;
  userId?: string;
  tokenRenuevaEn?: string;
}

export interface Puerta {
  id: string;
  nombre: string;
  hctResourceId: string;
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
  conexion: () => pedir<Conexion>('/plataforma/conexion'),
  sitios: () => pedir<Sitio[]>('/plataforma/sitios'),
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
    asistencia: (tenantId: string, fecha: string) =>
      pedir<any[]>(`/tenants/${tenantId}/asistencia?fecha=${fecha}`),
    proyectarAsistencia: (tenantId: string) =>
      pedir(`/tenants/${tenantId}/asistencia/proyectar`, { method: 'POST' }),
    cursos: (tenantId: string) => pedir<any[]>(`/tenants/${tenantId}/cursos`),
    cobranza: (tenantId: string) => pedir<any>(`/tenants/${tenantId}/cobranza/resumen`),
  },
};
