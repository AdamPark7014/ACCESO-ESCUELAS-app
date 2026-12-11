/**
 * La bandeja de avisos, sabiendo de qué hijo es cada uno.
 *
 * ── El dato estaba y no se enseñaba ──
 *
 * `Notificacion.alumnoId` existe en la base y `listarDeTutor`
 * (`notificaciones.service.ts`) devuelve la fila entera de Prisma, así que el
 * campo viaja en cada respuesta. El tipo del dominio no lo declaraba y la
 * pantalla no lo miraba: una madre con tres hijos abría «14 avisos sin leer» y
 * tenía que deducir de quién era cada uno por el texto —cuando el texto lo
 * dice, que no siempre—. «Entrada al plantel» tres veces seguidas no distingue
 * nada.
 *
 * ── Los avisos que no son de ningún hijo ──
 *
 * Un cobro del ciclo, un aviso de consentimiento o un resumen semanal llegan
 * con `alumnoId: null`, y eso **no es un fallo del dato**: son de la familia
 * entera. Se agrupan aparte, con su propia etiqueta, y no se reparten entre los
 * hijos ni se esconden. Repartirlos duplicaría el mismo aviso tres veces;
 * esconderlos dejaría fuera precisamente los de dinero.
 *
 * ── Y los de un hijo que ya no está en el expediente ──
 *
 * Un aviso puede nombrar a un alumno que hoy no aparece en `GET /familia/
 * hijos`: se dio de baja, se cambió de colegio, o el vínculo se corrigió. El
 * aviso sigue siendo suyo y sigue en la bandeja. Aquí se trata como el caso
 * general —sin nombre que ponerle— en vez de tirarlo: borrar de la vista un
 * aviso que la escuela mandó es peor que enseñarlo sin etiqueta.
 */

import type { HijoPortalFamilia } from '@escuela/dominio';
import type { AvisoDelPortal } from '../../../lib/api';

export interface AvisoConHijo {
  aviso: AvisoDelPortal;
  /** `null` = de la familia entera, o de un alumno que ya no está. */
  hijoId: string | null;
  /** El nombre de pila, para la etiqueta. `null` cuando no hay a quién ponerle. */
  hijo: string | null;
}

/** Cuántos avisos tiene cada hijo. El orden es el de `hijos`. */
export interface ConteoDeAvisos {
  hijoId: string | null;
  hijo: string;
  sinLeer: number;
  total: number;
}

/** Solo el nombre de pila: en una etiqueta de móvil no cabe el completo. */
const nombreDePila = (nombre: string): string => nombre.split(/\s+/)[0] ?? nombre;

/** Le pone a cada aviso el hijo del que habla, si es de alguno. */
export function etiquetarAvisos(
  avisos: readonly AvisoDelPortal[],
  hijos: readonly HijoPortalFamilia[],
): AvisoConHijo[] {
  const nombreDe = new Map(hijos.map((h) => [h.id, nombreDePila(h.persona.nombre)]));
  return avisos.map((aviso) => {
    const nombre = aviso.alumnoId ? nombreDe.get(aviso.alumnoId) : undefined;
    return {
      aviso,
      // Un `alumnoId` que no está entre los hijos de hoy se trata como los de
      // la familia: el aviso se queda, sin etiqueta que no se puede escribir.
      hijoId: nombre ? aviso.alumnoId : null,
      hijo: nombre ?? null,
    };
  });
}

/**
 * El conteo por hijo, para los filtros de la bandeja.
 *
 * Los hijos sin un solo aviso salen igual, con cero. Un filtro que aparece y
 * desaparece según el día es un filtro que no se aprende a usar.
 *
 * La fila de «la familia» solo sale si de verdad hay avisos sin hijo: un
 * botón que siempre enseña «(0)» ocupa una línea de un móvil para nada.
 */
export function conteoPorHijo(
  etiquetados: readonly AvisoConHijo[],
  hijos: readonly HijoPortalFamilia[],
): ConteoDeAvisos[] {
  const filas: ConteoDeAvisos[] = hijos.map((h) => ({
    hijoId: h.id,
    hijo: nombreDePila(h.persona.nombre),
    sinLeer: 0,
    total: 0,
  }));
  const porId = new Map(filas.map((f) => [f.hijoId, f]));
  const familia: ConteoDeAvisos = {
    hijoId: null,
    hijo: 'De la familia',
    sinLeer: 0,
    total: 0,
  };

  for (const e of etiquetados) {
    const fila = e.hijoId ? (porId.get(e.hijoId) ?? familia) : familia;
    fila.total += 1;
    if (!e.aviso.leidaEn) fila.sinLeer += 1;
  }

  return familia.total > 0 ? [...filas, familia] : filas;
}

export interface FiltroDeAvisos {
  /** `undefined` = todos los hijos. `null` = solo los de la familia. */
  hijoId?: string | null;
  soloSinLeer?: boolean;
}

/** Aplica los dos filtros de la bandeja en una sola pasada. */
export function filtrarAvisos(
  etiquetados: readonly AvisoConHijo[],
  { hijoId, soloSinLeer = false }: FiltroDeAvisos = {},
): AvisoConHijo[] {
  return etiquetados.filter((e) => {
    if (soloSinLeer && e.aviso.leidaEn) return false;
    if (hijoId === undefined) return true;
    return e.hijoId === hijoId;
  });
}

/**
 * Los tipos de aviso que siguen existiendo en un producto «solo accesos»
 * (11-12-2026), en el orden en que se enseñan: entradas y salidas, inasistencia,
 * cobros, permisos y el resumen del día. Los de tareas, calificaciones, boletas, comunicados, mensajes y
 * demás salieron con el aula; la API puede seguir devolviendo filas viejas de
 * ellos y la portada de la familia no las enseña ni las cuenta.
 */
export const TIPOS_DE_ACCESO = ['ENTRADA', 'SALIDA', 'INASISTENCIA', 'COBRO', 'CONSENTIMIENTO', 'RESUMEN_DIARIO'] as const;
const TIPOS_DE_ACCESO_SET: ReadonlySet<string> = new Set(TIPOS_DE_ACCESO);

/** ¿Es un aviso de lo que todavía hace el producto? */
export function esAvisoDeAcceso(aviso: Pick<AvisoDelPortal, 'tipo'>): boolean {
  return TIPOS_DE_ACCESO_SET.has(aviso.tipo);
}

/** Solo los avisos de accesos, sin tocar el orden que trae el servidor (los más nuevos primero). */
export function avisosDeAcceso<T extends Pick<AvisoDelPortal, 'tipo'>>(avisos: readonly T[]): T[] {
  return avisos.filter(esAvisoDeAcceso);
}
