/**
 * Cliente de la API de comunicados, mensajes directos maestro-familia y «Enterado» (decisión de Adam por tarjeta,
 * 05-12-2026 19:59 UTC). Vive en su propio archivo para no engordar `lib/api.ts`, y usa sus mismos helpers:
 * `pedir` (JSON, 401 → sesión vencida, 4xx → `ErrorApi` con el texto del servidor) más dos variantes que `pedir` no
 * puede hacer: el POST multipart de un comunicado con archivos y la descarga de un adjunto como blob.
 *
 * El servidor decide; esto solo describe lo que contesta. Las formas salen de los `return` de
 * `apps/api/src/escuela/comunicacion/*.service.ts` y de `.ai/COMUNICADOS-SPEC.md`. Las fechas viajan como ISO.
 *
 * El cuerpo de un mensaje nunca va a una URL ni a un log: solo al cuerpo de un POST.
 */

import type {
  EstadoDeAcuse,
  LadoConversacion,
  NivelEscolar,
  OrigenReporteConversacion,
  TipoDestinoComunicado,
} from '@escuela/dominio';
import { BASE, ErrorApi, NoAutenticado, pedir, sesion } from './api';

const raiz = (tenantId: string) => `/tenants/${encodeURIComponent(tenantId)}`;
const conPagina = (ruta: string, pagina?: number, extra: Record<string, string | undefined> = {}) => {
  const q = new URLSearchParams();
  if (pagina && pagina > 1) q.set('pagina', String(pagina));
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${ruta}?${s}` : ruta;
};

/* ══════════════════════════════════════════════════════════════════════════
   COMUNICADOS
   ══════════════════════════════════════════════════════════════════════════ */

export interface AutorDeComunicado {
  nombre: string;
  /** «Dirección», «Docente»… ya en palabras. */
  etiquetaRol: string;
}

export interface AdjuntoDeComunicado {
  id: string;
  nombre: string;
  /** Tipo real (por la firma de los bytes), no por la extensión. */
  tipo: string;
  bytes: number;
}

/** Una fila de la bandeja de la familia o del alumno (`GET comunicados`). */
export interface ComunicadoRecibido {
  id: string;
  titulo: string;
  extracto: string;
  autor: AutorDeComunicado;
  creadoEn: string;
  pideConfirmacion: boolean;
  leidoEn: string | null;
  enteradoEn: string | null;
  /** Cuántos adjuntos trae (el detalle los lista). */
  adjuntos: number;
}

export interface BandejaDeComunicados {
  total: number;
  /** Cuántos faltan por leer en TODA la bandeja, no solo en esta página. */
  sinLeer: number;
  pagina: number;
  porPagina: number;
  items: ComunicadoRecibido[];
}

/** `GET comunicados/:id` (destinatario o autor). */
export interface ComunicadoDetalle {
  id: string;
  titulo: string;
  cuerpo: string;
  autor: AutorDeComunicado;
  creadoEn: string;
  pideConfirmacion: boolean;
  destinos: string[];
  adjuntos: AdjuntoDeComunicado[];
  leidoEn: string | null;
  enteradoEn: string | null;
}

export interface ConteoDeAcuses {
  total: number;
  sinLeer: number;
  /** Leyeron (incluye a quien además confirmó). */
  leidos: number;
  enterados: number;
  /** Si pedía confirmación: cuántos aún no la dan. Si no, 0. */
  pendientesDeConfirmar: number;
}

export interface ComunicadoEnviado {
  id: string;
  titulo: string;
  creadoEn: string;
  pideConfirmacion: boolean;
  destinos: string[];
  conteos: ConteoDeAcuses;
}

export interface ListaDeEnviados {
  total: number;
  pagina: number;
  porPagina: number;
  items: ComunicadoEnviado[];
}

export interface DestinatarioDeAcuse {
  id: string;
  nombre: string;
  tipo: 'FAMILIA' | 'ALUMNO';
  /** «Madre de Ana López», o el grupo del alumno. */
  detalle: string;
  estado: EstadoDeAcuse;
  leidoEn: string | null;
  enteradoEn: string | null;
}

export interface AcusesDeComunicado {
  comunicado: {
    id: string;
    titulo: string;
    cuerpo: string;
    creadoEn: string;
    pideConfirmacion: boolean;
    destinos: string[];
    adjuntos: AdjuntoDeComunicado[];
  };
  conteos: ConteoDeAcuses;
  destinatarios: {
    /** Cuántos cumplen el filtro (no el total del comunicado). */
    total: number;
    pagina: number;
    porPagina: number;
    items: DestinatarioDeAcuse[];
  };
}

/** `GET comunicados/destinos`: solo lo que el cargo de quien pregunta puede elegir. */
export interface DestinosDisponibles {
  puedePlantel: boolean;
  tipos: TipoDestinoComunicado[];
  niveles: Array<{ nivel: NivelEscolar; etiqueta: string }>;
  programas: Array<{ id: string; nombre: string }>;
  grupos: Array<{ id: string; nombre: string; nivel: string }>;
  cursos: Array<{ id: string; nombre: string; grupoId: string; grupoNombre: string }>;
  /** El servidor corta los selectores muy grandes; si pasó, la pantalla lo dice. */
  recortado: boolean;
}

/** Un destino tal como lo recibe el servidor (JSON dentro del multipart). */
export interface DestinoParaEnviar {
  tipo: TipoDestinoComunicado;
  nivel?: string;
  programaId?: string;
  grupoId?: string;
  cursoId?: string;
}

/** Lo que contesta `POST comunicados`. */
export interface ResumenDeEnvio {
  id: string;
  titulo: string;
  creadoEn: string;
  pideConfirmacion: boolean;
  destinatarios: { familias: number; alumnos: number; total: number };
  adjuntos: number;
  avisos: { encolados: number; fallo: boolean };
}

export interface DatosDeComunicado {
  titulo: string;
  cuerpo: string;
  pideConfirmacion: boolean;
  destinos: DestinoParaEnviar[];
  archivos: File[];
}

/**
 * Como `pedir`, pero con `FormData`: el navegador pone el boundary del multipart, así que NO se fija
 * `Content-Type`. (`pedirFormulario` de `lib/api.ts` no se exporta y solo sirve para un POST sin más; aquí se
 * repite su manejo de 401 y de errores para que un comunicado con archivos hable igual que el resto.)
 */
async function pedirMultipart<T>(ruta: string, cuerpo: FormData): Promise<T> {
  const token = sesion.token();
  const res = await fetch(`${BASE}${ruta}`, {
    method: 'POST',
    body: cuerpo,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
  });
  return leerRespuesta<T>(res);
}

async function leerRespuesta<T>(res: Response): Promise<T> {
  if (res.status === 401) {
    sesion.cerrar();
    throw new NoAutenticado();
  }
  if (!res.ok) throw await errorDeRespuesta(res);
  return res.json() as Promise<T>;
}

async function errorDeRespuesta(res: Response): Promise<ErrorApi> {
  const c = await res.json().catch(() => ({}) as Record<string, unknown>);
  const m = (c as { message?: unknown }).message;
  const texto = Array.isArray(m) ? m.join('. ') : (m ?? (c as { error?: unknown }).error ?? `HTTP ${res.status}`);
  return new ErrorApi(res.status, String(texto), c);
}

export const comunicadosApi = {
  /** GET comunicados — TUTOR y ALUMNO: los que recibí. */
  bandeja: (tenantId: string, pagina?: number) =>
    pedir<BandejaDeComunicados>(conPagina(`${raiz(tenantId)}/comunicados`, pagina)),

  /** GET comunicados/:id — el autor o un destinatario; para cualquier otra cuenta es un 404. */
  ver: (tenantId: string, id: string) =>
    pedir<ComunicadoDetalle>(`${raiz(tenantId)}/comunicados/${encodeURIComponent(id)}`),

  /** POST comunicados/:id/leido — idempotente. */
  marcarLeido: (tenantId: string, id: string) =>
    pedir<{ leidoEn: string }>(`${raiz(tenantId)}/comunicados/${encodeURIComponent(id)}/leido`, { method: 'POST' }),

  /** POST comunicados/:id/enterado — 422 si no pedía confirmación; idempotente. */
  enterado: (tenantId: string, id: string) =>
    pedir<{ leidoEn: string; enteradoEn: string }>(
      `${raiz(tenantId)}/comunicados/${encodeURIComponent(id)}/enterado`,
      { method: 'POST' },
    ),

  /** GET comunicados/destinos — ADMIN, DIRECTOR, RECTOR, DOCENTE. */
  destinos: (tenantId: string) => pedir<DestinosDisponibles>(`${raiz(tenantId)}/comunicados/destinos`),

  /** GET comunicados/enviados — los que mandé, con sus conteos. */
  enviados: (tenantId: string, pagina?: number) =>
    pedir<ListaDeEnviados>(conPagina(`${raiz(tenantId)}/comunicados/enviados`, pagina)),

  /** GET comunicados/enviados/:id — quién lo leyó, quién confirmó y quién no. */
  acuses: (tenantId: string, id: string, filtro: { estado?: EstadoDeAcuse; pagina?: number } = {}) =>
    pedir<AcusesDeComunicado>(
      conPagina(`${raiz(tenantId)}/comunicados/enviados/${encodeURIComponent(id)}`, filtro.pagina, {
        estado: filtro.estado,
      }),
    ),

  /** POST comunicados — multipart: `titulo`, `cuerpo`, `pideConfirmacion`, `destinos` (JSON) y `archivos` (0-5). */
  mandar: (tenantId: string, datos: DatosDeComunicado) => {
    const fd = new FormData();
    fd.append('titulo', datos.titulo);
    fd.append('cuerpo', datos.cuerpo);
    fd.append('pideConfirmacion', datos.pideConfirmacion ? 'true' : 'false');
    fd.append('destinos', JSON.stringify(datos.destinos));
    for (const a of datos.archivos) fd.append('archivos', a, a.name);
    return pedirMultipart<ResumenDeEnvio>(`${raiz(tenantId)}/comunicados`, fd);
  },

  /**
   * GET comunicados/:id/adjuntos/:adjuntoId. Un `<a href>` no manda el token: el adjunto se baja como blob
   * (con `fetch` autenticado) y se entrega con su nombre.
   */
  descargarAdjunto: async (tenantId: string, comunicadoId: string, adjunto: Pick<AdjuntoDeComunicado, 'id' | 'nombre'>) => {
    const token = sesion.token();
    const res = await fetch(
      `${BASE}${raiz(tenantId)}/comunicados/${encodeURIComponent(comunicadoId)}/adjuntos/${encodeURIComponent(adjunto.id)}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' },
    );
    if (res.status === 401) {
      sesion.cerrar();
      throw new NoAutenticado();
    }
    if (!res.ok) throw await errorDeRespuesta(res);
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = adjunto.nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};

/* ══════════════════════════════════════════════════════════════════════════
   MENSAJES DIRECTOS
   ══════════════════════════════════════════════════════════════════════════ */

export interface Contraparte {
  id: string;
  nombre: string;
  /** «Madre de Ana López» (maestro) o «Matemáticas de 3.º A» (familia). */
  detalle: string;
}

export interface ConversacionDeLista {
  id: string;
  contraparte: Contraparte;
  ultimo: {
    extracto: string;
    creadoEn: string;
    /** Lo escribí yo: lleva palomitas. */
    mio: boolean;
    /** Lo escribí yo y ya lo leyó la otra persona. */
    visto: boolean;
  } | null;
  noLeidos: number;
}

export interface ListaDeConversaciones {
  /** En TODAS mis conversaciones, no solo en esta página. */
  totalNoLeidos: number;
  total: number;
  pagina: number;
  porPagina: number;
  items: ConversacionDeLista[];
}

export interface Contacto {
  id: string;
  nombre: string;
  detalle: string;
  /** La conversación que ya hay con esta persona, o `null` si aún no se han escrito. */
  conversacionId: string | null;
}

export interface ContactosDisponibles {
  contactos: Contacto[];
  /** Familias de mis alumnos que aún no tienen cuenta (solo el maestro las ve contadas). */
  sinCuenta: number;
}

export interface MensajeDeServidor {
  id: string;
  /** Lo escribí yo. */
  mio: boolean;
  cuerpo: string;
  creadoEn: string;
  /** Cuándo lo leyó la otra persona (en un mensaje mío, el «visto»). */
  leidoEn: string | null;
}

export interface ConversacionAbierta {
  conversacion: {
    id: string;
    contraparte: Contraparte;
    puedeEscribir: boolean;
    /** Por qué no puedo escribir (la escuela conserva el historial pero el vínculo terminó). */
    motivoBloqueo: string | null;
    /** El aviso fijo: la escuela conserva la conversación. */
    avisoEscuela: string;
  };
  /** Cronológico ascendente. */
  mensajes: MensajeDeServidor[];
  /** Hay mensajes más antiguos que los de esta página. */
  hayMas: boolean;
}

export const conversacionesApi = {
  /** GET conversaciones/contactos — a quién puedo escribirle. */
  contactos: (tenantId: string) => pedir<ContactosDisponibles>(`${raiz(tenantId)}/conversaciones/contactos`),

  /** GET conversaciones/resumen — para la insignia del menú. */
  resumen: (tenantId: string) => pedir<{ noLeidos: number }>(`${raiz(tenantId)}/conversaciones/resumen`),

  /** GET conversaciones — la más reciente primero. */
  lista: (tenantId: string, pagina?: number) =>
    pedir<ListaDeConversaciones>(conPagina(`${raiz(tenantId)}/conversaciones`, pagina)),

  /** GET conversaciones/:id — `antes` es el id del mensaje más antiguo que ya tengo. */
  abrir: (tenantId: string, id: string, antes?: string) =>
    pedir<ConversacionAbierta>(
      conPagina(`${raiz(tenantId)}/conversaciones/${encodeURIComponent(id)}`, undefined, { antes }),
    ),

  /** POST conversaciones — empieza (o reutiliza) la conversación con su primer mensaje. */
  iniciar: (tenantId: string, datos: { contraparteId: string; cuerpo: string; clienteId: string }) =>
    pedir<{ conversacionId: string; mensaje: MensajeDeServidor }>(`${raiz(tenantId)}/conversaciones`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** POST conversaciones/:id/mensajes — idempotente por `clienteId`: reintentar con el mismo no duplica. */
  enviar: (tenantId: string, id: string, datos: { cuerpo: string; clienteId: string }) =>
    pedir<MensajeDeServidor>(`${raiz(tenantId)}/conversaciones/${encodeURIComponent(id)}/mensajes`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  /** POST conversaciones/:id/leido — marca como leídos los de la otra persona. */
  marcarLeido: (tenantId: string, id: string) =>
    pedir<{ marcados: number }>(`${raiz(tenantId)}/conversaciones/${encodeURIComponent(id)}/leido`, {
      method: 'POST',
    }),

  /** POST conversaciones/:id/ocultar — la oculto solo para mí. */
  ocultar: (tenantId: string, id: string) =>
    pedir<{ ok: true }>(`${raiz(tenantId)}/conversaciones/${encodeURIComponent(id)}/ocultar`, { method: 'POST' }),

  /** POST conversaciones/:id/mensajes/:mensajeId/ocultar — un mensaje, solo para mí. */
  ocultarMensaje: (tenantId: string, id: string, mensajeId: string) =>
    pedir<{ ok: true }>(
      `${raiz(tenantId)}/conversaciones/${encodeURIComponent(id)}/mensajes/${encodeURIComponent(mensajeId)}/ocultar`,
      { method: 'POST' },
    ),

  /** POST conversaciones/:id/reportar — lo único que deja a la dirección abrir la conversación. */
  reportar: (tenantId: string, id: string, descripcion: string) =>
    pedir<{ id: string; creadoEn: string; yaReportada: boolean }>(
      `${raiz(tenantId)}/conversaciones/${encodeURIComponent(id)}/reportar`,
      { method: 'POST', body: JSON.stringify({ descripcion }) },
    ),
};

/* ══════════════════════════════════════════════════════════════════════════
   CONVERSACIONES REPORTADAS (dirección y rectoría)
   ══════════════════════════════════════════════════════════════════════════ */

export type EstadoDeReporte = 'ABIERTO' | 'ATENDIDO';

export interface ReporteDeConversacion {
  id: string;
  conversacionId: string;
  origen: OrigenReporteConversacion;
  reportadoPor: {
    /** «Alerta automática» si no lo reportó una persona. */
    nombre: string;
    lado: LadoConversacion | null;
  };
  descripcion: string;
  creadoEn: string;
  estado: EstadoDeReporte;
  docente: { id: string; nombre: string };
  familia: { id: string; nombre: string };
  /** Cuántas veces la dirección ha abierto esta conversación por este reporte. */
  revisiones: number;
}

export interface ListaDeReportes {
  total: number;
  pagina: number;
  porPagina: number;
  /** El servidor leyó el tope de reportes: puede haber más antiguos que no se ven. */
  recortado: boolean;
  items: ReporteDeConversacion[];
}

export interface MensajeRevisado {
  id: string;
  lado: LadoConversacion;
  cuerpo: string;
  creadoEn: string;
  leidoEn: string | null;
  ocultoPorDocente: boolean;
  ocultoPorFamilia: boolean;
}

export interface RevisionDeConversacion {
  reporte: {
    id: string;
    conversacionId: string;
    origen: OrigenReporteConversacion;
    lado: LadoConversacion | null;
    descripcion: string;
    creadoEn: string;
    estado: EstadoDeReporte;
  };
  conversacion: {
    id: string;
    docente: { id: string; nombre: string };
    familia: { id: string; nombre: string };
  };
  /** TODOS, también los que alguno de los lados ocultó. */
  mensajes: MensajeRevisado[];
  /** Hubo más mensajes de los que se entregan. */
  truncado: boolean;
  /** La huella de esta apertura: quedó registrada con quién, cuándo y cuál conversación. */
  revision: { id: string; creadoEn: string };
}

export const reportadasApi = {
  /** GET conversaciones-reportadas?estado= — no trae ningún mensaje. */
  lista: (tenantId: string, estado: EstadoDeReporte, pagina?: number) =>
    pedir<ListaDeReportes>(conPagina(`${raiz(tenantId)}/conversaciones-reportadas`, pagina, { estado })),

  /** POST conversaciones-reportadas/:id/revisar — abre la conversación y deja la huella en la bitácora. */
  revisar: (tenantId: string, reporteId: string) =>
    pedir<RevisionDeConversacion>(
      `${raiz(tenantId)}/conversaciones-reportadas/${encodeURIComponent(reporteId)}/revisar`,
      { method: 'POST' },
    ),

  /** POST conversaciones-reportadas/:id/cerrar — ya se atendió; la conversación deja de abrirse. */
  cerrar: (tenantId: string, reporteId: string, descripcion?: string) =>
    pedir<{ id: string; estado: 'ATENDIDO' }>(
      `${raiz(tenantId)}/conversaciones-reportadas/${encodeURIComponent(reporteId)}/cerrar`,
      { method: 'POST', body: JSON.stringify(descripcion ? { descripcion } : {}) },
    ),
};
