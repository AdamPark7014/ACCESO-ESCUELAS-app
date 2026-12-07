/**
 * Bloque 5 (universidad): las reglas de la inscripción en línea, puras y en un solo lugar. El servicio junta los
 * datos (periodo, cita, bloqueos, plan, actas, secciones) y aquí se decide. La web y las apps no recalculan nada:
 * leen lo que dice la API (`proyeccion`), que sale de estas mismas funciones.
 */
import { seEnciman } from '../dominio/horario';
import { zonaEscolar } from '../dominio/zona-escolar';

export interface Bloque {
  dia: number;
  inicio: string;
  fin: string;
}

export interface SeccionParaRegla {
  id: string;
  materiaId: string | null;
  nombre: string;
  nrc: string | null;
  estado: string;
  creditos: number | null;
  cupoMax: number | null;
  inscritos: number;
  horario: Bloque[];
}

/** Lo que el alumno ya lleva en el periodo: las secciones inscritas con su horario. */
export interface InscritaParaRegla {
  cursoId: string;
  materiaId: string | null;
  nombre: string;
  nrc: string | null;
  creditos: number;
  horario: Bloque[];
}

export interface ContextoInscripcion {
  ahora: Date;
  periodo: {
    inscripcionAbre: Date;
    inscripcionCierra: Date;
    altasBajasCierra: Date;
    creditosMax: number;
  };
  cita: { abre: Date; cierra: Date | null } | null;
  bloqueos: Array<{ motivo: string; descripcion: string }>;
  /** Materias del plan del alumno (materiaId → créditos y los materiaId que pide antes). */
  plan: Map<string, { creditos: number; prerrequisitos: string[] }> | null;
  /** Materias que ya acreditó (de su acta). */
  acreditadas: Set<string>;
  inscritas: InscritaParaRegla[];
}

export type MotivoRechazo =
  | 'SIN_CITA'
  | 'CITA_NO_ABRE'
  | 'CITA_CERRADA'
  | 'FUERA_DE_VENTANA'
  | 'BLOQUEO'
  | 'NO_PUBLICADA'
  | 'SIN_CUPO'
  | 'CHOQUE'
  | 'FUERA_DEL_PLAN'
  | 'PRERREQUISITO'
  | 'YA_INSCRITA'
  | 'YA_ACREDITADA'
  | 'TOPE_CREDITOS';

export interface Rechazo {
  motivo: MotivoRechazo;
  mensaje: string;
}

const fechaCorta = (d: Date) =>
  d.toLocaleString('es-MX', {
    timeZone: zonaEscolar(),
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Créditos de una sección: los suyos, o los de la materia en el plan del alumno, o 0. */
export function creditosDe(
  seccion: Pick<SeccionParaRegla, 'creditos' | 'materiaId'>,
  plan: ContextoInscripcion['plan'],
): number {
  if (typeof seccion.creditos === 'number') return seccion.creditos;
  if (seccion.materiaId && plan?.get(seccion.materiaId)) return plan.get(seccion.materiaId)!.creditos;
  return 0;
}

/** Las secciones inscritas con las que choca `horario` (mismo día y horas que se enciman). */
export function choquesCon(horario: Bloque[], inscritas: InscritaParaRegla[], ignorar?: string): InscritaParaRegla[] {
  return inscritas.filter(
    (i) => i.cursoId !== ignorar && i.horario.some((b) => horario.some((h) => h.dia === b.dia && seEnciman(h, b))),
  );
}

/**
 * ¿La ventana de altas está abierta para este alumno? Sin cita no hay inscripción en línea; la cita abre a su hora
 * y cierra a la suya o, si no tiene, con el cierre de altas y bajas del periodo.
 */
export function ventanaDeAltas(ctx: ContextoInscripcion): Rechazo | null {
  const { ahora, periodo, cita } = ctx;
  if (!cita) return { motivo: 'SIN_CITA', mensaje: 'Todavía no tienes cita de inscripción. Control escolar la asigna.' };
  if (ahora < cita.abre) return { motivo: 'CITA_NO_ABRE', mensaje: `Tu cita abre el ${fechaCorta(cita.abre)}.` };
  const cierra = cita.cierra ?? periodo.altasBajasCierra;
  if (ahora > cierra) return { motivo: 'CITA_CERRADA', mensaje: `Tu cita cerró el ${fechaCorta(cierra)}.` };
  if (ahora > periodo.altasBajasCierra) {
    return { motivo: 'FUERA_DE_VENTANA', mensaje: 'Las altas y bajas de este periodo ya cerraron.' };
  }
  return null;
}

/** Bajas: dentro de la ventana de altas y bajas (no hace falta cita vigente para soltar una materia). */
export function puedeDarDeBaja(ctx: Pick<ContextoInscripcion, 'ahora' | 'periodo'>): Rechazo | null {
  if (ctx.ahora > ctx.periodo.altasBajasCierra) {
    return { motivo: 'FUERA_DE_VENTANA', mensaje: 'Las altas y bajas de este periodo ya cerraron.' };
  }
  return null;
}

/**
 * Todo lo que impide inscribir esta sección, en el orden en que se le explica al alumno. Vacío = puede.
 * `soloSeccion` deja fuera la cita y los bloqueos (para pintar el estado de cada sección aunque hoy no abra).
 */
export function rechazosDeSeccion(
  seccion: SeccionParaRegla,
  ctx: ContextoInscripcion,
  opciones: { soloSeccion?: boolean } = {},
): Rechazo[] {
  const r: Rechazo[] = [];
  if (!opciones.soloSeccion) {
    const v = ventanaDeAltas(ctx);
    if (v) r.push(v);
    for (const b of ctx.bloqueos) r.push({ motivo: 'BLOQUEO', mensaje: b.descripcion });
  }
  if (seccion.estado !== 'PUBLICADA') {
    r.push({ motivo: 'NO_PUBLICADA', mensaje: 'Esta sección no está abierta a inscripción.' });
  }
  const materia = seccion.materiaId;
  if (materia && ctx.inscritas.some((i) => i.materiaId === materia)) {
    const ya = ctx.inscritas.find((i) => i.materiaId === materia)!;
    r.push({
      motivo: 'YA_INSCRITA',
      mensaje:
        ya.cursoId === seccion.id
          ? 'Ya estás en esta sección.'
          : `Ya llevas esta materia en la sección ${ya.nrc ?? ya.nombre}.`,
    });
  }
  if (materia && ctx.acreditadas.has(materia)) {
    r.push({ motivo: 'YA_ACREDITADA', mensaje: 'Ya acreditaste esta materia.' });
  }
  if (ctx.plan) {
    const enPlan = materia ? ctx.plan.get(materia) : undefined;
    if (!enPlan) {
      r.push({ motivo: 'FUERA_DEL_PLAN', mensaje: 'Esta materia no está en tu plan de estudios.' });
    } else {
      const faltan = enPlan.prerrequisitos.filter((p) => !ctx.acreditadas.has(p));
      if (faltan.length) {
        r.push({
          motivo: 'PRERREQUISITO',
          mensaje: faltan.length === 1 ? 'Te falta acreditar su prerrequisito.' : `Te faltan ${faltan.length} prerrequisitos.`,
        });
      }
    }
  }
  if (seccion.cupoMax != null && seccion.inscritos >= seccion.cupoMax) {
    r.push({ motivo: 'SIN_CUPO', mensaje: 'Ya no hay lugares en esta sección.' });
  }
  const choque = choquesCon(seccion.horario, ctx.inscritas, seccion.id);
  if (choque.length) {
    r.push({
      motivo: 'CHOQUE',
      mensaje: `Choca con ${choque.map((c) => (c.nrc ? `${c.nombre} (NRC ${c.nrc})` : c.nombre)).join(', ')}.`,
    });
  }
  const llevo = ctx.inscritas.reduce((s, i) => s + i.creditos, 0);
  const suma = creditosDe(seccion, ctx.plan);
  if (llevo + suma > ctx.periodo.creditosMax) {
    r.push({
      motivo: 'TOPE_CREDITOS',
      mensaje: `Llevas ${llevo} créditos; con esta serían ${llevo + suma} y el tope del periodo es ${ctx.periodo.creditosMax}.`,
    });
  }
  return r;
}

/** Monto bruto de la póliza: créditos × precio por crédito (en centavos). */
export function montoDePoliza(creditos: number, precioCreditoCentavos: number): number {
  return Math.max(0, creditos) * Math.max(0, precioCreditoCentavos);
}
