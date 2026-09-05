import type { AlumnoListado, FamiliaListada, NivelEscolar } from '@escuela/dominio';

/* ══════════════════════════════════════════════════════════════════════════
   EL CENSO DE FAMILIAS, EN FILAS

   Todo lo de este archivo es puro. Nada pide nada a la red.

   ── Las dos preguntas que la pantalla anterior no sabía contestar ──

   1. **¿Este tutor puede entrar al portal?** `/familias` devuelve
      `tutores[].usuario`, que es `null` cuando el tutor está registrado pero
      NO tiene cuenta. La pantalla vieja lo escribía como « · sin usuario» al
      final de una línea de texto gris, indistinguible del resto. Un tutor sin
      cuenta no recibe avisos, no puede autorizar el rostro de su hijo desde
      casa y no puede pagar en línea: es el atasco operativo más caro del
      colegio y merece una columna, no un sufijo.

   2. **¿Quién responde por CADA niño?** Una familia con dos tutores y dos
      hijos parece completa, pero las relaciones tutor–alumno son otra tabla y
      pueden estar vacías. `/familias` no las trae; `/alumnos` sí, dentro de
      `tutores[]` con su parentesco y su `puedeConsentir`. Por eso el censo se
      construye cruzando las dos respuestas, y cuando `/alumnos` no está
      disponible —RECEPCION no lo puede leer— la pantalla lo dice en vez de
      inventarse que todo está bien.
   ══════════════════════════════════════════════════════════════════════════ */

const FORMATO_NUMERO = new Intl.NumberFormat('es-MX');

export const numero = (n: number): string => FORMATO_NUMERO.format(n);

/** Sin acentos y en minúsculas: quien busca deprisa teclea «gomez». */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

export interface TutorDelCenso {
  id: string;
  nombre: string;
  email: string;
  telefono: string | null;
  /** `true` cuando existe cuenta de acceso al portal y está activa. */
  conPortal: boolean;
  /** La cuenta existe pero está desactivada: no es lo mismo que no tenerla. */
  portalDesactivado: boolean;
  /** A cuántos hijos de la familia está vinculado. */
  hijosVinculados: number;
  /** De esos, en cuántos tiene facultad para autorizar el rostro. */
  conFacultad: number;
}

export interface HijoDelCenso {
  id: string;
  nombre: string;
  nivel: NivelEscolar;
  grupo: string;
  activo: boolean;
  /** Los tutores de ESTE alumno, con su parentesco. */
  tutores: Array<{ id: string; nombre: string; parentesco: string; puedeConsentir: boolean }>;
  sinTutor: boolean;
  sinQuienAutorice: boolean;
}

export interface FilaFamilia {
  id: string;
  nombre: string;
  tutores: TutorDelCenso[];
  hijos: HijoDelCenso[];
  /** El primer tutor con cuenta; si ninguno la tiene, el primero de la lista. */
  contacto: TutorDelCenso | null;
  conPortal: number;
  sinPortal: number;
  sinTutores: boolean;
  sinHijos: boolean;
  /** Hijos de esta familia a los que no se vinculó ningún tutor. */
  hijosSinTutor: number;
  buscable: string;
}

const NIVEL_LEGIBLE: Record<NivelEscolar, string> = {
  PREESCOLAR: 'Preescolar',
  PRIMARIA: 'Primaria',
  SECUNDARIA: 'Secundaria',
  PREPARATORIA: 'Preparatoria',
};

export const nivelLegible = (n: NivelEscolar): string => NIVEL_LEGIBLE[n] ?? n;

/**
 * Cruza `/familias` con `/alumnos`.
 *
 * `padron` puede llegar vacío: `/alumnos` responde 403 a RECEPCION, que sí ve
 * las familias. En ese caso los hijos se pintan con lo que trae `/familias`
 * —nombre y nivel— y las relaciones quedan como desconocidas, que es distinto
 * de inexistentes. Quien llama decide si avisar de la diferencia.
 */
export function aFilas(
  familias: readonly FamiliaListada[],
  padron: readonly AlumnoListado[],
  hayPadron: boolean,
): FilaFamilia[] {
  const porAlumno = new Map<string, AlumnoListado>();
  for (const a of padron) porAlumno.set(a.id, a);

  return familias
    .map((f) => {
      const hijos: HijoDelCenso[] = f.alumnos.map((a) => {
        const completo = porAlumno.get(a.id);
        const relaciones = (completo?.tutores ?? []).map((r) => ({
          id: r.tutorId,
          nombre: r.tutor.nombre,
          parentesco: r.parentesco,
          puedeConsentir: r.puedeConsentir,
        }));
        return {
          id: a.id,
          nombre: a.persona.nombre,
          nivel: a.nivel,
          grupo: completo?.grupo?.nombre ?? '',
          activo: a.activo,
          tutores: relaciones,
          // Sin padrón no se puede afirmar que falte un tutor: se calla.
          sinTutor: hayPadron && relaciones.length === 0,
          sinQuienAutorice:
            hayPadron && relaciones.length > 0 && relaciones.every((r) => !r.puedeConsentir),
        };
      });

      const tutores: TutorDelCenso[] = f.tutores.map((t) => {
        const vinculos = hijos.filter((h) => h.tutores.some((r) => r.id === t.id));
        return {
          id: t.id,
          nombre: t.nombre,
          email: t.email,
          telefono: t.telefono,
          conPortal: t.usuario !== null && t.usuario.activo,
          portalDesactivado: t.usuario !== null && !t.usuario.activo,
          hijosVinculados: vinculos.length,
          conFacultad: vinculos.filter((h) =>
            h.tutores.some((r) => r.id === t.id && r.puedeConsentir),
          ).length,
        };
      });

      const conPortal = tutores.filter((t) => t.conPortal).length;

      return {
        id: f.id,
        nombre: f.nombre,
        tutores,
        hijos,
        contacto: tutores.find((t) => t.conPortal) ?? tutores[0] ?? null,
        conPortal,
        sinPortal: tutores.length - conPortal,
        sinTutores: tutores.length === 0,
        sinHijos: hijos.length === 0,
        hijosSinTutor: hijos.filter((h) => h.sinTutor).length,
        buscable: normalizar(
          [
            f.nombre,
            ...tutores.flatMap((t) => [t.nombre, t.email, t.telefono ?? '']),
            ...hijos.map((h) => h.nombre),
          ].join(' '),
        ),
      };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/* ── Recuentos ─────────────────────────────────────────────────────────── */

export interface RecuentoCenso {
  familias: number;
  tutores: number;
  conPortal: number;
  sinPortal: number;
  portalDesactivado: number;
  sinTutores: number;
  sinHijos: number;
  hijos: number;
  hijosSinTutor: number;
}

export function contar(filas: readonly FilaFamilia[]): RecuentoCenso {
  const tutores = filas.flatMap((f) => f.tutores);
  return {
    familias: filas.length,
    tutores: tutores.length,
    conPortal: tutores.filter((t) => t.conPortal).length,
    sinPortal: tutores.filter((t) => !t.conPortal && !t.portalDesactivado).length,
    portalDesactivado: tutores.filter((t) => t.portalDesactivado).length,
    sinTutores: filas.filter((f) => f.sinTutores).length,
    sinHijos: filas.filter((f) => f.sinHijos).length,
    hijos: filas.reduce((s, f) => s + f.hijos.length, 0),
    hijosSinTutor: filas.reduce((s, f) => s + f.hijosSinTutor, 0),
  };
}

/* ── El filtro ─────────────────────────────────────────────────────────── */

export type FiltroFalta =
  | 'todas'
  | 'sin-portal'
  | 'sin-tutores'
  | 'sin-hijos'
  | 'hijos-sin-tutor';

export interface CriteriosCenso {
  busqueda: string;
  falta: FiltroFalta;
}

export function filtrar(filas: readonly FilaFamilia[], c: CriteriosCenso): FilaFamilia[] {
  const texto = normalizar(c.busqueda);
  return filas.filter((f) => {
    if (texto !== '' && !f.buscable.includes(texto)) return false;
    switch (c.falta) {
      case 'sin-portal':
        return f.sinPortal > 0;
      case 'sin-tutores':
        return f.sinTutores;
      case 'sin-hijos':
        return f.sinHijos;
      case 'hijos-sin-tutor':
        return f.hijosSinTutor > 0;
      default:
        return true;
    }
  });
}

/**
 * Los parentescos que de verdad usa el plantel, para no dejar el campo como
 * texto libre.
 *
 * Salen de la base sembrada: «tutor legal», «madre», «padre», «abuelo»,
 * «abuela», «tío», «tía», «hermana mayor». El campo del servidor es una
 * cadena, así que la lista es una ayuda, no una restricción; por eso el
 * desplegable admite escribir uno nuevo.
 */
export const PARENTESCOS = [
  'madre',
  'padre',
  'tutor legal',
  'abuela',
  'abuelo',
  'tía',
  'tío',
  'hermana mayor',
  'hermano mayor',
] as const;
