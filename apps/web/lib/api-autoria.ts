/**
 * Cliente de «IA honesta en tareas» (Tanda 3, 07-12-2026): historial de redacción, regla de IA, defensa oral y
 * tutor socrático. Las formas salen de `apps/api/src/escuela/autoria.service.ts`. Nunca hay un «% hecho con IA».
 * El texto del alumno solo viaja en el cuerpo de un POST, nunca en una URL.
 */
import { BASE, ErrorApi, NoAutenticado, pedir, sesion } from './api';

const tarea = (tenantId: string, tareaId: string) =>
  `/tenants/${encodeURIComponent(tenantId)}/tareas/${encodeURIComponent(tareaId)}`;
const json = (metodo: string, cuerpo?: unknown): RequestInit => ({
  method: metodo,
  body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
});

export type NivelIA = 'SIN_IA' | 'IDEAS' | 'EDICION' | 'LIBRE';
export interface ReglaIA {
  nombre: string;
  regla: string;
}

/** Mismos nombres y reglas que `REGLA_IA` del servidor (`apps/api/src/escuela/dominio/autoria.ts`). */
export const NIVELES_IA: { valor: NivelIA; nombre: string; regla: string }[] = [
  { valor: 'SIN_IA', nombre: 'Sin IA', regla: 'No uses inteligencia artificial en esta tarea, ni para ideas ni para corregir.' },
  { valor: 'IDEAS', nombre: 'Ideas', regla: 'Puedes usar IA para ideas o un esquema. El texto lo escribes tú.' },
  { valor: 'EDICION', nombre: 'Edición', regla: 'Escribe tú; puedes usar IA para corregir ortografía, estilo y orden.' },
  { valor: 'LIBRE', nombre: 'Libre', regla: 'Puedes usar IA como quieras. Declara qué usaste y para qué.' },
];

export interface MiRedaccion {
  texto: string;
  declaracionIA: string | null;
  guardadoEn: string | null;
  nivelIA: NivelIA | null;
  regla: ReglaIA | null;
  tutor: boolean;
}

export interface MensajeTutor {
  rol: 'alumno' | 'tutor';
  texto: string;
  en: string;
}

export interface ResumenRedaccion {
  sesiones: number;
  minutosEscribiendo: number;
  bloquesPegados: number;
  palabrasPegadas: number;
  borradores: number;
  caracteresTecleados: number;
  caracteresPegados: number;
  primeraEn: string | null;
  ultimaEn: string | null;
  linea: { desde: string; hasta: string; tipo: 'escritura' | 'pegado' }[];
}

export type EstadoDefensa = 'PROPUESTA' | 'PEDIDA_AUDIO' | 'RESPONDIDA' | 'HECHA_EN_CLASE';

export interface PanelAutoria {
  tarea: { id: string; titulo: string };
  nivelIA: NivelIA | null;
  regla: ReglaIA | null;
  declaracionIA: string | null;
  entrega: { intentoId: string; numero: number; enviadoEn: string; texto: string } | null;
  escritaEnPlataforma: boolean;
  resumen: ResumenRedaccion;
  fragmentosPegados: { inicio: number; fin: number; palabras: number }[];
  defensa: {
    preguntas: string[];
    origen: 'IA' | 'TEXTO' | 'MAESTRO';
    estado: EstadoDefensa;
    tieneAudio: boolean;
    respondidaEn: string | null;
    nota: string | null;
  } | null;
  tutor: { mensajes: number };
  iaConfigurada: boolean;
  aviso: string;
}

async function enviarFormulario<T>(ruta: string, cuerpo: FormData): Promise<T> {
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
    const c = (await res.json().catch(() => ({}))) as { message?: unknown };
    throw new ErrorApi(res.status, String(Array.isArray(c.message) ? c.message.join('. ') : (c.message ?? `HTTP ${res.status}`)), c);
  }
  return res.json();
}

async function bajarBlob(ruta: string): Promise<Blob> {
  const token = sesion.token();
  const res = await fetch(`${BASE}${ruta}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' });
  if (res.status === 401) {
    sesion.cerrar();
    throw new NoAutenticado();
  }
  if (!res.ok) throw new ErrorApi(res.status, `HTTP ${res.status}`);
  return res.blob();
}

/** Lado del alumno. */
export const autoriaAlumno = {
  redaccion: (tenantId: string, tareaId: string) => pedir<MiRedaccion>(`${tarea(tenantId, tareaId)}/redaccion`),
  instantanea: (
    tenantId: string,
    tareaId: string,
    foto: { texto: string; tecleados: number; pegados: number; pegado?: string | null },
  ) => pedir<{ guardadoEn: string }>(`${tarea(tenantId, tareaId)}/redaccion/instantaneas`, json('POST', foto)),
  declarar: (tenantId: string, tareaId: string, declaracion: string | null) =>
    pedir<{ declaracionIA: string | null }>(`${tarea(tenantId, tareaId)}/redaccion/declaracion`, json('PUT', { declaracion })),
  tutor: (tenantId: string, tareaId: string) =>
    pedir<{ disponible: boolean; mensajes: MensajeTutor[]; restantes: number }>(`${tarea(tenantId, tareaId)}/tutor`),
  preguntar: (tenantId: string, tareaId: string, pregunta: string) =>
    pedir<{ mensajes: MensajeTutor[]; restantes: number }>(`${tarea(tenantId, tareaId)}/tutor`, json('POST', { pregunta })),
  defensa: (tenantId: string, tareaId: string) =>
    pedir<{ preguntas: string[]; estado: EstadoDefensa; respondidaEn: string | null } | null>(`${tarea(tenantId, tareaId)}/defensa/mia`),
  responderDefensa: (tenantId: string, tareaId: string, audio: Blob) => {
    const fd = new FormData();
    fd.append('audio', audio, 'defensa');
    return enviarFormulario<{ estado: EstadoDefensa; respondidaEn: string }>(`${tarea(tenantId, tareaId)}/defensa/audio`, fd);
  },
};

/** Lado del maestro. */
export const autoriaMaestro = {
  fijarNivel: (tenantId: string, tareaId: string, nivelIA: NivelIA | null) =>
    pedir<{ id: string; nivelIA: NivelIA | null; regla: ReglaIA | null }>(`${tarea(tenantId, tareaId)}/nivel-ia`, json('PATCH', { nivelIA })),
  panel: (tenantId: string, tareaId: string, alumnoId: string) =>
    pedir<PanelAutoria>(`${tarea(tenantId, tareaId)}/autoria/${encodeURIComponent(alumnoId)}`),
  reproduccion: (tenantId: string, tareaId: string, alumnoId: string) =>
    pedir<{ en: string; texto: string; pegado: boolean }[]>(`${tarea(tenantId, tareaId)}/autoria/${encodeURIComponent(alumnoId)}/reproduccion`),
  tutor: (tenantId: string, tareaId: string, alumnoId: string) =>
    pedir<{ mensajes: MensajeTutor[] }>(`${tarea(tenantId, tareaId)}/autoria/${encodeURIComponent(alumnoId)}/tutor`),
  proponerDefensa: (tenantId: string, tareaId: string, alumnoId: string) =>
    pedir<{ preguntas: string[]; origen: 'IA' | 'TEXTO'; estado: EstadoDefensa }>(
      `${tarea(tenantId, tareaId)}/autoria/${encodeURIComponent(alumnoId)}/defensa`,
      json('POST'),
    ),
  editarDefensa: (
    tenantId: string,
    tareaId: string,
    alumnoId: string,
    cambios: { preguntas?: string[]; estado?: 'PROPUESTA' | 'PEDIDA_AUDIO' | 'HECHA_EN_CLASE'; nota?: string | null },
  ) =>
    pedir<{ preguntas: string[]; estado: EstadoDefensa; nota?: string | null }>(
      `${tarea(tenantId, tareaId)}/autoria/${encodeURIComponent(alumnoId)}/defensa`,
      json('PATCH', cambios),
    ),
  audioDefensa: (tenantId: string, tareaId: string, alumnoId: string) =>
    bajarBlob(`${tarea(tenantId, tareaId)}/autoria/${encodeURIComponent(alumnoId)}/defensa/audio`),
};
