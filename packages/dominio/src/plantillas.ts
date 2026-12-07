/**
 * Plantillas de institución: el alta de una escuela sin código (propuesta aprobada por Adam, 07-12-2026).
 *
 * Dominio puro (sin Nest ni Prisma). Dada una plantilla («Preescolar y primaria», «Secundaria»…) y los niveles
 * que se eligieron (grados y grupos por grado), devuelve la estructura que se va a crear: niveles con su
 * organización y periodicidad, grupos (grado + letra) y materias por nivel y grado. Lo usan la API, para crear
 * todo en una transacción y para la vista previa, y la web, para enseñar «Se va a crear» antes de pulsar.
 *
 * ── Materias: Plan de Estudio 2022 de la SEP (Nueva Escuela Mexicana) y MCCEMS ──
 *
 * Fuentes oficiales, abiertas y leídas el 07-12-2026:
 *  - Plan de Estudio 2022 (Acuerdo 14/08/22, DOF 19-08-2022), §8.2 disciplinas por campo:
 *    https://dof.gob.mx/nota_detalle.php?codigo=5661845&fecha=19/08/2022
 *    https://educacionbasica.sep.gob.mx/wp-content/uploads/2024/07/Plan-de-Estudios-Educacion-Basica_digital-2024.pdf
 *  - Acuerdo 10/09/23 (evaluación y boleta), art. 7: preescolar y primaria se califican solo por los cuatro
 *    campos formativos; secundaria por disciplina:
 *    https://educacionbasica.sep.gob.mx/wp-content/uploads/2023/09/DOF_Diario_Oficial_de_la_Federacion_ACUERDO_numero_100923.pdf
 *  - Programa Sintético Fase 6 (secundaria): «Biología. Primer grado», «Física. Segundo grado»,
 *    «Química. Tercer grado», «Geografía. Primer grado»:
 *    https://educacionbasica.sep.gob.mx/wp-content/uploads/2024/08/7.pdf
 *  - Boletas oficiales DGAIR 2024-2025 (columnas por grado):
 *    https://dgair.sep.gob.mx/storage/recursos/CE/educacion_basica/2024_2025/boletascdmx25.pdf
 *  - MCCEMS vigente, Acuerdo 21/08/25 (DOF 15-08-2025), art. 11, formación fundamental (abroga el 09/08/23):
 *    https://dof.gob.mx/nota_detalle_popup.php?codigo=5765757
 *  - Ubicación por semestre: estructura curricular de la DGB, MCCEMS escolarizado 2025:
 *    https://dgb.sep.gob.mx/storage/recursos/2026/01/SAAh1woSSx-Mapa-Curricular-Comun-de-la-EMS.pdf
 *
 * Preescolar y primaria: solo los cuatro campos formativos, que es lo que va en boleta. Inglés, Educación
 * Física y Artes no son asignaturas aparte (viven dentro de Lenguajes y De lo Humano y lo Comunitario); si la
 * escuela los da como taller, los agrega después. Secundaria: las disciplinas de cada grado (Biología en 1.°,
 * Física en 2.°, Química en 3.°, Geografía solo en 1.°); Tutoría no cuenta para acreditar, pero se imparte.
 * Bachillerato: base mínima = las asignaturas del componente fundamental del Acuerdo 21/08/25, en el semestre
 * que les da la DGB. Inglés va de I a V como dice el DOF (el mapa DGB agrega un VI). No se precarga lo propio de
 * cada subsistema (laboratorios, optativas, submódulos laborales, formación socioemocional): eso lo agrega la
 * escuela. Otros subsistemas (DGETI, Colbach) reacomodan semestres; se ajusta en el paso «Materias».
 */
import type { NivelEscolar, OrganizacionNivel, Periodicidad, TipoInstitucion } from './enums';
import { UNIDADES_POR_NIVEL, nombreDeGrupo } from './estructura';

/* ── Catálogo SEP ─────────────────────────────────────────────────────── */

/** Los cuatro campos formativos de la educación básica (Plan 2022). */
export const CAMPOS_FORMATIVOS = Object.freeze([
  'Lenguajes',
  'Saberes y Pensamiento Científico',
  'Ética, Naturaleza y Sociedades',
  'De lo Humano y lo Comunitario',
] as const);

/** Secundaria (fase 6): disciplinas por grado, agrupadas en el orden de los campos formativos. */
const SECUNDARIA_POR_GRADO: Readonly<Record<number, readonly string[]>> = Object.freeze({
  1: [
    'Español',
    'Inglés',
    'Artes',
    'Matemáticas',
    'Biología',
    'Geografía',
    'Historia',
    'Formación Cívica y Ética',
    'Tecnología',
    'Educación Física',
    'Tutoría y Educación Socioemocional',
  ],
  2: [
    'Español',
    'Inglés',
    'Artes',
    'Matemáticas',
    'Física',
    'Historia',
    'Formación Cívica y Ética',
    'Tecnología',
    'Educación Física',
    'Tutoría y Educación Socioemocional',
  ],
  3: [
    'Español',
    'Inglés',
    'Artes',
    'Matemáticas',
    'Química',
    'Historia',
    'Formación Cívica y Ética',
    'Tecnología',
    'Educación Física',
    'Tutoría y Educación Socioemocional',
  ],
});

/** Bachillerato: formación fundamental del MCCEMS (Acuerdo 21/08/25) en el semestre que le da la DGB. */
const LYC = 'Lengua y Comunicación';
const PM = 'Pensamiento Matemático';
const CNET = 'Ciencias Naturales, Experimentales y Tecnología';
const CS = 'Ciencias Sociales';
const CH = 'Conciencia Histórica';
const PFH = 'Pensamiento Filosófico y Humanidades';
const CD = 'Cultura Digital';
const ING = 'Inglés';
const PREPA_POR_SEMESTRE: Readonly<Record<number, readonly string[]>> = Object.freeze({
  1: [`${LYC} I`, `${PM} I`, `${CNET} I`, `${CS} I`, `${PFH} I`, `${CD} I`, `${ING} I`],
  2: [`${LYC} II`, `${PM} II`, `${CNET} II`, `${CS} II`, `${PFH} II`, `${CD} II`, `${ING} II`],
  3: [`${LYC} III`, `${PM} III`, `${CNET} III`, `${PFH} III`, `${ING} III`],
  4: [`${PM} IV`, `${CNET} IV`, `${CS} III`, `${CH} I`, `${CD} III`, `${ING} IV`],
  5: [`${PM} V`, `${CNET} V`, `${CH} II`, `${ING} V`],
  6: [`${PM} VI`, `${CNET} VI`, `${CH} III`],
});

/** Las materias que la SEP fija a un grado de un nivel. Universidad no tiene: su plan es de cada carrera. */
export function materiasSep(nivel: NivelEscolar, grado: number): string[] {
  switch (nivel) {
    case 'PREESCOLAR':
    case 'PRIMARIA':
      return [...CAMPOS_FORMATIVOS];
    case 'SECUNDARIA':
      return [...(SECUNDARIA_POR_GRADO[grado] ?? [])];
    case 'PREPARATORIA':
      return [...(PREPA_POR_SEMESTRE[grado] ?? [])];
    case 'UNIVERSIDAD':
      return [];
  }
}

/* ── Plantillas ───────────────────────────────────────────────────────── */

export interface PlantillaDeInstitucion {
  tipo: TipoInstitucion;
  nombre: string;
  /** Niveles que se proponen marcados si no se elige nada. */
  nivelesPorDefecto: NivelEscolar[];
  /** Niveles que esta plantilla admite. */
  nivelesPermitidos: NivelEscolar[];
}

const TODOS: NivelEscolar[] = [
  'PREESCOLAR',
  'PRIMARIA',
  'SECUNDARIA',
  'PREPARATORIA',
  'UNIVERSIDAD',
];

export const PLANTILLAS: Readonly<Record<TipoInstitucion, PlantillaDeInstitucion>> = Object.freeze({
  PREESCOLAR_PRIMARIA: {
    tipo: 'PREESCOLAR_PRIMARIA',
    nombre: 'Preescolar y primaria',
    nivelesPorDefecto: ['PREESCOLAR', 'PRIMARIA'],
    nivelesPermitidos: ['PREESCOLAR', 'PRIMARIA'],
  },
  SECUNDARIA: {
    tipo: 'SECUNDARIA',
    nombre: 'Secundaria',
    nivelesPorDefecto: ['SECUNDARIA'],
    nivelesPermitidos: ['SECUNDARIA'],
  },
  PREPA_SEMESTRAL: {
    tipo: 'PREPA_SEMESTRAL',
    nombre: 'Prepa semestral',
    nivelesPorDefecto: ['PREPARATORIA'],
    nivelesPermitidos: ['PREPARATORIA'],
  },
  UNIVERSIDAD: {
    tipo: 'UNIVERSIDAD',
    nombre: 'Universidad',
    nivelesPorDefecto: ['UNIVERSIDAD'],
    nivelesPermitidos: ['UNIVERSIDAD'],
  },
  MIXTA: {
    tipo: 'MIXTA',
    nombre: 'Mixta',
    nivelesPorDefecto: ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA'],
    nivelesPermitidos: TODOS,
  },
});

/** Cómo se organiza cada nivel por omisión. Universidad: oferta libre semestral (bloque 5). */
export const ORGANIZACION_POR_NIVEL: Readonly<
  Record<
    NivelEscolar,
    { organizacion: OrganizacionNivel; periodicidad: Periodicidad; grados: number }
  >
> = Object.freeze({
  PREESCOLAR: { organizacion: 'GRUPO_FIJO', periodicidad: 'ANUAL', grados: 3 },
  PRIMARIA: { organizacion: 'GRUPO_FIJO', periodicidad: 'ANUAL', grados: 6 },
  SECUNDARIA: { organizacion: 'GRUPO_FIJO', periodicidad: 'ANUAL', grados: 3 },
  PREPARATORIA: { organizacion: 'GRUPO_FIJO', periodicidad: 'SEMESTRAL', grados: 6 },
  UNIVERSIDAD: { organizacion: 'OFERTA_LIBRE', periodicidad: 'SEMESTRAL', grados: 9 },
});

/** Límites del alta. Un grupo fijo de más de 60 alumnos ya no es un salón. */
export const LIMITES_PLANTILLA = Object.freeze({
  gruposPorGradoMax: 26,
  cupoMin: 1,
  cupoMax: 60,
  /** Universidad cuenta semestres: hasta 12 (carreras largas). */
  semestresUniversidadMax: 12,
  turnoMax: 30,
});

const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export interface NivelElegido {
  nivel: NivelEscolar | string;
  /** Grados del nivel en esta escuela. Por omisión, todos los del nivel. */
  grados?: number | null;
  /** Letras por grado (1 = solo A). Por omisión 1. Ignorado en universidad. */
  gruposPorGrado?: number | null;
  /** Cupo de cada grupo. Opcional. */
  cupo?: number | null;
  turno?: string | null;
  /**
   * Ajustes de un grado (asistente de estructura, bloque 2): «1.° y 2.° con A, B y C; 3.° a 6.° con A y B», o un cupo
   * distinto en un grado. Lo que no se diga aquí toma `gruposPorGrado` y `cupo` del nivel.
   */
  porGrado?: AjusteDeGrado[] | null;
}

export interface AjusteDeGrado {
  grado: number;
  gruposPorGrado?: number | null;
  cupo?: number | null;
}

export interface GrupoDePlantilla {
  nivel: NivelEscolar;
  grado: number;
  letra: string;
  cupo: number | null;
  nombre: string;
}

export interface MateriaDePlantilla {
  /** Nombre con el que se guarda; único en la escuela (se le agrega el nivel si dos niveles la comparten). */
  nombre: string;
  nivel: NivelEscolar;
  /** Grados en los que se imparte. */
  grados: number[];
}

export interface NivelDePlantilla {
  nivel: NivelEscolar;
  organizacion: OrganizacionNivel;
  periodicidad: Periodicidad;
  grados: number;
  gruposPorGrado: number;
  cupo: number | null;
  turno: string;
  grupos: GrupoDePlantilla[];
  /** Materias SEP por grado: `{ 1: ['Español', …], 2: […] }`. */
  materiasPorGrado: Record<number, string[]>;
}

export interface EstructuraDePlantilla {
  tipo: TipoInstitucion;
  niveles: NivelDePlantilla[];
  grupos: GrupoDePlantilla[];
  materias: MateriaDePlantilla[];
  conteos: { niveles: number; grupos: number; materias: number };
}

export type ResultadoDePlantilla =
  { ok: true; valor: EstructuraDePlantilla } | { ok: false; mensaje: string };

const NOMBRE_NIVEL: Record<NivelEscolar, string> = {
  PREESCOLAR: 'Preescolar',
  PRIMARIA: 'Primaria',
  SECUNDARIA: 'Secundaria',
  PREPARATORIA: 'Preparatoria',
  UNIVERSIDAD: 'Universidad',
};

const esEntero = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/**
 * Arma la estructura de una escuela a partir de su plantilla y los niveles elegidos. Sin niveles, toma los de la
 * plantilla con sus grados completos y un grupo (A) por grado. Los errores salen en español, listos para mostrar.
 */
export function armarEstructura(
  tipo: TipoInstitucion | string,
  elegidos?: NivelElegido[] | null,
): ResultadoDePlantilla {
  const plantilla = PLANTILLAS[tipo as TipoInstitucion];
  if (!plantilla) return { ok: false, mensaje: 'Elige el tipo de institución.' };
  const entrada: NivelElegido[] =
    elegidos && elegidos.length
      ? elegidos
      : plantilla.nivelesPorDefecto.map((nivel) => ({ nivel }));

  const vistos = new Set<string>();
  const niveles: NivelDePlantilla[] = [];
  for (const e of entrada) {
    const nivel = e?.nivel as NivelEscolar;
    if (!UNIDADES_POR_NIVEL[nivel]) return { ok: false, mensaje: 'Hay un nivel que no existe.' };
    const nombreNivel = NOMBRE_NIVEL[nivel];
    if (!plantilla.nivelesPermitidos.includes(nivel)) {
      return {
        ok: false,
        mensaje: `La plantilla «${plantilla.nombre}» no lleva ${nombreNivel.toLowerCase()}.`,
      };
    }
    if (vistos.has(nivel)) return { ok: false, mensaje: `${nombreNivel} viene dos veces.` };
    vistos.add(nivel);

    const base = ORGANIZACION_POR_NIVEL[nivel];
    const maxGrados =
      nivel === 'UNIVERSIDAD'
        ? LIMITES_PLANTILLA.semestresUniversidadMax
        : UNIDADES_POR_NIVEL[nivel].max;
    const grados = e.grados ?? base.grados;
    if (!esEntero(grados) || grados < 1 || grados > maxGrados) {
      return {
        ok: false,
        mensaje: `En ${nombreNivel.toLowerCase()} los grados van de 1 a ${maxGrados}.`,
      };
    }
    const universidad = nivel === 'UNIVERSIDAD';
    const gruposPorGrado = universidad ? 0 : (e.gruposPorGrado ?? 1);
    if (
      !universidad &&
      (!esEntero(gruposPorGrado) ||
        gruposPorGrado < 1 ||
        gruposPorGrado > LIMITES_PLANTILLA.gruposPorGradoMax)
    ) {
      return {
        ok: false,
        mensaje: `En ${nombreNivel.toLowerCase()} los grupos por grado van de 1 a ${LIMITES_PLANTILLA.gruposPorGradoMax} (de la A a la Z).`,
      };
    }
    let cupo: number | null = null;
    if (e.cupo !== null && e.cupo !== undefined) {
      if (
        !esEntero(e.cupo) ||
        e.cupo < LIMITES_PLANTILLA.cupoMin ||
        e.cupo > LIMITES_PLANTILLA.cupoMax
      ) {
        return {
          ok: false,
          mensaje: `El cupo por grupo va de ${LIMITES_PLANTILLA.cupoMin} a ${LIMITES_PLANTILLA.cupoMax} alumnos, o se deja vacío.`,
        };
      }
      cupo = e.cupo;
    }
    const turno =
      String(e.turno ?? '')
        .trim()
        .replace(/\s+/g, ' ') || 'Matutino';
    if (turno.length > LIMITES_PLANTILLA.turnoMax) {
      return {
        ok: false,
        mensaje: `El turno va en ${LIMITES_PLANTILLA.turnoMax} letras como máximo.`,
      };
    }

    // Ajustes por grado: se validan con las mismas reglas que los del nivel.
    const ajustes = new Map<number, { letras: number; cupo: number | null }>();
    for (const a of e.porGrado ?? []) {
      if (!esEntero(a?.grado) || a.grado < 1 || a.grado > grados) {
        return {
          ok: false,
          mensaje: `En ${nombreNivel.toLowerCase()} hay un ajuste para un grado que no existe (van de 1 a ${grados}).`,
        };
      }
      if (ajustes.has(a.grado)) {
        return { ok: false, mensaje: `En ${nombreNivel.toLowerCase()} el grado ${a.grado} viene dos veces.` };
      }
      const letras = universidad ? 0 : (a.gruposPorGrado ?? gruposPorGrado);
      if (
        !universidad &&
        (!esEntero(letras) || letras < 1 || letras > LIMITES_PLANTILLA.gruposPorGradoMax)
      ) {
        return {
          ok: false,
          mensaje: `En ${nombreNivel.toLowerCase()} los grupos por grado van de 1 a ${LIMITES_PLANTILLA.gruposPorGradoMax} (de la A a la Z).`,
        };
      }
      let cupoDelGrado = cupo;
      if (a.cupo !== undefined) {
        if (
          a.cupo !== null &&
          (!esEntero(a.cupo) ||
            a.cupo < LIMITES_PLANTILLA.cupoMin ||
            a.cupo > LIMITES_PLANTILLA.cupoMax)
        ) {
          return {
            ok: false,
            mensaje: `El cupo por grupo va de ${LIMITES_PLANTILLA.cupoMin} a ${LIMITES_PLANTILLA.cupoMax} alumnos, o se deja vacío.`,
          };
        }
        cupoDelGrado = a.cupo;
      }
      ajustes.set(a.grado, { letras, cupo: cupoDelGrado });
    }

    const grupos: GrupoDePlantilla[] = [];
    const materiasPorGrado: Record<number, string[]> = {};
    for (let g = 1; g <= grados; g++) {
      const ajuste = ajustes.get(g);
      const letras = ajuste?.letras ?? gruposPorGrado;
      for (let i = 0; i < letras; i++) {
        const letra = LETRAS[i]!;
        grupos.push({
          nivel,
          grado: g,
          letra,
          cupo: ajuste ? ajuste.cupo : cupo,
          nombre: nombreDeGrupo({ nivel, grado: g, letra }),
        });
      }
      const m = materiasSep(nivel, g);
      if (m.length) materiasPorGrado[g] = m;
    }
    niveles.push({ nivel, ...base, grados, gruposPorGrado, cupo, turno, grupos, materiasPorGrado });
  }

  // Materias únicas por nivel; si dos niveles comparten nombre («Lenguajes» en preescolar y primaria),
  // se le agrega el nivel, porque en la escuela el nombre de la materia es único.
  const porNivel = niveles.map((n) => {
    const mapa = new Map<string, number[]>();
    for (const [g, nombres] of Object.entries(n.materiasPorGrado)) {
      for (const nombre of nombres) mapa.set(nombre, [...(mapa.get(nombre) ?? []), Number(g)]);
    }
    return { nivel: n.nivel, mapa };
  });
  const cuantos = new Map<string, number>();
  for (const { mapa } of porNivel)
    for (const nombre of mapa.keys()) cuantos.set(nombre, (cuantos.get(nombre) ?? 0) + 1);
  const materias: MateriaDePlantilla[] = porNivel.flatMap(({ nivel, mapa }) =>
    [...mapa.entries()].map(([nombre, grados]) => ({
      nombre: (cuantos.get(nombre) ?? 0) > 1 ? `${nombre} (${NOMBRE_NIVEL[nivel]})` : nombre,
      nivel,
      grados,
    })),
  );

  const grupos = niveles.flatMap((n) => n.grupos);
  return {
    ok: true,
    valor: {
      tipo: plantilla.tipo,
      niveles,
      grupos,
      materias,
      conteos: { niveles: niveles.length, grupos: grupos.length, materias: materias.length },
    },
  };
}
