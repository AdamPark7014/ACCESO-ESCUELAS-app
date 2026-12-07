/**
 * Cliente del constructor de curso por unidades (Tanda 2, 07-12-2026). Vive aparte para no engordar `lib/api.ts`.
 * Las formas salen de los `return` de `apps/api/src/escuela/unidades.service.ts`. Las fechas viajan como ISO.
 */
import { pedir } from './api';

const raiz = (tenantId: string) => `/tenants/${encodeURIComponent(tenantId)}`;
const json = (metodo: string, cuerpo?: unknown): RequestInit => ({
  method: metodo,
  body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
});

export type EstadoUnidad = 'BORRADOR' | 'PROGRAMADA' | 'PUBLICADA';
export type TipoElemento = 'TAREA' | 'MATERIAL';
export type NivelIA = 'SIN_IA' | 'IDEAS' | 'EDICION' | 'LIBRE';

export interface ElementoDeUnidad {
  tipo: TipoElemento;
  id: string;
  titulo: string;
  clase: 'TAREA' | 'CUESTIONARIO' | 'MATERIAL';
  venceEn: string | null;
  abreEn: string | null;
  orden: number;
  preguntas?: number | null;
  formato?: string | null;
  nivelIA?: NivelIA | null;
}

export interface UnidadDelCurso {
  id: string;
  titulo: string;
  orden: number;
  iniciaEn: string | null;
  terminaEn: string | null;
  pesoPct: number | null;
  publicaEn: string | null;
  estado: EstadoUnidad;
  elementos: ElementoDeUnidad[];
}

export interface ArmadoDelCurso {
  curso: {
    id: string;
    nombre: string;
    grupo: { id: string; nombre: string } | null;
    materia: { id: string; nombre: string } | null;
    plantilla: { id: string; nombre: string } | null;
  };
  alumnos: number;
  zona: string;
  unidades: UnidadDelCurso[];
  sinUnidad: ElementoDeUnidad[];
}

export interface ResultadoMover {
  ok: true;
  titulo: string;
  unidadId: string | null;
  nuevaFecha: string | null;
  visibilidad: 'IGUAL' | 'SE_OCULTA' | 'SE_MUESTRA';
  avisados: number;
}

export interface PreviaCambioDeFecha {
  tareaId: string;
  titulo: string;
  venceEn: string | null;
  alumnos: number;
  entregaron: number;
  prorrogas: number;
}

export interface UnidadDePlantilla {
  titulo: string;
  pesoPct: number | null;
  semanas: number | null;
}

export interface PlantillaCurso {
  id: string;
  nombre: string;
  materiaId: string | null;
  materia?: { id: string; nombre: string } | null;
  unidades: UnidadDePlantilla[];
  actualizadoEn: string;
  _count?: { cursos: number };
}

export interface CamposUnidad {
  titulo?: string;
  iniciaEn?: string | null;
  terminaEn?: string | null;
  pesoPct?: number | null;
}

export const unidadesCurso = {
  armado: (tenantId: string, cursoId: string) =>
    pedir<ArmadoDelCurso>(`${raiz(tenantId)}/cursos/${encodeURIComponent(cursoId)}/constructor`),
  crear: (tenantId: string, cursoId: string, campos: CamposUnidad) =>
    pedir<UnidadDelCurso>(`${raiz(tenantId)}/cursos/${encodeURIComponent(cursoId)}/unidades`, json('POST', campos)),
  editar: (tenantId: string, unidadId: string, campos: CamposUnidad) =>
    pedir<UnidadDelCurso>(`${raiz(tenantId)}/unidades/${encodeURIComponent(unidadId)}`, json('PATCH', campos)),
  borrar: (tenantId: string, unidadId: string) =>
    pedir<{ borrada: string; movidos: number }>(`${raiz(tenantId)}/unidades/${encodeURIComponent(unidadId)}`, json('DELETE')),
  ordenar: (tenantId: string, cursoId: string, ids: string[]) =>
    pedir<{ ok: true }>(`${raiz(tenantId)}/cursos/${encodeURIComponent(cursoId)}/unidades/orden`, json('PUT', { ids })),
  publicar: (tenantId: string, unidadId: string, cuando: string | null) =>
    pedir<{ unidad: { id: string; publicaEn: string | null; estado: EstadoUnidad }; alumnos: number; avisos: number }>(
      `${raiz(tenantId)}/unidades/${encodeURIComponent(unidadId)}/publicar`,
      json('POST', { cuando }),
    ),
  despublicar: (tenantId: string, unidadId: string) =>
    pedir<{ unidad: { id: string; estado: EstadoUnidad } }>(`${raiz(tenantId)}/unidades/${encodeURIComponent(unidadId)}/despublicar`, json('POST')),
  mover: (
    tenantId: string,
    cursoId: string,
    datos: { tipo: TipoElemento; id: string; unidadId: string | null; indice: number; ajustarFecha?: boolean },
  ) => pedir<ResultadoMover>(`${raiz(tenantId)}/cursos/${encodeURIComponent(cursoId)}/mover`, json('POST', datos)),
  cambiarFecha: (tenantId: string, tareaId: string, venceEn: string, avisar: boolean) =>
    pedir<{ tareaId: string; titulo: string; antes: string | null; venceEn: string | null; avisados: number }>(
      `${raiz(tenantId)}/tareas/${encodeURIComponent(tareaId)}/cambiar-fecha`,
      json('POST', { venceEn, avisar }),
    ),
  previaDeFecha: (tenantId: string, tareaId: string) =>
    pedir<PreviaCambioDeFecha>(`${raiz(tenantId)}/tareas/${encodeURIComponent(tareaId)}/cambio-de-fecha`),

  plantillas: (tenantId: string, materiaId?: string) =>
    pedir<PlantillaCurso[]>(
      `${raiz(tenantId)}/plantillas-curso${materiaId ? `?materiaId=${encodeURIComponent(materiaId)}` : ''}`,
    ),
  crearPlantilla: (tenantId: string, datos: { nombre: string; materiaId?: string | null; unidades: UnidadDePlantilla[] }) =>
    pedir<PlantillaCurso>(`${raiz(tenantId)}/plantillas-curso`, json('POST', datos)),
  editarPlantilla: (tenantId: string, id: string, datos: { nombre?: string; unidades?: UnidadDePlantilla[] }) =>
    pedir<PlantillaCurso>(`${raiz(tenantId)}/plantillas-curso/${encodeURIComponent(id)}`, json('PATCH', datos)),
  borrarPlantilla: (tenantId: string, id: string) =>
    pedir<{ borrada: string }>(`${raiz(tenantId)}/plantillas-curso/${encodeURIComponent(id)}`, json('DELETE')),
  aplicarPlantilla: (tenantId: string, cursoId: string, plantillaId: string) =>
    pedir<{ creadas: number; actualizadas: number }>(
      `${raiz(tenantId)}/cursos/${encodeURIComponent(cursoId)}/aplicar-plantilla`,
      json('POST', { plantillaId }),
    ),
  guardarComoPlantilla: (tenantId: string, cursoId: string, nombre: string) =>
    pedir<PlantillaCurso>(
      `${raiz(tenantId)}/cursos/${encodeURIComponent(cursoId)}/guardar-como-plantilla`,
      json('POST', { nombre }),
    ),
};
