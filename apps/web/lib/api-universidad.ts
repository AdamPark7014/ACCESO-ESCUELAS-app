/**
 * Cliente del bloque 5 (universidad): periodos lectivos, oferta de secciones, planes de estudio, citas, bloqueos e
 * inscripción del alumno. Vive aparte para no engordar `lib/api.ts`. Las formas salen de los `return` de
 * `apps/api/src/escuela/universidad/*.service.ts`. Las fechas viajan como ISO.
 */
import { pedir } from './api';
import { fechaCorta, fechaMedia, minutosDelDia } from './reloj';

const raiz = (tenantId: string) => `/tenants/${encodeURIComponent(tenantId)}`;
const uni = (tenantId: string) => `${raiz(tenantId)}/universidad`;
const json = (metodo: string, cuerpo?: unknown): RequestInit => ({
  method: metodo,
  body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
});

export type EstadoSeccion = 'PROPUESTA' | 'APROBADA' | 'PUBLICADA' | 'CANCELADA';
export type MotivoBloqueo = 'ADEUDO' | 'DOCUMENTOS' | 'ACADEMICO' | 'OTRO';

export interface BloqueHorario {
  dia: number;
  inicio: string;
  fin: string;
  aula?: string | null;
}

export interface PeriodoLectivo {
  id: string;
  cicloId: string;
  nombre: string;
  clave: string;
  inicia: string;
  termina: string;
  inscripcionAbre: string;
  inscripcionCierra: string;
  altasBajasCierra: string;
  creditosMax: number;
  ciclo?: { id: string; nombre: string };
  secciones?: number;
  citas?: number;
  porEstado?: Partial<Record<EstadoSeccion, number>>;
}

export interface DatosPeriodo {
  nombre: string;
  clave: string;
  inicia: string;
  termina: string;
  inscripcionAbre: string;
  inscripcionCierra: string;
  altasBajasCierra: string;
  creditosMax: number;
}

export interface SeccionDeOferta {
  id: string;
  nombre: string;
  nrc: string | null;
  estado: EstadoSeccion;
  creditos: number | null;
  cupoMin: number | null;
  cupoMax: number | null;
  periodoId: string;
  materiaId: string | null;
  materia: { id: string; nombre: string; clave: string | null } | null;
  docente: { id: string; nombre: string } | null;
  horario: BloqueHorario[];
  inscritos: number;
}

export interface DatosSeccion {
  materiaId?: string;
  nrc?: string | null;
  docenteUsuarioId?: string | null;
  cupoMin?: number | null;
  cupoMax?: number | null;
  creditos?: number | null;
  horario?: BloqueHorario[];
}

export interface PrecioCredito {
  ciclo: { id: string; nombre: string } | null;
  planCobroId: string | null;
  precioCreditoCentavos: number;
  carreras: Array<{ id: string; nombre: string; clave: string; precioCreditoCentavos: number | null }>;
}

export const ofertaUniversidad = {
  periodos: (t: string) => pedir<PeriodoLectivo[]>(`${uni(t)}/periodos`),
  crearPeriodo: (t: string, d: DatosPeriodo) => pedir<PeriodoLectivo>(`${uni(t)}/periodos`, json('POST', d)),
  editarPeriodo: (t: string, id: string, d: Partial<DatosPeriodo>) =>
    pedir<PeriodoLectivo>(`${uni(t)}/periodos/${id}`, json('PATCH', d)),
  secciones: (t: string, periodoId: string) =>
    pedir<{ periodo: PeriodoLectivo; secciones: SeccionDeOferta[] }>(`${uni(t)}/periodos/${periodoId}/secciones`),
  crearSeccion: (t: string, periodoId: string, d: DatosSeccion) =>
    pedir<SeccionDeOferta>(`${uni(t)}/periodos/${periodoId}/secciones`, json('POST', d)),
  editarSeccion: (t: string, id: string, d: DatosSeccion) => pedir<SeccionDeOferta>(`${uni(t)}/secciones/${id}`, json('PATCH', d)),
  borrarSeccion: (t: string, id: string) => pedir<{ borrada: true }>(`${uni(t)}/secciones/${id}`, json('DELETE')),
  copiar: (t: string, periodoId: string, desdePeriodoId: string, confirmar: boolean) =>
    pedir<{ confirmado: boolean; secciones: number; repetidas: number }>(
      `${uni(t)}/periodos/${periodoId}/copiar`,
      json('POST', { desdePeriodoId, confirmar }),
    ),
  aprobar: (t: string, periodoId: string, ids?: string[]) =>
    pedir<{ movidas: number }>(`${uni(t)}/periodos/${periodoId}/aprobar`, json('POST', { ids })),
  publicar: (t: string, periodoId: string, ids?: string[]) =>
    pedir<{ movidas: number }>(`${uni(t)}/periodos/${periodoId}/publicar`, json('POST', { ids })),
  cerrarBajoMinimo: (t: string, periodoId: string, confirmar: boolean) =>
    pedir<{ confirmado: boolean; secciones: SeccionDeOferta[]; alumnos: number }>(
      `${uni(t)}/periodos/${periodoId}/cerrar-bajo-minimo`,
      json('POST', { confirmar }),
    ),
  catalogo: (t: string) =>
    pedir<{ docentes: Array<{ id: string; nombre: string }>; materias: Array<{ id: string; nombre: string; clave: string | null }> }>(
      `${uni(t)}/catalogo-oferta`,
    ),
  precioCredito: (t: string) => pedir<PrecioCredito>(`${uni(t)}/precio-credito`),
  guardarPrecioCredito: (
    t: string,
    d: { precioCreditoCentavos?: number; carreras?: Array<{ id: string; precioCreditoCentavos: number | null }> },
  ) => pedir<PrecioCredito>(`${uni(t)}/precio-credito`, json('PATCH', d)),
};

/* ── Planes de estudio ─────────────────────────────────────────────────── */

export interface ResumenPlan {
  id: string;
  clave: string;
  nombre: string;
  vigente: boolean;
  programa: { id: string; clave: string; nombre: string };
  materias: number;
  creditos: number;
  semestres: number;
  alumnos: number;
}

export interface MateriaEnPlan {
  id: string;
  semestre: number;
  creditos: number;
  horasSemana: number | null;
  obligatoria: boolean;
  materia: { id: string; nombre: string; clave: string | null };
  prerrequisitos: Array<{ id: string; nombre: string; clave: string | null }>;
}

export interface DetallePlan {
  id: string;
  clave: string;
  nombre: string;
  vigente: boolean;
  programa: { id: string; clave: string; nombre: string };
  materias: MateriaEnPlan[];
}

export interface DatosMateriaPlan {
  materiaId: string;
  semestre: number;
  creditos: number;
  horasSemana?: number | null;
  obligatoria?: boolean;
  prerrequisitos?: string[];
}

export const planesDeEstudio = {
  listar: (t: string) => pedir<ResumenPlan[]>(`${uni(t)}/planes`),
  detalle: (t: string, id: string) => pedir<DetallePlan>(`${uni(t)}/planes/${id}`),
  crear: (t: string, d: { programaId: string; clave: string; nombre: string }) =>
    pedir<{ id: string }>(`${uni(t)}/planes`, json('POST', d)),
  editar: (t: string, id: string, d: { nombre?: string; vigente?: boolean }) =>
    pedir<{ id: string }>(`${uni(t)}/planes/${id}`, json('PATCH', d)),
  guardarMateria: (t: string, id: string, d: DatosMateriaPlan) =>
    pedir<DetallePlan>(`${uni(t)}/planes/${id}/materias`, json('PUT', d)),
  quitarMateria: (t: string, id: string, materiaId: string) =>
    pedir<DetallePlan>(`${uni(t)}/planes/${id}/materias/${materiaId}`, json('DELETE')),
};

/* ── Citas y bloqueos ──────────────────────────────────────────────────── */

export interface BloqueoActivo {
  id: string;
  alumnoId?: string;
  motivo: MotivoBloqueo;
  descripcion: string;
  automatico: boolean;
  creadoEn?: string;
}

export interface AlumnoConCita {
  id: string;
  nombre: string;
  carrera: { id: string; clave: string; nombre: string } | null;
  plan: string | null;
  creditosAcreditados: number;
  cita: { abre: string; cierra: string | null } | null;
  bloqueos: BloqueoActivo[];
}

export interface CitasDelPeriodo {
  periodo: PeriodoLectivo;
  alumnos: AlumnoConCita[];
  resumen: { alumnos: number; conCita: number; bloqueados: number };
}

export interface DatosCitasEnLote {
  programaIds?: string[];
  desde: string;
  minutosPorTurno: number;
  alumnosPorTurno: number;
  reemplazar: boolean;
  confirmar: boolean;
}

export const citasDeInscripcion = {
  listar: (t: string, periodoId: string) => pedir<CitasDelPeriodo>(`${uni(t)}/periodos/${periodoId}/citas`),
  enLote: (t: string, periodoId: string, d: DatosCitasEnLote) =>
    pedir<{ confirmado: boolean; alumnos: number; primera: string | null; ultima: string | null; omitidos: number }>(
      `${uni(t)}/periodos/${periodoId}/citas/lote`,
      json('POST', d),
    ),
  poner: (t: string, periodoId: string, alumnoId: string, abre: string | null) =>
    pedir<{ cita: unknown }>(`${uni(t)}/periodos/${periodoId}/citas/${alumnoId}`, json('PUT', { abre })),
  bloquear: (t: string, alumnoId: string, d: { motivo: MotivoBloqueo; descripcion: string }) =>
    pedir<BloqueoActivo>(`${uni(t)}/alumnos/${alumnoId}/bloqueos`, json('POST', d)),
  liberar: (t: string, bloqueoId: string) => pedir<BloqueoActivo>(`${uni(t)}/bloqueos/${bloqueoId}/liberar`, json('POST')),
  sincronizarAdeudos: (t: string) =>
    pedir<{ revisados: number; bloqueados: number }>(`${uni(t)}/bloqueos/sincronizar-adeudos`, json('POST')),
  proyeccionDe: (t: string, alumnoId: string, periodoId?: string) =>
    pedir<ProyeccionInscripcion>(
      `${uni(t)}/alumnos/${alumnoId}/inscripcion${periodoId ? `?periodoId=${encodeURIComponent(periodoId)}` : ''}`,
    ),
  inscribirPor: (t: string, alumnoId: string, cursoId: string) =>
    pedir<ResultadoInscripcion>(`${uni(t)}/alumnos/${alumnoId}/inscripcion/${cursoId}`, json('POST')),
  bajaPor: (t: string, alumnoId: string, cursoId: string) =>
    pedir<ResultadoInscripcion>(`${uni(t)}/alumnos/${alumnoId}/inscripcion/${cursoId}`, json('DELETE')),
};

/* ── Inscripción (lo que ve el alumno) ─────────────────────────────────── */

export type MotivoRechazo =
  | 'SIN_CITA'
  | 'CITA_NO_ABRE'
  | 'CITA_CERRADA'
  | 'FUERA_DE_VENTANA'
  | 'BLOQUEO'
  | 'NO_PUBLICADA'
  | 'SIN_CUPO'
  | 'CHOQUE'
  | 'FUERA_DEL_PLAN'
  | 'PRERREQUISITO'
  | 'YA_INSCRITA'
  | 'YA_ACREDITADA'
  | 'TOPE_CREDITOS';

export interface SeccionParaInscribir {
  id: string;
  nrc: string | null;
  nombre: string;
  docente: string | null;
  creditos: number;
  cupoMax: number | null;
  inscritos: number;
  lugares: number | null;
  horario: BloqueHorario[];
  inscrita: boolean;
  rechazos: Array<{ motivo: MotivoRechazo; mensaje: string }>;
  puede: boolean;
}

export interface MateriaParaInscribir {
  materiaId: string;
  nombre: string;
  clave: string | null;
  semestre: number;
  creditos: number;
  obligatoria: boolean;
  acreditada: boolean;
  prerrequisitos: Array<{ materiaId: string; nombre: string; acreditada: boolean }>;
  secciones: SeccionParaInscribir[];
}

export interface ProyeccionConPeriodo {
  alumno: { id: string; nombre: string };
  periodo: {
    id: string;
    nombre: string;
    clave: string;
    inscripcionAbre: string;
    inscripcionCierra: string;
    altasBajasCierra: string;
    creditosMax: number;
  };
  plan: { id: string; clave: string; nombre: string } | null;
  cita: { abre: string; cierra: string | null } | null;
  ventana: { abierta: boolean; motivo: MotivoRechazo | null; mensaje: string | null };
  bajasAbiertas: boolean;
  bloqueos: BloqueoActivo[];
  inscritas: Array<{ cursoId: string; nombre: string; nrc: string | null; creditos: number; docente: string | null; horario: BloqueHorario[] }>;
  creditos: number;
  poliza: { precioCreditoCentavos: number; estimadoCentavos: number };
  materias: MateriaParaInscribir[];
}

export type ProyeccionInscripcion = ProyeccionConPeriodo | { periodo: null; mensaje: string };

export interface ResultadoInscripcion {
  inscrita?: boolean;
  baja?: boolean;
  poliza: {
    creditos: number;
    precioCreditoCentavos: number;
    totalCentavos: number;
    pendienteCentavos: number;
    saldoAFavorCentavos: number;
  } | null;
}

export const miInscripcion = {
  ver: (t: string) => pedir<ProyeccionInscripcion>(`${raiz(t)}/mi-aula/inscripcion`),
  inscribir: (t: string, cursoId: string) => pedir<ResultadoInscripcion>(`${raiz(t)}/mi-aula/inscripcion/${cursoId}`, json('POST')),
  baja: (t: string, cursoId: string) => pedir<ResultadoInscripcion>(`${raiz(t)}/mi-aula/inscripcion/${cursoId}`, json('DELETE')),
};

/* ── Utilidades de pantalla (puras, con prueba) ────────────────────────── */

export const DIAS_CORTOS = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

/** «08:05» → «8:05». La única forma de escribir una hora en las pantallas de universidad: 24 h, sin cero inicial. */
export function horaSinCero(hhmm: string): string {
  return hhmm.replace(/^0(\d)/, '$1');
}

/** «5 dic 2026 · 13:05»: una fecha con hora (la cita) en hora del colegio, en el mismo formato de los horarios. */
export function fechaYHora24(iso: string): string {
  const m = minutosDelDia(iso);
  const hhmm = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return `${fechaCorta(iso)} · ${horaSinCero(hhmm)}`;
}

/** «Lun y Mié 8:00–9:30 · Vie 10:00–11:00». Agrupa los días que comparten horas. */
export function horarioLegible(bloques: BloqueHorario[]): string {
  if (!bloques.length) return 'Sin horario';
  const porHoras = new Map<string, number[]>();
  for (const b of bloques) {
    const k = `${b.inicio}–${b.fin}`;
    porHoras.set(k, [...(porHoras.get(k) ?? []), b.dia]);
  }
  return [...porHoras.entries()]
    .map(([horas, dias]) => {
      const nombres = [...new Set(dias)].sort((a, b) => a - b).map((d) => DIAS_CORTOS[d] ?? `Día ${d}`);
      const lista = nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}` : nombres[0];
      const [ini, fin] = horas.split('–');
      return `${lista} ${horaSinCero(ini!)}–${horaSinCero(fin!)}`;
    })
    .join(' · ');
}

export const ESTADO_SECCION: Record<EstadoSeccion, { texto: string; color: 'default' | 'info' | 'success' | 'error' }> = {
  PROPUESTA: { texto: 'Propuesta', color: 'default' },
  APROBADA: { texto: 'Aprobada', color: 'info' },
  PUBLICADA: { texto: 'Publicada', color: 'success' },
  CANCELADA: { texto: 'Cancelada', color: 'error' },
};

export const MOTIVO_BLOQUEO: Record<MotivoBloqueo, string> = {
  ADEUDO: 'Adeudo',
  DOCUMENTOS: 'Documentos',
  ACADEMICO: 'Académico',
  OTRO: 'Otro',
};

/** Lo que le falta a una sección para poder publicarse (lo mismo que exige la API). */
export function faltanParaPublicar(s: Pick<SeccionDeOferta, 'nrc' | 'horario' | 'cupoMax' | 'creditos'>): string[] {
  const f: string[] = [];
  if (!s.nrc) f.push('NRC');
  if (!s.horario.length) f.push('horario');
  if (s.cupoMax == null) f.push('cupo máximo');
  if (s.creditos == null) f.push('créditos');
  return f;
}

/** Fecha ISO → valor de un `<input type="datetime-local">` en hora de la Ciudad de México. */
export function aEntradaLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? '00';
  return `${v('year')}-${v('month')}-${v('day')}T${v('hour')}:${v('minute')}`;
}

/** Valor de `datetime-local` (hora de la Ciudad de México, sin horario de verano desde 2022) → ISO. */
export function deEntradaLocal(valor: string): string {
  return new Date(`${valor}:00-06:00`).toISOString();
}

/** «5–12 de diciembre de 2026» si caen en el mismo mes; si no, «28 de noviembre de 2026 al 12 de enero de 2027». */
export function rangoDeFechas(desde: string, hasta: string): string {
  const a = fechaMedia(desde);
  const b = fechaMedia(hasta);
  if (a === b) return a;
  const [diaA, ...restoA] = a.split(' de ');
  const restoB = b.split(' de ').slice(1);
  return restoA.join(' de ') === restoB.join(' de ') ? `${diaA}–${b}` : `${a} al ${b}`;
}
