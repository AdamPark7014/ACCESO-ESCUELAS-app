import type {
  CargoDelExpediente,
  ConsentimientoDelExpediente,
  ExpedienteDelAlumno,
  TareaDelExpediente,
} from '../../../lib/api';

/* ══════════════════════════════════════════════════════════════════════════
   CÓMO SE LEE UN EXPEDIENTE

   Todo lo que decide QUÉ FRASE se escribe vive aquí, fuera del `.tsx`, por
   dos razones: se puede probar sin montar React —que es lo que hace el
   corredor `tsx --test` del proyecto— y porque estas frases son reglas de
   negocio disfrazadas de texto. «Lo normal en su salón son 1» no es una
   errata de estilo: es un dato mal leído.

   Cuatro reglas que aquí se hacen cumplir y que no se pueden relajar:

   1. **Un retardo no es una falta.** No se suman nunca, ni «para dar una
      idea». Un niño que estuvo todo el día en clase no faltó.
   2. **`faltasTipicasDelGrupo: null` no es cero.** Significa «no se compara»
      —salón de menos de cinco, o alumno sin grupo—, y entonces la pantalla
      se calla en vez de escribir «lo normal es 0», que acusaría al niño de
      algo que nadie midió.
   3. **El promedio se enseña con el nombre de su tramo al lado**, el mismo de
      las faltas. Sin tramo no se enseña promedio.
   4. **Nada de vocabulario de programador.** Ni `FACIAL_BIOMETRICO`, ni
      `PENDIENTE`, ni rutas, ni identificadores.
   ══════════════════════════════════════════════════════════════════════════ */

export type Tono = 'neutro' | 'exito' | 'aviso' | 'peligro';

/* ── Situación ─────────────────────────────────────────────────────────── */

export function situacionDelAlumno(alumno: ExpedienteDelAlumno['alumno']): {
  texto: string;
  tono: Tono;
} {
  if (!alumno.activo) return { texto: 'Dado de baja', tono: 'aviso' };
  return { texto: 'Inscrito', tono: 'exito' };
}

/** «3o Primaria A · Primaria» o «Sin grupo · Primaria». */
export function dondeVa(
  alumno: ExpedienteDelAlumno['alumno'],
  nivelLegible: string,
): string {
  return `${alumno.grupo?.nombre ?? 'Sin grupo asignado'} · ${nivelLegible}`;
}

/* ── Asistencia ────────────────────────────────────────────────────────── */

export interface LecturaAsistencia {
  /** La cifra grande. */
  faltas: number;
  tono: Tono;
  /** «de 16 días de clase» — el denominador, que es lo que la hace útil. */
  denominador: string;
  /**
   * «lo normal en su salón es 1 falta». `null` cuando no hay con qué
   * comparar; jamás «lo normal es 0».
   */
  comparacion: string | null;
  /** Lo justificado y los retardos, siempre por separado de las faltas. */
  matices: string[];
  /**
   * El aviso sobre los días que puso alguien a mano. `null` si no hay
   * ninguno. Nunca se descartan en silencio.
   */
  notaDeMarcajeManual: string | null;
}

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

export function lecturaDeAsistencia(
  a: ExpedienteDelAlumno['asistencia'],
): LecturaAsistencia {
  const matices: string[] = [];
  if (a.faltasJustificadas > 0) {
    matices.push(
      `${a.faltasJustificadas} ${plural(a.faltasJustificadas, 'día justificado', 'días justificados')}, aparte`,
    );
  }
  if (a.retardos > 0) {
    // Va aparte a propósito: entrar después del cierre no es «sin registro».
    matices.push(`entró después del cierre ${a.retardos} ${plural(a.retardos, 'día', 'días')}`);
  }
  if (a.presentes > 0) {
    matices.push(`entró ${a.presentes} ${plural(a.presentes, 'día', 'días')}`);
  }

  /* El tono se decide contra su propio salón cuando hay con qué comparar: dos
     faltas en un grupo donde lo normal son cuatro no es una alarma, y en uno
     donde lo normal es cero sí lo es. Sin comparación, el umbral es tres:
     está en el mismo sitio que la alerta de inasistencia. */
  const norma = a.faltasTipicasDelGrupo;
  const tono: Tono =
    a.faltas === 0
      ? 'exito'
      : norma === null
        ? a.faltas >= 3
          ? 'peligro'
          : 'aviso'
        : a.faltas > norma
          ? 'peligro'
          : 'aviso';

  return {
    faltas: a.faltas,
    tono,
    denominador: `de ${a.diasHabiles} ${plural(a.diasHabiles, 'día de clase', 'días de clase')} en el periodo`,
    comparacion:
      a.faltasTipicasDelGrupo === null
        ? null
        : `lo normal en su salón ${
            a.faltasTipicasDelGrupo === 1
              ? 'es 1 día sin registro'
              : `son ${a.faltasTipicasDelGrupo} días sin registro`
          }`,
    matices,
    notaDeMarcajeManual:
      a.diasSoloConMarcajeManual === 0
        ? null
        : `${a.diasSoloConMarcajeManual} de esos días los registró una persona a mano, no el torniquete. Cuentan como entrada; no cuentan para medir a qué hora entró.`,
  };
}

/* ── Calificaciones ────────────────────────────────────────────────────── */

export interface LecturaPromedio {
  /** `null` = no hay promedio que enseñar, y la pantalla dice por qué. */
  valor: number | null;
  tono: Tono;
  ayuda: string;
}

/**
 * El promedio del tramo, con el tramo escrito al lado.
 *
 * Sin catálogo de periodos el servidor manda `clave: null` y no calcula
 * promedio del tramo: un número sacado del ciclo entero puesto junto a las
 * faltas de un mes es una comparación que no existe.
 */
export function lecturaDelPromedio(
  academico: ExpedienteDelAlumno['academico'],
  periodo: ExpedienteDelAlumno['periodo'],
  aprobatoria = 60,
): LecturaPromedio {
  if (academico.promedioDelPeriodo === null) {
    return {
      valor: null,
      tono: 'neutro',
      ayuda:
        periodo.clave === null
          ? 'El colegio todavía no tiene dados de alta sus bimestres o trimestres, así que no hay un tramo con el que promediar.'
          : `Nadie ha capturado calificaciones de ${periodo.nombre} para este alumno.`,
    };
  }
  const reprobadas = academico.materias.filter((m) => !m.aprobatoria).length;
  return {
    valor: academico.promedioDelPeriodo,
    tono: academico.promedioDelPeriodo >= aprobatoria ? 'exito' : 'peligro',
    ayuda:
      reprobadas === 0
        ? `${academico.materias.length} ${plural(academico.materias.length, 'materia', 'materias')} en ${periodo.nombre}`
        : `${reprobadas} ${plural(reprobadas, 'materia por debajo de lo aprobatorio', 'materias por debajo de lo aprobatorio')} en ${periodo.nombre}`,
  };
}

/* ── Tareas ────────────────────────────────────────────────────────────── */

export interface TareasAgrupadas {
  /** Venció y no la entregó. Es lo primero que hay que ver. */
  atrasadas: TareaDelExpediente[];
  /** Todavía a tiempo. */
  porEntregar: TareaDelExpediente[];
  entregadas: TareaDelExpediente[];
}

export function agruparTareas(lista: readonly TareaDelExpediente[]): TareasAgrupadas {
  return {
    atrasadas: lista.filter((t) => t.vencidaSinEntregar),
    porEntregar: lista.filter((t) => !t.entregada && !t.vencidaSinEntregar),
    entregadas: lista.filter((t) => t.entregada),
  };
}

export function lecturaDeTareas(t: ExpedienteDelAlumno['tareas']): {
  valor: number;
  tono: Tono;
  ayuda: string;
} {
  if (t.total === 0) {
    return { valor: 0, tono: 'neutro', ayuda: 'todavía no le han dejado ninguna' };
  }
  return {
    valor: t.vencidasSinEntregar,
    tono: t.vencidasSinEntregar === 0 ? 'exito' : 'peligro',
    ayuda:
      t.vencidasSinEntregar === 0
        ? `entregó ${t.entregadas} de ${t.total}; ninguna se le pasó`
        : `de ${t.total} ${plural(t.total, 'tarea', 'tareas')} entregó ${t.entregadas}`,
  };
}

/** Qué le pasó a esta tarea, en una frase. */
export function estadoDeLaTarea(t: TareaDelExpediente): string {
  if (t.vencidaSinEntregar) return 'Se le pasó';
  if (!t.entregada) return 'Todavía no la entrega';
  if (t.calificacion === null) return 'Entregada, sin revisar';
  return `Entregada · ${t.calificacion}`;
}

/* ── Dinero ────────────────────────────────────────────────────────────── */

export const ESTADO_CARGO_LEGIBLE: Record<CargoDelExpediente['estado'], string> = {
  PENDIENTE: 'Por pagar',
  PAGADO: 'Pagada',
  CONDONADO: 'Condonada',
  VENCIDO: 'Vencida',
};

export const QUIEN_PAGA_LEGIBLE: Record<CargoDelExpediente['quienPaga'], string> = {
  ESCUELA: 'La paga el colegio',
  FAMILIA: 'La paga la familia',
};

/** «$3,900» sin centavos, para las ayudas cortas. */
function pesosCortos(centavos: number): string {
  return `$${Math.round(centavos / 100).toLocaleString('es-MX')}`;
}

export function lecturaDelSaldo(dinero: ExpedienteDelAlumno['dinero']): {
  /** `null` = no se le enseña a este rol; la pantalla pinta el porqué. */
  centavos: number | null;
  tono: Tono;
  ayuda: string;
} {
  if (dinero === null) return { centavos: null, tono: 'neutro', ayuda: '' };
  // Se lee de las COLEGIATURAS, no de la cuota de la plataforma: antes un alumno con cinco
  // mensualidades vencidas salía «nada pendiente» (auditoría 04-12-2026).
  const c = dinero.colegiaturas;
  if (c.cargos.length === 0) {
    return { centavos: 0, tono: 'neutro', ayuda: 'no tiene colegiaturas emitidas' };
  }
  const porVencer = c.porVencerCentavos > 0 ? ` · ${pesosCortos(c.porVencerCentavos)} por vencer` : '';
  return {
    centavos: c.vencidoCentavos,
    tono: c.vencidoCentavos === 0 ? 'exito' : 'aviso',
    ayuda:
      c.vencidoCentavos === 0
        ? `nada vencido${porVencer}`
        : `${c.vencidos} ${plural(c.vencidos, 'colegiatura vencida', 'colegiaturas vencidas')}${porVencer}`,
  };
}

/* ── Permisos y rostro ─────────────────────────────────────────────────── */

/**
 * Los propósitos, dichos como se habla de un hijo.
 *
 * Mismo vocabulario que el portal de familia
 * (`app/familia/_piezas/consentimientos.tsx`): si el colegio le dice a la
 * madre «entrar con la cara» y a la directora `FACIAL_BIOMETRICO`, están
 * hablando de cosas distintas sin saberlo.
 */
export const PROPOSITO_LEGIBLE: Record<ConsentimientoDelExpediente['proposito'], string> = {
  FACIAL_BIOMETRICO: 'Entrar con la cara',
  COMUNICACIONES: 'Avisos de entrada y salida',
  LMS: 'Aula digital',
  IMAGEN_ALUMNO: 'Fotos y video de actividades',
  ANALITICA: 'Estadísticas del plantel',
  CUENTA_ALUMNO: 'Cuenta propia del alumno',
  DATOS_SALUD: 'Ficha médica',
};

export const MEDIO_LEGIBLE: Record<ConsentimientoDelExpediente['medio'], string> = {
  FIRMA_ELECTRONICA: 'firma electrónica',
  FIRMA_AUTOGRAFA: 'firma en papel',
  PORTAL_TUTOR: 'desde el portal de familia',
};

/** Solo lo que sigue vivo. Una firma revocada no autoriza nada. */
export function consentimientosVigentes(
  lista: readonly ConsentimientoDelExpediente[],
): ConsentimientoDelExpediente[] {
  return lista.filter((c) => c.estado === 'OTORGADO');
}

/* ── Puertas cerradas ──────────────────────────────────────────────────── */

export interface PuertaCerrada {
  titulo: string;
  descripcion: string;
  /** A dónde mandar a quien se topó con esto. */
  volverA: '/alumnos' | '/familia' | null;
}

/**
 * Un 403 o un 404 contados como se lo contarías a la persona.
 *
 * El aviso rojo genérico —«No tienes permiso para esto»— deja a una madre sin
 * saber si se equivocó de enlace, si el colegio la dio de baja o si el
 * sistema está roto. Son tres conversaciones distintas con la escuela.
 */
export function puertaCerrada(
  status: number | undefined,
  rol: string | undefined,
  mensajeDelServidor?: string,
): PuertaCerrada | null {
  const esTutor = rol === 'TUTOR';

  if (status === 404) {
    return {
      titulo: 'No encontramos a ese alumno',
      descripcion: esTutor
        ? 'El enlace que abriste no lleva a ninguno de tus hijos. Puede que sea de otra familia, o que ya no esté en este colegio.'
        : 'Ese expediente no está en este plantel. Puede que el enlace sea viejo o que el alumno se haya dado de baja de otro colegio.',
      volverA: esTutor ? '/familia' : '/alumnos',
    };
  }

  if (status === 403) {
    if (esTutor) {
      return {
        titulo: 'Este expediente no es de tu familia',
        descripcion:
          'Solo puedes abrir el expediente de tus hijos. Si crees que este niño debería estar en tu familia, pídelo en la dirección del colegio: el vínculo lo dan ellos.',
        volverA: '/familia',
      };
    }
    if (rol === 'DOCENTE') {
      return {
        titulo: 'Este alumno no está en tus grupos',
        descripcion:
          'Ves el expediente de los alumnos de los grupos que das actualmente. Si te acaban de asignar este grupo, pide a dirección que lo registre; si diste el grupo antes, la asignación ya terminó.',
        volverA: '/alumnos',
      };
    }
    return {
      titulo: 'Tu cuenta no abre expedientes de alumnos',
      descripcion:
        mensajeDelServidor ||
        'El expediente de un alumno lo consultan dirección, administración, su maestro y su familia.',
      volverA: null,
    };
  }

  return null;
}
