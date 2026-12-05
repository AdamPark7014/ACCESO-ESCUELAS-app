/**
 * Alcance de una dirección: qué parte del plantel ve cada DIRECTOR.
 *
 * Decisión de Adam, 05-12-2026 (a): «cada dirección ve solo su nivel o su
 * carrera; rectoría y administración ven todo». Son datos de menores: la
 * dirección de primaria no abre el expediente ni la ficha médica de un
 * universitario.
 *
 * ── De dónde sale el alcance ──
 *
 * `Usuario` no tiene nivel ni programa. Lo guarda `AsignacionDeAlcance`:
 * `COORDINADOR_NIVEL` (un nivel) y `COORDINADOR_PROGRAMA` (una carrera). La
 * siembra ya las crea para cada DIRECTOR; administración las asigna desde
 * «Alcance» (`POST tenants/:id/alcances`).
 *
 * ── Qué cuenta como «dirección» ──
 *
 * Solo la cuenta con rol DIRECTOR de verdad. `RolesGuard` deja `rolReal` en la
 * petición cuando un papel entra «como» dirección por su ámbito: rectoría,
 * dirección académica, control escolar, prefectura, orientación y caja no se
 * recortan aquí (rectoría es explícita en la decisión; los demás papeles
 * tienen su propio ámbito y su propia regla). Administración y SUPER_ADMIN
 * tampoco.
 *
 * ── Una dirección sin alcance falla cerrado ──
 *
 * Si no hay ninguna asignación vigente, la cuenta **no ve a nadie** y recibe
 * `MENSAJE_DIRECCION_SIN_ALCANCE`. La alternativa —ver todo el plantel hasta que
 * alguien asigne— es exactamente el hueco que esta decisión viene a cerrar, y
 * un olvido de configuración no puede abrir datos de menores.
 *
 * Aquí vive la parte pura (sin base de datos), para que la API y las pruebas
 * la compartan. La consulta de las asignaciones y el `where` de Prisma están en
 * `apps/api/src/escuela/alcance-direccion.ts`.
 */

import type { NivelEscolar, RolUsuario } from './enums';

export type AlcanceDireccion =
  | { tipo: 'TODO' }
  /** Dirección sin nivel ni carrera asignados: no ve nada hasta que se le asigne. */
  | { tipo: 'SIN_ASIGNAR' }
  | {
      tipo: 'RECORTADO';
      niveles: NivelEscolar[];
      programaIds: string[];
    };

/** Los papeles de `AsignacionDeAlcance` que abren el alcance de una dirección. */
export const PAPELES_ALCANCE_DIRECCION = ['COORDINADOR_NIVEL', 'COORDINADOR_PROGRAMA'] as const;

export interface AsignacionDeAlcanceVigente {
  papel: string;
  nivel?: NivelEscolar | string | null;
  programaId?: string | null;
}

/** Texto del 403 y del estado vacío cuando la dirección no tiene alcance asignado. */
export const MENSAJE_DIRECCION_SIN_ALCANCE =
  'Tu cuenta de dirección todavía no tiene un nivel o carrera asignada. Pide a administración que te la asigne.';

/** Texto del 403 cuando el dato existe pero es de otro nivel o carrera. */
export const MENSAJE_FUERA_DE_ALCANCE =
  'Ese dato es de otro nivel o carrera y tu dirección no lo ve. Si lo necesitas, pídelo a rectoría o a administración.';

/**
 * ¿Esta petición se recorta por nivel o carrera? Solo la DIRECTOR de verdad:
 * `rolReal` solo viene cuando otro papel entró «como» DIRECTOR por equivalencia.
 */
export function direccionConAlcance(quien: {
  rol: RolUsuario;
  rolReal?: RolUsuario | null;
}): boolean {
  return quien.rol === 'DIRECTOR' && (quien.rolReal == null || quien.rolReal === 'DIRECTOR');
}

/**
 * El alcance de quien pide, dadas sus asignaciones **vigentes** (la API ya
 * filtró `desde`/`hasta`). Quien no es dirección con alcance recibe `TODO`.
 */
export function alcanceDeDireccion(
  quien: { rol: RolUsuario; rolReal?: RolUsuario | null },
  asignaciones: readonly AsignacionDeAlcanceVigente[],
): AlcanceDireccion {
  if (!direccionConAlcance(quien)) return { tipo: 'TODO' };
  const niveles = new Set<NivelEscolar>();
  const programaIds = new Set<string>();
  for (const a of asignaciones) {
    if (a.papel === 'COORDINADOR_NIVEL' && a.nivel) niveles.add(a.nivel as NivelEscolar);
    else if (a.papel === 'COORDINADOR_PROGRAMA' && a.programaId) programaIds.add(a.programaId);
  }
  if (niveles.size === 0 && programaIds.size === 0) return { tipo: 'SIN_ASIGNAR' };
  return { tipo: 'RECORTADO', niveles: [...niveles], programaIds: [...programaIds] };
}

/**
 * ¿Entra este alumno en el alcance? `nivel` es el del alumno; `programaId` el de
 * su grupo (la carrera), si tiene.
 */
export function alumnoEnAlcance(
  alcance: AlcanceDireccion,
  alumno: { nivel: NivelEscolar | string; programaId?: string | null },
): boolean {
  return enAlcance(alcance, alumno);
}

/** ¿Entra este grupo en el alcance? */
export function grupoEnAlcance(
  alcance: AlcanceDireccion,
  grupo: { nivel: NivelEscolar | string; programaId?: string | null },
): boolean {
  return enAlcance(alcance, grupo);
}

function enAlcance(
  alcance: AlcanceDireccion,
  dato: { nivel: NivelEscolar | string; programaId?: string | null },
): boolean {
  if (alcance.tipo === 'TODO') return true;
  if (alcance.tipo === 'SIN_ASIGNAR') return false;
  if (alcance.niveles.includes(dato.nivel as NivelEscolar)) return true;
  return !!dato.programaId && alcance.programaIds.includes(dato.programaId);
}
