/**
 * Lo puro de los comunicados: las insignias de la bandeja, los conteos y la barra de avance de quien manda, los
 * filtros de acuses, los adjuntos y cómo se resumen los destinos.
 */

import { ETIQUETA_ACUSE, type EstadoDeAcuse } from '@escuela/dominio';
import { fechaYHora } from '../../../lib/reloj';
import type { ConteoDeAcuses } from '../../../lib/api-mensajes';

/* ── La bandeja de la familia y del alumno ─────────────────────────────── */

export interface AcuseDeLaFamilia {
  pideConfirmacion: boolean;
  leidoEn: string | null;
  enteradoEn: string | null;
}

export type EstadoDeRecibido = 'SIN_LEER' | 'PIDE_ENTERADO' | 'LEIDO' | 'ENTERADO';

/**
 * Cómo se ve un comunicado recibido: sin leer gana a todo (el punto de «nuevo»); si ya se leyó y pide
 * confirmación, falta el «Enterado»; si lo confirmó, está enterado; si no pedía nada, solo leído.
 */
export function estadoDeRecibido(c: AcuseDeLaFamilia): EstadoDeRecibido {
  if (c.enteradoEn) return 'ENTERADO';
  if (!c.leidoEn) return 'SIN_LEER';
  return c.pideConfirmacion ? 'PIDE_ENTERADO' : 'LEIDO';
}

export const esNoLeido = (c: Pick<AcuseDeLaFamilia, 'leidoEn' | 'enteradoEn'>): boolean => !c.leidoEn && !c.enteradoEn;

export interface InsigniaDeComunicado {
  etiqueta: string;
  /** `aviso` pide algo de quien lee; `exito` ya está hecho. */
  tono: 'aviso' | 'exito';
}

/** La insignia de la tarjeta: «Pide enterado» mientras falte, «Enterado» cuando ya se dio. Si no pedía, ninguna. */
export function insigniaDeRecibido(c: Pick<AcuseDeLaFamilia, 'pideConfirmacion' | 'enteradoEn'>): InsigniaDeComunicado | null {
  if (c.enteradoEn) return { etiqueta: 'Enterado', tono: 'exito' };
  if (c.pideConfirmacion) return { etiqueta: 'Pide enterado', tono: 'aviso' };
  return null;
}

/** «Enterado el 5 dic 2026, 3:40 p. m.» */
export const textoDeEnterado = (enteradoEn: string): string => `Enterado el ${fechaYHora(enteradoEn)}`;

/**
 * Los destinos en una línea: «Primaria», «Primaria y Grupo 3.º A», «Primaria, Grupo 3.º A y 2 más». Lista vacía
 * (un comunicado viejo sin destinos guardados) no dice nada.
 */
export function resumenDeDestinos(destinos: readonly string[], maximo = 2): string {
  const limpios = destinos.map((d) => d.trim()).filter(Boolean);
  if (limpios.length === 0) return '';
  if (limpios.length <= maximo) {
    return limpios.length === 1 ? limpios[0] : `${limpios.slice(0, -1).join(', ')} y ${limpios[limpios.length - 1]}`;
  }
  const resto = limpios.length - maximo;
  return `${limpios.slice(0, maximo).join(', ')} y ${resto} más`;
}

/* ── Quien manda: conteos y avance ─────────────────────────────────────── */

export interface SegmentosDeAvance {
  /** % que ya confirmó (solo cuenta si el comunicado pidió «Enterado»). */
  enterados: number;
  /** % que leyó pero aún no confirmó (o que leyó, si no se pidió confirmar). */
  soloLeidos: number;
  /** % que no ha abierto el comunicado. */
  sinLeer: number;
}

/**
 * Los tres tramos de la barra de avance, en % enteros que suman 100. Sin destinatarios, todo vacío (0, 0, 100)
 * para no dibujar una barra de «100 % enterados» de nadie.
 */
export function segmentosDeAvance(c: Pick<ConteoDeAcuses, 'total' | 'leidos' | 'enterados'>): SegmentosDeAvance {
  if (c.total <= 0) return { enterados: 0, soloLeidos: 0, sinLeer: 100 };
  const enterados = Math.min(100, Math.round((c.enterados / c.total) * 100));
  const leidosTotal = Math.min(100, Math.round((c.leidos / c.total) * 100));
  const soloLeidos = Math.max(0, leidosTotal - enterados);
  return { enterados, soloLeidos, sinLeer: Math.max(0, 100 - enterados - soloLeidos) };
}

/**
 * La línea de conteos de una tarjeta de «Enviados»: «120 destinatarios · 80 leyeron · 45 enterados · 40 sin leer».
 * «Enterados» solo si el comunicado lo pidió.
 */
export function resumenDeConteos(c: ConteoDeAcuses, pideConfirmacion: boolean): string {
  const partes = [`${c.total} ${c.total === 1 ? 'destinatario' : 'destinatarios'}`];
  partes.push(`${c.leidos} ${c.leidos === 1 ? 'leyó' : 'leyeron'}`);
  if (pideConfirmacion) partes.push(`${c.enterados} ${c.enterados === 1 ? 'enterado' : 'enterados'}`);
  partes.push(`${c.sinLeer} sin leer`);
  return partes.join(' · ');
}

/** Para el lector de pantalla de la barra de avance. */
export function textoDeAvance(c: Pick<ConteoDeAcuses, 'total' | 'leidos' | 'enterados'>, pideConfirmacion: boolean): string {
  if (c.total <= 0) return 'Sin destinatarios.';
  return pideConfirmacion
    ? `${c.enterados} de ${c.total} confirmaron «Enterado» y ${c.leidos} de ${c.total} lo leyeron.`
    : `${c.leidos} de ${c.total} lo leyeron.`;
}

export type FiltroDeAcuse = 'TODOS' | EstadoDeAcuse;

export interface OpcionDeFiltro {
  valor: FiltroDeAcuse;
  etiqueta: string;
  cuantos: number;
}

/**
 * Los filtros de la lista de acuses, con su conteo. «Leídos» son los que abrieron el comunicado y NO confirmaron
 * (el servidor filtra `LEIDO` así), y por eso, cuando se pidió «Enterado», se llaman «Falta el enterado». Si no se
 * pidió, «Enterado» no existe y «Leídos» son todos los que lo abrieron.
 */
export function opcionesDeFiltro(c: ConteoDeAcuses, pideConfirmacion: boolean): OpcionDeFiltro[] {
  const opciones: OpcionDeFiltro[] = [{ valor: 'TODOS', etiqueta: 'Todos', cuantos: c.total }];
  opciones.push({ valor: 'SIN_LEER', etiqueta: ETIQUETA_ACUSE.SIN_LEER, cuantos: c.sinLeer });
  if (pideConfirmacion) {
    opciones.push({ valor: 'LEIDO', etiqueta: 'Falta el enterado', cuantos: c.leidos - c.enterados });
    opciones.push({ valor: 'ENTERADO', etiqueta: ETIQUETA_ACUSE.ENTERADO, cuantos: c.enterados });
  } else {
    opciones.push({ valor: 'LEIDO', etiqueta: 'Leídos', cuantos: c.leidos });
  }
  return opciones;
}

/** La palabra del estado de un destinatario, según si se pidió «Enterado». */
export function etiquetaDeAcuse(estado: EstadoDeAcuse, pideConfirmacion: boolean): string {
  if (estado === 'LEIDO' && pideConfirmacion) return 'Leído, falta enterado';
  return ETIQUETA_ACUSE[estado];
}

/** Cuántas páginas hay (50 por página, o lo que diga el servidor). */
export const totalDePaginas = (total: number, porPagina: number): number =>
  porPagina > 0 ? Math.max(1, Math.ceil(total / porPagina)) : 1;

/* ── Adjuntos ──────────────────────────────────────────────────────────── */

export type ClaseDeAdjunto = 'PDF' | 'IMAGEN' | 'OTRO';

export function claseDeAdjunto(tipo: string): ClaseDeAdjunto {
  const t = tipo.toLowerCase();
  if (t === 'application/pdf') return 'PDF';
  if (t.startsWith('image/')) return 'IMAGEN';
  return 'OTRO';
}

/** «PDF», «Imagen»: el tipo en palabras, no el MIME. */
export function etiquetaDeAdjunto(tipo: string): string {
  const c = claseDeAdjunto(tipo);
  return c === 'PDF' ? 'PDF' : c === 'IMAGEN' ? 'Imagen' : 'Archivo';
}
