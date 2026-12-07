/**
 * Cliente del asistente de estructura (alta sin código, bloque 2, 07-12-2026). Vive aparte para no engordar
 * `lib/api.ts`. Las formas salen de los `return` de `apps/api/src/asistente/asistente.service.ts`.
 */
import type { NivelEscolar } from '@escuela/dominio';
import { BASE, ErrorApi, NoAutenticado, pedir, sesion } from './api';

const raiz = (tenantId: string) => `/tenants/${encodeURIComponent(tenantId)}/asistente`;
const json = (metodo: string, cuerpo?: unknown): RequestInit => ({
  method: metodo,
  body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
});

export interface AjusteDeGradoWeb {
  grado: number;
  gruposPorGrado?: number | null;
  cupo?: number | null;
}

export interface NivelDeEstructura {
  nivel: NivelEscolar;
  grados: number;
  gruposPorGrado?: number | null;
  cupo?: number | null;
  turno?: string | null;
  porGrado?: AjusteDeGradoWeb[] | null;
}

export interface EstadoDelAsistente {
  ciclo: { id: string; nombre: string } | null;
  niveles: number;
  grupos: number;
  materiasDeGrado: number;
  carga: { celdas: number; cursos: number; conTitular: number };
  /** Personal activo sin contar la administración (que ya existe desde el alta). */
  personal: number;
  alumnos: number;
  /** Paso «Cobro» (bloque 4): planes del ciclo con precio y cargos que ya nacieron de ellos. */
  cobro?: { planesConPrecio: number; cargos: number };
}

/* ── Plan de cobro por nivel (bloque 4). Rutas de colegiaturas: `apps/api/src/escuela/plan-cobro.service.ts`. ── */

export type RecargoModoWeb = 'NINGUNO' | 'FIJO' | 'PORCENTAJE';

export interface CargoDelPlanWeb {
  tipo: 'INSCRIPCION' | 'COLEGIATURA';
  periodo: string;
  vence: string;
  montoCentavos: number;
  numero: number;
}

export interface PlanDeCobroWeb {
  id: string;
  nivel: NivelEscolar;
  inscripcionCentavos: number;
  inscripcionVence: string | null;
  colegiaturas: number;
  colegiaturaCentavos: number;
  diaVencimiento: number;
  mesInicio: number;
  recargoModo: RecargoModoWeb;
  recargoValor: number;
  recargoDiasGracia: number;
  prontoPagoBps: number;
  prontoPagoDias: number;
  alumnosActivos: number;
  calendario: CargoDelPlanWeb[];
  ejemplo: {
    hijos: number;
    inscripcionCentavos: number;
    colegiaturaMensualCentavos: number;
    colegiaturas: number;
    totalCicloCentavos: number;
    ahorroProntoPagoCentavos: number;
  };
}

export interface PlanesDeCobro {
  ciclo: { id: string; nombre: string; inicia: string };
  planes: PlanDeCobroWeb[];
}

export interface CargosQueFaltan {
  confirmado: boolean;
  creados: number;
  alumnos: number;
  porNivel: Array<{ nivel: NivelEscolar; alumnos: number; cargos: number; totalCentavos: number }>;
  sinPlan: number;
}

const colegiaturas = (tenantId: string) => `/tenants/${encodeURIComponent(tenantId)}/colegiaturas`;

export const planCobro = {
  planes: (t: string) => pedir<PlanesDeCobro>(`${colegiaturas(t)}/planes`),
  guardar: (t: string, planId: string, cambios: Partial<PlanDeCobroWeb>) =>
    pedir<PlanDeCobroWeb>(`${colegiaturas(t)}/planes/${encodeURIComponent(planId)}`, json('PATCH', cambios)),
  faltantes: (t: string, confirmar: boolean) =>
    pedir<CargosQueFaltan>(`${colegiaturas(t)}/planes/faltantes${confirmar ? '?confirmar=1' : ''}`, json('POST')),
};

export interface GrupoPropuesto {
  nivel: NivelEscolar;
  grado: number;
  letra: string;
  cupo: number | null;
  nombre: string;
  existe: boolean;
}

export interface VistaPreviaEstructura {
  ciclo: { id: string; nombre: string };
  nuevos: number;
  existentes: number;
  niveles: Array<{ nivel: NivelEscolar; grados: number; turno: string; grupos: GrupoPropuesto[] }>;
}

export interface MateriaDelPlan {
  materiaId: string | null;
  nombre: string;
  horasSemana: number | null;
  activa: boolean;
}

export interface PlanDeMaterias {
  niveles: Array<{
    nivel: NivelEscolar;
    grados: Array<{ grado: number; propuesto: boolean; materias: MateriaDelPlan[] }>;
  }>;
}

export interface CargaDelNivel {
  ciclo: string;
  nivel: NivelEscolar;
  grupos: Array<{ id: string; nombre: string; grado: number | null; letra: string | null }>;
  materiasPorGrado: Record<number, Array<{ materiaId: string; nombre: string; horasSemana: number | null }>>;
  celdas: Array<{ grupoId: string; materiaId: string; cursoId: string; usuarioId: string | null }>;
  docentes: Array<{ id: string; nombre: string; rol: string; topeHorasSemana: number | null; horas: number }>;
}

export interface AvisoDeTope {
  usuarioId: string;
  nombre: string;
  horas: number;
  tope: number;
}

export type EstadoDeRenglon = 'nuevo' | 'existente' | 'error';

export interface Conteos {
  total: number;
  nuevos: number;
  existentes: number;
  errores: number;
}

export interface RenglonDePersonalWeb {
  fila: number;
  nombre: string;
  email: string;
  puesto: string;
  rol: string | null;
  topeHorasSemana: number | null;
  estado: EstadoDeRenglon;
  errores: string[];
}

export interface ResultadoPersonal {
  confirmado: boolean;
  conteos: Conteos;
  renglones: RenglonDePersonalWeb[];
  creados?: number;
  invitaciones?: { enviadas: number; sinEnviar: string[] };
}

export interface RenglonDeAlumnoWeb {
  fila: number;
  nombre: string;
  apellidos: string;
  curp: string;
  nivel: NivelEscolar | null;
  grado: number | null;
  letra: string;
  tutor: string;
  parentesco: string;
  correoTutor: string;
  telefonoTutor: string;
  grupo: string | null;
  familiaExistente: boolean;
  estado: EstadoDeRenglon;
  errores: string[];
}

export interface ResultadoAlumnos {
  confirmado: boolean;
  ciclo: string;
  conteos: Conteos & { familiasNuevas: number };
  renglones: RenglonDeAlumnoWeb[];
  creado?: { alumnos: number; familias: number; tutores: number; relaciones: number };
}

async function crudo(ruta: string, init: RequestInit): Promise<Response> {
  const token = sesion.token();
  const res = await fetch(`${BASE}${ruta}`, {
    ...init,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
    cache: 'no-store',
  });
  if (res.status === 401) {
    sesion.cerrar();
    throw new NoAutenticado();
  }
  if (!res.ok) {
    const c = await res.json().catch(() => ({}) as Record<string, unknown>);
    const m = (c as { message?: unknown }).message;
    throw new ErrorApi(res.status, String(Array.isArray(m) ? m.join('. ') : (m ?? `HTTP ${res.status}`)), c);
  }
  return res;
}

/** Un `<a href>` no manda el token: la plantilla se baja como blob con su nombre. */
async function bajar(ruta: string, nombre: string) {
  const res = await crudo(ruta, {});
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function subir<T>(ruta: string, archivo: File, confirmar: boolean): Promise<T> {
  const fd = new FormData();
  fd.append('archivo', archivo);
  const res = await crudo(`${ruta}${confirmar ? '?confirmar=1' : ''}`, { method: 'POST', body: fd });
  return res.json() as Promise<T>;
}

export const asistente = {
  estado: (t: string) => pedir<EstadoDelAsistente>(`${raiz(t)}/estado`),
  vistaPrevia: (t: string, niveles: NivelDeEstructura[]) =>
    pedir<VistaPreviaEstructura>(`${raiz(t)}/estructura/vista-previa`, json('POST', { niveles })),
  crearEstructura: (t: string, niveles: NivelDeEstructura[]) =>
    pedir<{ ciclo: string; creados: number; yaExistian: number }>(
      `${raiz(t)}/estructura`,
      json('POST', { niveles, confirmar: true }),
    ),
  estructura: (t: string) => pedir<{ ciclo: string; niveles: NivelDeEstructura[] }>(`${raiz(t)}/estructura`),
  estructuraAnterior: (t: string) =>
    pedir<{ ciclo: string | null; niveles: NivelDeEstructura[] }>(`${raiz(t)}/estructura/ciclo-anterior`),
  materias: (t: string) => pedir<PlanDeMaterias>(`${raiz(t)}/materias`),
  guardarMaterias: (
    t: string,
    nivel: NivelEscolar,
    grados: Array<{ grado: number; materias: Array<Pick<MateriaDelPlan, 'nombre' | 'horasSemana' | 'activa'>> }>,
  ) =>
    pedir<{ guardadas: number; materiasNuevas: number; apagadas: number }>(
      `${raiz(t)}/materias`,
      json('PUT', { nivel, grados }),
    ),
  carga: (t: string, nivel: NivelEscolar) =>
    pedir<CargaDelNivel>(`${raiz(t)}/carga?nivel=${encodeURIComponent(nivel)}`),
  guardarCarga: (
    t: string,
    nivel: NivelEscolar,
    celdas: Array<{ grupoId: string; materiaId: string; usuarioId: string | null }>,
  ) =>
    pedir<{ cursosCreados: number; asignados: number; sinCambio: number; avisos: AvisoDeTope[] }>(
      `${raiz(t)}/carga`,
      json('PUT', { nivel, celdas }),
    ),
  cargaAnterior: (t: string, nivel: NivelEscolar) =>
    pedir<{ ciclo: string | null; celdas: Array<{ grupoId: string; materiaId: string; usuarioId: string }> }>(
      `${raiz(t)}/carga/ciclo-anterior?nivel=${encodeURIComponent(nivel)}`,
    ),
  plantillaPersonal: (t: string) => bajar(`${raiz(t)}/personal/plantilla`, 'plantilla-personal.xlsx'),
  importarPersonal: (t: string, archivo: File, confirmar: boolean) =>
    subir<ResultadoPersonal>(`${raiz(t)}/personal/importar`, archivo, confirmar),
  plantillaAlumnos: (t: string) => bajar(`${raiz(t)}/alumnos/plantilla`, 'plantilla-alumnos.xlsx'),
  importarAlumnos: (t: string, archivo: File, confirmar: boolean) =>
    subir<ResultadoAlumnos>(`${raiz(t)}/alumnos/importar`, archivo, confirmar),
};
