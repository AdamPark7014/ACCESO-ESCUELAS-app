/**
 * Lo que viaja en las LISTAS del padrón (alumnos y familias).
 *
 * Auditoría 04-12-2026 (impacto 1): `GET alumnos` y `GET familias` devolvían la fila
 * completa —CURP del menor, `hctPersonId` (la llave de su rostro en Hik-Connect) y el
 * correo y teléfono de cada tutor— a 10 de 13 roles, aunque ninguna pantalla de lista
 * los usa. Aquí se recorta:
 *
 * - La CURP y el `hctPersonId` no viajan nunca en una lista. Quien de verdad los
 *   necesita los tiene en su flujo (alta y enrolamiento devuelven lo suyo).
 * - Los contactos de los tutores solo para quien atiende familias (`puedeVerFamilias`:
 *   administración, dirección, control escolar, orientación, caja y recepción). Al
 *   docente le llega el nombre del tutor, no su teléfono.
 *
 * Decisión de Adam, 05-12-2026 (b), por capacidades del paquete compartido:
 *
 * - **Correo** del tutor: `puedeVerCorreoDeTutores` (caja sí; prefectura no).
 * - **Teléfono** del tutor: `puedeVerTelefonoDeTutores` (caja y prefectura sí).
 * - **Estado biométrico** del menor (`consintioBiometricos`, `consintioBiometricosEn`,
 *   `rostroEnroladoEn`, `rostroCicloId`): `puedeVerEstadoBiometrico`; ni caja ni prefectura.
 *
 * Funciones puras: no tocan la base, solo la forma de la respuesta.
 */

import { capacidadesDe, type RolUsuario } from '@escuela/dominio';

type ConPersona = { persona?: ({ hctPersonId?: unknown } & Record<string, unknown>) | null };
type ConTutores = { tutores?: Array<{ tutor?: Record<string, unknown> | null } & Record<string, unknown>> };
type AlumnoDeLista = ConPersona & ConTutores & { curp?: unknown } & Record<string, unknown>;

/** Lo que `quien` puede ver de los contactos de los tutores y del estado del rostro. */
export interface VistaDeContactos {
  correo: boolean;
  telefono: boolean;
  biometria: boolean;
}

/**
 * Lo que `quien` puede ver de los contactos de los tutores y del estado del rostro del menor.
 * Decisión de Adam, 05-12-2026 (b): caja ve teléfono y correo; prefectura solo el teléfono; ninguna
 * de las dos ve el estado facial. Sale de las capacidades del paquete compartido, no de una lista aquí.
 * Se mira el papel real (`rolReal`) cuando entró «como» dirección por su ámbito.
 */
export function vistaDeContactos(quien: { rol: string; rolReal?: string | null }): VistaDeContactos {
  const c = capacidadesDe((quien.rolReal ?? quien.rol) as RolUsuario);
  return {
    correo: c.puedeVerCorreoDeTutores,
    telefono: c.puedeVerTelefonoDeTutores,
    biometria: c.puedeVerEstadoBiometrico,
  };
}

/** Quien lo ve todo: la forma de antes, para los llamadores que solo distinguen «contactos sí o no». */
const TODO: VistaDeContactos = { correo: true, telefono: true, biometria: true };

/** `true` = correo y teléfono; `false` = ninguno (nunca esconde el estado del rostro: eso es `biometria`). */
function normalizar(v: boolean | VistaDeContactos): VistaDeContactos {
  return typeof v === 'boolean' ? { correo: v, telefono: v, biometria: true } : v;
}

const CORREO = ['email'] as const;
const TELEFONO = ['telefono', 'telefonoAlterno', 'whatsapp'] as const;
/** El espejo del rostro y de la autorización biométrica que viaja dentro de `persona`. */
const BIOMETRICOS = ['consintioBiometricos', 'consintioBiometricosEn', 'rostroEnroladoEn', 'rostroCicloId'] as const;

function sinLlavesSensibles<T extends AlumnoDeLista>(a: T, vista: VistaDeContactos): T {
  const { curp: _curp, ...resto } = a;
  const persona = a.persona
    ? (({ hctPersonId: _h, ...p }) => {
        if (!vista.biometria) for (const k of BIOMETRICOS) delete (p as Record<string, unknown>)[k];
        return p;
      })(a.persona)
    : a.persona;
  const tutores = a.tutores?.map((r) => {
    if ((vista.correo && vista.telefono) || !r.tutor) return r;
    const tutor = { ...r.tutor };
    if (!vista.correo) for (const k of CORREO) delete tutor[k];
    if (!vista.telefono) for (const k of TELEFONO) delete tutor[k];
    return { ...r, tutor };
  });
  return { ...resto, persona, ...(a.tutores ? { tutores } : {}) } as unknown as T;
}

/**
 * Un alumno del padrón, recortado. `vista` puede ser un booleano (contactos sí o no, como
 * antes) o el detalle por capacidad: correo, teléfono y estado biométrico.
 */
export function alumnoParaLista<T extends AlumnoDeLista>(a: T, vista: boolean | VistaDeContactos): T {
  return sinLlavesSensibles(a, normalizar(vista));
}

/**
 * Una familia del padrón: sus hijos sin CURP ni llave del rostro (y sin el estado del rostro
 * si quien mira no puede verlo). Los tutores, tal cual (es la pantalla de familias).
 */
export function familiaParaLista<T extends { alumnos?: AlumnoDeLista[] }>(
  f: T,
  vista: Pick<VistaDeContactos, 'biometria'> = { biometria: true },
): T {
  const v: VistaDeContactos = { ...TODO, biometria: vista.biometria };
  return { ...f, ...(f.alumnos ? { alumnos: f.alumnos.map((a) => sinLlavesSensibles(a, v)) } : {}) };
}

/** Aplica `fn` a una respuesta que puede ser arreglo o página `{ lista }`. */
export function recortarRespuesta<T, R, P extends { lista: T[] }>(r: T[] | P, fn: (x: T) => R): R[] | (Omit<P, 'lista'> & { lista: R[] }) {
  if (Array.isArray(r)) return r.map(fn);
  return { ...r, lista: r.lista.map(fn) };
}
