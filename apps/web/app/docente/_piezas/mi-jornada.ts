/**
 * Lo que un maestro abre por la mañana, resuelto sin React.
 *
 * ── Por qué existe esta carpeta ──
 *
 * El docente no tenía pantalla. Aterrizaba en `app/page.tsx`, un panel de
 * dirección cuyo primer indicador es «Pasos de hoy» del plantel entero y cuya
 * sección principal —«Requiere atención»— se le oculta por permisos. Es decir:
 * el usuario que más veces al día abre el sistema entraba a una pantalla que no
 * contesta ninguna de sus preguntas.
 *
 * Sus preguntas son cuatro, y están medidas contra lo que la API ya sabe
 * contestar: qué doy hoy, qué vence, qué me falta capturar antes de que cierre
 * el periodo, y quién faltó.
 *
 * ── La regla que gobierna el archivo, y que no es cosmética ──
 *
 * > La asistencia (¿vino?) se cuenta con **todos** los orígenes; la puntualidad
 * > (¿a qué hora?) **solo con TORNIQUETE**, y se dice cuántos se dejaron fuera.
 *
 * Un marcaje `MANUAL` lo tecleó una persona a la hora que recuerda. Su
 * `ocurrioEn` es una convención, no una observación, y `clasificacion` viene
 * siempre `null` — el servidor no le pone veredicto nunca—. Aquí eso se
 * convierte en un estado propio, `MARCADO_A_MANO`, y no en «sin clasificar»:
 * los dos son «no sabemos a qué hora», pero uno además dice **quién** lo
 * afirmó y **por qué**, y eso es justo lo que hay que poder enseñar.
 *
 * ── Por qué no reutiliza `app/asistencia/_piezas/pase-de-lista.ts` ──
 *
 * Aquella pieza resuelve la misma pregunta para dirección y está bien resuelta,
 * pero no conoce `origen`: para ella un marcaje manual es un `SIN_CLASIFICAR`
 * más. La distinción manual/desconocido es el eje entero de esta pantalla, así
 * que fundirlas exigiría cambiar un archivo que ahora mismo tiene otro dueño.
 * Cuando la oleada asiente, las dos deberían ser una — con `origen` dentro.
 */

import type { MarcajeConOrigen, PeriodoDelCiclo } from '../../../lib/api';
import { origenDelMarcaje } from '../../../lib/api';

type NivelEscolar = import('@escuela/dominio').NivelEscolar;

/* ══════════════════════════════════════════════════════════════════════════
   El pase de lista de un grupo
   ══════════════════════════════════════════════════════════════════════════ */

/** Lo mínimo que hace falta de un alumno para pasarle lista. */
export interface AlumnoDelGrupo {
  id: string;
  nombre: string;
  activo: boolean;
  grupoId: string | null;
  grupo: string;
}

/**
 * El estado del día de un alumno, visto por su maestro. Siete, y ninguno
 * sobra:
 *
 * - `FALTA` — ni un solo paso. Es el candidato a marcar a mano.
 * - `RETARDO` — el motor lo selló como retardo. Cuenta en su expediente.
 * - `PRESENTE` — el motor lo selló como entrada dentro de la ventana.
 * - `MARCADO_A_MANO` — alguien afirmó que vino. Consta la asistencia, no la
 *   hora: **no cuenta como puntualidad** y por eso no se pinta como PRESENTE.
 * - `SIN_CLASIFICAR` — hay entrada del torniquete que nadie ha juzgado
 *   (`clasificacion: null`). Ni puntual ni tarde: desconocido.
 * - `DESCARTADO` — el motor vio la entrada y dijo `NINGUNA`: intento fallido o
 *   segundo paso comido por el anti-passback. Habló el torniquete, no entró.
 * - `SIN_ENTRADA` — hay salida y no hay entrada. Estuvo; no se sabe desde
 *   cuándo.
 */
export type EstadoDelDia =
  | 'FALTA'
  | 'RETARDO'
  | 'MARCADO_A_MANO'
  | 'SIN_CLASIFICAR'
  | 'DESCARTADO'
  | 'SIN_ENTRADA'
  | 'PRESENTE';

/** Cuanto más pide que el maestro haga algo, más arriba. */
const ORDEN: Record<EstadoDelDia, number> = {
  FALTA: 0,
  RETARDO: 1,
  DESCARTADO: 2,
  SIN_CLASIFICAR: 3,
  SIN_ENTRADA: 4,
  MARCADO_A_MANO: 5,
  PRESENTE: 6,
};

export const ETIQUETA_ESTADO: Record<EstadoDelDia, string> = {
  FALTA: 'Sin registro',
  RETARDO: 'Entró tarde',
  DESCARTADO: 'Paso descartado',
  SIN_CLASIFICAR: 'Sin clasificar',
  SIN_ENTRADA: 'Solo salida',
  MARCADO_A_MANO: 'Entrada a mano',
  PRESENTE: 'Entró',
};

export interface FilaDelPase {
  alumnoId: string;
  alumno: string;
  grupoId: string | null;
  grupo: string;
  estado: EstadoDelDia;
  ordenEstado: number;
  /** La hora de la entrada elegida. `null` si no hay entrada. */
  entradaIso: string | null;
  /**
   * **Falso cuando la hora es una convención** (marcaje manual). Existe para
   * que la pantalla nunca imprima «llegó a las 10:35» sobre algo que solo
   * significa «el maestro lo tecleó a las 10:35».
   */
  horaObservada: boolean;
  /** Quién lo marcó a mano y por qué. `null` en todo lo que vio la máquina. */
  aMano: { motivo: string | null; registradoPorId: string | null } | null;
  /** `true` si se le puede marcar presente: hoy no consta que viniera. */
  marcable: boolean;
}

/** Elige la entrada del día y traduce el marcaje a un estado. */
function estadoDe(entrada: MarcajeConOrigen | null, hayAlgunPaso: boolean): EstadoDelDia {
  if (!hayAlgunPaso) return 'FALTA';
  if (!entrada) return 'SIN_ENTRADA';
  // El origen manda sobre la clasificación: un manual llega con `null` y sería
  // indistinguible de un paso sin juzgar si no se mirara primero de dónde vino.
  if (origenDelMarcaje(entrada) !== 'TORNIQUETE') return 'MARCADO_A_MANO';
  if (entrada.clasificacion === 'RETARDO') return 'RETARDO';
  if (entrada.clasificacion === 'ENTRADA') return 'PRESENTE';
  if (entrada.clasificacion === 'NINGUNA') return 'DESCARTADO';
  return 'SIN_CLASIFICAR';
}

/**
 * Una fila por alumno **activo** del grupo. Los de baja no son faltas.
 *
 * Cuál es «su entrada»: la primera del día, saltando las que el motor descartó
 * con `NINGUNA` —que es el motor diciendo con todas las letras que ese paso no
 * cuenta—. Un `null` NO se salta: nadie lo ha mirado, y saltarlo sería la
 * pantalla decidiendo por su cuenta qué paso vale.
 */
export function construirPaseDocente(
  alumnos: readonly AlumnoDelGrupo[],
  marcajes: readonly MarcajeConOrigen[],
): FilaDelPase[] {
  const porAlumno = new Map<string, MarcajeConOrigen[]>();
  for (const m of marcajes) {
    const previos = porAlumno.get(m.alumnoId);
    if (previos) previos.push(m);
    else porAlumno.set(m.alumnoId, [m]);
  }

  return alumnos
    .filter((a) => a.activo)
    .map<FilaDelPase>((a) => {
      const suyos = [...(porAlumno.get(a.id) ?? [])].sort((x, y) =>
        x.ocurrioEn.localeCompare(y.ocurrioEn),
      );
      const entradas = suyos.filter((m) => m.sentido === 'ENTRADA');
      const entrada = entradas.find((m) => m.clasificacion !== 'NINGUNA') ?? entradas[0] ?? null;
      const estado = estadoDe(entrada, suyos.length > 0);
      const manual = entrada && origenDelMarcaje(entrada) !== 'TORNIQUETE' ? entrada : null;

      return {
        alumnoId: a.id,
        alumno: a.nombre,
        grupoId: a.grupoId,
        grupo: a.grupo,
        estado,
        ordenEstado: ORDEN[estado],
        entradaIso: entrada?.ocurrioEn ?? null,
        horaObservada: entrada !== null && manual === null,
        aMano: manual
          ? { motivo: manual.motivo ?? null, registradoPorId: manual.registradoPorId ?? null }
          : null,
        // Solo se ofrece marcar a quien no consta que vino. Al que ya tiene un
        // paso el servidor le devolvería «ya lo tenía», así que ofrecerlo sería
        // ofrecer un botón que no hace nada.
        marcable: estado === 'FALTA' || estado === 'DESCARTADO',
      };
    })
    .sort((a, b) => a.ordenEstado - b.ordenEstado || a.alumno.localeCompare(b.alumno, 'es'));
}

export interface ResumenDelGrupo {
  grupoId: string;
  grupo: string;
  esperados: number;
  /** Consta que estuvieron, con cualquier origen. */
  presentes: number;
  faltas: number;
  /** Solo del torniquete. Con `aMano > 0` o `sinClasificar > 0` es un MÍNIMO. */
  retardos: number;
  /** Presentes que solo constan por una captura a mano. */
  aMano: number;
  sinClasificar: number;
  descartados: number;
  /** `null` cuando no hay a quién contar: 0 de 0 no es 0 %. */
  porcentaje: number | null;
}

export function resumirGrupo(
  grupoId: string,
  grupo: string,
  filas: readonly FilaDelPase[],
): ResumenDelGrupo {
  const esperados = filas.length;
  const faltas = filas.filter((f) => f.estado === 'FALTA').length;
  const descartados = filas.filter((f) => f.estado === 'DESCARTADO').length;
  // Un DESCARTADO no es presente: el torniquete habló, pero dijo que ese paso
  // no cuenta. Tampoco es falta, porque algo se registró. Se queda fuera de
  // los dos y se enseña aparte.
  const presentes = esperados - faltas - descartados;
  return {
    grupoId,
    grupo,
    esperados,
    presentes,
    faltas,
    retardos: filas.filter((f) => f.estado === 'RETARDO').length,
    aMano: filas.filter((f) => f.estado === 'MARCADO_A_MANO').length,
    sinClasificar: filas.filter((f) => f.estado === 'SIN_CLASIFICAR').length,
    descartados,
    porcentaje: esperados === 0 ? null : (presentes / esperados) * 100,
  };
}

/** Mínimo de alumnos para señalar un grupo callado. Con dos, faltaron dos. */
const MINIMO_PARA_SOSPECHAR = 3;

export type VeredictoLector =
  | { tipo: 'SIN_SEÑAL'; motivo: string }
  | { tipo: 'TODO_NORMAL' }
  | { tipo: 'GRUPOS_CALLADOS'; grupos: ResumenDelGrupo[]; motivo: string };

/**
 * ¿Hay un lector muerto detrás de estas faltas?
 *
 * Es la lección de `escuela/dominio/salud-puertas.ts`: **un lector caído se ve
 * exactamente igual que un grupo que no vino**, y confundirlos cuesta veinte
 * llamadas a veinte familias. La firma del lector muerto es un grupo entero
 * con cero pasos mientras el resto sí registró.
 *
 * Con un solo grupo delante esa comparación no se puede hacer, y decirlo es
 * más útil que callarse: el maestro de un solo grupo tiene que ir a mirar el
 * torniquete o preguntar en dirección, y la pantalla se lo dice en vez de
 * dejarle creer que faltaron veinte niños.
 */
export function sospechaDeLector(grupos: readonly ResumenDelGrupo[]): VeredictoLector {
  const conAlumnos = grupos.filter((g) => g.esperados >= MINIMO_PARA_SOSPECHAR);
  /* `presentes === 0` NO es «callado», y confundirlos era un defecto de aquí:
     un grupo donde el motor descartó todos los pasos —una puerta que los marca
     fallidos, un anti-passback mal puesto— tiene cero presentes y sin embargo
     el torniquete habló. Mandar al maestro a mirar un lector que funciona es
     el ruido que enseña a ignorar este aviso.

     `app/asistencia/_piezas/pase-de-lista.ts:403` (`gruposMudos`) ya lo tenía
     resuelto así para dirección, con el mismo comentario. Aquí faltaba. */
  const hablo = (g: ResumenDelGrupo) => g.presentes > 0 || g.descartados > 0;
  const callados = conAlumnos.filter((g) => !hablo(g));
  if (callados.length === 0) return { tipo: 'TODO_NORMAL' };

  const resto = conAlumnos.filter(hablo);
  if (resto.length === 0) {
    return {
      tipo: 'SIN_SEÑAL',
      motivo:
        'No hay ningún paso registrado en ninguno de tus grupos. Puede ser un día no laborable, o que el lector no esté funcionando: desde aquí no se puede distinguir. Pregunta en dirección antes de dar veinte faltas por buenas.',
    };
  }

  const esperadosResto = resto.reduce((t, g) => t + g.esperados, 0);
  const presentesResto = resto.reduce((t, g) => t + g.presentes, 0);
  // Si en el resto del plantel tampoco vino ni la mitad, esto huele a puente y
  // no a avería: gritar «lector muerto» un día de puente es ruido.
  if (esperadosResto === 0 || presentesResto / esperadosResto < 0.5) {
    return {
      tipo: 'SIN_SEÑAL',
      motivo:
        'Hoy falta más de la mitad de tus alumnos en todos los grupos. Eso pasa en un puente y también con un lector averiado; con estos datos no se puede saber cuál de los dos.',
    };
  }

  return {
    tipo: 'GRUPOS_CALLADOS',
    grupos: callados,
    motivo:
      'Ni un solo paso en este grupo mientras el resto de tus grupos sí registró. Es la firma de un lector caído, no la de un grupo entero de vacaciones: ve a mirar el torniquete antes de contarlo como faltas.',
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   El periodo que está a punto de cerrar
   ══════════════════════════════════════════════════════════════════════════ */

export interface PeriodoDelDocente {
  periodo: PeriodoDelCiclo;
  /** Días naturales hasta `termina`. Negativo si ya pasó. */
  diasParaCerrar: number;
  /** Ya no acepta calificaciones: `cerradoEn` tiene fecha. */
  cerrado: boolean;
  /** Cierra dentro de dos semanas y sigue abierto. Es la urgencia real. */
  urgente: boolean;
}

/** Días naturales entre dos «YYYY-MM-DD», anclados a mediodía UTC. */
function diasEntre(desde: string, hasta: string): number {
  const a = Date.parse(`${desde}T12:00:00Z`);
  const b = Date.parse(`${hasta}T12:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

/** Dentro de este margen, capturar deja de ser «algún día» y pasa a ser «ya». */
export const DIAS_DE_URGENCIA = 14;

/**
 * El periodo contra el que hoy se captura.
 *
 * Se elige el que contiene a hoy. Si hoy cae entre dos —o ya pasaron todos— se
 * devuelve el último que empezó y no está cerrado, porque es contra el que la
 * captura sigue admitiéndose. Sin periodos dados de alta se devuelve `null`, y
 * la pantalla dice que el colegio no tiene catálogo en vez de inventarse uno:
 * el nombre del periodo es la CLAVE con la que se guarda la calificación, y
 * adivinarla escribiría filas huérfanas.
 */
export function periodoParaCapturar(
  periodos: readonly PeriodoDelCiclo[],
  hoy: string,
): PeriodoDelDocente | null {
  if (periodos.length === 0) return null;
  const dia = (iso: string) => iso.slice(0, 10);
  const enCurso = periodos.find((p) => dia(p.inicia) <= hoy && dia(p.termina) >= hoy);
  const elegido =
    enCurso ??
    [...periodos]
      .filter((p) => dia(p.inicia) <= hoy && !p.cerradoEn)
      .sort((a, b) => dia(b.inicia).localeCompare(dia(a.inicia)))[0] ??
    null;
  if (!elegido) return null;

  const diasParaCerrar = diasEntre(hoy, dia(elegido.termina));
  const cerrado = elegido.cerradoEn !== null;
  return {
    periodo: elegido,
    diasParaCerrar,
    cerrado,
    urgente: !cerrado && diasParaCerrar >= 0 && diasParaCerrar <= DIAS_DE_URGENCIA,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   Qué me falta por capturar
   ══════════════════════════════════════════════════════════════════════════ */

export interface CapturaDelCurso {
  cursoId: string;
  curso: string;
  grupo: string;
  periodo: string;
  /** Alumnos activos del grupo. El denominador. */
  esperados: number;
  capturadas: number;
  faltan: number;
  /** Los que faltan, por nombre: es la lista con la que se abre la captura. */
  pendientes: Array<{ alumnoId: string; alumno: string }>;
}

/**
 * Cuántas calificaciones faltan en un curso para el periodo abierto.
 *
 * `calificaciones` es lo que devuelve `GET /alumnos/:id/calificaciones` de cada
 * alumno del grupo, junto. No hay ruta que lo dé de golpe por curso —está
 * anotado en el informe—, así que la pantalla lo pide alumno por alumno y solo
 * cuando el maestro abre ese curso.
 *
 * La clave de cruce es `(alumnoId, cursoId, periodo)`, la misma con la que
 * `POST /calificaciones` hace el upsert. El periodo se compara por NOMBRE
 * porque es lo que guarda la columna.
 */
export function capturaDelCurso(
  curso: { id: string; nombre: string; grupo: string },
  alumnos: readonly AlumnoDelGrupo[],
  calificaciones: readonly { alumnoId: string; cursoId: string; periodo: string }[],
  periodo: string,
): CapturaDelCurso {
  const activos = alumnos.filter((a) => a.activo);
  const puestas = new Set(
    calificaciones
      .filter((c) => c.cursoId === curso.id && c.periodo === periodo)
      .map((c) => c.alumnoId),
  );
  const pendientes = activos
    .filter((a) => !puestas.has(a.id))
    .map((a) => ({ alumnoId: a.id, alumno: a.nombre }))
    .sort((a, b) => a.alumno.localeCompare(b.alumno, 'es'));

  return {
    cursoId: curso.id,
    curso: curso.nombre,
    grupo: curso.grupo,
    periodo,
    esperados: activos.length,
    capturadas: activos.length - pendientes.length,
    faltan: pendientes.length,
    pendientes,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   Qué vence
   ══════════════════════════════════════════════════════════════════════════ */

export interface TareaQueVence {
  id: string;
  titulo: string;
  cursoId: string;
  curso: string;
  grupo: string;
  venceEn: string;
  /** Negativo = ya venció. 0 = hoy. */
  diasParaVencer: number;
  entregas: number;
  vencida: boolean;
}

/** Ventana de «lo que viene». Una semana es lo que cabe en una cabeza. */
export const DIAS_DE_VENCIMIENTO = 7;

/**
 * Las tareas de mis cursos que vencen pronto o que ya vencieron.
 *
 * Las vencidas se incluyen a propósito y van primero: una tarea que venció
 * ayer y sigue sin calificar es más urgente que una que vence el viernes, y
 * esconderla por haber pasado de fecha es como el sistema aprende a olvidar.
 *
 * Las que no tienen fecha no salen: no vencen, así que no hay nada que avisar.
 */
export function tareasQueVencen(
  cursos: readonly {
    id: string;
    nombre: string;
    grupo?: { nombre: string } | null;
    tareas?: readonly {
      id: string;
      titulo: string;
      venceEn: string | null;
      _count?: { entregas: number };
    }[];
  }[],
  hoy: string,
  ventanaDias: number = DIAS_DE_VENCIMIENTO,
): TareaQueVence[] {
  const salida: TareaQueVence[] = [];
  for (const curso of cursos) {
    for (const tarea of curso.tareas ?? []) {
      if (!tarea.venceEn) continue;
      const dia = tarea.venceEn.slice(0, 10);
      const dias = diasEntre(hoy, dia);
      if (dias > ventanaDias) continue;
      salida.push({
        id: tarea.id,
        titulo: tarea.titulo,
        cursoId: curso.id,
        curso: curso.nombre,
        grupo: curso.grupo?.nombre ?? '—',
        venceEn: dia,
        diasParaVencer: dias,
        entregas: tarea._count?.entregas ?? 0,
        vencida: dias < 0,
      });
    }
  }
  // Lo más urgente arriba: primero lo vencido (más antiguo antes), luego lo
  // que viene por orden de fecha.
  return salida.sort((a, b) => a.diasParaVencer - b.diasParaVencer || a.titulo.localeCompare(b.titulo, 'es'));
}

/* ══════════════════════════════════════════════════════════════════════════
   El día de hoy
   ══════════════════════════════════════════════════════════════════════════ */

export interface DiaDelDocente {
  fecha: string;
  /** El día no laborable que cubre a este nivel, si lo hay. */
  noLaborable: { tipo: string; motivo: string | null; nivel: string | null } | null;
  finDeSemana: boolean;
}

export const ETIQUETA_TIPO_DIA: Record<string, string> = {
  FESTIVO_OFICIAL: 'Festivo oficial',
  VACACIONES: 'Vacaciones',
  CONSEJO_TECNICO: 'Consejo técnico',
  SUSPENSION: 'Suspensión de labores',
  ASUETO_DEL_PLANTEL: 'Asueto del plantel',
};

/**
 * ¿Abre hoy el colegio para los niveles de este maestro?
 *
 * Un día no laborable con `nivel: null` cierra para todos; con nivel, solo para
 * ese —el consejo técnico de preescolar no le quita el día a secundaria—. Si el
 * maestro da en varios niveles y solo uno cierra, se devuelve ese cierre: la
 * pantalla lo dice con el nivel delante, que es más honesto que promediar.
 */
export function diaDelDocente(
  fecha: string,
  dias: readonly { fecha: string; tipo: string; motivo: string | null; nivel: string | null }[],
  nivelesQueDoy: readonly NivelEscolar[],
): DiaDelDocente {
  const delDia = dias.filter((d) => d.fecha.slice(0, 10) === fecha);
  const aplica =
    delDia.find((d) => d.nivel === null) ??
    delDia.find((d) => d.nivel !== null && nivelesQueDoy.includes(d.nivel as NivelEscolar)) ??
    null;
  const diaSemana = new Date(`${fecha}T12:00:00Z`).getUTCDay();
  return {
    fecha,
    noLaborable: aplica
      ? { tipo: aplica.tipo, motivo: aplica.motivo, nivel: aplica.nivel }
      : null,
    finDeSemana: diaSemana === 0 || diaSemana === 6,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   La bandeja: lo que falta calificar
   ══════════════════════════════════════════════════════════════════════════ */

/** Lo que `GET /docentes/mi-bandeja` devuelve por tarea (solo cuentas). */
export interface TareaDeLaBandeja {
  id: string;
  titulo: string;
  venceEn: string | null;
  cursoId: string;
  curso: string;
  grupo: string | null;
  entregas: number;
  porCalificar: number;
  alumnos: number;
}

/**
 * La bandeja en la forma que ya entiende `tareasQueVencen`: cursos con sus
 * tareas. Así «vence esta semana» sale de la misma regla de siempre, pero con
 * datos que de verdad llegan (`misCursos` no trae tareas).
 */
export function cursosDesdeBandeja(tareas: readonly TareaDeLaBandeja[]) {
  const porCurso = new Map<
    string,
    {
      id: string;
      nombre: string;
      grupo: { nombre: string } | null;
      tareas: { id: string; titulo: string; venceEn: string | null; _count: { entregas: number } }[];
    }
  >();
  for (const t of tareas) {
    let c = porCurso.get(t.cursoId);
    if (!c) {
      c = { id: t.cursoId, nombre: t.curso, grupo: t.grupo ? { nombre: t.grupo } : null, tareas: [] };
      porCurso.set(t.cursoId, c);
    }
    c.tareas.push({ id: t.id, titulo: t.titulo, venceEn: t.venceEn, _count: { entregas: t.entregas } });
  }
  return [...porCurso.values()];
}

/**
 * La cola de calificar: tareas con al menos una entrega sin nota.
 *
 * Orden: primero la que lleva más tiempo vencida (la familia ya está
 * esperando la nota), luego las que tienen más entregas pendientes, y al
 * final las que no tienen fecha.
 */
export function colaPorCalificar(
  tareas: readonly TareaDeLaBandeja[],
): TareaDeLaBandeja[] {
  return tareas
    .filter((t) => t.porCalificar > 0)
    .sort((a, b) => {
      if (a.venceEn && b.venceEn && a.venceEn !== b.venceEn) return a.venceEn.localeCompare(b.venceEn);
      if (a.venceEn && !b.venceEn) return -1;
      if (!a.venceEn && b.venceEn) return 1;
      return b.porCalificar - a.porCalificar || a.titulo.localeCompare(b.titulo, 'es');
    });
}

/** Enlace a la tarea en el aula: aterriza en ella, con sus entregas abiertas. */
export function enlaceATarea(t: Pick<TareaDeLaBandeja, 'cursoId' | 'id'>): string {
  return `/aula?curso=${encodeURIComponent(t.cursoId)}&tarea=${encodeURIComponent(t.id)}`;
}
