/**
 * Orquestación de acceso: las reglas que cada plantel configura encima del
 * motor de acceso (`acceso.ts`).
 *
 * ── Qué es y qué no es ─────────────────────────────────────────────────────
 * El motor de acceso contesta una pregunta fija: ¿este paso cuenta, y cómo?
 * Pero cada colegio tiene su propia vida: el taller de robótica que entra a
 * las 9 los martes, la niña con terapia que llega tarde con permiso, la
 * preparatoria cuyos alumnos salen solos y cuyos papás no quieren un aviso
 * por cada salida, la alerta que dirección quiere ver cuando un alumno de
 * primaria cruza la salida a media mañana sin permiso. Eso es lo que aquí se
 * parametriza: reglas con ámbito (quién, por dónde, cuándo) y un efecto.
 *
 * Tres principios, en este orden, que ninguna regla puede saltarse:
 *
 *  1. **Ninguna regla cierra una salida ni retiene a nadie** (ADR-0010). No
 *     existe un efecto «bloquear». Lo más fuerte que una regla puede hacer
 *     ante una salida es levantar una alerta para que un adulto mire.
 *  2. **Las reglas solo relajan el juicio de puntualidad, nunca lo
 *     endurecen.** Una regla puede convertir un RETARDO en ENTRADA (tolerancia,
 *     permiso); jamás convierte una ENTRADA en RETARDO ni da por presente a
 *     quien el motor dijo NINGUNA. Inventar un retardo tiene consecuencias para
 *     la familia, y la política de puntualidad del nivel ya vive en la
 *     jornada, no aquí.
 *  3. **Todo dictamen se explica.** Cada regla evaluada deja una línea de
 *     traza: si aplicó y, si no, por qué no. El director tiene que poder
 *     contestar «¿por qué a mi hijo le salió retardo?» sin abrir el código.
 *
 * Dominio puro: sin Prisma ni Nest, para probarlo sin base y para que el
 * simulador del panel y la proyección en vivo ejecuten exactamente lo mismo.
 */
import type { ClasificacionPaso, NivelEscolar, SentidoAcceso } from './acceso';

export type TipoPersonaRegla = 'ALUMNO' | 'DOCENTE' | 'STAFF';

/** En qué sentido de paso aplica una regla. */
export type SentidoRegla = 'ENTRADA' | 'SALIDA' | 'CUALQUIERA';

/** Qué días del calendario escolar cubre una regla. */
export type CalendarioRegla = 'SIEMPRE' | 'SOLO_LABORABLES' | 'SOLO_NO_LABORABLES';

/**
 * Lo que una regla hace cuando aplica. La lista es cerrada a propósito: cada
 * efecto nuevo es una decisión de producto, y ninguno puede retener a nadie.
 */
export type EfectoRegla =
  /** Extiende la hora límite de entrada `toleranciaMin` minutos. */
  | 'TOLERANCIA_ENTRADA'
  /** Ninguna entrada que coincida cuenta como retardo (permiso, terapia). */
  | 'EXIMIR_RETARDO'
  /** Una salida que coincida levanta una alerta para caseta y dirección. */
  | 'ALERTA_SALIDA'
  /** Permiso de salida: apaga las alertas de salida que coincidan. */
  | 'AUTORIZAR_SALIDA'
  /** Cualquier paso que coincida levanta una alerta (día inhábil, fuera de horario). */
  | 'ALERTA_PASO'
  /** No se avisa a los tutores de los pasos que coincidan (preparatoria, p. ej.). */
  | 'SILENCIAR_AVISO_TUTOR';

export type SeveridadAlerta = 'INFO' | 'ATENCION' | 'URGENTE';

export const EFECTOS: readonly EfectoRegla[] = [
  'TOLERANCIA_ENTRADA',
  'EXIMIR_RETARDO',
  'ALERTA_SALIDA',
  'AUTORIZAR_SALIDA',
  'ALERTA_PASO',
  'SILENCIAR_AVISO_TUTOR',
] as const;

/** Una regla tal como la configura el plantel. Listas vacías = «todos». */
export interface ReglaAcceso {
  id: string;
  nombre: string;
  activa: boolean;
  /** Mayor primero. Desempata el orden de la traza y de las alertas. */
  prioridad: number;
  efecto: EfectoRegla;

  // ── Quién ──
  tiposPersona: TipoPersonaRegla[];
  niveles: NivelEscolar[];
  grupoIds: string[];
  /** Personas concretas (permisos individuales). Vacío = todas las del ámbito. */
  personaIds: string[];

  // ── Por dónde ──
  puertaIds: string[];
  sentido: SentidoRegla;

  // ── Cuándo ──
  /** 1 = lunes … 7 = domingo (ISO). Vacío = todos los días. */
  diasSemana: number[];
  /** «HH:MM» local del plantel. Ambas nulas = todo el día. Si desde > hasta, cruza medianoche. */
  horaDesde: string | null;
  horaHasta: string | null;
  /** Fechas locales «AAAA-MM-DD», inclusivas. Nulas = sin límite. */
  vigenteDesde: string | null;
  vigenteHasta: string | null;
  calendario: CalendarioRegla;

  // ── Parámetros del efecto ──
  toleranciaMin: number | null;
  severidad: SeveridadAlerta;
  /** Texto de la alerta. Si falta se usa uno por omisión según el efecto. */
  mensaje: string | null;
}

/** Un paso, ya clasificado por el motor, en el vocabulario de las reglas. */
export interface PasoParaOrquestar {
  personaId: string;
  tipoPersona: TipoPersonaRegla;
  /** Solo alumnos. */
  nivel: NivelEscolar | null;
  grupoId: string | null;
  puertaId: string | null;
  sentido: SentidoAcceso;
  /** Fecha local del plantel, «AAAA-MM-DD». */
  fecha: string;
  /** Hora local del plantel, «HH:MM». */
  hora: string;
  /** 1 = lunes … 7 = domingo. */
  diaSemana: number;
  /** ¿La fecha es día no laborable para este nivel (o para todo el plantel)? */
  diaNoLaborable: boolean;
  /** Veredicto del motor de acceso. Para personal sin asistencia, `null`. */
  clasificacionBase: ClasificacionPaso | null;
  /** Minutos después de la hora límite de su nivel (solo si fue RETARDO). */
  minutosTarde: number | null;
}

export interface AlertaDictaminada {
  reglaId: string;
  reglaNombre: string;
  severidad: SeveridadAlerta;
  codigo: 'SALIDA_NO_AUTORIZADA' | 'PASO_VIGILADO';
  mensaje: string;
}

export interface TrazaRegla {
  reglaId: string;
  reglaNombre: string;
  efecto: EfectoRegla;
  aplico: boolean;
  /** Por qué sí o por qué no, en español llano, para el panel. */
  motivo: string;
}

export interface DictamenOrquestacion {
  /** La clasificación final. Igual o más benévola que la base, nunca peor. */
  clasificacion: ClasificacionPaso | null;
  /** ¿Una regla cambió la clasificación base? */
  clasificacionAjustada: boolean;
  avisarTutor: boolean;
  alertas: AlertaDictaminada[];
  reglasAplicadas: string[];
  traza: TrazaRegla[];
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function minutos(hhmm: string | null): number | null {
  if (!hhmm) return null;
  const m = HHMM.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const DIAS = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];

const NOMBRE_TIPO: Record<TipoPersonaRegla, string> = {
  ALUMNO: 'alumnos',
  DOCENTE: 'docentes',
  STAFF: 'personal',
};

/**
 * ¿La hora cae en la franja? Acepta franjas que cruzan medianoche
 * (22:00–06:00, la del velador) y franjas abiertas por un lado.
 */
export function enFranja(hora: string, desde: string | null, hasta: string | null): boolean {
  const h = minutos(hora);
  if (h === null) return false;
  const d = minutos(desde);
  const a = minutos(hasta);
  if (d === null && a === null) return true;
  if (d === null) return h <= (a as number);
  if (a === null) return h >= d;
  if (d <= a) return h >= d && h <= a;
  return h >= d || h <= a;
}

/**
 * Por qué una regla NO aplica a un paso, o `null` si aplica. El orden de las
 * preguntas es el de la traza que lee el director: primero si está prendida,
 * luego cuándo, luego quién, luego por dónde.
 */
export function motivoDeNoAplicar(regla: ReglaAcceso, paso: PasoParaOrquestar): string | null {
  if (!regla.activa) return 'La regla está apagada.';

  if (regla.vigenteDesde && paso.fecha < regla.vigenteDesde) {
    return `Empieza a regir el ${regla.vigenteDesde}.`;
  }
  if (regla.vigenteHasta && paso.fecha > regla.vigenteHasta) {
    return `Dejó de regir el ${regla.vigenteHasta}.`;
  }
  if (regla.calendario === 'SOLO_LABORABLES' && paso.diaNoLaborable) {
    return 'Solo aplica en días de clase y ese día no hay clases.';
  }
  if (regla.calendario === 'SOLO_NO_LABORABLES' && !paso.diaNoLaborable) {
    return 'Solo aplica en días sin clases y ese día sí hay clases.';
  }
  if (regla.diasSemana.length > 0 && !regla.diasSemana.includes(paso.diaSemana)) {
    return `No aplica los ${DIAS[paso.diaSemana] ?? 'días así'}.`;
  }
  if (!enFranja(paso.hora, regla.horaDesde, regla.horaHasta)) {
    return `El paso fue a las ${paso.hora}, fuera de ${regla.horaDesde ?? '00:00'}–${regla.horaHasta ?? '23:59'}.`;
  }

  if (regla.tiposPersona.length > 0 && !regla.tiposPersona.includes(paso.tipoPersona)) {
    return `Es solo para ${regla.tiposPersona.map((t) => NOMBRE_TIPO[t]).join(' y ')}.`;
  }
  if (regla.personaIds.length > 0 && !regla.personaIds.includes(paso.personaId)) {
    return 'Es un permiso para otras personas.';
  }
  if (regla.niveles.length > 0 && (!paso.nivel || !regla.niveles.includes(paso.nivel))) {
    return 'Es para otro nivel escolar.';
  }
  if (regla.grupoIds.length > 0 && (!paso.grupoId || !regla.grupoIds.includes(paso.grupoId))) {
    return 'Es para otro grupo.';
  }

  if (regla.puertaIds.length > 0 && (!paso.puertaId || !regla.puertaIds.includes(paso.puertaId))) {
    return 'Es para otra puerta.';
  }
  if (regla.sentido !== 'CUALQUIERA' && regla.sentido !== paso.sentido) {
    return regla.sentido === 'ENTRADA' ? 'Solo aplica a entradas.' : 'Solo aplica a salidas.';
  }
  return null;
}

function mensajePorOmision(regla: ReglaAcceso, paso: PasoParaOrquestar): string {
  if (regla.efecto === 'ALERTA_SALIDA') {
    return `Salida a las ${paso.hora} sin permiso registrado («${regla.nombre}»).`;
  }
  return `Paso a las ${paso.hora} vigilado por la regla «${regla.nombre}».`;
}

/** Orden estable: prioridad mayor primero, luego nombre, luego id. */
export function ordenarReglas(reglas: readonly ReglaAcceso[]): ReglaAcceso[] {
  return [...reglas].sort(
    (a, b) =>
      b.prioridad - a.prioridad ||
      a.nombre.localeCompare(b.nombre, 'es') ||
      a.id.localeCompare(b.id),
  );
}

/**
 * El dictamen de un paso frente a las reglas del plantel.
 *
 * Reglas de combinación, pensadas para que el orden en que el director dio de
 * alta las reglas no cambie el resultado:
 *  - `AUTORIZAR_SALIDA` gana a cualquier `ALERTA_SALIDA`: un permiso firmado
 *    vale más que una vigilancia genérica.
 *  - `EXIMIR_RETARDO` gana a `TOLERANCIA_ENTRADA`; entre tolerancias manda la
 *    más generosa. Cualquiera de las dos solo actúa sobre un RETARDO.
 *  - `SILENCIAR_AVISO_TUTOR` apaga el aviso, pero no las alertas internas: lo
 *    que la familia no quiere en su teléfono, la caseta sí lo quiere ver.
 *  - Las salidas siguen siendo SALIDA pase lo que pase (ADR-0010).
 */
export function orquestarPaso(
  paso: PasoParaOrquestar,
  reglas: readonly ReglaAcceso[],
): DictamenOrquestacion {
  const traza: TrazaRegla[] = [];
  const aplicadas: ReglaAcceso[] = [];

  for (const regla of ordenarReglas(reglas)) {
    const motivo = motivoDeNoAplicar(regla, paso);
    if (motivo === null) aplicadas.push(regla);
    traza.push({
      reglaId: regla.id,
      reglaNombre: regla.nombre,
      efecto: regla.efecto,
      aplico: motivo === null,
      motivo: motivo ?? 'Coincide: quién, cuándo y por dónde.',
    });
  }

  const de = (efecto: EfectoRegla) => aplicadas.filter((r) => r.efecto === efecto);
  const usadas = new Set<string>();
  /** Reescribe el motivo de la traza; `uso` marca que la regla de verdad actuó. */
  const anotar = (reglaId: string, motivo: string, uso = false) => {
    if (uso) usadas.add(reglaId);
    const t = traza.find((x) => x.reglaId === reglaId);
    if (t) t.motivo = motivo;
  };

  // ── Puntualidad: solo se relaja, nunca se endurece ──
  let clasificacion = paso.clasificacionBase;
  if (clasificacion === 'RETARDO') {
    const eximen = de('EXIMIR_RETARDO');
    if (eximen.length > 0) {
      clasificacion = 'ENTRADA';
      anotar(eximen[0].id, 'Aplicó: el retardo no cuenta por este permiso.', true);
    } else {
      const tarde = paso.minutosTarde ?? Number.POSITIVE_INFINITY;
      const tolerancias = de('TOLERANCIA_ENTRADA')
        .filter((r) => (r.toleranciaMin ?? 0) > 0)
        .sort((a, b) => (b.toleranciaMin ?? 0) - (a.toleranciaMin ?? 0));
      const mejor = tolerancias[0];
      if (mejor && tarde <= (mejor.toleranciaMin ?? 0)) {
        clasificacion = 'ENTRADA';
        anotar(
          mejor.id,
          `Aplicó: llegó ${paso.minutosTarde} min tarde, dentro de la tolerancia de ${mejor.toleranciaMin} min.`,
          true,
        );
      } else if (mejor) {
        anotar(
          mejor.id,
          `Coincide, pero llegó ${paso.minutosTarde ?? '?'} min tarde y la tolerancia es de ${mejor.toleranciaMin} min: sigue siendo retardo.`,
        );
      }
    }
  } else {
    for (const r of [...de('EXIMIR_RETARDO'), ...de('TOLERANCIA_ENTRADA')]) {
      anotar(r.id, 'Coincide, pero el paso no era retardo: no cambia nada.');
    }
  }

  // ── Alertas ──
  const alertas: AlertaDictaminada[] = [];
  const permisos = paso.sentido === 'SALIDA' ? de('AUTORIZAR_SALIDA') : [];
  if (paso.sentido === 'SALIDA') {
    const vigilancias = de('ALERTA_SALIDA');
    if (permisos.length > 0) {
      anotar(permisos[0].id, 'Aplicó: salida con permiso, sin alerta.', true);
      for (const v of vigilancias) {
        anotar(v.id, `Coincide, pero la apagó el permiso «${permisos[0].nombre}».`);
      }
    } else {
      for (const v of vigilancias) {
        usadas.add(v.id);
        alertas.push({
          reglaId: v.id,
          reglaNombre: v.nombre,
          severidad: v.severidad,
          codigo: 'SALIDA_NO_AUTORIZADA',
          mensaje: v.mensaje?.trim() || mensajePorOmision(v, paso),
        });
        anotar(v.id, 'Aplicó: levantó una alerta para caseta y dirección.');
      }
    }
  } else {
    for (const v of de('ALERTA_SALIDA')) anotar(v.id, 'Coincide, pero no fue una salida.');
  }

  for (const r of de('ALERTA_PASO')) {
    usadas.add(r.id);
    alertas.push({
      reglaId: r.id,
      reglaNombre: r.nombre,
      severidad: r.severidad,
      codigo: 'PASO_VIGILADO',
      mensaje: r.mensaje?.trim() || mensajePorOmision(r, paso),
    });
    anotar(r.id, 'Aplicó: levantó una alerta.');
  }

  // ── Aviso a la familia ──
  const silencios = de('SILENCIAR_AVISO_TUTOR');
  const avisarTutor = paso.tipoPersona === 'ALUMNO' && silencios.length === 0;
  if (silencios.length > 0) {
    anotar(silencios[0].id, 'Aplicó: no se avisa a los tutores de este paso.', true);
    for (const s of silencios.slice(1)) usadas.add(s.id);
  }

  const orden = { URGENTE: 0, ATENCION: 1, INFO: 2 } as const;
  alertas.sort((a, b) => orden[a.severidad] - orden[b.severidad]);

  return {
    clasificacion,
    clasificacionAjustada: clasificacion !== paso.clasificacionBase,
    avisarTutor,
    alertas,
    reglasAplicadas: aplicadas.filter((r) => usadas.has(r.id)).map((r) => r.id),
    traza,
  };
}

/** Problemas de configuración de una regla, para el formulario. Vacío = válida. */
export function validarRegla(r: Partial<ReglaAcceso>): string[] {
  const errores: string[] = [];
  if (!r.nombre || !r.nombre.trim()) errores.push('Ponle un nombre a la regla.');
  if (r.nombre && r.nombre.trim().length > 80) errores.push('El nombre admite hasta 80 caracteres.');
  if (!r.efecto || !EFECTOS.includes(r.efecto)) errores.push('Elige qué hace la regla.');
  if (r.horaDesde && !HHMM.test(r.horaDesde)) errores.push('La hora de inicio va como HH:MM, «07:30».');
  if (r.horaHasta && !HHMM.test(r.horaHasta)) errores.push('La hora de fin va como HH:MM, «13:30».');
  if (r.vigenteDesde && !FECHA.test(r.vigenteDesde)) errores.push('La fecha de inicio va como AAAA-MM-DD.');
  if (r.vigenteHasta && !FECHA.test(r.vigenteHasta)) errores.push('La fecha de fin va como AAAA-MM-DD.');
  if (r.vigenteDesde && r.vigenteHasta && r.vigenteDesde > r.vigenteHasta) {
    errores.push('La vigencia termina antes de empezar.');
  }
  if (r.diasSemana?.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
    errores.push('Los días van del 1 (lunes) al 7 (domingo).');
  }
  if (r.efecto === 'TOLERANCIA_ENTRADA') {
    const t = r.toleranciaMin;
    if (t === null || t === undefined || !Number.isInteger(t) || t < 1 || t > 240) {
      errores.push('La tolerancia va de 1 a 240 minutos.');
    }
  }
  if (r.efecto === 'AUTORIZAR_SALIDA' && (!r.personaIds || r.personaIds.length === 0)) {
    if (!r.grupoIds?.length && !r.niveles?.length) {
      errores.push('Un permiso de salida debe decir para quién: alumnos, grupo o nivel.');
    }
  }
  if (
    (r.efecto === 'TOLERANCIA_ENTRADA' || r.efecto === 'EXIMIR_RETARDO') &&
    r.sentido === 'SALIDA'
  ) {
    errores.push('La tolerancia y el permiso de retardo solo tienen sentido en entradas.');
  }
  if ((r.efecto === 'ALERTA_SALIDA' || r.efecto === 'AUTORIZAR_SALIDA') && r.sentido === 'ENTRADA') {
    errores.push('Las reglas de salida no pueden limitarse a entradas.');
  }
  if (r.mensaje && r.mensaje.length > 240) errores.push('El mensaje admite hasta 240 caracteres.');
  return errores;
}

/** Plantillas para arrancar: lo que la mayoría de los planteles quiere el día uno. */
export interface PlantillaRegla {
  clave: string;
  titulo: string;
  explicacion: string;
  regla: Omit<ReglaAcceso, 'id' | 'activa'>;
}

const BASE: Omit<ReglaAcceso, 'id' | 'activa' | 'nombre' | 'efecto'> = {
  prioridad: 0,
  tiposPersona: [],
  niveles: [],
  grupoIds: [],
  personaIds: [],
  puertaIds: [],
  sentido: 'CUALQUIERA',
  diasSemana: [],
  horaDesde: null,
  horaHasta: null,
  vigenteDesde: null,
  vigenteHasta: null,
  calendario: 'SIEMPRE',
  toleranciaMin: null,
  severidad: 'ATENCION',
  mensaje: null,
};

export const PLANTILLAS: readonly PlantillaRegla[] = [
  {
    clave: 'salida-en-horario-de-clase',
    titulo: 'Alerta de salida en horario de clase',
    explicacion:
      'Si un alumno de preescolar o primaria cruza una salida entre las 8:00 y las 13:00 en día de clases, caseta y dirección lo ven al instante. No detiene a nadie: avisa para que un adulto mire.',
    regla: {
      ...BASE,
      nombre: 'Salida en horario de clase',
      efecto: 'ALERTA_SALIDA',
      tiposPersona: ['ALUMNO'],
      niveles: ['PREESCOLAR', 'PRIMARIA'],
      sentido: 'SALIDA',
      diasSemana: [1, 2, 3, 4, 5],
      horaDesde: '08:00',
      horaHasta: '13:00',
      calendario: 'SOLO_LABORABLES',
      severidad: 'URGENTE',
      prioridad: 10,
    },
  },
  {
    clave: 'paso-en-dia-sin-clases',
    titulo: 'Alerta de paso en día sin clases',
    explicacion:
      'Festivos, vacaciones y consejo técnico: cualquier paso de un alumno por el torniquete merece una mirada.',
    regla: {
      ...BASE,
      nombre: 'Paso en día sin clases',
      efecto: 'ALERTA_PASO',
      tiposPersona: ['ALUMNO'],
      calendario: 'SOLO_NO_LABORABLES',
      severidad: 'ATENCION',
    },
  },
  {
    clave: 'personal-fuera-de-horario',
    titulo: 'Personal fuera de horario',
    explicacion:
      'Docentes y personal que pasan entre las 21:00 y las 5:00 quedan registrados como alerta para la mañana siguiente.',
    regla: {
      ...BASE,
      nombre: 'Personal fuera de horario',
      efecto: 'ALERTA_PASO',
      tiposPersona: ['DOCENTE', 'STAFF'],
      horaDesde: '21:00',
      horaHasta: '05:00',
      severidad: 'INFO',
    },
  },
  {
    clave: 'tolerancia-lluvia',
    titulo: 'Tolerancia de 15 minutos',
    explicacion:
      'Para días de lluvia, obra en la avenida o la primera semana del ciclo: las entradas hasta 15 minutos tarde no cuentan como retardo. Ponle vigencia.',
    regla: {
      ...BASE,
      nombre: 'Tolerancia de 15 minutos',
      efecto: 'TOLERANCIA_ENTRADA',
      tiposPersona: ['ALUMNO'],
      sentido: 'ENTRADA',
      toleranciaMin: 15,
      severidad: 'INFO',
    },
  },
  {
    clave: 'preparatoria-sin-aviso-de-salida',
    titulo: 'Preparatoria sin aviso de salida',
    explicacion:
      'Los alumnos de preparatoria salen solos: sus familias no reciben un aviso por cada salida. La entrada se sigue avisando.',
    regla: {
      ...BASE,
      nombre: 'Preparatoria sin aviso de salida',
      efecto: 'SILENCIAR_AVISO_TUTOR',
      tiposPersona: ['ALUMNO'],
      niveles: ['PREPARATORIA'],
      sentido: 'SALIDA',
      severidad: 'INFO',
    },
  },
  {
    clave: 'permiso-salida-anticipada',
    titulo: 'Permiso de salida anticipada',
    explicacion:
      'Para un alumno con cita médica o un grupo que sale a una excursión: su salida no levanta alerta. Elige a quién y ponle fecha.',
    regla: {
      ...BASE,
      nombre: 'Permiso de salida anticipada',
      efecto: 'AUTORIZAR_SALIDA',
      tiposPersona: ['ALUMNO'],
      sentido: 'SALIDA',
      severidad: 'INFO',
      prioridad: 20,
    },
  },
];
