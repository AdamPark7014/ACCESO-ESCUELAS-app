/**
 * Color por módulo — la identidad de cada parte del producto.
 *
 * Salen del boceto aprobado por Adam (04-12-2026, `TOKENS.md`): cada módulo
 * tiene un tono propio para que el menú, las tarjetas y la barra del teléfono se
 * reconozcan por color antes que por lectura. Asistencia es verde azulado,
 * alumnos azul, familias rosa, conducta naranja… Un director que entra todos los
 * días no lee «Conducta»: busca lo naranja.
 *
 * ── Lo que NO es ──
 *
 * No es la marca del colegio. El colegio cambia SU color (`--marca-primario`) y
 * estos no se mueven: son vocabulario del producto, igual que el semáforo de
 * acceso, y por eso viven fuera de `marca/*.css`. Tampoco son estados: el
 * naranja de conducta no significa «aviso».
 *
 * ── Por qué hay una función y no solo la tabla ──
 *
 * El mismo tono tiene que verse en dos fondos muy distintos: la pizarra del
 * menú (casi negra) y el blanco de la barra inferior del teléfono. Un azul
 * `#4f46e5` da 2.8:1 sobre la pizarra y un ámbar `#ca8504` roza 3:1 sobre
 * blanco; un icono que no llega al mínimo (WCAG 1.4.11, componentes gráficos)
 * se pierde. `colorDeModulo` aclara u oscurece lo justo para llegar —con la misma
 * función que corrige la marca de un colegio— y deja intacto el que ya se lee.
 * El tono se reconoce; solo se mueve la luminosidad.
 */

import { ajustarSiIlegible } from './contraste';
import { MARCA_BASE } from './paleta';

/** Color de cada módulo, tal cual lo aprobó el boceto. */
export const COLOR_MODULO = {
  /** Portada de cada rol. Boceto: `panel` y `reportes`. */
  panel: '#2457d6',
  alumnos: '#2563eb',
  familias: '#db2777',
  asistencia: '#0e9384',
  conducta: '#e04f16',
  /** Horario y tareas. */
  horario: '#7a5af8',
  /** Aula y libro de calificaciones. */
  aula: '#4f46e5',
  /** Boletas y becas. */
  boletas: '#ca8504',
  /** Colegiaturas, cobranza y caja. */
  dinero: '#079455',
  /** Avisos y mensajes. */
  avisos: '#0086c9',
  /** Calendario y citas. */
  calendario: '#dd2590',
  /** Privacidad y salud. */
  privacidad: '#d92d20',
  /**
   * Acceso: caseta, lectores, reglas, visitas. Pizarra azulada. El boceto lo
   * dejaba gris y Adam no quiere iconos grises (04-12-2026): color propio,
   * sin repetir el de otro módulo.
   */
  acceso: '#2f6f9f',
  /** Usuarios, plantel, bitácora y el resto de lo administrativo. Nogal cálido, tampoco gris. */
  ajustes: '#8a5a32',
} as const;

export type Modulo = keyof typeof COLOR_MODULO;

/** Los dos fondos sobre los que se pinta un icono de módulo. */
export type FondoDeModulo = 'claro' | 'pizarra';

const FONDO: Record<FondoDeModulo, string> = {
  claro: MARCA_BASE['--marca-neutro-0'],
  pizarra: MARCA_BASE['--marca-pizarra-900'],
};

/**
 * Cuánto contraste se le pide al icono en cada fondo. Sobre blanco los tonos del
 * boceto ya son vivos y 3:1 (WCAG 1.4.11) basta. Sobre la pizarra, 3:1 los deja
 * apagados —el boceto los aclara a ojo con `brightness(1.35)`—, así que ahí se
 * pide 4.5:1: se leen igual que el texto del menú y conservan su viveza.
 */
const NIVEL: Record<FondoDeModulo, 'AA' | 'AA-grande'> = { claro: 'AA-grande', pizarra: 'AA' };

const memo = new Map<string, string>();

/**
 * El tono del módulo listo para pintar un icono sobre `sobre`.
 *
 * Garantiza 3:1 sobre blanco (WCAG 1.4.11, gráficos) y 4.5:1 sobre la pizarra.
 * Sobre blanco oscurece, sobre la pizarra aclara; si el original ya cumple, lo
 * devuelve sin tocar.
 */
export function colorDeModulo(modulo: Modulo, sobre: FondoDeModulo = 'claro'): string {
  const clave = `${modulo}|${sobre}`;
  let hex = memo.get(clave);
  if (!hex) {
    hex = ajustarSiIlegible(COLOR_MODULO[modulo], { fondo: FONDO[sobre], nivel: NIVEL[sobre] });
    memo.set(clave, hex);
  }
  return hex;
}

/** Porcentaje del cuadro tintado que va detrás de cada icono (boceto: 16 %). */
export const TINTE_MODULO = 16;
