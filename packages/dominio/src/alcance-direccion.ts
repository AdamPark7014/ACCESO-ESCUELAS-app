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

import { destacadosDe, type Capacidad, type Navegacion } from './acceso';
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

/* ══════════════════════════════════════════════════════════════════════════
   EL DINERO DE UNA DIRECCIÓN RECORTADA: SOLO LEE LOS ADEUDOS DE SU RECORTE
   ══════════════════════════════════════════════════════════════════════════

   Decisión de Adam, 05-12-2026: la dirección con nivel o carrera ve en Cobranza SOLO los adeudos y la
   morosidad de los alumnos de su nivel o carrera, en modo lectura: no cobra, no anula, no condona, no emite
   cargos, no ve otros niveles y sus totales se calculan solo sobre su recorte. Las colegiaturas (conceptos,
   becas, caja, reportes) siguen siendo de administración, rectoría y caja.

   La API lo cumple por defecto cerrado: `PlantelEnteroGuard` niega a la dirección recortada TODA ruta de
   dinero, salvo las que se marcan `@LecturaRecortada()` y que recortan por alcance (la lista de cargos y el
   resumen de cobranza). Y como ningún papel debe ver un módulo que luego le contesta 403, el menú, los atajos,
   la portada y `GET /me/navegacion` quitan desde aquí lo que esa dirección no puede usar.
*/

/**
 * Lo que una dirección recortada NO tiene del dinero: cobrar, condonar, emitir cargos (`puedeCobrar` es el
 * botón «Emitir cargos» y `GET cobranza/resumen` ya no depende de él) y todo colegiaturas. `puedeVerCargos`
 * sí la conserva: es la lectura de adeudos, recortada por el servidor. `puedePagarColegiaturas` no entra: es
 * de la familia y del alumno, nunca de una dirección. `puedeListarCiclos` tampoco: sirve también para
 * publicar boletas.
 */
export const CAPACIDADES_DE_DINERO_QUE_NO_TIENE_UNA_DIRECCION_RECORTADA = [
  'puedeCobrar',
  'puedeCondonar',
  'puedePagar',
  'puedeAdministrarColegiaturas',
  'puedeCobrarColegiaturas',
] as const satisfies readonly Capacidad[];

/** Una dirección sin nivel ni carrera asignados no ve ningún adeudo: además pierde la lectura de cargos. */
export const CAPACIDADES_DE_DINERO_DE_UNA_DIRECCION_SIN_ASIGNAR = [
  ...CAPACIDADES_DE_DINERO_QUE_NO_TIENE_UNA_DIRECCION_RECORTADA,
  'puedeVerCargos',
] as const satisfies readonly Capacidad[];

/** Destinos del menú que la dirección recortada no usa (claves de `DESTINOS` en `acceso.ts`). */
export const DESTINOS_QUE_NO_VE_UNA_DIRECCION_RECORTADA = ['colegiaturas'] as const;
/** Los que además no ve la dirección sin asignar (Cobranza le contestaría el 403 de «pide tu nivel»). */
export const DESTINOS_QUE_NO_VE_UNA_DIRECCION_SIN_ASIGNAR = ['colegiaturas', 'cobranza'] as const;

/** El texto del 403 de las rutas de dinero que la dirección recortada no puede usar. */
export const MENSAJE_DINERO_SOLO_DE_ADMINISTRACION =
  'Tu dirección ve en Cobranza los adeudos de su nivel o carrera, solo para consulta. Cobrar, condonar, emitir ' +
  'cargos, las colegiaturas, los pagos y los avisos masivos los atienden administración, rectoría y caja.';

/** Lo que la API le cuenta a la web de la dirección: `TODO` o solo una parte. */
export type TipoAlcanceDireccion = AlcanceDireccion['tipo'];

/**
 * ¿Su dinero se reduce a leer lo de su recorte? Una dirección de verdad con nivel o carrera —o sin ninguna
 * asignada—. Administración, rectoría y los papeles que entran «como» dirección (caja…) no pasan por aquí:
 * para ellos la API manda `TODO` o no manda nada.
 */
export function direccionDeSoloLecturaDelDinero(
  rol: RolUsuario | string | undefined,
  tipo: TipoAlcanceDireccion | null | undefined,
): boolean {
  return direccionVeSoloUnaParte(rol, tipo);
}

/**
 * Las capacidades de quien es `rol` con el alcance `tipo`: la misma matriz salvo que una dirección recortada
 * no cobra, no condona, no emite ni ve colegiaturas (y sin asignar, tampoco lee cargos). Sirve a las
 * capacidades completas y a la matriz de la web (`Permisos`), que lleva las mismas claves y más.
 */
export function dineroDeDireccion<T extends Partial<Record<Capacidad, boolean>>>(
  c: T,
  rol: RolUsuario | string | undefined,
  tipo: TipoAlcanceDireccion | null | undefined,
): T {
  if (!direccionDeSoloLecturaDelDinero(rol, tipo)) return c;
  const fuera: Partial<Record<Capacidad, boolean>> = {};
  const claves =
    tipo === 'SIN_ASIGNAR'
      ? CAPACIDADES_DE_DINERO_DE_UNA_DIRECCION_SIN_ASIGNAR
      : CAPACIDADES_DE_DINERO_QUE_NO_TIENE_UNA_DIRECCION_RECORTADA;
  for (const clave of claves) fuera[clave] = false;
  return { ...c, ...fuera };
}

/**
 * `Navegacion` de una dirección recortada: sin Colegiaturas en el menú (y sin Cobranza si no tiene alcance),
 * las capacidades de dinero recortadas, y los grupos, el inicio y la barra inferior recalculados sobre lo que
 * queda. Para cualquier otra cuenta devuelve la misma respuesta.
 */
export function navegacionDeDireccion(
  nav: Navegacion,
  tipo: TipoAlcanceDireccion | null | undefined,
): Navegacion {
  if (!direccionDeSoloLecturaDelDinero(nav.usuario.rol, tipo)) return nav;
  const fuera = new Set<string>(
    tipo === 'SIN_ASIGNAR'
      ? DESTINOS_QUE_NO_VE_UNA_DIRECCION_SIN_ASIGNAR
      : DESTINOS_QUE_NO_VE_UNA_DIRECCION_RECORTADA,
  );
  const destinos = nav.destinos.filter((d) => !fuera.has(d.clave));
  if (destinos.length === 0) return nav; // nunca cero destinos: el contrato de /me/navegacion
  const claves = destinos.map((d) => d.clave);
  return {
    ...nav,
    capacidades: dineroDeDireccion(nav.capacidades, nav.usuario.rol, tipo),
    destinos,
    grupos: nav.grupos.filter((g) => destinos.some((d) => d.grupo === g.clave)),
    inicio: claves.includes(nav.inicio) ? nav.inicio : claves[0],
    destacados: destacadosDe(nav.usuario.rol, claves),
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   LO QUE ALCANZA A TODO EL PLANTEL: PERIODOS, INVITACIONES Y PROMEDIO DE MATERIA
   ══════════════════════════════════════════════════════════════════════════

   Decisión (a), 05-12-2026, tercera pasada: tres rutas que una dirección con nivel o carrera aún usaba sobre
   todo el plantel.

   - **Periodos del ciclo.** El ciclo y sus periodos no tienen nivel: son uno solo para primaria, secundaria,
     prepa y universidad, y cerrar, reabrir, pesar o migrar un periodo mueve las boletas de todos. No hay un
     recorte posible de una escritura así; la dirección con nivel o carrera los CONSULTA (la cuenta de boletas
     que ve es solo la de su recorte) y los cambia administración o rectoría.
   - **Reenviar invitaciones.** Solo a cuentas de su recorte: las familias cuyos hijos están todos dentro, los
     alumnos y los maestros que dan clase en sus grupos. El resto del personal es de todo el plantel.
   - **Promedio de una materia.** Se calcula solo con los cursos de sus grupos.
*/

/** Texto del 403 cuando una dirección con nivel o carrera intenta cambiar un periodo del ciclo. */
export const MENSAJE_PERIODOS_SON_DE_TODO_EL_PLANTEL =
  'Los periodos son del ciclo de todo el plantel: cambiarlos mueve las boletas de todos los niveles. Tu dirección los consulta; los cambian administración y rectoría.';

/** Texto del 403 cuando una dirección con nivel o carrera intenta invitar a una cuenta que no es de su recorte. */
export const MENSAJE_CUENTA_DE_TODO_EL_PLANTEL =
  'Esa cuenta no es de tu nivel o carrera: su invitación la manda administración o rectoría. Tu dirección invita a las familias, los alumnos y los maestros de sus grupos.';

/**
 * ¿Esta cuenta ve solo una parte del plantel? Una dirección de verdad con nivel o carrera, o sin ninguna
 * asignada. Para cualquier otro papel (administración, rectoría, los que entran «como» dirección) es `false`:
 * la API manda `TODO` o no manda nada.
 */
export function direccionVeSoloUnaParte(
  rol: RolUsuario | string | undefined,
  tipo: TipoAlcanceDireccion | null | undefined,
): boolean {
  return rol === 'DIRECTOR' && (tipo === 'RECORTADO' || tipo === 'SIN_ASIGNAR');
}

/**
 * ¿Puede cambiar los periodos del ciclo? Administración y quien ve todo el plantel; una dirección con nivel o
 * carrera no, porque un periodo no tiene nivel. Lo usan la API (403) y la pantalla de Académico (sin botones).
 */
export function puedeCambiarPeriodosDelCiclo(
  rol: RolUsuario | string | undefined,
  tipo: TipoAlcanceDireccion | null | undefined,
): boolean {
  return (rol === 'ADMIN' || rol === 'DIRECTOR' || rol === 'SUPER_ADMIN') && !direccionVeSoloUnaParte(rol, tipo);
}
