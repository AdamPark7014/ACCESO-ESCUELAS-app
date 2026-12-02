import type { NivelEscolar } from '@escuela/dominio';
import type { AlumnoParaEnrolar, NivelDeAccesoConAsignados } from '../../../lib/api';

/**
 * El padrón de la pantalla de acceso: de la respuesta del API a filas de tabla.
 *
 * Todo lo de este archivo es puro. Nada pide nada. Esa es la idea: el estado
 * del rostro de doscientos alumnos se calcula con lo que YA vino en
 * `GET /alumnos`, no con una petición por alumno.
 *
 * ── Por qué el estado se deriva y no se pregunta ──
 *
 * El veredicto de verdad es `GET /alumnos/:id/consentimiento-facial`, uno por
 * alumno. Pedirlo para toda la lista son 202 peticiones contra un techo de 120
 * por minuto: la pantalla anterior lo hacía y se autolimitaba (ver la cabecera
 * del bloque P3-ACCESO en `lib/api.ts`).
 *
 * Lo que sí llega gratis en el padrón es el espejo que el servidor mantiene en
 * `Persona`: `consintioBiometricos` (que `ConsentimientoService` pone y quita
 * al otorgar y revocar), `rostroEnroladoEn` y `rostroCicloId`. Con eso se
 * pinta la lista.
 *
 * **El espejo no es el veredicto** y la pantalla no finge que lo sea. No sabe
 * de avisos de privacidad desactualizados, ni de autorizaciones dadas por un
 * medio que no vale para biométricos, ni de tutores sin facultad. Por eso:
 *
 *  - la columna se titula «según el registro del colegio»,
 *  - el flujo de enrolamiento pide el veredicto de verdad del alumno elegido,
 *  - y la decisión final la sigue tomando el 403 del servidor, que vuelve a
 *    comprobarlo todo antes de tocar a Hikvision.
 */

export type EstadoRostro = 'AL_DIA' | 'PENDIENTE' | 'SIN_AUTORIZACION' | 'BAJA';

/** Orden por gravedad, no alfabético: al ordenar sube lo que hay que atender. */
const GRAVEDAD: Record<EstadoRostro, number> = {
  SIN_AUTORIZACION: 0,
  PENDIENTE: 1,
  AL_DIA: 2,
  BAJA: 3,
};

export interface FilaAlumno {
  id: string;
  nombre: string;
  grupoId: string;
  grupo: string;
  nivel: NivelEscolar;
  estado: EstadoRostro;
  /** El estado en una frase. Distingue «falta tomarlo» de «es de otro ciclo». */
  detalle: string;
  gravedad: number;
  credencialAlterna: boolean;
  /**
   * Preescolar sin QR ni tarjeta. La terminal facial no alcanza a un niño de
   * 1.15 m: sin credencial alterna ese alumno no puede entrar solo, tenga el
   * rostro enrolado o no.
   */
  sinAlternativaEnPreescolar: boolean;
  conNivelDeAcceso: boolean;
  activo: boolean;
  /** El alumno completo. Lo necesita el flujo de enrolamiento. */
  alumno: AlumnoParaEnrolar;
}

const NIVELES: Record<NivelEscolar, string> = {
  PREESCOLAR: 'Preescolar',
  PRIMARIA: 'Primaria',
  SECUNDARIA: 'Secundaria',
  PREPARATORIA: 'Preparatoria',
  UNIVERSIDAD: 'Universidad',
};

export function nivelLegible(nivel: NivelEscolar | string): string {
  return NIVELES[nivel as NivelEscolar] ?? nivel;
}

/** El texto de cada estado, para etiquetas y filtros. */
export const TEXTO_ESTADO: Record<EstadoRostro, string> = {
  AL_DIA: 'Rostro al día',
  PENDIENTE: 'Rostro pendiente',
  SIN_AUTORIZACION: 'Sin autorización',
  BAJA: 'Dado de baja',
};

/**
 * Construye las filas.
 *
 * `pendientes` es el conjunto de alumnos que el propio servidor devuelve en
 * `reenrolamiento-pendiente`. Se usa como fuente preferente para que el
 * recuento del aviso y el del filtro no puedan discrepar —el clásico «el aviso
 * dice 18 y el filtro enseña 19»—. Cuando ese endpoint responde 403 (le pasa
 * al DOCENTE, que sí puede ver el padrón) llega vacío y el estado se deriva
 * del ciclo: peor, pero no en blanco.
 */
export function construirPadron(params: {
  alumnos: AlumnoParaEnrolar[];
  pendientes: Set<string>;
  /** Ciclo vigente. `null` cuando no se pudo pedir la lista de pendientes. */
  cicloVigenteId: string | null;
  niveles: NivelDeAccesoConAsignados[];
}): FilaAlumno[] {
  const conNivel = new Set<string>();
  for (const n of params.niveles) {
    for (const a of n.asignaciones) conNivel.add(a.alumnoId);
  }

  return params.alumnos.map((a) => {
    const p = a.persona;
    const enrolado = p.rostroEnroladoEn !== null;
    const deOtroCiclo = params.cicloVigenteId !== null && p.rostroCicloId !== params.cicloVigenteId;

    let estado: EstadoRostro;
    let detalle: string;
    if (!a.activo) {
      estado = 'BAJA';
      detalle = 'Dado de baja: no se enrola ni se le abren puertas.';
    } else if (!p.consintioBiometricos) {
      estado = 'SIN_AUTORIZACION';
      detalle = 'Ningún tutor ha autorizado el uso del rostro.';
    } else if (params.pendientes.has(a.id) || !enrolado || deOtroCiclo) {
      estado = 'PENDIENTE';
      detalle = enrolado
        ? 'El rostro se tomó en un ciclo anterior y ya no vale como credencial.'
        : 'Autorizado, pero todavía no se le ha tomado el rostro.';
    } else {
      estado = 'AL_DIA';
      detalle = 'Rostro tomado en el ciclo vigente.';
    }

    return {
      id: a.id,
      nombre: p.nombre,
      grupoId: a.grupo?.id ?? '',
      grupo: a.grupo?.nombre ?? 'Sin grupo',
      nivel: a.nivel,
      estado,
      detalle,
      gravedad: GRAVEDAD[estado],
      credencialAlterna: a.credencialAlterna,
      sinAlternativaEnPreescolar: a.nivel === 'PREESCOLAR' && !a.credencialAlterna,
      conNivelDeAcceso: conNivel.has(a.id),
      activo: a.activo,
      alumno: a,
    };
  });
}

/**
 * Quién puede firmar la autorización del rostro de este alumno.
 *
 * Solo vale un tutor con `puedeConsentir`. Devolver «el primero de la lista»
 * —lo que hacía la pantalla anterior— acaba mandando a la API el id de la
 * abuela, que responde 403 con razón y deja a quien atiende ventanilla sin
 * entender por qué.
 */
export function tutoresQuePuedenConsentir(alumno: AlumnoParaEnrolar) {
  return alumno.tutores
    .filter((t) => t.puedeConsentir)
    .map((t) => ({
      tutorId: t.tutorId,
      nombre: t.tutor.nombre,
      parentesco: t.parentesco,
    }));
}

/** Los grupos que de verdad aparecen en el padrón, ordenados para el filtro. */
export function gruposDelPadron(filas: FilaAlumno[]): Array<{ id: string; nombre: string }> {
  const m = new Map<string, string>();
  for (const f of filas) if (f.grupoId) m.set(f.grupoId, f.grupo);
  return [...m.entries()]
    .map(([id, nombre]) => ({ id, nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Recuentos para los indicadores. Sobre activos: una baja no es un pendiente. */
export function contar(filas: FilaAlumno[]) {
  const activos = filas.filter((f) => f.activo);
  return {
    total: filas.length,
    activos: activos.length,
    alDia: activos.filter((f) => f.estado === 'AL_DIA').length,
    pendientes: activos.filter((f) => f.estado === 'PENDIENTE').length,
    sinAutorizacion: activos.filter((f) => f.estado === 'SIN_AUTORIZACION').length,
    sinAlternativaEnPreescolar: activos.filter((f) => f.sinAlternativaEnPreescolar).length,
  };
}
