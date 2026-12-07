/**
 * Reglas puras del asistente de estructura (alta sin código, bloque 2, 07-12-2026): leer los renglones de las
 * plantillas de Excel de personal y de alumnos, decir qué está mal en cada renglón y sumar las horas de cada
 * docente en la carga académica. Nada aquí toca la base: el servicio le pasa lo que ya existe.
 */
import type { NivelEscolar } from '@escuela/dominio';

import { curpValida, normalizarCurp } from '../escuela/dominio/curp';

/** Minúsculas, sin acentos ni espacios dobles: así se comparan encabezados, puestos y niveles. */
export const normalizar = (t: string): string =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ@.+_-]+/g, ' ')
    .trim();

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Busca cada columna por su encabezado (en cualquier orden y sin importar acentos o mayúsculas). */
function columnas<K extends string>(
  encabezado: string[],
  definicion: Record<K, string[]>,
): { indice: Record<K, number>; faltan: K[] } {
  const enc = encabezado.map(normalizar);
  const indice = {} as Record<K, number>;
  const faltan: K[] = [];
  for (const [clave, nombres] of Object.entries(definicion) as Array<[K, string[]]>) {
    const i = enc.findIndex((e) => nombres.some((n) => e === normalizar(n)));
    indice[clave] = i;
    if (i < 0) faltan.push(clave);
  }
  return { indice, faltan };
}

const celda = (fila: string[], i: number): string => (i >= 0 ? (fila[i] ?? '').trim() : '');

/* ── Personal ─────────────────────────────────────────────────────────────── */

export const ENCABEZADO_PERSONAL = ['Nombre', 'Correo', 'Puesto', 'Tope de horas por semana'];

/** Los puestos que se aceptan en la plantilla y el rol que les toca. */
export const PUESTOS: ReadonlyArray<{ nombre: string; rol: RolDePersonal; sinonimos: string[] }> = [
  { nombre: 'Docente', rol: 'DOCENTE', sinonimos: ['maestro', 'maestra', 'profesor', 'profesora', 'titular'] },
  { nombre: 'Control escolar', rol: 'CONTROL_ESCOLAR', sinonimos: ['servicios escolares', 'secretaria escolar'] },
  { nombre: 'Dirección', rol: 'DIRECTOR', sinonimos: ['director', 'directora', 'direccion de nivel'] },
  {
    nombre: 'Dirección académica',
    rol: 'DIRECTOR_ACADEMICO',
    sinonimos: [
      'coordinacion academica',
      'coordinador academico',
      'coordinadora academica',
      'director academico',
      'directora academica',
    ],
  },
  { nombre: 'Rectoría', rol: 'RECTOR', sinonimos: ['rector', 'rectora', 'direccion general'] },
  { nombre: 'Administración', rol: 'ADMIN', sinonimos: ['administrador', 'administradora'] },
  { nombre: 'Caja', rol: 'CAJA', sinonimos: ['cajero', 'cajera', 'cobranza'] },
  { nombre: 'Prefectura', rol: 'PREFECTO', sinonimos: ['prefecto', 'prefecta'] },
  { nombre: 'Orientación', rol: 'ORIENTADOR', sinonimos: ['orientador', 'orientadora', 'psicologia'] },
  { nombre: 'Recepción', rol: 'RECEPCION', sinonimos: ['recepcionista'] },
];

export type RolDePersonal =
  | 'DOCENTE'
  | 'CONTROL_ESCOLAR'
  | 'DIRECTOR'
  | 'DIRECTOR_ACADEMICO'
  | 'RECTOR'
  | 'ADMIN'
  | 'CAJA'
  | 'PREFECTO'
  | 'ORIENTADOR'
  | 'RECEPCION';

export function rolDePuesto(puesto: string): RolDePersonal | null {
  const p = normalizar(puesto);
  if (!p) return null;
  for (const x of PUESTOS) {
    if (normalizar(x.nombre) === p || x.sinonimos.some((s) => normalizar(s) === p)) return x.rol;
  }
  return null;
}

export const TOPE_HORAS_MAX = 60;

export interface RenglonDePersonal {
  /** Renglón del archivo (el encabezado es el 1). */
  fila: number;
  nombre: string;
  email: string;
  puesto: string;
  rol: RolDePersonal | null;
  topeHorasSemana: number | null;
  errores: string[];
}

export interface LecturaDeArchivo<R> {
  /** Lo que impide leer el archivo entero (encabezado incompleto o archivo vacío). */
  error: string | null;
  renglones: R[];
}

export function leerPersonal(filas: string[][]): LecturaDeArchivo<RenglonDePersonal> {
  const [encabezado, ...datos] = filas;
  if (!encabezado?.some(Boolean)) return { error: 'El archivo viene vacío.', renglones: [] };
  const { indice, faltan } = columnas(encabezado, {
    nombre: ['Nombre', 'Nombre completo'],
    email: ['Correo', 'Correo electrónico', 'Email', 'E-mail'],
    puesto: ['Puesto', 'Rol', 'Puesto o rol', 'Puesto/rol'],
    tope: ['Tope de horas por semana', 'Tope de horas', 'Horas por semana', 'Tope'],
  });
  const obligatorias = faltan.filter((f) => f !== 'tope');
  if (obligatorias.length) {
    return {
      error: `Al archivo le faltan columnas: ${obligatorias.map((f) => ({ nombre: 'Nombre', email: 'Correo', puesto: 'Puesto' })[f as 'nombre']).join(', ')}. Descarga la plantilla y copia ahí tus datos.`,
      renglones: [],
    };
  }
  const renglones: RenglonDePersonal[] = [];
  const vistos = new Map<string, number>();
  datos.forEach((f, i) => {
    if (!f.some(Boolean)) return;
    const fila = i + 2;
    const nombre = celda(f, indice.nombre).replace(/\s+/g, ' ');
    const email = celda(f, indice.email).toLowerCase();
    const puesto = celda(f, indice.puesto);
    const topeTexto = celda(f, indice.tope);
    const errores: string[] = [];
    if (nombre.length < 3) errores.push('Falta el nombre.');
    if (nombre.length > 120) errores.push('El nombre pasa de 120 letras.');
    if (!CORREO.test(email)) errores.push(email ? `El correo «${email}» no es válido.` : 'Falta el correo.');
    else if (vistos.has(email)) errores.push(`El correo se repite en el renglón ${vistos.get(email)}.`);
    else vistos.set(email, fila);
    const rol = rolDePuesto(puesto);
    if (!rol) {
      errores.push(
        puesto
          ? `No se reconoce el puesto «${puesto}». Usa: ${PUESTOS.map((p) => p.nombre).join(', ')}.`
          : 'Falta el puesto.',
      );
    }
    let topeHorasSemana: number | null = null;
    if (topeTexto) {
      const n = Number(topeTexto.replace(',', '.'));
      if (!Number.isInteger(n) || n < 1 || n > TOPE_HORAS_MAX) {
        errores.push(`El tope de horas va de 1 a ${TOPE_HORAS_MAX}, en número entero.`);
      } else topeHorasSemana = n;
    }
    renglones.push({ fila, nombre, email, puesto, rol, topeHorasSemana, errores });
  });
  if (!renglones.length) return { error: 'El archivo no trae ningún renglón con datos.', renglones };
  return { error: null, renglones };
}

/* ── Alumnos y familias ──────────────────────────────────────────────────── */

export const ENCABEZADO_ALUMNOS = [
  'Nombre',
  'Apellidos',
  'CURP',
  'Nivel',
  'Grado',
  'Grupo',
  'Tutor',
  'Parentesco',
  'Correo del tutor',
  'Teléfono del tutor',
];

const NIVELES: Record<string, NivelEscolar> = {
  preescolar: 'PREESCOLAR',
  kinder: 'PREESCOLAR',
  kínder: 'PREESCOLAR',
  primaria: 'PRIMARIA',
  secundaria: 'SECUNDARIA',
  preparatoria: 'PREPARATORIA',
  prepa: 'PREPARATORIA',
  bachillerato: 'PREPARATORIA',
  universidad: 'UNIVERSIDAD',
  licenciatura: 'UNIVERSIDAD',
};

export function nivelDeTexto(t: string): NivelEscolar | null {
  return NIVELES[normalizar(t)] ?? null;
}

export interface RenglonDeAlumno {
  fila: number;
  nombre: string;
  apellidos: string;
  curp: string;
  nivel: NivelEscolar | null;
  grado: number | null;
  /** La letra del grupo («A»). */
  letra: string;
  tutor: string;
  parentesco: string;
  correoTutor: string;
  telefonoTutor: string;
  errores: string[];
}

export function leerAlumnos(filas: string[][]): LecturaDeArchivo<RenglonDeAlumno> {
  const [encabezado, ...datos] = filas;
  if (!encabezado?.some(Boolean)) return { error: 'El archivo viene vacío.', renglones: [] };
  const { indice, faltan } = columnas(encabezado, {
    nombre: ['Nombre', 'Nombre(s)', 'Nombres'],
    apellidos: ['Apellidos', 'Apellido'],
    curp: ['CURP'],
    nivel: ['Nivel'],
    grado: ['Grado', 'Semestre', 'Grado o semestre'],
    grupo: ['Grupo', 'Letra'],
    tutor: ['Tutor', 'Nombre del tutor', 'Tutor o tutora'],
    parentesco: ['Parentesco'],
    correo: ['Correo del tutor', 'Correo', 'Correo electrónico del tutor', 'Email del tutor'],
    telefono: ['Teléfono del tutor', 'Teléfono', 'Celular', 'Celular del tutor'],
  });
  const obligatorias = faltan.filter((f) => !['parentesco', 'telefono', 'tutor', 'correo'].includes(f));
  if (obligatorias.length) {
    const nombres: Record<string, string> = {
      nombre: 'Nombre',
      apellidos: 'Apellidos',
      curp: 'CURP',
      nivel: 'Nivel',
      grado: 'Grado',
      grupo: 'Grupo',
    };
    return {
      error: `Al archivo le faltan columnas: ${obligatorias.map((f) => nombres[f]).join(', ')}. Descarga la plantilla y copia ahí tus datos.`,
      renglones: [],
    };
  }
  const renglones: RenglonDeAlumno[] = [];
  const curps = new Map<string, number>();
  datos.forEach((f, i) => {
    if (!f.some(Boolean)) return;
    const fila = i + 2;
    const errores: string[] = [];
    const nombre = celda(f, indice.nombre).replace(/\s+/g, ' ');
    const apellidos = celda(f, indice.apellidos).replace(/\s+/g, ' ');
    const curp = normalizarCurp(celda(f, indice.curp));
    const nivelTexto = celda(f, indice.nivel);
    const nivel = nivelDeTexto(nivelTexto);
    const gradoTexto = celda(f, indice.grado)
      .replace(/[°º.]|o$|er$/gi, '')
      .trim();
    const grado = /^\d{1,2}$/.test(gradoTexto) ? Number(gradoTexto) : null;
    // «A», «a» o el nombre completo «1o Primaria A»: se queda la última letra suelta.
    const grupoTexto = celda(f, indice.grupo).toUpperCase();
    const letra = /(?:^|\s)([A-Z])$/.exec(grupoTexto)?.[1] ?? '';
    const tutor = celda(f, indice.tutor).replace(/\s+/g, ' ');
    const parentesco = celda(f, indice.parentesco).replace(/\s+/g, ' ') || 'Tutor';
    const correoTutor = celda(f, indice.correo).toLowerCase();
    const telefonoTutor = celda(f, indice.telefono).replace(/[^\d+]/g, '');

    if (nombre.length < 2) errores.push('Falta el nombre.');
    if (apellidos.length < 2) errores.push('Faltan los apellidos.');
    if (`${nombre} ${apellidos}`.length > 120) errores.push('El nombre completo pasa de 120 letras.');
    if (!curp) errores.push('Falta la CURP.');
    else if (!curpValida(curp)) errores.push(`La CURP «${curp}» no es válida (18 caracteres y dígito verificador).`);
    else if (curps.has(curp)) errores.push(`La CURP se repite en el renglón ${curps.get(curp)}.`);
    else curps.set(curp, fila);
    if (!nivel) errores.push(nivelTexto ? `No se reconoce el nivel «${nivelTexto}».` : 'Falta el nivel.');
    if (!grado) errores.push('Falta el grado (un número: 1, 2, 3…).');
    if (nivel && nivel !== 'UNIVERSIDAD' && !letra) errores.push('Falta la letra del grupo (A, B, C…).');
    const conTutor = nivel !== 'UNIVERSIDAD';
    if (conTutor || tutor || correoTutor) {
      if (tutor.length < 3) errores.push('Falta el nombre del tutor.');
      if (!CORREO.test(correoTutor))
        errores.push(correoTutor ? `El correo del tutor «${correoTutor}» no es válido.` : 'Falta el correo del tutor.');
      if (parentesco.length > 40) errores.push('El parentesco pasa de 40 letras.');
    }
    if (telefonoTutor && !/^\+?\d{10,13}$/.test(telefonoTutor)) {
      errores.push('El teléfono del tutor debe tener 10 dígitos (con lada).');
    }
    renglones.push({
      fila,
      nombre,
      apellidos,
      curp,
      nivel,
      grado,
      letra,
      tutor,
      parentesco,
      correoTutor,
      telefonoTutor,
      errores,
    });
  });
  if (!renglones.length) return { error: 'El archivo no trae ningún renglón con datos.', renglones };
  return { error: null, renglones };
}

/* ── Carga académica ─────────────────────────────────────────────────────── */

export interface AsignacionDeCarga {
  usuarioId: string;
  nivel: NivelEscolar;
  grado: number;
  materiaId: string;
}

/** Horas por semana de cada docente, con las horas del plan de cada materia en su grado (sin horas = 0). */
export function horasPorDocente(
  asignaciones: readonly AsignacionDeCarga[],
  horasDelPlan: ReadonlyMap<string, number | null>,
): Map<string, number> {
  const r = new Map<string, number>();
  for (const a of asignaciones) {
    const h = horasDelPlan.get(claveDePlan(a.materiaId, a.nivel, a.grado)) ?? 0;
    r.set(a.usuarioId, (r.get(a.usuarioId) ?? 0) + (h ?? 0));
  }
  return r;
}

export const claveDePlan = (materiaId: string, nivel: NivelEscolar, grado: number) => `${materiaId}|${nivel}|${grado}`;
