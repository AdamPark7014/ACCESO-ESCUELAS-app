/**
 * Las reglas dichas en español. Puro, sin React, para probarlo.
 *
 * El director no piensa en «tiposPersona: [ALUMNO], niveles: [PRIMARIA],
 * sentido: SALIDA»; piensa «alumnos de primaria que salen entre las 8 y la 1».
 * Cada tarjeta y cada vista previa del formulario pasan por aquí, así que la
 * regla se lee igual en todas partes.
 */
import type { CamposRegla, EfectoRegla, SeveridadAlerta } from '../../../lib/api';

export interface InfoEfecto {
  titulo: string;
  /** Lo que hace, en una línea. */
  corto: string;
  /** Para el selector del formulario: cuándo usarlo. */
  cuando: string;
  /** Tono visual: 'relaja' suaviza la puntualidad, 'vigila' alerta, 'calla' apaga avisos. */
  tono: 'relaja' | 'vigila' | 'permite' | 'calla';
}

export const EFECTOS: Record<EfectoRegla, InfoEfecto> = {
  TOLERANCIA_ENTRADA: {
    titulo: 'Tolerancia de entrada',
    corto: 'Da minutos de gracia antes de contar retardo.',
    cuando: 'Lluvia, obra en la avenida, primera semana del ciclo.',
    tono: 'relaja',
  },
  EXIMIR_RETARDO: {
    titulo: 'Permiso de llegada tarde',
    corto: 'Las entradas no cuentan como retardo.',
    cuando: 'Terapia, taller que entra más tarde, permiso médico.',
    tono: 'relaja',
  },
  ALERTA_SALIDA: {
    titulo: 'Alerta de salida',
    corto: 'Avisa a caseta y dirección cuando alguien sale. No detiene a nadie.',
    cuando: 'Salidas en horario de clase de los más pequeños.',
    tono: 'vigila',
  },
  AUTORIZAR_SALIDA: {
    titulo: 'Permiso de salida',
    corto: 'Esa salida no levanta alerta.',
    cuando: 'Cita médica, excursión, salida anticipada firmada.',
    tono: 'permite',
  },
  ALERTA_PASO: {
    titulo: 'Alerta de paso',
    corto: 'Cualquier paso que coincida levanta una alerta.',
    cuando: 'Días sin clases, personal fuera de horario, alguien a vigilar.',
    tono: 'vigila',
  },
  SILENCIAR_AVISO_TUTOR: {
    titulo: 'Sin aviso a la familia',
    corto: 'La familia no recibe aviso de esos pasos.',
    cuando: 'Preparatoria que sale sola; la caseta lo sigue viendo.',
    tono: 'calla',
  },
};

export const ORDEN_EFECTOS: EfectoRegla[] = [
  'ALERTA_SALIDA',
  'AUTORIZAR_SALIDA',
  'ALERTA_PASO',
  'TOLERANCIA_ENTRADA',
  'EXIMIR_RETARDO',
  'SILENCIAR_AVISO_TUTOR',
];

export const SEVERIDADES: Record<SeveridadAlerta, { titulo: string; corto: string }> = {
  URGENTE: { titulo: 'Urgente', corto: 'Hay que mirar ya.' },
  ATENCION: { titulo: 'Atención', corto: 'Revisar en el día.' },
  INFO: { titulo: 'Informativa', corto: 'Queda registrada.' },
};

const NIVEL: Record<string, string> = {
  PREESCOLAR: 'preescolar',
  PRIMARIA: 'primaria',
  SECUNDARIA: 'secundaria',
  PREPARATORIA: 'preparatoria',
  UNIVERSIDAD: 'universidad',
};
const TIPO: Record<string, string> = { ALUMNO: 'alumnos', DOCENTE: 'docentes', STAFF: 'personal' };
export const DIAS_CORTOS = ['', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

/** «a, b y c». */
export function enumerar(xs: string[]): string {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;
}

/** «lun a vie», «sáb y dom», «lun, mié y vie», o «todos los días». */
export function diasLegibles(dias: number[]): string {
  const d = [...new Set(dias)].filter((x) => x >= 1 && x <= 7).sort((a, b) => a - b);
  if (d.length === 0 || d.length === 7) return 'todos los días';
  const corrido = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  if (corrido && d.length >= 3) return `${DIAS_CORTOS[d[0]]} a ${DIAS_CORTOS[d[d.length - 1]]}`;
  return enumerar(d.map((x) => DIAS_CORTOS[x]));
}

/** Quién: «alumnos de primaria · grupo 3°A» o «todos». */
export function quienLegible(
  r: Pick<CamposRegla, 'tiposPersona' | 'niveles' | 'grupoIds' | 'personaIds'>,
  nombres: { grupos?: Record<string, string>; personas?: Record<string, string> } = {},
): string {
  if (r.personaIds.length > 0) {
    const ns = r.personaIds.map((id) => nombres.personas?.[id]).filter(Boolean) as string[];
    if (ns.length === r.personaIds.length && ns.length <= 3) return enumerar(ns);
    return `${r.personaIds.length} ${r.personaIds.length === 1 ? 'persona elegida' : 'personas elegidas'}`;
  }
  const tipos = r.tiposPersona.length ? enumerar(r.tiposPersona.map((t) => TIPO[t] ?? t)) : 'todos';
  const partes = [tipos];
  if (r.niveles.length) partes.push(`de ${enumerar(r.niveles.map((n) => NIVEL[n] ?? n))}`);
  if (r.grupoIds.length) {
    const ns = r.grupoIds.map((id) => nombres.grupos?.[id] ?? 'grupo');
    partes.push(r.grupoIds.length <= 3 ? `· ${enumerar(ns)}` : `· ${r.grupoIds.length} grupos`);
  }
  return partes.join(' ');
}

/** Cuándo: «lun a vie, 08:00–13:00, solo días de clase, del 24 nov al 28 nov». */
export function cuandoLegible(
  r: Pick<CamposRegla, 'diasSemana' | 'horaDesde' | 'horaHasta' | 'calendario' | 'vigenteDesde' | 'vigenteHasta'>,
): string {
  const partes = [diasLegibles(r.diasSemana)];
  if (r.horaDesde || r.horaHasta) {
    if (r.horaDesde && r.horaHasta) partes.push(`${r.horaDesde}–${r.horaHasta}`);
    else if (r.horaDesde) partes.push(`desde las ${r.horaDesde}`);
    else partes.push(`hasta las ${r.horaHasta}`);
  } else partes.push('todo el día');
  if (r.calendario === 'SOLO_LABORABLES') partes.push('solo días de clase');
  if (r.calendario === 'SOLO_NO_LABORABLES') partes.push('solo días sin clases');
  if (r.vigenteDesde && r.vigenteHasta) {
    partes.push(
      r.vigenteDesde === r.vigenteHasta
        ? `solo el ${fechaCorta(r.vigenteDesde)}`
        : `del ${fechaCorta(r.vigenteDesde)} al ${fechaCorta(r.vigenteHasta)}`,
    );
  } else if (r.vigenteDesde) partes.push(`desde el ${fechaCorta(r.vigenteDesde)}`);
  else if (r.vigenteHasta) partes.push(`hasta el ${fechaCorta(r.vigenteHasta)}`);
  return partes.join(', ');
}

/** Por dónde: «salidas por Puerta norte», «cualquier puerta». */
export function dondeLegible(
  r: Pick<CamposRegla, 'sentido' | 'puertaIds'>,
  puertas: Record<string, string> = {},
): string {
  const sentido =
    r.sentido === 'ENTRADA' ? 'entradas' : r.sentido === 'SALIDA' ? 'salidas' : 'entradas y salidas';
  if (r.puertaIds.length === 0) return `${sentido} por cualquier puerta`;
  const ns = r.puertaIds.map((id) => puertas[id] ?? 'una puerta');
  return `${sentido} por ${r.puertaIds.length <= 3 ? enumerar(ns) : `${r.puertaIds.length} puertas`}`;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function fechaCorta(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MESES[Number(m[2]) - 1]}`;
}

/** ¿La vigencia ya terminó respecto a hoy («AAAA-MM-DD»)? */
export function vencida(r: Pick<CamposRegla, 'vigenteHasta'>, hoy: string): boolean {
  return !!r.vigenteHasta && r.vigenteHasta < hoy;
}

/** ¿Todavía no empieza? */
export function porEmpezar(r: Pick<CamposRegla, 'vigenteDesde'>, hoy: string): boolean {
  return !!r.vigenteDesde && r.vigenteDesde > hoy;
}

/** La regla en una sola frase, para la tarjeta. */
export function fraseDeRegla(
  r: CamposRegla,
  nombres: { grupos?: Record<string, string>; personas?: Record<string, string>; puertas?: Record<string, string> } = {},
): string {
  const efecto =
    r.efecto === 'TOLERANCIA_ENTRADA'
      ? `${r.toleranciaMin ?? '?'} min de tolerancia`
      : EFECTOS[r.efecto].titulo.toLowerCase();
  return `${capitalizar(efecto)} para ${quienLegible(r, nombres)}: ${dondeLegible(r, nombres.puertas)}, ${cuandoLegible(r)}.`;
}

export function capitalizar(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Una regla vacía para el formulario, con valores que no sorprenden. */
export function reglaNueva(efecto: EfectoRegla = 'ALERTA_SALIDA'): CamposRegla {
  return {
    nombre: '',
    descripcion: null,
    activa: true,
    prioridad: 0,
    efecto,
    tiposPersona: ['ALUMNO'],
    niveles: [],
    grupoIds: [],
    personaIds: [],
    puertaIds: [],
    sentido: efectoSentido(efecto),
    diasSemana: [],
    horaDesde: null,
    horaHasta: null,
    vigenteDesde: null,
    vigenteHasta: null,
    calendario: 'SIEMPRE',
    toleranciaMin: efecto === 'TOLERANCIA_ENTRADA' ? 10 : null,
    severidad: efecto === 'ALERTA_SALIDA' ? 'URGENTE' : 'ATENCION',
    mensaje: null,
  };
}

/** El sentido que tiene sentido para cada efecto. */
export function efectoSentido(efecto: EfectoRegla): CamposRegla['sentido'] {
  if (efecto === 'TOLERANCIA_ENTRADA' || efecto === 'EXIMIR_RETARDO') return 'ENTRADA';
  if (efecto === 'ALERTA_SALIDA' || efecto === 'AUTORIZAR_SALIDA') return 'SALIDA';
  return 'CUALQUIERA';
}

/**
 * Lo que el formulario puede revisar antes de mandar. El servidor vuelve a
 * revisarlo todo (`validarRegla` del dominio); esto solo evita el viaje y dice
 * el problema junto al campo.
 */
export function problemasDeRegla(r: CamposRegla): Partial<Record<keyof CamposRegla, string>> {
  const p: Partial<Record<keyof CamposRegla, string>> = {};
  if (!r.nombre.trim()) p.nombre = 'Ponle un nombre que la caseta entienda.';
  else if (r.nombre.trim().length > 80) p.nombre = 'Hasta 80 caracteres.';
  if (r.efecto === 'TOLERANCIA_ENTRADA') {
    const t = r.toleranciaMin;
    if (t === null || !Number.isInteger(t) || t < 1 || t > 240) p.toleranciaMin = 'De 1 a 240 minutos.';
  }
  if (r.vigenteDesde && r.vigenteHasta && r.vigenteDesde > r.vigenteHasta) {
    p.vigenteHasta = 'Termina antes de empezar.';
  }
  if (
    r.efecto === 'AUTORIZAR_SALIDA' &&
    r.personaIds.length === 0 &&
    r.grupoIds.length === 0 &&
    r.niveles.length === 0
  ) {
    p.personaIds = 'Un permiso de salida debe decir para quién: alumnos, grupo o nivel.';
  }
  if (r.mensaje && r.mensaje.length > 240) p.mensaje = 'Hasta 240 caracteres.';
  return p;
}
