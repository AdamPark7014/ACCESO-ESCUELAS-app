/**
 * La tira de resumen de la portada: cuatro casillas, cada una lleva a algo.
 *
 * Un papá abre esto de pie, con una mano, para saber cuatro cosas: ¿llegó mi
 * hijo?, ¿me mandaron algo?, ¿debo dinero?, ¿qué le autoricé al colegio? Esta
 * pieza decide qué se dice de cada una; `resumen-pendientes.tsx` solo lo pinta.
 *
 * ── Tres reglas que no se negocian ──
 *
 * 1. **«Todavía no lo sé» no es cero.** Cada fuente carga por su lado y puede
 *    fallar sola. Decir «Estás al día» mientras cobranza no ha contestado es
 *    inventar una buena noticia; por eso la casilla distingue `cargando` y
 *    `error` de `ok`.
 * 2. **Centavos enteros.** El total de la deuda se suma aquí en enteros y se
 *    formatea en la pantalla; nunca coma flotante.
 * 3. **Los permisos se cuentan como «no los has firmado tú»**, nunca como «no
 *    están autorizados»: `GET /familia/consentimientos` devuelve solo lo que
 *    firmó este tutor. Y no se cuentan los de un hijo del que este tutor no
 *    puede consentir: no son tarea suya.
 *
 * Solo accesos (11-12-2026): ya no hay tareas, calificaciones ni calendario.
 */

import type { ConsentimientoDelPortal, HijoPortalFamilia } from '@escuela/dominio';
import { rutaDePago, type CargoDeuda } from './cargos';
import type { Carga } from './fuente';
import type { EstadoDelDia } from './dia-escolar';

export type ClaveCasilla = 'entradas' | 'avisos' | 'pagos' | 'rostro';

/**
 * Cómo se pinta: `urgente` y `atencion` piden hacer algo, `ok` tranquiliza,
 * `neutro` informa, `cargando` y `error` son los estados de la fuente.
 */
export type TonoCasilla = 'ok' | 'atencion' | 'urgente' | 'neutro' | 'cargando' | 'error';

/** A dónde lleva: una sección de esta misma pantalla o una ruta del menú. */
export type DestinoCasilla = { ancla: string } | { ruta: string };

export interface Casilla {
  clave: ClaveCasilla;
  tono: TonoCasilla;
  /** La cifra corta: «2 de 3», «$9,760.00», «Al día». */
  cifra: string;
  /** Lo que significa la cifra, en una frase corta. */
  texto: string;
  destino: DestinoCasilla;
}

/** El propósito de consentimiento que esta portada ofrece firmar. */
export const PROPOSITO_ROSTRO = 'FACIAL_BIOMETRICO';

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

/**
 * Lo que dice una casilla mientras su fuente no ha contestado o falló. Un 403
 * (`sin-permiso`) devuelve `null`: la casilla no existe para esa persona.
 */
function sinDato(
  clave: ClaveCasilla,
  destino: DestinoCasilla,
  carga: { estado: 'cargando' | 'error' },
): Casilla {
  return carga.estado === 'cargando'
    ? { clave, tono: 'cargando', cifra: '', texto: '', destino }
    : { clave, tono: 'error', cifra: 'Sin datos', texto: 'No se pudo consultar', destino };
}

/** Un hijo cuenta como «ya entró» si consta su entrada, haya salido o no. */
function yaEntro(e: EstadoDelDia): boolean {
  if (e.tipo === 'dentro') return true;
  if (e.tipo === 'salio') return e.entrada !== null || e.entradaAMano;
  return false;
}

/**
 * 1. ¿Llegaron mis hijos? «2 de 3 · ya entraron». En fin de semana nadie
 *    espera entradas y la casilla lo dice en vez de «0 de 3».
 */
export function casillaDeEntradas(hoy: Carga<readonly EstadoDelDia[]>): Casilla | null {
  const destino: DestinoCasilla = { ancla: 'hoy' };
  if (hoy.estado === 'cargando' || hoy.estado === 'error') return sinDato('entradas', destino, hoy);
  if (hoy.estado === 'sin-permiso') return null;

  const estados = hoy.datos;
  const total = estados.length;
  const entraron = estados.filter(yaEntro).length;
  const finDeSemana = estados.every((e) => e.tipo === 'sin-paso' && e.finDeSemana);
  if (finDeSemana) {
    return { clave: 'entradas', tono: 'neutro', cifra: 'Fin de semana', texto: 'Hoy no se esperan entradas', destino };
  }

  const pasoLaHora = estados.some((e) => e.tipo === 'sin-paso' && e.horario?.esperado === true);
  return {
    clave: 'entradas',
    tono: entraron === total ? 'ok' : pasoLaHora ? 'atencion' : 'neutro',
    cifra: `${entraron} de ${total}`,
    texto: total === 1 ? (entraron === 1 ? 'ya entró' : 'todavía sin entrada') : plural(entraron, 'ya entró', 'ya entraron'),
    destino,
  };
}

/** 2. ¿Me mandaron algo? Los avisos sin leer, que llevan a la bandeja. */
export function casillaDeAvisos(avisos: Carga<ReadonlyArray<{ leidaEn: string | null }>>): Casilla | null {
  const destino: DestinoCasilla = { ruta: '/familia/avisos' };
  if (avisos.estado === 'cargando' || avisos.estado === 'error') return sinDato('avisos', destino, avisos);
  if (avisos.estado === 'sin-permiso') return null;

  const n = avisos.datos.filter((a) => !a.leidaEn).length;
  return n === 0
    ? { clave: 'avisos', tono: 'ok', cifra: 'Al día', texto: 'Sin avisos por leer', destino }
    : {
        clave: 'avisos',
        tono: 'atencion',
        cifra: String(n),
        texto: plural(n, 'aviso sin leer', 'avisos sin leer'),
        destino,
      };
}

/**
 * 3. ¿Debo dinero? Solo cuentan PENDIENTE y VENCIDO (como `deudaPorHijo`).
 * `pesos` se inyecta para que esto no dependa de `Intl`.
 */
export function casillaDePagos(
  cargos: Carga<readonly CargoDeuda[]>,
  pesos: (centavos: number) => string,
): Casilla | null {
  const destino: DestinoCasilla = { ruta: '/colegiaturas' };
  if (cargos.estado === 'cargando' || cargos.estado === 'error') return sinDato('pagos', destino, cargos);
  if (cargos.estado === 'sin-permiso') return null;

  const debe = cargos.datos.filter((c) => c.estado === 'PENDIENTE' || c.estado === 'VENCIDO');
  if (debe.length === 0) {
    return { clave: 'pagos', tono: 'ok', cifra: 'Al corriente', texto: 'No debes nada', destino };
  }
  const total = debe.reduce((s, c) => s + c.montoCentavos, 0);
  const vencidos = debe.filter((c) => c.estado === 'VENCIDO').length;
  return {
    clave: 'pagos',
    tono: vencidos > 0 ? 'urgente' : 'atencion',
    cifra: pesos(total),
    texto: vencidos === 0 ? 'por pagar' : `por pagar · ${vencidos} ${plural(vencidos, 'vencido', 'vencidos')}`,
    destino: { ruta: rutaDePago(cargos.datos) },
  };
}

/**
 * Cuántos hijos le tocan a ESTE tutor autorizar con rostro y todavía no tienen
 * su firma. Un hijo del que no puede consentir no cuenta: no es tarea suya.
 */
export function rostrosSinAutorizar(
  hijos: readonly HijoPortalFamilia[],
  consentimientos: readonly ConsentimientoDelPortal[],
): number {
  let faltan = 0;
  for (const h of hijos) {
    if (!(h.tutores[0]?.puedeConsentir ?? false)) continue;
    const firmado = consentimientos.some(
      (c) => c.alumnoId === h.id && c.proposito === PROPOSITO_ROSTRO && c.estado === 'OTORGADO',
    );
    if (!firmado) faltan += 1;
  }
  return faltan;
}

/** 4. ¿Qué le autoricé al colegio? El permiso de entrar con la cara, por hijo. */
export function casillaDeRostro(
  hijos: readonly HijoPortalFamilia[],
  consentimientos: Carga<readonly ConsentimientoDelPortal[]>,
): Casilla | null {
  const destino: DestinoCasilla = { ancla: 'rostro' };
  if (consentimientos.estado === 'cargando' || consentimientos.estado === 'error') {
    return sinDato('rostro', destino, consentimientos);
  }
  if (consentimientos.estado === 'sin-permiso') return null;

  const n = rostrosSinAutorizar(hijos, consentimientos.datos);
  return n === 0
    ? { clave: 'rostro', tono: 'ok', cifra: 'Listo', texto: 'Permiso de rostro al día', destino }
    : {
        clave: 'rostro',
        tono: 'atencion',
        cifra: String(n),
        texto: plural(n, 'rostro sin autorizar', 'rostros sin autorizar'),
        destino,
      };
}
