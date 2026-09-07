import type {
  CatalogoDeMaterias,
  CursoConSusDocentes,
  PeriodosDelCiclo,
  VistaPreviaDeDocentes,
} from '../../../lib/api';

/* ══════════════════════════════════════════════════════════════════════════
   QUÉ LE FALTA A ESTE COLEGIO PARA FUNCIONAR

   Todo lo de este archivo es puro: recibe respuestas del servidor y devuelve
   frases. No pide nada a la red y no decide nada por su cuenta.

   ── Por qué existe ──

   Tres módulos completos —materias, periodos y quién da cada curso— llevaban
   meses construidos y sin una sola pantalla. El resultado medido en la base de
   verificación no era «faltan unas pantallas»: era `DocenteCurso` con CERO
   filas, 39 cursos y 7 maestros que al entrar veían un aula vacía, porque
   `alcanceDe()` resuelve lo que ve un docente leyendo esa tabla y no hay
   respaldo al campo viejo.

   Un director no puede arreglar eso si nadie se lo cuenta. Así que la pantalla
   no empieza por un formulario: empieza por una frase que dice cuántos cursos
   están sin materia, cuántos periodos hay y a cuántos maestros no les está
   llegando su aula. Las cifras salen del servidor, no de una lista de tareas
   guardada en el navegador: si mañana alguien borra las asignaciones, la
   pantalla vuelve sola a decirlo.

   ── La regla que gobierna todo lo de abajo ──

   **«No se pudo medir» no es «está vacío».** Un `null` nunca se pinta como
   cero. Decirle a un director que tiene cero asignaciones cuando lo que pasó
   es que se cayó la red es la forma más rápida de que corra un migrador que no
   necesitaba, y los migradores escriben.
   ══════════════════════════════════════════════════════════════════════════ */

export type EstadoCimiento =
  /** Medido y en pie. */
  | 'listo'
  /** Empezado y a medias. Cuenta como no hecho y dice cuánto falta. */
  | 'parcial'
  /** Sin empezar. */
  | 'pendiente'
  /** Falta algo de antes y no depende de quien mira. */
  | 'bloqueado'
  /** No se pudo consultar. NO es lo mismo que estar vacío. */
  | 'desconocido';

export type IdCimiento = 'materias' | 'periodos' | 'docentes';

export interface Cimiento {
  id: IdCimiento;
  titulo: string;
  /** Para qué sirve esto, en una frase que entienda quien dirige el colegio. */
  porQue: string;
  estado: EstadoCimiento;
  /** Lo que hay HOY, con cifras. Es la prueba de que la medición es real. */
  detalle: string;
  /**
   * Qué se rompe mientras siga así. Solo cuando NO está listo, y solo cuando
   * la consecuencia es real y comprobable en el código del servidor.
   */
  consecuencia?: string;
  /** Qué hacer a continuación. */
  siguiente?: string;
}

/** El censo exacto de asignaciones, resumido. */
export interface ResumenDelCenso {
  cursos: number;
  /** Cursos con al menos un maestro vigente hoy. Son los únicos que alguien ve. */
  conMaestroVigente: number;
  /** Cursos sin ninguna fila de asignación. */
  sinNadie: number;
  /** Tienen asignaciones, pero todas vencidas o aún sin empezar. */
  soloVencidos: number;
  /** No se pudieron consultar. Ni con maestro ni sin él: sin saber. */
  ilegibles: number;
  /** Filas vigentes en total, contando co-titulares y auxiliares. */
  asignacionesVigentes: number;
}

export function resumirCenso(censo: readonly CursoConSusDocentes[]): ResumenDelCenso {
  let conMaestroVigente = 0;
  let sinNadie = 0;
  let soloVencidos = 0;
  let ilegibles = 0;
  let asignacionesVigentes = 0;

  for (const curso of censo) {
    if (curso.error !== undefined) {
      ilegibles += 1;
      continue;
    }
    const vigentes = curso.docentes.filter((d) => d.vigente);
    asignacionesVigentes += vigentes.length;
    if (vigentes.length > 0) conMaestroVigente += 1;
    else if (curso.docentes.length > 0) soloVencidos += 1;
    else sinNadie += 1;
  }

  return {
    cursos: censo.length,
    conMaestroVigente,
    sinNadie,
    soloVencidos,
    ilegibles,
    asignacionesVigentes,
  };
}

export interface DatosDelEspinazo {
  /** `GET /materias`. `null` = no se pudo leer. */
  catalogo: CatalogoDeMaterias | null;
  /** Cuántos cursos tiene el plantel, de `GET /cursos`. `null` = no se pudo leer. */
  cursosDelPlantel: number | null;
  /** `false` cuando el colegio todavía no tiene ningún ciclo escolar. */
  hayCiclo: boolean;
  /** `GET /ciclos/:c/periodos` del ciclo elegido. */
  periodos: PeriodosDelCiclo | null;
  /** `GET /docentes/migrar/vista-previa`. Barato: una sola consulta. */
  previaDocentes: VistaPreviaDeDocentes | null;
  /** El censo curso por curso, si se llegó a hacer. Es el dato exacto. */
  censo: readonly CursoConSusDocentes[] | null;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/* ── Materias ───────────────────────────────────────────────────────────── */

function cimientoDeMaterias(d: DatosDelEspinazo): Cimiento {
  const base = {
    id: 'materias' as const,
    titulo: 'El catálogo de materias',
    porQue:
      'Sin catálogo, «Matemáticas» de 3.ºA y «Matemáticas» de 3.ºB son dos textos sin relación: no se puede preguntar el promedio de matemáticas del plantel ni juntar los cinco grupos de un mismo maestro.',
  };

  if (d.catalogo === null) {
    return {
      ...base,
      estado: 'desconocido',
      detalle: 'No se pudo consultar el catálogo de materias.',
      siguiente: 'Vuelve a comprobar. Hasta saber qué hay, no corras ningún migrador.',
    };
  }

  const materias = d.catalogo.materias.length;
  const activas = d.catalogo.materias.filter((m) => m.activa).length;
  const sinMateria = d.catalogo.cursosSinMateria;

  if (materias === 0) {
    return {
      ...base,
      estado: 'pendiente',
      detalle:
        d.cursosDelPlantel === null
          ? 'El catálogo está vacío.'
          : `El catálogo está vacío y hay ${plural(d.cursosDelPlantel, 'curso', 'cursos')} en el plantel.`,
      consecuencia:
        'Ninguna materia se puede comparar entre grupos, y la boleta agrupa por el texto libre del curso.',
      siguiente:
        'Puedes escribirlas a mano, o dejar que se deriven de los nombres de curso que ya existen y revisarlas antes de aplicar.',
    };
  }

  if (sinMateria > 0) {
    return {
      ...base,
      estado: 'parcial',
      detalle: `${plural(activas, 'materia activa', 'materias activas')} en el catálogo, y ${plural(sinMateria, 'curso sigue', 'cursos siguen')} sin materia.`,
      consecuencia:
        'Esos cursos no entran en el promedio por materia del plantel: quedan fuera de la comparación.',
      siguiente: 'Enlázalos uno a uno, o deriva el catálogo y revisa lo que salga.',
    };
  }

  return {
    ...base,
    estado: 'listo',
    detalle: `${plural(activas, 'materia activa', 'materias activas')} y ningún curso sin materia.`,
  };
}

/* ── Periodos ───────────────────────────────────────────────────────────── */

function cimientoDePeriodos(d: DatosDelEspinazo): Cimiento {
  const base = {
    id: 'periodos' as const,
    titulo: 'Los periodos de evaluación',
    porQue:
      'Un periodo es el trimestre o el bimestre contra el que se captura. Su nombre es la clave que se guarda en cada calificación, y su peso es lo que decide cuánto vale en la calificación final del ciclo.',
  };

  if (!d.hayCiclo) {
    return {
      ...base,
      estado: 'bloqueado',
      detalle: 'El colegio todavía no tiene ningún ciclo escolar dado de alta.',
      consecuencia: 'Un periodo cuelga de un ciclo: sin ciclo no hay dónde crearlo.',
      siguiente: 'El ciclo escolar se da de alta antes que nada; los periodos vienen después.',
    };
  }

  if (d.periodos === null) {
    return {
      ...base,
      estado: 'desconocido',
      detalle: 'No se pudieron consultar los periodos de este ciclo.',
      siguiente: 'Vuelve a comprobar antes de dar de alta nada: podrías duplicar un periodo que ya existe.',
    };
  }

  const cuantos = d.periodos.periodos.length;
  const p = d.periodos.ponderacion;

  if (cuantos === 0) {
    return {
      ...base,
      estado: 'pendiente',
      detalle: 'Este ciclo no tiene ningún periodo de evaluación.',
      consecuencia:
        'Sin periodos no hay clave contra la que capturar: ningún maestro puede guardar una calificación.',
      siguiente:
        'Da de alta los trimestres del ciclo, o deriva los que ya viven en las boletas antiguas.',
    };
  }

  const cerrados = d.periodos.periodos.filter((x) => x.cerradoEn !== null).length;
  const conCierre = cerrados > 0 ? `, ${plural(cerrados, 'cerrado', 'cerrados')}` : '';

  if (!p.cuadra) {
    const cuanto = Math.abs(Math.round(p.faltante * 1000) / 10);
    return {
      ...base,
      estado: 'parcial',
      detalle: `${plural(cuantos, 'periodo', 'periodos')}${conCierre}, y los pesos suman ${Math.round(p.suma * 1000) / 10} % en vez de 100 %.`,
      consecuencia: `La calificación final del ciclo NO se calcula mientras ${p.faltante > 0 ? `falte ese ${cuanto} %` : `sobre ese ${cuanto} %`}. Las boletas de periodo sí salen; la del ciclo, no.`,
      siguiente:
        'Corrige el peso de cada periodo, o reparte a partes iguales con «Repartir por igual».',
    };
  }

  return {
    ...base,
    estado: 'listo',
    detalle: `${plural(cuantos, 'periodo', 'periodos')}${conCierre}, con los pesos cuadrados al 100 %.`,
  };
}

/* ── Quién da cada curso ────────────────────────────────────────────────── */

function cimientoDeDocentes(d: DatosDelEspinazo): Cimiento {
  const base = {
    id: 'docentes' as const,
    titulo: 'Quién da cada curso',
    porQue:
      'Es la fila que le enciende el aula a un maestro. El servidor resuelve lo que ve un docente leyendo esta tabla, y no mira ningún otro sitio: sin fila, no ve grupos, ni alumnos, ni tareas, ni nada que capturar.',
  };

  // El censo es el dato exacto. Cuando lo hay, manda sobre la vista previa.
  if (d.censo !== null) {
    const r = resumirCenso(d.censo);
    const sinMaestro = r.sinNadie + r.soloVencidos;
    const coletilla =
      r.ilegibles > 0
        ? ` ${plural(r.ilegibles, 'curso no se pudo consultar', 'cursos no se pudieron consultar')}.`
        : '';

    if (r.cursos === 0) {
      return {
        ...base,
        estado: 'bloqueado',
        detalle: 'El plantel todavía no tiene cursos.',
        consecuencia: 'No hay nada que asignar hasta que existan los cursos.',
      };
    }

    if (sinMaestro === 0 && r.ilegibles === 0) {
      return {
        ...base,
        estado: 'listo',
        detalle: `Los ${r.cursos} cursos tienen maestro vigente: ${plural(r.asignacionesVigentes, 'asignación', 'asignaciones')} en total.`,
      };
    }

    return {
      ...base,
      estado: r.conMaestroVigente > 0 ? 'parcial' : 'pendiente',
      detalle: `${r.conMaestroVigente} de ${r.cursos} cursos tienen maestro vigente; ${plural(sinMaestro, 'se queda', 'se quedan')} sin nadie${r.soloVencidos > 0 ? ` (${plural(r.soloVencidos, 'con la asignación vencida', 'con la asignación vencida')})` : ''}.${coletilla}`,
      consecuencia:
        sinMaestro > 0
          ? 'Nadie ve esos cursos. El maestro entra a su aula y la encuentra vacía, sin poder distinguirlo de «hoy no tengo nada».'
          : undefined,
      siguiente: 'Asigna un maestro curso por curso, o pasa de golpe los titulares que ya estaban anotados.',
    };
  }

  if (d.previaDocentes === null) {
    return {
      ...base,
      estado: 'desconocido',
      detalle: 'No se pudo consultar quién da cada curso.',
      siguiente: 'Vuelve a comprobar. Un migrador a ciegas escribe filas que después hay que deshacer.',
    };
  }

  const v = d.previaDocentes;

  if (v.cursosTotales === 0) {
    return {
      ...base,
      estado: 'bloqueado',
      detalle: 'El plantel todavía no tiene cursos.',
      consecuencia: 'No hay nada que asignar hasta que existan los cursos.',
    };
  }

  if (v.seCrearian > 0) {
    return {
      ...base,
      estado: v.yaMigrados > 0 ? 'parcial' : 'pendiente',
      detalle: `${plural(v.seCrearian, 'curso tiene', 'cursos tienen')} maestro anotado en el campo antiguo y todavía sin la fila que le da acceso, de ${v.cursosTotales} en total.`,
      consecuencia:
        'Esos maestros entran y no ven nada: ni su grupo, ni sus alumnos, ni sus calificaciones por capturar.',
      siguiente:
        'Míralo antes en la vista previa y después pásalos de golpe: es la misma información, solo que en la tabla que el servidor sí lee.',
    };
  }

  if (v.cursosSinDocente > 0) {
    return {
      ...base,
      estado: 'parcial',
      detalle: `${plural(v.cursosSinDocente, 'curso no tiene', 'cursos no tienen')} ningún maestro anotado, de ${v.cursosTotales} en total.`,
      consecuencia:
        'Puede que tengan auxiliar o suplente asignado a mano; eso solo se sabe mirando curso por curso.',
      siguiente: 'Revisa curso por curso para saber cuáles están de verdad huérfanos.',
    };
  }

  return {
    ...base,
    estado: 'parcial',
    detalle: `Los ${v.cursosTotales} cursos tienen su titular pasado a la tabla nueva.`,
    consecuencia: undefined,
    siguiente: 'Revisa curso por curso para confirmar que ninguna asignación está vencida.',
  };
}

export function medirEspinazo(d: DatosDelEspinazo): Cimiento[] {
  return [cimientoDeMaterias(d), cimientoDePeriodos(d), cimientoDeDocentes(d)];
}

/* ── La frase de arriba ─────────────────────────────────────────────────── */

export interface PortadaDelEspinazo {
  /** Qué le falta al colegio, contado en cifras. Vacío cuando no falta nada. */
  frase: string;
  /** La consecuencia más grave de todas. `null` cuando no hay ninguna. */
  loGrave: string | null;
  /** `true` cuando algo no se pudo medir: lo de arriba se queda corto. */
  incompleto: boolean;
  listos: number;
  total: number;
}

/**
 * La frase que abre la pantalla.
 *
 * Va en cifras y en consecuencias, no en jerga: «39 cursos sin materia» y «los
 * maestros no ven su aula». Un director no tiene por qué saber qué es una
 * tabla de asignaciones para entender que sus siete maestros están entrando a
 * un aula vacía.
 */
export function portadaDelEspinazo(cimientos: readonly Cimiento[]): PortadaDelEspinazo {
  const listos = cimientos.filter((c) => c.estado === 'listo').length;
  const incompleto = cimientos.some((c) => c.estado === 'desconocido');
  const pendientes = cimientos.filter((c) => c.estado !== 'listo' && c.estado !== 'desconocido');

  if (pendientes.length === 0) {
    return {
      frase: incompleto
        ? 'Lo que se pudo comprobar está en pie, pero algo no se pudo consultar: esto no es un «todo listo».'
        : 'El espinazo académico está montado: hay materias, hay periodos con sus pesos cuadrados y cada curso tiene maestro.',
      loGrave: null,
      incompleto,
      listos,
      total: cimientos.length,
    };
  }

  // El orden es el de la lista, que va de fuera hacia dentro: materias,
  // periodos y por último quién da cada curso, que es el que apaga el aula.
  const grave = pendientes.find((c) => c.id === 'docentes' && c.consecuencia) ?? pendientes.find((c) => c.consecuencia);

  return {
    frase: pendientes.map((c) => c.detalle).join(' '),
    loGrave: grave?.consecuencia ?? null,
    incompleto,
    listos,
    total: cimientos.length,
  };
}

/** Cómo se pinta cada estado. Definido una vez, no en el JSX. */
export const PINTA_CIMIENTO: Record<
  EstadoCimiento,
  { texto: string; color: 'success' | 'warning' | 'info' | 'default' | 'error'; variable: string }
> = {
  listo: { texto: 'En pie', color: 'success', variable: 'var(--ae-exito)' },
  parcial: { texto: 'A medias', color: 'warning', variable: 'var(--ae-aviso)' },
  pendiente: { texto: 'Sin empezar', color: 'info', variable: 'var(--ae-info)' },
  bloqueado: { texto: 'Falta lo anterior', color: 'default', variable: 'var(--ae-texto-tenue)' },
  desconocido: { texto: 'No se pudo comprobar', color: 'error', variable: 'var(--ae-peligro)' },
};
