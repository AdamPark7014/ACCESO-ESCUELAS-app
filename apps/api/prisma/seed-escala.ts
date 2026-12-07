/**
 * Sembrado a escala: el plantel completo, no la maqueta de dos alumnos.
 *
 * Por qué existe: con 2 alumnos, 1 curso y 1 cargo, toda tabla se ve vacía,
 * ningún filtro tiene nada que filtrar y ningún tablero enseña una
 * distribución. Quien diseña pantallas contra esos datos diseña contra una
 * mentira — se le olvida el estado vacío, la paginación, el nombre largo y el
 * día con 40% de faltas.
 *
 * Tres reglas que gobiernan este archivo:
 *
 *  1. **Determinista.** Todo el azar sale de una semilla fija. Dos corridas
 *     producen exactamente los mismos 200 alumnos, para que un pantallazo de
 *     ayer siga valiendo hoy y un bug sea reproducible.
 *  2. **Idempotente.** Los ids se calculan (`sd-al-001`), no se generan. Se
 *     inserta con `createMany({ skipDuplicates: true })`, así que volver a
 *     correr el seed no duplica nada ni pisa lo que ya existía. Lo único que
 *     se borra y se rehace son los eventos de acceso, porque su ventana es
 *     relativa a HOY y tienen que moverse con el calendario.
 *  3. **Sin biométricos.** Ni una plantilla, ni un `photoData`. Solo el
 *     `hctPersonId` y la fecha de enrolamiento (ADR-0005).
 *
 * Todo lo que crea lleva el prefijo `sd-` (sembrado demo) para poder
 * distinguirlo del `seed-*` de los usuarios demo originales, que NO se toca.
 */
import type { PrismaClient } from '@prisma/client';
import {
  fechaEnZona,
  inicioDelDiaEnZona,
  zonaEscolar,
} from '../src/escuela/dominio/zona-escolar';
import {
  clasificarPasoObservado,
  JORNADA_POR_OMISION,
  minutosDeHhMm,
} from '../src/escuela/jornada.dominio';
import {
  claveDePeriodo,
  pesosEquitativos,
  tramosDelCiclo,
} from '../src/escuela/dominio/boleta';
import { calendarioOficial2026_2027 } from '../src/escuela/inasistencia.calendario';

// ───────────────────────────────────────────────────────────────────────────
// Azar con semilla: mulberry32. No es criptografía, es reproducibilidad.
// ───────────────────────────────────────────────────────────────────────────
const SEMILLA = 20260904;

function crearAzar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const azar = crearAzar(SEMILLA);
const entero = (min: number, max: number) => min + Math.floor(azar() * (max - min + 1));
const elegir = <T>(lista: readonly T[]): T => lista[Math.floor(azar() * lista.length)];
const ocurre = (probabilidad: number) => azar() < probabilidad;
const num = (n: number, ancho = 3) => String(n).padStart(ancho, '0');

// ───────────────────────────────────────────────────────────────────────────
// Nombres. Verosímiles para México, inventados a propósito: ningún dato de
// aquí corresponde a una persona real.
// ───────────────────────────────────────────────────────────────────────────
const NOMBRES_M = [
  'Santiago', 'Mateo', 'Diego', 'Emiliano', 'Sebastián', 'Leonardo', 'Iker',
  'Ángel', 'Maximiliano', 'Alejandro', 'Emmanuel', 'Rodrigo', 'Bruno', 'Julián',
  'Damián', 'Axel', 'Gael', 'Tadeo', 'Héctor', 'Ignacio', 'Cuauhtémoc', 'Rafael',
] as const;
const NOMBRES_F = [
  'Sofía', 'Valentina', 'Regina', 'Ximena', 'Camila', 'Renata', 'María José',
  'Victoria', 'Fernanda', 'Isabella', 'Daniela', 'Andrea', 'Paulina', 'Ana Sofía',
  'Mariana', 'Emilia', 'Citlali', 'Itzel', 'Guadalupe', 'Ariadna', 'Frida', 'Jimena',
] as const;
const APELLIDOS = [
  'Hernández', 'García', 'Martínez', 'López', 'González', 'Pérez', 'Rodríguez',
  'Sánchez', 'Ramírez', 'Cruz', 'Flores', 'Gómez', 'Morales', 'Vázquez', 'Reyes',
  'Jiménez', 'Torres', 'Díaz', 'Gutiérrez', 'Ruiz', 'Mendoza', 'Aguilar',
  'Ortiz', 'Castillo', 'Romero', 'Álvarez', 'Chávez', 'Ramos', 'Domínguez',
  'Herrera', 'Medina', 'Guerrero', 'Rojas', 'Xicoténcatl', 'Tenorio', 'Estrada',
] as const;
const NOMBRES_TUTOR_M = [
  'Jorge', 'Luis', 'Miguel', 'Carlos', 'Roberto', 'Javier', 'Arturo', 'Enrique',
  'Fernando', 'Óscar', 'Ricardo', 'Salvador', 'Gerardo', 'Alfonso',
] as const;
const NOMBRES_TUTOR_F = [
  'Guadalupe', 'María Elena', 'Rosa', 'Alejandra', 'Verónica', 'Claudia', 'Norma',
  'Leticia', 'Patricia', 'Adriana', 'Silvia', 'Martha', 'Beatriz', 'Rocío',
] as const;
const PARENTESCOS_CONSIENTEN = ['madre', 'padre', 'tutor legal'] as const;
const PARENTESCOS_NO_CONSIENTEN = ['abuela', 'abuelo', 'tía', 'tío', 'hermana mayor'] as const;

/** «María Elena» → «mariaelena». Para armar correos que se puedan teclear. */
function sinAcentos(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z]/g, '')
    .toLowerCase();
}

// ───────────────────────────────────────────────────────────────────────────
// Grupos: 10 repartidos en los cuatro niveles. Los dos primeros son los que
// ya crea el seed base, para que los alumnos demo tengan compañeros.
// ───────────────────────────────────────────────────────────────────────────
type Nivel = 'PREESCOLAR' | 'PRIMARIA' | 'SECUNDARIA' | 'PREPARATORIA';

const GRUPOS: Array<{ nombre: string; nivel: Nivel }> = [
  { nombre: 'Maternal A', nivel: 'PREESCOLAR' },
  { nombre: 'Kínder 2 A', nivel: 'PREESCOLAR' },
  { nombre: '1o Primaria A', nivel: 'PRIMARIA' },
  { nombre: '2o Primaria A', nivel: 'PRIMARIA' },
  { nombre: '3o Primaria B', nivel: 'PRIMARIA' },
  { nombre: '5o Primaria A', nivel: 'PRIMARIA' },
  { nombre: '1o Secundaria A', nivel: 'SECUNDARIA' },
  { nombre: '3o Secundaria B', nivel: 'SECUNDARIA' },
  { nombre: '2o Semestre A', nivel: 'PREPARATORIA' },
  { nombre: '4o Semestre B', nivel: 'PREPARATORIA' },
];

const MATERIAS: Record<Nivel, string[]> = {
  PREESCOLAR: ['Lenguaje y comunicación', 'Pensamiento matemático', 'Exploración del mundo'],
  PRIMARIA: ['Español', 'Matemáticas', 'Ciencias Naturales', 'Formación Cívica y Ética'],
  SECUNDARIA: ['Español II', 'Matemáticas II', 'Biología', 'Historia de México'],
  PREPARATORIA: ['Literatura', 'Cálculo Diferencial', 'Química', 'Ética y Ciudadanía'],
};

/**
 * La clave con la que el colegio conoce cada materia en sus papeles.
 * `Materia.clave` es opcional; se siembra porque una boleta sin claves obliga
 * a leer nombres de cuarenta caracteres en una tabla estrecha. Lo que no esté
 * en este mapa se crea sin clave, que también es un estado válido.
 */
const CLAVES_MATERIA: Record<string, string> = {
  'Lenguaje y comunicación': 'LYC',
  'Pensamiento matemático': 'PMAT',
  'Exploración del mundo': 'EXM',
  Español: 'ESP',
  Matemáticas: 'MAT',
  'Ciencias Naturales': 'CN',
  'Formación Cívica y Ética': 'FCE',
  'Español II': 'ESP2',
  'Matemáticas II': 'MAT2',
  Biología: 'BIO',
  'Historia de México': 'HMX',
  Literatura: 'LIT',
  'Cálculo Diferencial': 'CALD',
  Química: 'QUI',
  'Ética y Ciudadanía': 'ETC',
  Inglés: 'ING',
  'Educación Física': 'EF',
  Artes: 'ART',
  'Educación Socioemocional': 'ESOC',
  'Educación Artística': 'EART',
};

/**
 * Materias del mapa curricular a las que este sembrado NO les pone curso.
 *
 * No es un descuido. Un catálogo real siempre tiene materias sin grupo
 * asignado todavía —el inglés que da un externo, la educación física que
 * comparten los cuatro niveles—, y la pantalla de materias tiene que saber
 * pintar esa fila sin parecer rota.
 *
 * `Educación Artística` va inactiva a propósito: la SEP la renombró a `Artes`
 * en el plan vigente. Una materia retirada es exactamente lo que hay que poder
 * archivar sin borrar las calificaciones que se pusieron bajo su nombre.
 */
const MATERIAS_SIN_CURSO: Array<{ nombre: string; nivel: Nivel | null; activa: boolean }> = [
  { nombre: 'Inglés', nivel: null, activa: true },
  { nombre: 'Educación Física', nivel: null, activa: true },
  { nombre: 'Artes', nivel: null, activa: true },
  { nombre: 'Educación Socioemocional', nivel: null, activa: true },
  { nombre: 'Educación Artística', nivel: null, activa: false },
];

/**
 * Cursos cuyo nombre no es el del catálogo. Hoy solo el del seed base:
 * «Matemáticas 1o» es la Matemáticas de primaria con el grado pegado detrás.
 * Sin este alias el curso demo se quedaría sin materia y la portada del
 * docente demo enseñaría un curso huérfano.
 */
const ALIAS_DE_CURSO: Record<string, string> = {
  'Matemáticas 1o': 'Matemáticas',
};

/** `Español II` → `sd-materia-espanolii`. Determinista, para poder resembrar. */
function idDeMateria(nombre: string): string {
  return `sd-materia-${sinAcentos(nombre)}`;
}

const TOTAL_ALUMNOS = 200;
const DIAS_HISTORIA = 90;

/**
 * El ciclo son TRES trimestres, aunque solo dos tengan calificaciones.
 *
 * El tercero se siembra vacío y abierto a propósito: es el «te falta capturar
 * antes de que cierre» que la portada del docente tiene que saber enseñar, y
 * es además el único modo de que los pesos sumen 1 sin mentir — dos tercios
 * de un ciclo de tres no valen un ciclo entero.
 */
const PERIODOS_DEL_CICLO = [1, 2, 3].map((n) => claveDePeriodo(2026, 'T', n));

/** Los periodos en los que este sembrado captura calificaciones y boletas. */
const PERIODOS = PERIODOS_DEL_CICLO.slice(0, 2);

/** Inserta en trozos: un `createMany` de 25 000 filas ahoga el parámetro máximo. */
async function porLotes<T>(filas: T[], tamano: number, fn: (lote: T[]) => Promise<unknown>) {
  for (let i = 0; i < filas.length; i += tamano) {
    await fn(filas.slice(i, i + tamano));
  }
}

export interface ContextoSembrado {
  tenantId: string;
  cicloId: string;
  avisoId: string;
  avisoHash: string;
  sitioId: string;
  /** Puertas del seed base, ya creadas. */
  puertaEntradaId: string;
  puertaSalidaId: string;
  passwordHash: string;
  /**
   * Los alumnos de la familia demo, que crea el seed base. Entran aquí para
   * que también tengan asistencia, calificaciones y boletas: el tutor demo es
   * la cuenta con la que se revisa el portal, y si su expediente sale vacío
   * el portal parece roto aunque el plantel tenga 200 alumnos.
   */
  alumnosDemo: Array<{
    id: string;
    personaId: string;
    nombre: string;
    nivel: Nivel;
    /** Nombre del grupo tal como aparece en GRUPOS; si no está, se ignora. */
    grupoNombre: string;
  }>;
}

export interface ResumenSembrado {
  grupos: number;
  alumnos: number;
  familias: number;
  tutores: number;
  consentimientos: number;
  cargos: number;
  intentosPago: number;
  cursos: number;
  tareas: number;
  entregas: number;
  calificaciones: number;
  boletas: number;
  eventos: number;
  marcajes: number;
  diasHabiles: number;
  arco: number;
  puertasNuevas: number;
  // ── El espinazo académico ────────────────────────────────────────────────
  materias: number;
  cursosConMateria: number;
  periodos: number;
  /** Suma de los pesos. Tiene que dar 1 exacto o la boleta final se niega. */
  pesoTotal: number;
  asignacionesDocente: number;
  /** De las anteriores, las que están vigentes HOY. */
  asignacionesVigentes: number;
  diasNoLaborables: number;
  /**
   * Con qué cuenta se comprueba cada caso raro de `DocenteCurso`. Se devuelve
   * porque un dato sembrado que nadie sabe dónde mirar es un dato que no
   * existe: el turno siguiente tiene que poder entrar y verlo.
   */
  cuentasDeMuestra: {
    auxiliar: string;
    suplenteVigente: string;
    suplenteVencida: string;
  };
}

export async function sembrarEscala(
  prisma: PrismaClient,
  ctx: ContextoSembrado,
): Promise<ResumenSembrado> {
  const zona = zonaEscolar();
  const ahora = new Date();
  /** Cuándo se firmó el consentimiento y se enroló el rostro: al inicio del ciclo. */
  const inicioDeCurso = new Date(ahora.getTime() - 150 * 86_400_000);

  // ── Grupos ───────────────────────────────────────────────────────────────
  const gruposIds: string[] = [];
  for (let i = 0; i < GRUPOS.length; i++) {
    const g = GRUPOS[i];
    const fila = await prisma.grupoEscolar.upsert({
      where: { cicloId_nombre: { cicloId: ctx.cicloId, nombre: g.nombre } },
      update: { nivel: g.nivel },
      create: {
        tenantId: ctx.tenantId,
        cicloId: ctx.cicloId,
        nombre: g.nombre,
        nivel: g.nivel,
      },
    });
    gruposIds.push(fila.id);
  }

  // ── Alumnos, familias y tutores ──────────────────────────────────────────
  // El reparto de familias es lo que hace verosímil el portal: 1 de cada 3
  // alumnos tiene un hermano en el colegio, y los hermanos caen en grupos
  // distintos (el índice avanza de grupo en grupo).
  interface AlumnoPlan {
    idx: number;
    id: string;
    personaId: string;
    hctPersonId: string;
    nombre: string;
    familiaIdx: number;
    grupoIdx: number;
    nivel: Nivel;
    activo: boolean;
    facial: 'OTORGADO' | 'REVOCADO' | 'NINGUNO';
  }

  const personas: Array<Record<string, unknown>> = [];
  const alumnos: AlumnoPlan[] = [];
  const familias: Array<{ id: string; nombre: string }> = [];
  const apellidoDeFamilia: string[] = [];

  let familiaIdx = -1;
  for (let i = 0; i < TOTAL_ALUMNOS; i++) {
    const grupoIdx = i % GRUPOS.length;
    const nivel = GRUPOS[grupoIdx].nivel;

    // Hermano de la familia anterior, o familia nueva.
    const hermano = familiaIdx >= 0 && ocurre(0.32);
    if (!hermano) {
      familiaIdx = familias.length;
      const apellido = elegir(APELLIDOS);
      const segundo = elegir(APELLIDOS);
      apellidoDeFamilia.push(`${apellido} ${segundo}`);
      familias.push({
        id: `sd-fam-${num(familiaIdx)}`,
        nombre: `Familia ${apellido} ${segundo}`,
      });
    }

    const pila = ocurre(0.5) ? NOMBRES_M : NOMBRES_F;
    const nombre = `${elegir(pila)} ${apellidoDeFamilia[familiaIdx]}`;
    const id = `sd-al-${num(i)}`;
    const personaId = `sd-per-${num(i)}`;

    // Un 4% dado de baja: las bajas existen y las pantallas tienen que
    // decidir si las ocultan o las tachan.
    const activo = !ocurre(0.04);
    // Un 7% sin consentimiento facial y un 6% revocado: el tablero de
    // privacidad necesita tener a quién señalar.
    const facial: AlumnoPlan['facial'] = ocurre(0.07)
      ? 'NINGUNO'
      : ocurre(0.065)
        ? 'REVOCADO'
        : 'OTORGADO';

    alumnos.push({
      idx: i,
      id,
      personaId,
      hctPersonId: `sd-hct-${num(i)}`,
      nombre,
      familiaIdx,
      grupoIdx,
      nivel,
      activo,
      facial,
    });

    // Rostro enrolado en el ciclo vigente para la mayoría. El 15% restante es
    // la lista de trabajo de re-enrolamiento: consintieron, pero su rostro
    // sigue sellado en el ciclo pasado y ya no vale como credencial (ADR-0006).
    const enrolado = facial === 'OTORGADO' && ocurre(0.85);
    personas.push({
      id: personaId,
      tenantId: ctx.tenantId,
      hctPersonId: `sd-hct-${num(i)}`,
      nombre,
      tipo: 'ALUMNO',
      activo,
      consintioBiometricos: facial === 'OTORGADO',
      consintioBiometricosEn: facial === 'OTORGADO' ? inicioDeCurso : null,
      rostroEnroladoEn: enrolado ? inicioDeCurso : null,
      rostroCicloId: enrolado ? ctx.cicloId : null,
    });
  }

  await prisma.familia.createMany({
    data: familias.map((f) => ({ id: f.id, tenantId: ctx.tenantId, nombre: f.nombre })),
    skipDuplicates: true,
  });
  await porLotes(personas, 500, (lote) =>
    prisma.persona.createMany({ data: lote as never, skipDuplicates: true }),
  );
  await porLotes(alumnos, 500, (lote) =>
    prisma.alumno.createMany({
      data: lote.map((a) => ({
        id: a.id,
        tenantId: ctx.tenantId,
        personaId: a.personaId,
        familiaId: `sd-fam-${num(a.familiaIdx)}`,
        grupoId: gruposIds[a.grupoIdx],
        nivel: a.nivel,
        activo: a.activo,
        // Preescolar va con QR o tarjeta: la terminal facial no cubre 1.15 m.
        credencialAlterna: a.nivel === 'PREESCOLAR' || ocurre(0.05),
        curp: ocurre(0.7) ? curpFalso(a) : null,
      })),
      skipDuplicates: true,
    }),
  );

  // Tutores: 1 o 2 por familia. El segundo a veces es abuela o tío y NO
  // puede consentir biométricos — es el caso que rompe el flujo de
  // enrolamiento si la interfaz no lo distingue.
  const tutores: Array<{
    id: string;
    familiaIdx: number;
    nombre: string;
    email: string;
    telefono: string;
    puedeConsentir: boolean;
    parentesco: string;
  }> = [];
  for (let f = 0; f < familias.length; f++) {
    const cuantos = ocurre(0.62) ? 2 : 1;
    for (let t = 0; t < cuantos; t++) {
      const principal = t === 0;
      const pila = t === 0 ? NOMBRES_TUTOR_F : NOMBRES_TUTOR_M;
      const nombrePila = elegir(pila);
      const puedeConsentir = principal || ocurre(0.7);
      const nombre = `${nombrePila} ${apellidoDeFamilia[f]}`;
      const idx = tutores.length;
      tutores.push({
        id: `sd-tut-${num(idx)}`,
        familiaIdx: f,
        nombre,
        email: `${sinAcentos(nombrePila)}.${sinAcentos(apellidoDeFamilia[f].split(' ')[0])}${idx}@correo-demo.mx`,
        telefono: `55${num(entero(10000000, 99999999), 8)}`,
        puedeConsentir,
        parentesco: puedeConsentir
          ? elegir(PARENTESCOS_CONSIENTEN)
          : elegir(PARENTESCOS_NO_CONSIENTEN),
      });
    }
  }

  await porLotes(tutores, 500, (lote) =>
    prisma.tutor.createMany({
      data: lote.map((t) => ({
        id: t.id,
        tenantId: ctx.tenantId,
        familiaId: `sd-fam-${num(t.familiaIdx)}`,
        nombre: t.nombre,
        email: t.email,
        telefono: t.telefono,
      })),
      skipDuplicates: true,
    }),
  );

  // Vínculos tutor↔alumno. Un tutor de familia con dos hijos queda ligado a
  // los dos: es como se prueba que el portal familia no mezcla expedientes.
  const tutoresPorFamilia = new Map<number, typeof tutores>();
  for (const t of tutores) {
    const lista = tutoresPorFamilia.get(t.familiaIdx) ?? [];
    lista.push(t);
    tutoresPorFamilia.set(t.familiaIdx, lista);
  }
  const relaciones: Array<Record<string, unknown>> = [];
  for (const a of alumnos) {
    for (const t of tutoresPorFamilia.get(a.familiaIdx) ?? []) {
      relaciones.push({
        id: `sd-rel-${t.id}-${a.id}`,
        tutorId: t.id,
        alumnoId: a.id,
        parentesco: t.parentesco,
        puedeConsentir: t.puedeConsentir,
      });
    }
  }
  await porLotes(relaciones, 1000, (lote) =>
    prisma.relacionTutorAlumno.createMany({ data: lote as never, skipDuplicates: true }),
  );

  // ── Consentimientos: todos los propósitos, todos los estados ─────────────
  const MEDIOS = ['FIRMA_ELECTRONICA', 'FIRMA_AUTOGRAFA', 'PORTAL_TUTOR'] as const;
  const consentimientos: Array<Record<string, unknown>> = [];
  const desde = new Date(ahora.getTime() - 200 * 86_400_000);

  for (const a of alumnos) {
    const consentidores = (tutoresPorFamilia.get(a.familiaIdx) ?? []).filter(
      (t) => t.puedeConsentir,
    );
    if (consentidores.length === 0) continue;
    const tutor = consentidores[0];

    const agregar = (
      proposito: string,
      estado: 'OTORGADO' | 'REVOCADO',
      sufijo: string,
    ) => {
      const otorgadoEn = new Date(desde.getTime() + entero(0, 150) * 86_400_000);
      consentimientos.push({
        id: `sd-con-${a.id}-${sufijo}`,
        tenantId: ctx.tenantId,
        alumnoId: a.id,
        tutorId: tutor.id,
        avisoId: ctx.avisoId,
        avisoHash: ctx.avisoHash,
        proposito,
        estado,
        // El biométrico exige medio escrito; los demás pueden ir por portal.
        medio: proposito === 'FACIAL_BIOMETRICO' ? elegir(MEDIOS) : 'PORTAL_TUTOR',
        otorgadoEn,
        revocadoEn:
          estado === 'REVOCADO'
            ? new Date(otorgadoEn.getTime() + entero(5, 60) * 86_400_000)
            : null,
      });
    };

    if (a.facial === 'OTORGADO') agregar('FACIAL_BIOMETRICO', 'OTORGADO', 'fac');
    if (a.facial === 'REVOCADO') agregar('FACIAL_BIOMETRICO', 'REVOCADO', 'fac');
    if (ocurre(0.92)) agregar('COMUNICACIONES', ocurre(0.95) ? 'OTORGADO' : 'REVOCADO', 'com');
    if (ocurre(0.82)) agregar('LMS', 'OTORGADO', 'lms');
    if (ocurre(0.6)) agregar('IMAGEN_ALUMNO', ocurre(0.85) ? 'OTORGADO' : 'REVOCADO', 'img');
    if (ocurre(0.25)) agregar('ANALITICA', ocurre(0.7) ? 'OTORGADO' : 'REVOCADO', 'ana');
  }
  await porLotes(consentimientos, 1000, (lote) =>
    prisma.consentimiento.createMany({ data: lote as never, skipDuplicates: true }),
  );

  // ── Cobranza: los cuatro estados + intentos de pago ──────────────────────
  const cargos: Array<Record<string, unknown>> = [];
  const intentos: Array<Record<string, unknown>> = [];
  for (const a of alumnos) {
    const r = azar();
    const estado =
      r < 0.45 ? 'PAGADO' : r < 0.78 ? 'PENDIENTE' : r < 0.9 ? 'VENCIDO' : 'CONDONADO';
    const creadoEn = new Date(ahora.getTime() - entero(20, 180) * 86_400_000);
    const pagadoEn =
      estado === 'PAGADO'
        ? new Date(creadoEn.getTime() + entero(1, 25) * 86_400_000)
        : null;
    cargos.push({
      id: `sd-car-${a.id}`,
      tenantId: ctx.tenantId,
      alumnoId: a.id,
      cicloId: ctx.cicloId,
      quienPaga: ocurre(0.75) ? 'FAMILIA' : 'ESCUELA',
      montoCentavos: 30000,
      moneda: 'MXN',
      estado,
      creadoEn,
      pagadoEn,
      motivoCondonacion:
        estado === 'CONDONADO'
          ? elegir([
              'Beca socioeconómica autorizada por dirección',
              'Hermano con beca deportiva; segunda colegiatura exenta',
              'Convenio con el sindicato de maestros',
            ])
          : null,
      condonadoEn:
        estado === 'CONDONADO'
          ? new Date(creadoEn.getTime() + entero(5, 40) * 86_400_000)
          : null,
    });

    if (estado === 'PAGADO') {
      intentos.push({
        id: `sd-pi-${a.id}-ok`,
        tenantId: ctx.tenantId,
        cargoId: `sd-car-${a.id}`,
        proveedor: ocurre(0.5) ? 'STRIPE' : 'MERCADOPAGO',
        estado: 'PAGADO',
        idExterno: `ext-${a.id}`,
        idempotencyKey: `sd-idem-${a.id}-ok`,
        creadoEn: pagadoEn ?? creadoEn,
      });
    } else if (estado === 'PENDIENTE' && ocurre(0.35)) {
      // Intento a medias: el tutor abrió el checkout y no lo cerró. Es el
      // caso que la pantalla de cobranza tiene que saber explicar.
      intentos.push({
        id: `sd-pi-${a.id}-med`,
        tenantId: ctx.tenantId,
        cargoId: `sd-car-${a.id}`,
        proveedor: 'STRIPE',
        estado: ocurre(0.5) ? 'PENDIENTE' : 'FALLIDO',
        idExterno: null,
        idempotencyKey: `sd-idem-${a.id}-med`,
        creadoEn: new Date(creadoEn.getTime() + entero(1, 10) * 86_400_000),
      });
    }
  }
  await porLotes(cargos, 500, (lote) =>
    prisma.cargoPlataforma.createMany({ data: lote as never, skipDuplicates: true }),
  );
  await porLotes(intentos, 500, (lote) =>
    prisma.pagoIntento.createMany({ data: lote as never, skipDuplicates: true }),
  );

  // ── Docentes ─────────────────────────────────────────────────────────────
  const docentes: Array<{ id: string; email: string; nombre: string }> = [];
  for (let d = 0; d < 6; d++) {
    const nombre = `${elegir(d % 2 === 0 ? NOMBRES_TUTOR_F : NOMBRES_TUTOR_M)} ${elegir(APELLIDOS)}`;
    docentes.push({
      id: `sd-doc-${num(d)}`,
      email: `docente${d}@acceso-escuelas.mx`,
      nombre,
    });
  }
  await prisma.usuario.createMany({
    data: docentes.map((d) => ({
      id: d.id,
      email: d.email,
      nombre: d.nombre,
      passwordHash: ctx.passwordHash,
      rol: 'DOCENTE' as const,
      tenantId: ctx.tenantId,
    })),
    skipDuplicates: true,
  });

  // ── Aula: cursos, rúbricas, tareas, materiales, entregas ─────────────────
  const cursos: Array<{ id: string; grupoIdx: number; nombre: string }> = [];
  const rubricas: Array<Record<string, unknown>> = [];
  const criterios: Array<Record<string, unknown>> = [];
  const tareas: Array<{ id: string; cursoId: string; grupoIdx: number }> = [];
  const tareasFilas: Array<Record<string, unknown>> = [];
  const materiales: Array<Record<string, unknown>> = [];

  for (let g = 0; g < GRUPOS.length; g++) {
    const nivel = GRUPOS[g].nivel;

    const rubricaId = `sd-rub-${num(g)}`;
    rubricas.push({
      id: rubricaId,
      tenantId: ctx.tenantId,
      cursoId: null,
      nombre: `Rúbrica de proyecto — ${GRUPOS[g].nombre}`,
    });
    const criteriosNombres = ['Contenido', 'Ortografía y redacción', 'Entrega puntual'];
    criteriosNombres.forEach((n, k) => {
      criterios.push({
        id: `sd-cri-${num(g)}-${k}`,
        rubricaId,
        nombre: n,
        maxPuntos: [50, 30, 20][k],
      });
    });

    MATERIAS[nivel].forEach((materia, m) => {
      const cursoId = `sd-cur-${num(g)}-${m}`;
      cursos.push({ id: cursoId, grupoIdx: g, nombre: materia });

      for (let t = 0; t < 3; t++) {
        const tareaId = `sd-tar-${num(g)}-${m}-${t}`;
        tareas.push({ id: tareaId, cursoId, grupoIdx: g });
        tareasFilas.push({
          id: tareaId,
          cursoId,
          titulo: `${materia}: actividad ${t + 1}`,
          descripcion: `Resuelve las páginas indicadas del cuadernillo de ${materia}.`,
          // Una vencida, una de esta semana y una futura: los tres estados
          // que tiene que pintar el aula.
          venceEn: new Date(ahora.getTime() + [-14, 2, 21][t] * 86_400_000),
          rubricaId: t === 2 ? rubricaId : null,
        });
      }

      materiales.push(
        {
          id: `sd-mat-${num(g)}-${m}-0`,
          cursoId,
          tareaId: null,
          titulo: `Programa de ${materia}`,
          url: 'https://ejemplo-colegio.mx/materiales/programa.pdf',
        },
        {
          id: `sd-mat-${num(g)}-${m}-1`,
          cursoId,
          tareaId: `sd-tar-${num(g)}-${m}-0`,
          titulo: `Cuadernillo ${materia}`,
          url: 'https://ejemplo-colegio.mx/materiales/cuadernillo.pdf',
        },
      );
    });
  }

  await prisma.curso.createMany({
    data: cursos.map((c, i) => ({
      id: c.id,
      tenantId: ctx.tenantId,
      grupoId: gruposIds[c.grupoIdx],
      nombre: c.nombre,
      docenteUsuarioId: docentes[i % docentes.length].id,
    })),
    skipDuplicates: true,
  });
  await prisma.rubrica.createMany({ data: rubricas as never, skipDuplicates: true });
  await prisma.criterioRubrica.createMany({ data: criterios as never, skipDuplicates: true });
  await porLotes(tareasFilas, 500, (lote) =>
    prisma.tarea.createMany({ data: lote as never, skipDuplicates: true }),
  );
  await porLotes(materiales, 500, (lote) =>
    prisma.materialCurso.createMany({ data: lote as never, skipDuplicates: true }),
  );

  // ═════════════════════════════════════════════════════════════════════════
  // EL ESPINAZO ACADÉMICO: materias, periodos, quién da qué y qué días no hay
  // clase.
  //
  // Por qué está aquí y no detrás de un migrador que alguien pulse:
  // `DocenteCurso` es la autoridad desde S3-ACADEMICO. `alcanceDe()` resuelve
  // con ella el alcance de un DOCENTE y NO tiene respaldo al campo viejo
  // `Curso.docenteUsuarioId`, así que una base sembrada sin estas filas le
  // devuelve `{ grupoIds: [], cursoIds: [] }` a TODO maestro: cero grupos,
  // cero cursos, cero alumnos, cero tareas. Un aula vacía no es un estado
  // vacío que haya que saber pintar; es el producto apagado.
  //
  // Los migradores (`POST /docentes/migrar`, `/materias/derivar-de-cursos`)
  // siguen existiendo y siguen siendo los que arreglan un colegio que ya está
  // en marcha. Esto es lo que hace que una base recién sembrada nazca sana.
  // ═════════════════════════════════════════════════════════════════════════
  const ciclo = await prisma.cicloEscolar.findUnique({ where: { id: ctx.cicloId } });
  if (!ciclo) {
    throw new Error(`El ciclo ${ctx.cicloId} no existe; el seed base tiene que crearlo antes.`);
  }
  const DIA = 86_400_000;

  // ── Materias ─────────────────────────────────────────────────────────────
  // El catálogo sale de `MATERIAS`, que es lo mismo que da nombre a los
  // cursos: así el catálogo y el aula no pueden divergir. `Curso.nombre` no se
  // toca — el texto libre se queda como está y `materiaId` es lo que agrupa.
  const materiasPlan: Array<{ nombre: string; nivel: Nivel | null; activa: boolean }> = [];
  for (const [nivel, nombres] of Object.entries(MATERIAS) as Array<[Nivel, string[]]>) {
    for (const nombre of nombres) materiasPlan.push({ nombre, nivel, activa: true });
  }
  materiasPlan.push(...MATERIAS_SIN_CURSO);

  await prisma.materia.createMany({
    data: materiasPlan.map((m) => ({
      id: idDeMateria(m.nombre),
      tenantId: ctx.tenantId,
      nombre: m.nombre,
      clave: CLAVES_MATERIA[m.nombre] ?? null,
      nivel: m.nivel,
      activa: m.activa,
    })) as never,
    skipDuplicates: true,
  });

  // Enlace curso→materia por nombre. El filtro lleva `materiaId: null` a
  // propósito: si dirección ya reasignó un curso a mano, una resiembra no se
  // lo pisa.
  for (const m of materiasPlan) {
    const nombresDeCurso = [
      m.nombre,
      ...Object.keys(ALIAS_DE_CURSO).filter((alias) => ALIAS_DE_CURSO[alias] === m.nombre),
    ];
    await prisma.curso.updateMany({
      where: { tenantId: ctx.tenantId, nombre: { in: nombresDeCurso }, materiaId: null },
      data: { materiaId: idDeMateria(m.nombre) },
    });
  }

  // ── Periodos de evaluación ───────────────────────────────────────────────
  // Las fechas se trocean con `tramosDelCiclo`, la misma función que usa el
  // generador del servidor, y los pesos con `pesosEquitativos`, que reparte
  // 0.333 / 0.333 / 0.334 para que sumen 1 EXACTO con tres decimales — que es
  // lo que admite `Decimal(4,3)` y lo que `promedioFinalPonderado` exige antes
  // de dar una calificación final.
  //
  // T1 queda cerrado y T2 y T3 abiertos, que es lo que cuentan los datos que
  // ya hay: la boleta de T1 está publicada, la de T2 capturada sin publicar y
  // T3 no tiene nada. La interfaz necesita los dos casos —un periodo donde no
  // se puede capturar y uno donde sí— y aquí los tiene.
  //
  // El `cerradoEn` se recorta a HOY si el tramo aún no ha terminado. No es un
  // capricho: el ciclo va del 17-ago-2026 al 10-jul-2027, pero el resto de
  // este sembrado cuelga del reloj (la boleta de T1 se publicó «hace 45
  // días»), así que los dos calendarios no coinciden. Entre poner una fecha
  // de cierre en el futuro —que es un imposible: cerrar es pretérito— y
  // recortarla a hoy, se recorta.
  const tramos = tramosDelCiclo(ciclo.inicia, ciclo.termina, PERIODOS_DEL_CICLO.length);
  const pesos = pesosEquitativos(PERIODOS_DEL_CICLO.length);
  const periodosPlan = PERIODOS_DEL_CICLO.map((nombre, i) => ({
    id: `sd-periodo-${nombre}`,
    tenantId: ctx.tenantId,
    cicloId: ctx.cicloId,
    nombre,
    orden: i + 1,
    inicia: tramos[i].inicia,
    termina: tramos[i].termina,
    peso: pesos[i],
    cerradoEn:
      i === 0 ? new Date(Math.min(tramos[i].termina.getTime(), ahora.getTime())) : null,
  }));
  await prisma.periodoEvaluacion.createMany({
    data: periodosPlan as never,
    skipDuplicates: true,
  });

  // ── Quién da qué curso, en qué papel y hasta cuándo ──────────────────────
  const titularDeCurso = new Map(cursos.map((c, i) => [c.id, docentes[i % docentes.length].id]));
  const primerCursoDe = (grupoIdx: number) => {
    const c = cursos.find((x) => x.grupoIdx === grupoIdx);
    if (!c) throw new Error(`El grupo ${grupoIdx} no tiene cursos que asignar.`);
    return c;
  };
  /**
   * Un docente que HOY no es titular de nada en ese grupo: el caso «curso
   * ajeno». Se calcula en vez de teclear un índice para que siga siendo
   * correcto si mañana cambian los grupos o las materias.
   */
  const ajenoAlGrupo = (grupoIdx: number, preferirDistintosDe: string[] = []) => {
    const ocupados = new Set(
      cursos.filter((c) => c.grupoIdx === grupoIdx).map((c) => titularDeCurso.get(c.id)),
    );
    const libres = docentes.filter((d) => !ocupados.has(d.id));
    if (libres.length === 0) {
      throw new Error(`Todos los docentes son titulares en el grupo ${grupoIdx}.`);
    }
    return libres.find((d) => !preferirDistintosDe.includes(d.id)) ?? libres[0];
  };

  const asignaciones: Array<Record<string, unknown>> = [];

  // 1. El TITULAR de cada curso, derivado del campo legado. `desde` es el
  //    arranque del ciclo y no `now()`, igual que hace `POST /docentes/migrar`:
  //    el titular lleva dando el curso desde que empezó el año, y con `now()`
  //    cualquier consulta con fecha anterior lo vería como que no lo daba.
  for (const c of cursos) {
    asignaciones.push({
      id: `sd-dc-tit-${c.id}`,
      tenantId: ctx.tenantId,
      cursoId: c.id,
      usuarioId: titularDeCurso.get(c.id),
      papel: 'TITULAR',
      desde: ciclo.inicia,
      hasta: null,
    });
  }

  // 2. Un AUXILIAR en curso ajeno: el maestro de apoyo, que existe en todo
  //    colegio y que con `Curso.docenteUsuarioId` era literalmente
  //    inexpresable — el campo admite uno.
  const cursoAuxiliar = primerCursoDe(2); // 1o Primaria A
  const docenteAuxiliar = ajenoAlGrupo(2);
  asignaciones.push({
    id: `sd-dc-aux-${cursoAuxiliar.id}`,
    tenantId: ctx.tenantId,
    cursoId: cursoAuxiliar.id,
    usuarioId: docenteAuxiliar.id,
    papel: 'AUXILIAR',
    desde: ciclo.inicia,
    hasta: null,
  });

  // 3. Una SUPLENTE vigente con fin previsto: cubre una incapacidad y el
  //    `hasta` ya está puesto. Hoy ve el grupo; el día que venza deja de
  //    verlo sin que nadie tenga que acordarse de quitárselo.
  const cursoSuplente = primerCursoDe(6); // 1o Secundaria A
  const docenteSuplente = ajenoAlGrupo(6, [docenteAuxiliar.id]);
  asignaciones.push({
    id: `sd-dc-sup-${cursoSuplente.id}`,
    tenantId: ctx.tenantId,
    cursoId: cursoSuplente.id,
    usuarioId: docenteSuplente.id,
    papel: 'SUPLENTE',
    desde: new Date(ahora.getTime() - 30 * DIA),
    hasta: new Date(ahora.getTime() + 45 * DIA),
  });

  // 4. Una suplencia YA TERMINADA. Es la fila que prueba lo único que un campo
  //    suelto no podía hacer: que un maestro DEJE de ver un grupo. Cae en un
  //    grupo donde ese docente no tiene ninguna otra asignación, porque si
  //    tuviera otra seguiría viendo el grupo y la prueba no probaría nada.
  const cursoVencido = primerCursoDe(8); // 2o Semestre A
  const docenteVencido = ajenoAlGrupo(8, [docenteAuxiliar.id, docenteSuplente.id]);
  asignaciones.push({
    id: `sd-dc-venc-${cursoVencido.id}`,
    tenantId: ctx.tenantId,
    cursoId: cursoVencido.id,
    usuarioId: docenteVencido.id,
    papel: 'SUPLENTE',
    desde: new Date(ahora.getTime() - 120 * DIA),
    hasta: new Date(ahora.getTime() - 20 * DIA),
  });

  await porLotes(asignaciones, 500, (lote) =>
    prisma.docenteCurso.createMany({ data: lote as never, skipDuplicates: true }),
  );

  // ── Días sin clase ───────────────────────────────────────────────────────
  // El calendario oficial sale de `inasistencia.calendario.ts`, donde ya vive
  // calculado a partir de las reglas que lo generan (LFT art. 74, último
  // viernes del mes para el consejo técnico, Pascua para la semana santa).
  // Copiarlo aquí sería un segundo calendario que el día que la SEP mueva una
  // fecha diría otra cosa.
  //
  // Los ids fijos NO son cosmética: la unicidad del esquema es
  // `(tenantId, fecha, nivel)` y en Postgres dos NULL no chocan, así que
  // `skipDuplicates` por sí solo NO impide duplicar los días de plantel
  // completo. El choque tiene que ir por la llave primaria.
  const diasNoLaborables: Array<Record<string, unknown>> = calendarioOficial2026_2027().map(
    (d) => ({
      id: `sd-dnl-${d.fecha}`,
      tenantId: ctx.tenantId,
      fecha: new Date(`${d.fecha}T00:00:00.000Z`),
      tipo: d.tipo,
      motivo: d.motivo,
      nivel: null,
    }),
  );
  // Los dos tipos que ningún calendario oficial puede saber, porque los decide
  // el plantel. Sin ellos, `TipoDiaNoLaborable` tiene dos valores que ninguna
  // pantalla ha visto nunca.
  diasNoLaborables.push(
    {
      id: 'sd-dnl-aniversario-plantel',
      tenantId: ctx.tenantId,
      fecha: new Date('2026-10-12T00:00:00.000Z'),
      tipo: 'ASUETO_DEL_PLANTEL',
      motivo: 'Aniversario de la fundación del colegio. Lo decide el plantel, no la SEP.',
      nivel: null,
    },
    {
      id: 'sd-dnl-fumigacion-preescolar',
      tenantId: ctx.tenantId,
      fecha: new Date('2027-02-19T00:00:00.000Z'),
      tipo: 'SUSPENSION',
      motivo:
        'Fumigación del edificio de preescolar. Solo preescolar: el resto del plantel tiene clases.',
      nivel: 'PREESCOLAR',
    },
  );
  await porLotes(diasNoLaborables, 500, (lote) =>
    prisma.diaNoLaborable.createMany({ data: lote as never, skipDuplicates: true }),
  );

  // Los alumnos demo se suman a partir de aquí: comparten aula, asistencia y
  // boletas con los 200 generados, pero su familia, tutores, consentimientos y
  // cargo los crea el seed base y aquí no se tocan.
  const todos: AlumnoPlan[] = [
    ...alumnos,
    ...ctx.alumnosDemo
      .map((d, i) => ({
        idx: 1000 + i,
        id: d.id,
        personaId: d.personaId,
        hctPersonId: '',
        nombre: d.nombre,
        familiaIdx: -1,
        grupoIdx: GRUPOS.findIndex((g) => g.nombre === d.grupoNombre),
        nivel: d.nivel,
        activo: true,
        facial: 'OTORGADO' as const,
      }))
      .filter((d) => d.grupoIdx >= 0),
  ];

  const alumnosPorGrupo = new Map<number, AlumnoPlan[]>();
  for (const a of todos) {
    const l = alumnosPorGrupo.get(a.grupoIdx) ?? [];
    l.push(a);
    alumnosPorGrupo.set(a.grupoIdx, l);
  }

  const entregas: Array<Record<string, unknown>> = [];
  for (const t of tareas) {
    for (const a of alumnosPorGrupo.get(t.grupoIdx) ?? []) {
      if (!ocurre(0.72)) continue; // no todos entregan: eso es el aula real
      entregas.push({
        id: `sd-ent-${t.id}-${a.id}`,
        tareaId: t.id,
        alumnoId: a.id,
        enviadaEn: new Date(ahora.getTime() - entero(1, 30) * 86_400_000),
        calificacion: ocurre(0.8) ? entero(60, 100) : null,
      });
    }
  }
  await porLotes(entregas, 1000, (lote) =>
    prisma.entrega.createMany({ data: lote as never, skipDuplicates: true }),
  );

  // ── Calificaciones y boletas (una publicada, una sin publicar) ───────────
  const calificaciones: Array<Record<string, unknown>> = [];
  const boletas: Array<Record<string, unknown>> = [];
  const cursosPorGrupo = new Map<number, typeof cursos>();
  for (const c of cursos) {
    const l = cursosPorGrupo.get(c.grupoIdx) ?? [];
    l.push(c);
    cursosPorGrupo.set(c.grupoIdx, l);
  }

  for (const a of todos) {
    const susCursos = cursosPorGrupo.get(a.grupoIdx) ?? [];
    PERIODOS.forEach((periodo, p) => {
      const snapshot: Array<Record<string, unknown>> = [];
      for (const c of susCursos) {
        const valor = Math.round((entero(55, 100) + entero(55, 100)) / 2);
        calificaciones.push({
          id: `sd-cal-${a.id}-${c.id}-${p}`,
          tenantId: ctx.tenantId,
          alumnoId: a.id,
          cursoId: c.id,
          periodo,
          valor,
          comentario: valor < 70 ? 'Requiere apoyo adicional en casa.' : '',
        });
        snapshot.push({
          cursoId: c.id,
          cursoNombre: c.nombre,
          valor,
          comentario: valor < 70 ? 'Requiere apoyo adicional en casa.' : '',
        });
      }
      // T1 publicada, T2 capturada pero aún no publicada: el tutor solo debe
      // ver la primera.
      const publicada = p === 0;
      boletas.push({
        id: `sd-bol-${a.id}-${p}`,
        tenantId: ctx.tenantId,
        alumnoId: a.id,
        cicloId: ctx.cicloId,
        periodo,
        publicada,
        publicadaEn: publicada ? new Date(ahora.getTime() - 45 * 86_400_000) : null,
        snapshot,
      });
    });
  }
  await porLotes(calificaciones, 1000, (lote) =>
    prisma.calificacion.createMany({ data: lote as never, skipDuplicates: true }),
  );
  await porLotes(boletas, 500, (lote) =>
    prisma.boleta.createMany({ data: lote as never, skipDuplicates: true }),
  );

  // ── Calendario ───────────────────────────────────────────────────────────
  const eventosCal: Array<Record<string, unknown>> = [];
  for (let d = -20; d <= 40; d += 7) {
    const dia = new Date(ahora.getTime() + d * 86_400_000);
    dia.setHours(9, 0, 0, 0);
    eventosCal.push({
      id: `sd-cal-plantel-${d}`,
      tenantId: ctx.tenantId,
      cursoId: null, // evento de todo el plantel: el tutor también lo ve
      titulo: elegir([
        'Consejo Técnico Escolar (suspensión de clases)',
        'Simulacro de evacuación',
        'Ceremonia cívica',
        'Junta general de padres de familia',
      ]),
      inicia: dia,
      termina: new Date(dia.getTime() + 2 * 3_600_000),
    });
  }
  cursos.slice(0, 12).forEach((c, i) => {
    const dia = new Date(ahora.getTime() + (i - 4) * 3 * 86_400_000);
    dia.setHours(11, 0, 0, 0);
    eventosCal.push({
      id: `sd-cal-curso-${i}`,
      tenantId: ctx.tenantId,
      cursoId: c.id,
      titulo: `Examen de ${c.nombre}`,
      inicia: dia,
      termina: new Date(dia.getTime() + 3_600_000),
    });
  });
  await prisma.eventoCalendario.createMany({
    data: eventosCal as never,
    skipDuplicates: true,
  });

  // ── Puertas con distinta salud ───────────────────────────────────────────
  // Tres estados para que la pantalla de acceso tenga qué enseñar:
  //  - la de entrada, ACTIVA (registró un paso hace minutos);
  //  - la de primaria, SILENCIOSA (murió hace tres días y nadie se enteró);
  //  - la de secundaria, SIN_DATOS (recién instalada, jamás vio un paso).
  const puertaSilenciosa = await prisma.puerta.upsert({
    where: {
      sitioId_hctResourceId: { sitioId: ctx.sitioId, hctResourceId: 'sd-door-primaria' },
    },
    update: { nombre: 'Torniquete primaria', sentido: 'ENTRADA' },
    create: {
      sitioId: ctx.sitioId,
      hctResourceId: 'sd-door-primaria',
      nombre: 'Torniquete primaria',
      sentido: 'ENTRADA',
    },
  });
  await prisma.puerta.upsert({
    where: {
      sitioId_hctResourceId: { sitioId: ctx.sitioId, hctResourceId: 'sd-door-secundaria' },
    },
    update: { nombre: 'Torniquete secundaria (recién instalado)', sentido: 'ENTRADA' },
    create: {
      sitioId: ctx.sitioId,
      hctResourceId: 'sd-door-secundaria',
      nombre: 'Torniquete secundaria (recién instalado)',
      sentido: 'ENTRADA',
    },
  });

  // Persona de vigilancia: da el latido reciente del plantel sin ensuciar la
  // asistencia (solo las personas tipo ALUMNO se proyectan a marcajes).
  const vigilancia = await prisma.persona.upsert({
    where: {
      tenantId_hctPersonId: { tenantId: ctx.tenantId, hctPersonId: 'sd-hct-vigilancia' },
    },
    update: { nombre: 'Vigilancia (turno matutino)' },
    create: {
      tenantId: ctx.tenantId,
      hctPersonId: 'sd-hct-vigilancia',
      nombre: 'Vigilancia (turno matutino)',
      tipo: 'STAFF',
    },
  });

  // ── 90 días de eventos de acceso y su asistencia ─────────────────────────
  // Se borran y se rehacen: su ventana es relativa a HOY. Todo lo demás es
  // acumulativo e idempotente; esto tiene que moverse con el calendario.
  await prisma.asistenciaMarcaje.deleteMany({ where: { id: { startsWith: 'sd-mar-' } } });
  await prisma.eventoAcceso.deleteMany({ where: { hctEventId: { startsWith: 'sd-ev-' } } });

  const hoy = fechaEnZona(ahora, zona);
  const dias: string[] = [];
  for (let d = DIAS_HISTORIA - 1; d >= 0; d--) {
    dias.push(fechaEnZona(new Date(inicioDelDiaEnZona(hoy, zona).getTime() - d * 86_400_000), zona));
  }

  const eventos: Array<Record<string, unknown>> = [];
  const marcajes: Array<Record<string, unknown>> = [];
  let diasHabiles = 0;

  for (let d = 0; d < dias.length; d++) {
    const dia = dias[d];
    // Fin de semana: el plantel está cerrado y no se inventa tráfico. Es lo
    // que hace que un tablero semanal se vea como una semana de verdad.
    const semana = new Date(`${dia}T12:00:00Z`).getUTCDay();
    if (semana === 0 || semana === 6) continue;
    diasHabiles++;
    /** La puerta de primaria dejó de reportar hace tres días. */
    const antesDeQueMuriera = d < dias.length - 3;

    const medianoche = inicioDelDiaEnZona(dia, zona).getTime();
    const esHoy = dia === hoy;
    // Un día de cada doce amanece con 35% de faltas: puente, lluvia, marcha.
    // Sin esos días, cualquier alerta de ausentismo parece rota.
    const diaDeFaltas = ocurre(0.08);
    const tasaFalta = diaDeFaltas ? 0.35 : 0.045;

    for (const a of todos) {
      if (!a.activo) continue;
      if (ocurre(tasaFalta)) continue;

      const puertaEntrada =
        a.nivel === 'PRIMARIA' && antesDeQueMuriera
          ? puertaSilenciosa.id
          : ctx.puertaEntradaId;

      const minEntrada = minutoEntrada(a.nivel);
      const idEntrada = `sd-ev-${dia}-${a.idx}-e`;
      eventos.push({
        id: idEntrada,
        hctEventId: idEntrada,
        ocurrioEn: new Date(medianoche + minEntrada * 60_000),
        tipo: 1,
        exitoso: true,
        personaId: a.personaId,
        puertaId: puertaEntrada,
        personaNombre: a.nombre,
        puertaNombre: 'Entrada',
      });
      marcajes.push({
        id: `sd-mar-${dia}-${a.idx}-e`,
        tenantId: ctx.tenantId,
        alumnoId: a.id,
        eventoAccesoId: idEntrada,
        ocurrioEn: new Date(medianoche + minEntrada * 60_000),
        sentido: 'ENTRADA',
        exitoso: true,
        // El veredicto se siembra con la MISMA función que usa la proyección
        // en vivo. Sembrarlo a mano sería inventar un segundo criterio, y el
        // día que la jornada cambie los dos dirían cosas distintas.
        clasificacion: clasificarPasoObservado({
          alumnoActivo: true,
          nivel: a.nivel,
          credencialAlterna: false,
          sentido: 'ENTRADA',
          exitoso: true,
          ocurrioEn: new Date(medianoche + minEntrada * 60_000),
          zona,
          jornada: JORNADA_POR_OMISION[a.nivel],
        }),
      });

      // Hoy antes de la hora de salida todavía no hay salidas: si sembráramos
      // la salida de las 14:00 a las 9 de la mañana, el panel enseñaría el
      // futuro.
      const minSalida = minutoSalida(a.nivel);
      const salidaYaPaso = !esHoy || minutosDesde(medianoche, ahora) > minSalida;
      // Un 3% se va sin registrar: el torniquete de salida no siempre alcanza.
      if (salidaYaPaso && !ocurre(0.03)) {
        const idSalida = `sd-ev-${dia}-${a.idx}-s`;
        eventos.push({
          id: idSalida,
          hctEventId: idSalida,
          ocurrioEn: new Date(medianoche + minSalida * 60_000),
          tipo: 1,
          exitoso: true,
          personaId: a.personaId,
          puertaId: ctx.puertaSalidaId,
          personaNombre: a.nombre,
          puertaNombre: 'Salida',
        });
        marcajes.push({
          id: `sd-mar-${dia}-${a.idx}-s`,
          tenantId: ctx.tenantId,
          alumnoId: a.id,
          eventoAccesoId: idSalida,
          ocurrioEn: new Date(medianoche + minSalida * 60_000),
          sentido: 'SALIDA',
          exitoso: true,
          clasificacion: 'SALIDA',
        });
      }
    }
  }

  // El latido: la puerta de entrada registró un paso hace minutos. Sin él,
  // el plantel entero se ve en calma y ninguna puerta se marca SILENCIOSA
  // (que es justo lo correcto de noche, y por eso hay que provocarlo aquí).
  const idLatido = `sd-ev-latido-vigilancia`;
  eventos.push({
    id: idLatido,
    hctEventId: idLatido,
    ocurrioEn: new Date(ahora.getTime() - 12 * 60_000),
    tipo: 1,
    exitoso: true,
    personaId: vigilancia.id,
    puertaId: ctx.puertaEntradaId,
    personaNombre: vigilancia.nombre,
    puertaNombre: 'Entrada',
  });

  await porLotes(eventos, 2000, (lote) =>
    prisma.eventoAcceso.createMany({ data: lote as never, skipDuplicates: true }),
  );
  await porLotes(marcajes, 2000, (lote) =>
    prisma.asistenciaMarcaje.createMany({ data: lote as never, skipDuplicates: true }),
  );

  // ── ARCO en cuatro puntos del reloj ──────────────────────────────────────
  const arco = await sembrarArco(prisma, ctx, alumnos, tutoresPorFamilia, ahora);

  // Los conteos del espinazo se leen de la base, no del plan: en la segunda
  // corrida el plan inserta cero y lo que hay que enseñar es lo que quedó.
  const [materiasEnBase, cursosConMateria, periodosEnBase, asignacionesTotales, asignacionesVigentes, diasEnBase] =
    await Promise.all([
      prisma.materia.count({ where: { tenantId: ctx.tenantId } }),
      prisma.curso.count({ where: { tenantId: ctx.tenantId, materiaId: { not: null } } }),
      prisma.periodoEvaluacion.count({ where: { tenantId: ctx.tenantId, cicloId: ctx.cicloId } }),
      prisma.docenteCurso.count({ where: { tenantId: ctx.tenantId } }),
      prisma.docenteCurso.count({
        where: {
          tenantId: ctx.tenantId,
          desde: { lte: ahora },
          OR: [{ hasta: null }, { hasta: { gt: ahora } }],
        },
      }),
      prisma.diaNoLaborable.count({ where: { tenantId: ctx.tenantId } }),
    ]);

  // Bloque 3: la regla de grupo fijo para lo sembrado directo en Prisma (cada alumno activo, en las clases de su grupo).
  await prisma.$executeRawUnsafe(`INSERT INTO "InscripcionSeccion" ("id", "tenantId", "alumnoId", "cursoId", "origen", "estado", "inscritoEn", "actualizadoEn") SELECT 'ins_' || replace(gen_random_uuid()::text, '-', ''), a."tenantId", a."id", c."id", 'GRUPO', 'INSCRITO', now(), now() FROM "Alumno" a JOIN "Curso" c ON c."grupoId" = a."grupoId" AND c."tenantId" = a."tenantId" WHERE a."activo" = true ON CONFLICT ("alumnoId", "cursoId") DO NOTHING`);

  return {
    grupos: GRUPOS.length,
    alumnos: todos.length,
    familias: familias.length,
    tutores: tutores.length,
    consentimientos: consentimientos.length,
    cargos: cargos.length,
    intentosPago: intentos.length,
    cursos: cursos.length,
    tareas: tareasFilas.length,
    entregas: entregas.length,
    calificaciones: calificaciones.length,
    boletas: boletas.length,
    eventos: eventos.length,
    marcajes: marcajes.length,
    diasHabiles,
    arco,
    puertasNuevas: 2,
    materias: materiasEnBase,
    cursosConMateria,
    periodos: periodosEnBase,
    pesoTotal: pesos.reduce((t, p) => t + p, 0),
    asignacionesDocente: asignacionesTotales,
    asignacionesVigentes,
    diasNoLaborables: diasEnBase,
    cuentasDeMuestra: {
      auxiliar: docenteAuxiliar.email,
      suplenteVigente: docenteSuplente.email,
      suplenteVencida: docenteVencido.email,
    },
  };
}

/** Minutos transcurridos desde la medianoche local hasta `ahora`. */
function minutosDesde(medianoche: number, ahora: Date): number {
  return Math.floor((ahora.getTime() - medianoche) / 60_000);
}

/**
 * Entrada, medida contra la hora límite del NIVEL, no contra un 8:00 fijo.
 *
 * Antes esta función devolvía la misma distribución para todo el mundo, que
 * era razonable mientras la jornada no existía como dato. Ya existe, y con
 * ella secundaria entra a las 07:15 y preescolar a las 08:45: un sembrado
 * plano dejaba a secundaria con un 80% de retardos y a preescolar con casi
 * ninguno, y eso no es un plantel, es un artefacto del generador.
 *
 * El grueso llega en los 45 minutos antes del límite, un escalón dentro de la
 * media hora siguiente y una cola que llega a los 75 minutos tarde. Sale
 * alrededor de un 22% de retardos por nivel, que es de lo que un informe de
 * puntualidad tiene algo que decir.
 */
function minutoEntrada(nivel: Nivel): number {
  const limite = minutosDeHhMm(JORNADA_POR_OMISION[nivel].entradaHasta) ?? 8 * 60;
  const r = azar();
  if (r < 0.78) return limite - entero(0, 45);
  if (r < 0.94) return limite + 1 + entero(0, 29);
  return limite + 31 + entero(0, 45);
}

/** Salida: preescolar sale antes que el resto. */
function minutoSalida(nivel: Nivel): number {
  if (nivel === 'PREESCOLAR') return 13 * 60 + entero(0, 45);
  return 14 * 60 + entero(0, 60);
}

/** CURP con la forma correcta pero inventada. No corresponde a nadie. */
function curpFalso(a: { nombre: string; idx: number }): string {
  const letras = 'ABCDEFGHIJKLMNPQRSTUVWXYZ';
  const cuatro = (a.nombre.replace(/[^A-Za-zÁÉÍÓÚÑ]/g, '').toUpperCase() + 'XXXX')
    .slice(0, 4)
    .replace(/[^A-Z]/g, 'X');
  const anio = num(entero(8, 22), 2);
  const mes = num(entero(1, 12), 2);
  const dia = num(entero(1, 28), 2);
  const sexo = a.idx % 2 === 0 ? 'H' : 'M';
  const estado = elegir(['DF', 'PL', 'MC', 'JC', 'NL', 'VZ'] as const);
  const cons = letras[a.idx % letras.length] + letras[(a.idx * 7) % letras.length] + 'X';
  return `${cuatro}${anio}${mes}${dia}${sexo}${estado}${cons}${num(a.idx % 100, 2)}`;
}

/**
 * Cuatro solicitudes ARCO en cuatro puntos del reloj legal, porque el tablero
 * de privacidad no se puede diseñar viendo una sola fila:
 *
 *  - una recién recibida, con plazo de sobra;
 *  - una en riesgo, a punto de vencer los 20 días hábiles;
 *  - una con la prórroga ya usada (art. 31: una sola vez, por periodo igual);
 *  - una CANCELACION ejecutada, con su constancia — sin alumno, porque el
 *    expediente ya se borró y eso es exactamente lo que debe verse.
 */
async function sembrarArco(
  prisma: PrismaClient,
  ctx: ContextoSembrado,
  alumnos: Array<{ id: string; familiaIdx: number }>,
  tutoresPorFamilia: Map<number, Array<{ id: string }>>,
  ahora: Date,
): Promise<number> {
  const dia = 86_400_000;
  const tutorDe = (i: number) => tutoresPorFamilia.get(alumnos[i].familiaIdx)?.[0]?.id ?? null;

  const filas = [
    {
      id: 'sd-arco-recibida',
      alumnoId: alumnos[3].id,
      tutorId: tutorDe(3),
      tipo: 'ACCESO' as const,
      estado: 'RECIBIDA' as const,
      recibidaEn: new Date(ahora.getTime() - 2 * dia),
      respondidaEn: null,
      ejecutadaEn: null,
      prorrogaUsada: false,
      motivoResolucion: null,
    },
    {
      id: 'sd-arco-en-riesgo',
      alumnoId: alumnos[11].id,
      tutorId: tutorDe(11),
      tipo: 'RECTIFICACION' as const,
      estado: 'EN_TRAMITE' as const,
      // 25 días naturales ≈ 18 hábiles: quedan menos de 5 y el reloj lo
      // marcará `enRiesgo`.
      recibidaEn: new Date(ahora.getTime() - 25 * dia),
      respondidaEn: null,
      ejecutadaEn: null,
      prorrogaUsada: false,
      motivoResolucion: null,
    },
    {
      id: 'sd-arco-prorrogada',
      alumnoId: alumnos[27].id,
      tutorId: tutorDe(27),
      tipo: 'OPOSICION' as const,
      estado: 'EN_TRAMITE' as const,
      recibidaEn: new Date(ahora.getTime() - 32 * dia),
      respondidaEn: null,
      ejecutadaEn: null,
      prorrogaUsada: true,
      motivoResolucion: null,
    },
    {
      id: 'sd-arco-ejecutada',
      // Sin alumno: la cancelación ya borró el expediente. El hueco es la
      // prueba de que se ejecutó, no un dato que falte.
      alumnoId: null,
      tutorId: tutorDe(41),
      tipo: 'CANCELACION' as const,
      estado: 'EJECUTADA' as const,
      recibidaEn: new Date(ahora.getTime() - 60 * dia),
      respondidaEn: new Date(ahora.getTime() - 40 * dia),
      ejecutadaEn: new Date(ahora.getTime() - 30 * dia),
      prorrogaUsada: false,
      motivoResolucion: 'Procedente: baja definitiva del alumno del plantel.',
    },
  ];

  await prisma.solicitudArco.createMany({
    data: filas.map((f) => ({ ...f, tenantId: ctx.tenantId })),
    skipDuplicates: true,
  });

  await prisma.constanciaCancelacion.createMany({
    data: [
      {
        id: 'sd-arco-constancia',
        solicitudId: 'sd-arco-ejecutada',
        // Huella de ejemplo: en producción sale de sha256 sobre los ids reales.
        huellaSha256:
          'd0e5a1b2c3f4a5b6c7d8e9f0a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4',
        // Solo conteos. Nunca el contenido borrado, y photoData siempre en 0
        // porque este producto no lo guarda jamás.
        inventario: {
          alumno: 1,
          persona: 1,
          consentimientos: 3,
          asistencias: 118,
          cargos: 1,
          nivelesAcceso: 1,
          hctPersona: 1,
          photoData: 0,
          plantillasFaciales: 0,
        },
        creadoEn: new Date(ahora.getTime() - 30 * dia),
      },
    ],
    skipDuplicates: true,
  });

  return filas.length;
}
