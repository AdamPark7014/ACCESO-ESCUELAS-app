import type { Visita } from '@escuela/dominio';

/**
 * La lógica de la pantalla de visitas, sin React, para poder probarla.
 *
 * ── El ciclo de un pase, como lo ve el mostrador ──
 *
 *   SIN_CODIGO  → la visita quedó guardada pero Hik-Connect no dio el QR.
 *   POR_EMPEZAR → tiene código, pero su hora de entrada todavía no llega.
 *   VIGENTE     → puede pasar ahora mismo.
 *   USADA       → recepción la marcó como «ya salió»; el código ya no abre.
 *   CANCELADA   → se canceló a mano; el código ya no abre.
 *   VENCIDA     → se le pasó la hora; el código dejó de abrir solo.
 *
 * El servidor ya marca EXPIRADA al listar, pero la pantalla se queda abierta
 * horas en el mostrador: por eso el estado se vuelve a calcular contra el
 * reloj de ahora y no se fía de la foto de hace veinte minutos.
 */

export type EstadoPase = 'SIN_CODIGO' | 'POR_EMPEZAR' | 'VIGENTE' | 'USADA' | 'CANCELADA' | 'VENCIDA';

type PaseMinimo = Pick<Visita, 'estado' | 'desde' | 'hasta' | 'hctTempAuthId'>;

function ms(iso: string): number {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? NaN : t;
}

export function estadoDelPase(v: PaseMinimo, ahora: Date = new Date()): EstadoPase {
  if (v.estado === 'CANCELADA') return 'CANCELADA';
  if (v.estado === 'CONSUMIDA') return 'USADA';
  if (v.estado === 'EXPIRADA') return 'VENCIDA';
  const hasta = ms(v.hasta);
  if (!Number.isNaN(hasta) && hasta <= ahora.getTime()) return 'VENCIDA';
  if (v.estado === 'PROGRAMADA' && !v.hctTempAuthId) return 'SIN_CODIGO';
  const desde = ms(v.desde);
  if (!Number.isNaN(desde) && desde > ahora.getTime()) return 'POR_EMPEZAR';
  return 'VIGENTE';
}

export const TEXTO_PASE: Record<EstadoPase, string> = {
  SIN_CODIGO: 'Sin código',
  POR_EMPEZAR: 'Programada',
  VIGENTE: 'Puede pasar',
  USADA: 'Ya salió',
  CANCELADA: 'Cancelada',
  VENCIDA: 'Se le pasó la hora',
};

/** Qué significa cada estado, para el texto de ayuda y el lector de pantalla. */
export const AYUDA_PASE: Record<EstadoPase, string> = {
  SIN_CODIGO:
    'Quedó registrada, pero Hik-Connect no entregó el código. Pide el código otra vez o cancélala.',
  POR_EMPEZAR: 'Tiene código, pero su horario todavía no empieza.',
  VIGENTE: 'Su código abre ahora mismo las puertas del grupo elegido.',
  USADA: 'Se marcó que ya salió; su código ya no abre.',
  CANCELADA: 'Se canceló; su código ya no abre.',
  VENCIDA: 'Pasó su hora límite; el código dejó de abrir solo.',
};

export const COLOR_PASE: Record<EstadoPase, 'default' | 'success' | 'warning' | 'error' | 'info'> = {
  SIN_CODIGO: 'warning',
  POR_EMPEZAR: 'info',
  VIGENTE: 'success',
  USADA: 'default',
  CANCELADA: 'error',
  VENCIDA: 'default',
};

export const ABIERTOS: readonly EstadoPase[] = ['SIN_CODIGO', 'POR_EMPEZAR', 'VIGENTE'];

export function estaAbierto(e: EstadoPase): boolean {
  return ABIERTOS.includes(e);
}

/** Minutos que le quedan al pase, o null si ya no corre o la fecha no sirve. */
export function minutosRestantes(v: PaseMinimo, ahora: Date = new Date()): number | null {
  const hasta = ms(v.hasta);
  if (Number.isNaN(hasta)) return null;
  const m = Math.floor((hasta - ahora.getTime()) / 60_000);
  return m >= 0 ? m : null;
}

/** «quedan 25 min», «quedan 3 h 10 min». */
export function quedan(minutos: number): string {
  if (minutos < 1) return 'vence en menos de un minuto';
  if (minutos < 60) return `quedan ${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m === 0 ? `quedan ${h} h` : `quedan ${h} h ${m} min`;
}

/* ── Vistas y búsqueda ──────────────────────────────────────────────────── */

export type VistaPases = 'abiertas' | 'vigentes' | 'por-vencer' | 'sin-codigo' | 'cerradas' | 'todas';

export const VISTAS_PASES: Array<{ valor: VistaPases; etiqueta: string }> = [
  { valor: 'abiertas', etiqueta: 'Abiertas' },
  { valor: 'vigentes', etiqueta: 'Pueden pasar' },
  { valor: 'por-vencer', etiqueta: 'Vencen pronto' },
  { valor: 'sin-codigo', etiqueta: 'Sin código' },
  { valor: 'cerradas', etiqueta: 'Cerradas' },
  { valor: 'todas', etiqueta: 'Todas' },
];

/** Un pase vigente al que le queda una hora o menos: lo mismo que cuenta «Vencen en la próxima hora». */
function vencePronto(v: PaseMinimo, ahora: Date): boolean {
  const m = minutosRestantes(v, ahora);
  return estadoDelPase(v, ahora) === 'VIGENTE' && m !== null && m <= 60;
}

function enVista(v: PaseMinimo, vista: VistaPases, ahora: Date): boolean {
  const e = estadoDelPase(v, ahora);
  switch (vista) {
    case 'abiertas':
      return estaAbierto(e);
    case 'vigentes':
      return e === 'VIGENTE';
    case 'por-vencer':
      return vencePronto(v, ahora);
    case 'sin-codigo':
      return e === 'SIN_CODIGO';
    case 'cerradas':
      return !estaAbierto(e);
    default:
      return true;
  }
}

/** Sin acentos ni mayúsculas, para que «jose» encuentre a «José». */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function filtrarPases<T extends PaseMinimo & Pick<Visita, 'nombre' | 'telefono'>>(
  lista: readonly T[],
  opciones: { vista: VistaPases; q: string },
  ahora: Date = new Date(),
): T[] {
  const q = normalizar(opciones.q);
  const qDigitos = opciones.q.replace(/\D/g, '');
  return lista.filter((v) => {
    if (!enVista(v, opciones.vista, ahora)) return false;
    if (!q) return true;
    if (normalizar(v.nombre).includes(q)) return true;
    return qDigitos.length >= 3 && (v.telefono ?? '').replace(/\D/g, '').includes(qDigitos);
  });
}

export function contarPases(lista: readonly PaseMinimo[], ahora: Date = new Date()) {
  const c: Record<VistaPases, number> & { vencenPronto: number } = {
    abiertas: 0,
    vigentes: 0,
    'por-vencer': 0,
    'sin-codigo': 0,
    cerradas: 0,
    todas: lista.length,
    vencenPronto: 0,
  };
  for (const v of lista) {
    const e = estadoDelPase(v, ahora);
    if (estaAbierto(e)) c.abiertas++;
    else c.cerradas++;
    if (e === 'VIGENTE') {
      c.vigentes++;
      const m = minutosRestantes(v, ahora);
      if (m !== null && m <= 60) {
        c.vencenPronto++;
        c['por-vencer']++;
      }
    }
    if (e === 'SIN_CODIGO') c['sin-codigo']++;
  }
  return c;
}

/* ── Duraciones rápidas ─────────────────────────────────────────────────── */

export type Duracion = '1h' | '2h' | '4h' | 'dia';

export const DURACIONES: Array<{ valor: Duracion; etiqueta: string }> = [
  { valor: '1h', etiqueta: '1 hora' },
  { valor: '2h', etiqueta: '2 horas' },
  { valor: '4h', etiqueta: '4 horas' },
  { valor: 'dia', etiqueta: 'Resto del día' },
];

/** La hora de fin para una duración rápida, a partir de la de inicio. */
export function hastaPorDuracion(desde: Date, d: Duracion): Date {
  if (d === 'dia') {
    const fin = new Date(desde);
    fin.setHours(23, 59, 0, 0);
    // Si ya es casi medianoche, «resto del día» no puede ser un pase de cero.
    return fin.getTime() - desde.getTime() < 30 * 60_000
      ? new Date(desde.getTime() + 60 * 60_000)
      : fin;
  }
  const horas = d === '1h' ? 1 : d === '2h' ? 2 : 4;
  return new Date(desde.getTime() + horas * 60 * 60_000);
}

/* ── Exportar ───────────────────────────────────────────────────────────── */

/**
 * Un campo CSV seguro: comillas dobladas y, si empieza con = + - @, un
 * apóstrofo delante para que Excel no lo ejecute como fórmula (un nombre de
 * visitante lo teclea cualquiera en el mostrador).
 */
export function campoCsv(valor: string | number | null | undefined): string {
  let s = valor === null || valor === undefined ? '' : String(valor);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Las visitas filtradas en CSV. Nunca lleva la clave de respaldo ni el QR:
 * son llaves, y un archivo exportado se reenvía por correo sin pensarlo.
 */
export function csvDePases(
  lista: readonly (PaseMinimo & Pick<Visita, 'nombre' | 'telefono' | 'aperturas'>)[],
  formatoFecha: (iso: string) => string,
  ahora: Date = new Date(),
): string {
  const filas = [
    ['Visitante', 'Teléfono', 'Puede pasar desde', 'Hasta', 'Aperturas', 'Situación'],
    ...lista.map((v) => [
      v.nombre,
      v.telefono ?? '',
      formatoFecha(v.desde),
      formatoFecha(v.hasta),
      v.aperturas,
      TEXTO_PASE[estadoDelPase(v, ahora)],
    ]),
  ];
  // BOM para que Excel abra los acentos bien.
  return '﻿' + filas.map((f) => f.map(campoCsv).join(',')).join('\r\n');
}
