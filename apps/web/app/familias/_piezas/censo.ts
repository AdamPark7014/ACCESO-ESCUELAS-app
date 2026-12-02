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
  /* ── Añadido por W2-FAMILIA ─────────────────────────────────────────────
     El adulto tiene que poder viajar solo. La lista de trabajo de la
     secretaría son 231 ADULTOS sin cuenta, no 137 familias: si la fila del
     adulto no sabe de qué familia viene, la vista de adultos no puede llamar
     a `POST /familias/:f/tutores/:tu/acceso-portal`, que necesita las dos. */
  familiaId: string;
  familiaNombre: string;
  /** Los hijos a los que ESTE adulto está vinculado, para poder desvincular. */
  hijos: HijoDelCenso[];
  /**
   * `null` cuando el tutor no tiene cuenta. Con cuenta, la última vez que
   * entró —o `null` si nunca lo ha hecho, que no es lo mismo—.
   */
  ultimoAcceso: string | null;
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
  /**
   * Adultos de la familia que **no tienen cuenta**. Misma definición que
   * `contar()` y que `GET /familias/resumen`, que calcula
   * `tutores - conPortal - portalDesactivado`: una cuenta apagada existe y se
   * cuenta aparte, en `portalDesactivado`. Hasta hoy esta fila restaba solo
   * `conPortal` y metía dentro a los desactivados, así que el indicador decía
   * «Sin cuenta: 0» y la fila de al lado, en la misma pantalla, decía que sí
   * había pendiente.
   */
  sinPortal: number;
  /** Adultos con cuenta creada y apagada. Reactivarla no es crear otra. */
  portalDesactivado: number;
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
  UNIVERSIDAD: 'Universidad',
};

export const nivelLegible = (n: NivelEscolar): string => NIVEL_LEGIBLE[n] ?? n;

/**
 * Cruza `/familias` con `/alumnos`.
 *
 * `padron` puede llegar vacío: `/alumnos` responde 403 a RECEPCION, que sí ve
 * las familias. En ese caso los hijos se pintan con lo que trae `/familias`
 * —nombre y nivel— y las relaciones quedan como desconocidas, que es distinto
 * de inexistentes. Quien llama decide si avisar de la diferencia.
 *
 * Ya no recibe un tercer argumento `hayPadron`. Lo tuvo, y hacía lo contrario
 * de lo que dicen los dos comentarios de arriba: `!hayPadron` daba las
 * relaciones por CONOCIDAS, de modo que a RECEPCION —la única que se queda sin
 * padrón— se le afirmaba que a todo hijo sin vínculos embebidos le faltaba
 * tutor. El dato que de verdad contesta la pregunta viaja en la propia
 * respuesta de `/familias` (ver abajo), así que la bandera sobraba: un
 * parámetro que no decide nada es la siguiente contradicción esperando.
 */
export function aFilas(
  familias: readonly FamiliaListada[],
  padron: readonly AlumnoListado[] = [],
): FilaFamilia[] {
  const porAlumno = new Map<string, AlumnoListado>();
  for (const a of padron) porAlumno.set(a.id, a);

  return familias
    .map((f) => {
      const hijos: HijoDelCenso[] = f.alumnos.map((a) => {
        const completo = porAlumno.get(a.id);
        /* AUSENTE y VACÍO no son lo mismo, y confundirlos era el defecto: la
           lista vacía se leía como «no sé» y «hijos sin tutor» no se afirmaba
           nunca. `a.tutores === undefined` es una respuesta que no trae los
           vínculos; `a.tutores === []` es el servidor diciendo con todas las
           letras que ese alumno no tiene ninguno —el `include` de
           `familias.service.ts` trae siempre la relación, de modo que la lista
           llega vacía, no ausente—. Por eso `?.map(...) ?? null` y no
           `(… ?? []).map(...)`, que borra la diferencia en la primera línea. */
        const desdeFamilia =
          a.tutores?.map((r) => ({
            id: r.tutor.id,
            nombre: r.tutor.nombre,
            parentesco: r.parentesco,
            puedeConsentir: r.puedeConsentir,
          })) ?? null;
        const relaciones =
          desdeFamilia ??
          (completo?.tutores ?? []).map((r) => ({
            id: r.tutorId,
            nombre: r.tutor.nombre,
            parentesco: r.parentesco,
            puedeConsentir: r.puedeConsentir,
          }));
        // Se sabe quién responde por el niño si lo dijo `/familias` (aunque
        // dijera «nadie») o si el alumno viene en el padrón de `/alumnos`.
        const relacionesConocidas = desdeFamilia !== null || completo !== undefined;
        return {
          id: a.id,
          nombre: a.persona.nombre,
          nivel: a.nivel,
          grupo: a.grupo?.nombre ?? completo?.grupo?.nombre ?? '',
          activo: a.activo,
          tutores: relaciones,
          // Sin vínculos embebidos ni padrón no se afirma que falte un tutor.
          sinTutor: relacionesConocidas && relaciones.length === 0,
          sinQuienAutorice:
            relacionesConocidas &&
            relaciones.length > 0 &&
            relaciones.every((r) => !r.puedeConsentir),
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
          familiaId: f.id,
          familiaNombre: f.nombre,
          hijos: vinculos,
          // `UsuarioPublico` de `@escuela/dominio` no declara `ultimoAcceso`,
          // pero `/familias` lo manda dentro de `usuario`. Se lee con cuidado
          // en vez de ampliar un tipo compartido que no es de esta pantalla.
          ultimoAcceso:
            (t.usuario as { ultimoAcceso?: string | null } | null)?.ultimoAcceso ?? null,
        };
      });

      const conPortal = tutores.filter((t) => t.conPortal).length;
      const portalDesactivado = tutores.filter((t) => t.portalDesactivado).length;

      return {
        id: f.id,
        nombre: f.nombre,
        tutores,
        hijos,
        contacto: tutores.find((t) => t.conPortal) ?? tutores[0] ?? null,
        conPortal,
        sinPortal: tutores.length - conPortal - portalDesactivado,
        portalDesactivado,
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

/* ══════════════════════════════════════════════════════════════════════════
   QUÉ SABE CORTAR EL SERVIDOR — W2-FAMILIA (actualizado)

   `/familias` acepta `pagina`, `porPagina`, `q`, `sinPortal` y `falta`
   (sin-tutores | sin-hijos | hijos-sin-tutor). Los indicadores salen de
   `GET /familias/resumen`. La página ya trae grupo + vínculos tutor–alumno
   embebidos: no hace falta el padrón entero de `/alumnos`.
   ══════════════════════════════════════════════════════════════════════════ */

/** Todos los filtros de «qué falta» los corta el servidor. */
export function faltaLaCortaElServidor(_f: FiltroFalta): boolean {
  return true;
}

/** La selección entera se pide paginada (incluido el buscador). */
export function elServidorPuedePaginar(_c: CriteriosCenso): boolean {
  return true;
}

export function filtrar(filas: readonly FilaFamilia[], c: CriteriosCenso): FilaFamilia[] {
  const texto = normalizar(c.busqueda);
  return filas.filter((f) => {
    if (texto !== '' && !f.buscable.includes(texto)) return false;
    switch (c.falta) {
      case 'sin-portal':
        /* El filtro y el indicador contestan preguntas distintas, y por eso
           las cuentas no son la misma:
             · «Sin cuenta» (el KPI) — cuántas hay que crear.
             · «Sin portal» (este filtro) — quién NO PUEDE ENTRAR, que incluye
               a quien tiene la cuenta apagada, porque también hay que
               atenderlo (reactivar, no crear).
           La segunda es la del servidor: `filtroFamilias` en
           `familias.service.ts` corta con
           `OR: [{ usuario: null }, { usuario: { activo: false } }]`. Si aquí
           se mirara solo `sinPortal`, la lista local dejaría fuera familias
           que la misma consulta remota sí devuelve. */
        return f.sinPortal > 0 || f.portalDesactivado > 0;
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

/* ══════════════════════════════════════════════════════════════════════════
   LA MISMA PÁGINA, VISTA POR ADULTOS — W2-FAMILIA

   La unidad de trabajo de la secretaría no es la familia: es el adulto. «231
   sin cuenta» repartidos en 137 familias significa abrir 137 fichas para
   despachar 231 pendientes, y en dos de cada tres familias uno de los dos ya
   la tiene. La vista por adultos aplana eso: una fila por persona, con el
   botón encima.

   Se construye sobre las MISMAS filas que la tabla de familias —las de la
   página que devolvió el servidor—, no sobre otra petición. Por eso el pie de
   la sección dice de qué página son: 25 familias pueden traer 43 adultos, y
   una cifra sin su ámbito al lado es una cifra que se malinterpreta.
   ══════════════════════════════════════════════════════════════════════════ */

export function adultosDe(
  filas: readonly FilaFamilia[],
  soloSinCuenta: boolean,
): TutorDelCenso[] {
  const todos = filas.flatMap((f) => f.tutores);
  // Ojo: el filtro `sinPortal` del servidor recorta FAMILIAS, no adultos. Una
  // familia con la madre dentro y el padre fuera entra entera en la respuesta,
  // así que aquí hay que volver a filtrar o la lista de pendientes trae gente
  // que ya tiene cuenta.
  // `!t.conPortal` a propósito, y no `!conPortal && !portalDesactivado`: la
  // lista de pendientes es «quién no puede entrar», que es la pregunta que
  // corta `listarTutores(…, { sinPortal })` en el servidor. Un adulto con la
  // cuenta apagada sigue siendo trabajo de la secretaría —reactivarla—, aunque
  // no engorde el indicador «Sin cuenta», que cuenta las que hay que crear.
  const visibles = soloSinCuenta ? todos.filter((t) => !t.conPortal) : todos;
  return visibles.sort(
    (a, b) =>
      a.familiaNombre.localeCompare(b.familiaNombre, 'es') ||
      a.nombre.localeCompare(b.nombre, 'es'),
  );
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
