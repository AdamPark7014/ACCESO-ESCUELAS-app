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
 * Funciones puras: no tocan la base, solo la forma de la respuesta.
 */

type ConPersona = { persona?: ({ hctPersonId?: unknown } & Record<string, unknown>) | null };
type ConTutores = { tutores?: Array<{ tutor?: Record<string, unknown> | null } & Record<string, unknown>> };
type AlumnoDeLista = ConPersona & ConTutores & { curp?: unknown } & Record<string, unknown>;

const CONTACTO = ['email', 'telefono', 'telefonoAlterno', 'whatsapp'] as const;

function sinLlavesSensibles<T extends AlumnoDeLista>(a: T, verContactos: boolean): T {
  const { curp: _curp, ...resto } = a;
  const persona = a.persona ? (({ hctPersonId: _h, ...p }) => p)(a.persona) : a.persona;
  const tutores = a.tutores?.map((r) => {
    if (verContactos || !r.tutor) return r;
    const tutor = { ...r.tutor };
    for (const k of CONTACTO) delete tutor[k];
    return { ...r, tutor };
  });
  return { ...resto, persona, ...(a.tutores ? { tutores } : {}) } as unknown as T;
}

/** Un alumno del padrón, recortado. */
export function alumnoParaLista<T extends AlumnoDeLista>(a: T, verContactos: boolean): T {
  return sinLlavesSensibles(a, verContactos);
}

/** Una familia del padrón: sus hijos sin CURP ni llave del rostro. Los tutores, tal cual (es la pantalla de familias). */
export function familiaParaLista<T extends { alumnos?: AlumnoDeLista[] }>(f: T): T {
  return { ...f, ...(f.alumnos ? { alumnos: f.alumnos.map((a) => sinLlavesSensibles(a, true)) } : {}) };
}

/** Aplica `fn` a una respuesta que puede ser arreglo o página `{ lista }`. */
export function recortarRespuesta<T, R, P extends { lista: T[] }>(r: T[] | P, fn: (x: T) => R): R[] | (Omit<P, 'lista'> & { lista: R[] }) {
  if (Array.isArray(r)) return r.map(fn);
  return { ...r, lista: r.lista.map(fn) };
}
