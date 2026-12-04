import type { AlumnoListado, NivelEscolar } from '@escuela/dominio';

/* ══════════════════════════════════════════════════════════════════════════
   EL PADRÓN, EN FILAS

   Todo lo de este archivo es puro: nada pide nada a la red. Esa es la regla,
   y aquí importa el doble por lo que hacía la pantalla anterior.

   ── Las 202 peticiones ──

   `/alumnos` devuelve el plantel entero de una vez —202 filas con persona,
   grupo, familia y tutores dentro—. Aun así, la pantalla vieja recorría la
   lista y pedía `consentimiento-facial` UNA VEZ POR ALUMNO para pintar una
   etiqueta. Doscientas dos peticiones contra un techo de 120 por minuto: la
   segunda recarga se autolimitaba sola.

   Lo que se necesita para la lista ya viene en `persona.consintioBiometricos`,
   que el servidor mantiene al otorgar y revocar. Con eso se pinta. El
   veredicto razonado —el que sabe de avisos caducados y de tutores sin
   facultad— se pide bajo demanda al abrir la ficha de UN alumno, que es
   cuando de verdad hace falta.

   ── Por qué «sin tutor» tiene dos formas ──

   Un alumno sin ninguna relación de tutor es un expediente incompleto: nadie
   responde por él. Pero uno CON tutores y ninguno con facultad de consentir es
   peor, porque parece completo y no lo es: nadie puede autorizar el uso de su
   rostro y el enrolamiento va a rebotar con 403 sin que se entienda por qué.
   Se cuentan por separado.
   ══════════════════════════════════════════════════════════════════════════ */

export const NIVEL_LEGIBLE: Record<NivelEscolar, string> = {
  PREESCOLAR: 'Preescolar',
  PRIMARIA: 'Primaria',
  SECUNDARIA: 'Secundaria',
  PREPARATORIA: 'Preparatoria',
  UNIVERSIDAD: 'Universidad',
};

/** Orden pedagógico, no alfabético: preescolar va antes que primaria. */
export const ORDEN_NIVEL: Record<NivelEscolar, number> = {
  PREESCOLAR: 0,
  PRIMARIA: 1,
  SECUNDARIA: 2,
  PREPARATORIA: 3,
  UNIVERSIDAD: 4,
};

const FORMATO_NUMERO = new Intl.NumberFormat('es-MX');

/** Conteos con separador de miles. Con 202 alumnos todavía no se nota; con 2,020 sí. */
export const numero = (n: number): string => FORMATO_NUMERO.format(n);

/**
 * Texto comparable: sin acentos y en minúsculas.
 *
 * Quien busca deprisa teclea «gomez», no «Gómez». Sin esto el buscador de una
 * lista de doscientos nombres mexicanos es inútil justo cuando corre prisa.
 */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

export interface TutorDeLaFila {
  id: string;
  nombre: string;
  parentesco: string;
  puedeConsentir: boolean;
  /** Solo llega a quien atiende familias; al docente la API no le manda contactos (auditoría 04-12). */
  email: string | null;
  telefono: string | null;
}

export interface FilaAlumno {
  id: string;
  nombre: string;
  grupoId: string;
  grupo: string;
  nivel: NivelEscolar;
  nivelTexto: string;
  ordenNivel: number;
  familiaId: string;
  familia: string;
  activo: boolean;
  credencialAlterna: boolean;
  /** Espejo de `Persona.consintioBiometricos`. NO es el veredicto completo. */
  autorizoRostro: boolean;
  tutores: TutorDeLaFila[];
  /** Cuántos de esos tutores pueden firmar la autorización del rostro. */
  conFacultad: number;
  mayorDeEdad: boolean;
  sinTutor: boolean;
  sinQuienAutorice: boolean;
  /** Para el buscador: nombre, familia, grupo y tutores, ya normalizados. */
  buscable: string;
}

export function aFilas(alumnos: readonly AlumnoListado[]): FilaAlumno[] {
  return alumnos.map((a) => {
    const tutores: TutorDeLaFila[] = a.tutores.map((r) => ({
      id: r.tutorId,
      nombre: r.tutor.nombre,
      parentesco: r.parentesco,
      puedeConsentir: r.puedeConsentir,
      email: r.tutor.email ?? null,
      telefono: r.tutor.telefono ?? null,
    }));
    const conFacultad = tutores.filter((t) => t.puedeConsentir).length;
    const grupo = a.grupo?.nombre ?? '';

    return {
      id: a.id,
      nombre: a.persona.nombre,
      grupoId: a.grupo?.id ?? '',
      grupo,
      nivel: a.nivel,
      nivelTexto: NIVEL_LEGIBLE[a.nivel] ?? a.nivel,
      ordenNivel: ORDEN_NIVEL[a.nivel] ?? 9,
      familiaId: a.familia.id,
      familia: a.familia.nombre,
      activo: a.activo,
      credencialAlterna: a.credencialAlterna,
      autorizoRostro: a.persona.consintioBiometricos,
      tutores,
      conFacultad,
      // Universidad: mayores de edad, sin tutor por diseño (no es un pendiente).
      mayorDeEdad: a.nivel === 'UNIVERSIDAD',
      sinTutor: a.nivel !== 'UNIVERSIDAD' && tutores.length === 0,
      sinQuienAutorice: a.nivel !== 'UNIVERSIDAD' && tutores.length > 0 && conFacultad === 0,
      buscable: normalizar(
        [a.persona.nombre, a.familia.nombre, grupo, ...tutores.map((t) => t.nombre)].join(' '),
      ),
    };
  });
}

/* ── Recuentos ─────────────────────────────────────────────────────────── */

export interface RecuentoPadron {
  total: number;
  activos: number;
  bajas: number;
  grupos: number;
  sinGrupo: number;
  sinTutor: number;
  sinQuienAutorice: number;
  sinAutorizacion: number;
}

/**
 * Los indicadores se cuentan sobre los ALUMNOS ACTIVOS, no sobre el padrón
 * entero. Un alumno dado de baja sin autorización de rostro no es trabajo
 * pendiente de nadie: es un expediente cerrado. Contarlo infla la cifra y
 * manda a la secretaria a perseguir a una familia que ya no está en el
 * colegio. La única excepción es `total`, que dice cuántos hay en el padrón.
 */
export function contar(filas: readonly FilaAlumno[]): RecuentoPadron {
  const activos = filas.filter((f) => f.activo);
  const grupos = new Set(activos.filter((f) => f.grupoId).map((f) => f.grupoId));
  return {
    total: filas.length,
    activos: activos.length,
    bajas: filas.length - activos.length,
    grupos: grupos.size,
    sinGrupo: activos.filter((f) => !f.grupoId).length,
    sinTutor: activos.filter((f) => f.sinTutor).length,
    sinQuienAutorice: activos.filter((f) => f.sinQuienAutorice).length,
    sinAutorizacion: activos.filter((f) => !f.autorizoRostro).length,
  };
}

/** Los grupos que de verdad aparecen en el padrón, para el desplegable. */
export function gruposDelPadron(
  filas: readonly FilaAlumno[],
): Array<{ id: string; nombre: string; alumnos: number }> {
  const m = new Map<string, { nombre: string; alumnos: number }>();
  for (const f of filas) {
    if (!f.grupoId) continue;
    const y = m.get(f.grupoId);
    if (y) y.alumnos += 1;
    else m.set(f.grupoId, { nombre: f.grupo, alumnos: 1 });
  }
  return [...m.entries()]
    .map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/* ── El filtro ─────────────────────────────────────────────────────────── */

/** `'todos'` no es un valor del dominio; es la ausencia de filtro. */
export type FiltroSituacion = 'todos' | 'activos' | 'bajas';
export type FiltroPendiente = 'todos' | 'sin-tutor' | 'sin-autorizacion' | 'sin-grupo';

export interface CriteriosPadron {
  busqueda: string;
  grupoId: string;
  nivel: NivelEscolar | '';
  situacion: FiltroSituacion;
  pendiente: FiltroPendiente;
}

/* ══════════════════════════════════════════════════════════════════════════
   QUÉ SABE CORTAR EL SERVIDOR — W2-FAMILIA (actualizado)

   `/alumnos` acepta `pagina`, `porPagina`, `q` (acentos + tutores), `grupoId`,
   `nivel`, `activo` y `pendiente` (sin-tutor | sin-autorizacion | sin-grupo).
   La pantalla pagina SIEMPRE contra el servidor; los indicadores salen de
   `GET /alumnos/resumen` y ya no hace falta el padrón entero en el navegador.
   ══════════════════════════════════════════════════════════════════════════ */

/** Todos los «qué falta» los corta `/alumnos?pendiente=…`. */
export function pendienteLoCortaElServidor(_p: FiltroPendiente): boolean {
  return true;
}

/**
 * La selección entera se pide paginada al servidor (incluido el buscador).
 */
export function elServidorPuedePaginar(_c: CriteriosPadron): boolean {
  return true;
}

export function filtrar(
  filas: readonly FilaAlumno[],
  c: CriteriosPadron,
): FilaAlumno[] {
  const texto = normalizar(c.busqueda);
  return filas.filter((f) => {
    if (texto !== '' && !f.buscable.includes(texto)) return false;
    if (c.grupoId !== '' && f.grupoId !== c.grupoId) return false;
    if (c.nivel !== '' && f.nivel !== c.nivel) return false;
    if (c.situacion === 'activos' && !f.activo) return false;
    if (c.situacion === 'bajas' && f.activo) return false;
    if (c.pendiente === 'sin-tutor' && !f.sinTutor && !f.sinQuienAutorice) return false;
    if (c.pendiente === 'sin-autorizacion' && f.autorizoRostro) return false;
    if (c.pendiente === 'sin-grupo' && f.grupoId !== '') return false;
    return true;
  });
}

/* ── Exportar ──────────────────────────────────────────────────────────── */

/**
 * Las columnas del CSV del padrón. Van los datos con los que la secretaría
 * trabaja (grupo, familia, a quién llamar y qué falta) y nada más: ni CURP
 * ni correos ni identificadores del torniquete. Es un archivo con datos de
 * menores que sale del plantel; lleva lo mínimo para su uso.
 */
export const COLUMNAS_CSV_PADRON: ReadonlyArray<{
  titulo: string;
  valor: (f: FilaAlumno) => string | number | boolean;
}> = [
  { titulo: 'Alumno', valor: (f) => f.nombre },
  { titulo: 'Grupo', valor: (f) => f.grupo || 'Sin grupo asignado' },
  { titulo: 'Nivel', valor: (f) => f.nivelTexto },
  { titulo: 'Familia', valor: (f) => f.familia },
  { titulo: 'Tutor principal', valor: (f) => tutorPrincipal(f)?.nombre ?? '' },
  { titulo: 'Parentesco', valor: (f) => tutorPrincipal(f)?.parentesco ?? '' },
  { titulo: 'Teléfono', valor: (f) => tutorPrincipal(f)?.telefono ?? '' },
  {
    titulo: 'Otros tutores',
    valor: (f) =>
      f.tutores
        .filter((t) => t.id !== tutorPrincipal(f)?.id)
        .map((t) => t.nombre)
        .join(' / '),
  },
  { titulo: 'Rostro autorizado', valor: (f) => f.autorizoRostro },
  { titulo: 'Credencial alterna', valor: (f) => f.credencialAlterna },
  { titulo: 'Situación', valor: (f) => (f.activo ? 'Inscrito' : 'Dado de baja') },
];

/** El tutor a quien se llama primero: el que puede firmar, y si no, el primero. */
export function tutorPrincipal(f: Pick<FilaAlumno, 'tutores'>): TutorDeLaFila | undefined {
  return f.tutores.find((t) => t.puedeConsentir) ?? f.tutores[0];
}
