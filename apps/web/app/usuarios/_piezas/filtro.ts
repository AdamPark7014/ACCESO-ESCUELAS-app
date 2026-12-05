import type { Rol, UsuarioDelPanel } from '../../../lib/api';

/**
 * Buscar y acotar las cuentas del panel.
 *
 * Todo en el cliente: `GET /usuarios` ya devuelve el plantel entero (son
 * decenas, no miles) y filtrar aquí evita una ida y vuelta por tecla.
 *
 * La búsqueda ignora acentos y mayúsculas: quien busca «ramirez» tiene que
 * encontrar a «Beatriz Ramírez». Los estados son los mismos tres de las
 * tarjetas de arriba, para que pulsar una tarjeta y filtrar sean lo mismo.
 */

export type EstadoCuenta = 'todas' | 'activas' | 'sin-estrenar' | 'sin-acceso';

/**
 * Personal del colegio o familias. Son dos listas distintas con dos dueños (Usuarios y Familias) y mezclarlas
 * hacía que 390 cuentas de tutores sin estrenar taparan a las 14 del personal. No es un filtro más: es la
 * pestaña, así que «quitar filtros» no la cambia.
 */
export type AmbitoCuentas = 'personal' | 'familias';

export interface FiltroUsuarios {
  texto: string;
  rol: Rol | 'todos';
  estado: EstadoCuenta;
  ambito: AmbitoCuentas;
}

export const FILTRO_INICIAL: FiltroUsuarios = {
  texto: '',
  rol: 'todos',
  estado: 'todas',
  ambito: 'personal',
};

/** Una cuenta de familia (tutor o alumno): no es personal y no se da de alta desde Usuarios. */
export const esCuentaDeFamilia = (rol: Rol): boolean => rol === 'TUTOR' || rol === 'ALUMNO';

export function delAmbito(lista: readonly UsuarioDelPanel[], ambito: AmbitoCuentas): UsuarioDelPanel[] {
  return lista.filter((u) => esCuentaDeFamilia(u.rol) === (ambito === 'familias'));
}

/**
 * En qué va la puerta de entrada de una cuenta:
 * - `estrenada`: ya entró alguna vez.
 * - `vigente`: se le mandó una invitación y el enlace todavía sirve.
 * - `vencida`: se le mandó, pero el enlace caducó o se cerró sin usarse.
 * - `sin-invitar`: nunca se le mandó una (la cuenta nació con una contraseña entregada en persona, o es vieja).
 */
export type EstadoDeInvitacion = 'estrenada' | 'vigente' | 'vencida' | 'sin-invitar';

export function estadoDeInvitacion(u: UsuarioDelPanel): EstadoDeInvitacion {
  if (u.ultimoAcceso) return 'estrenada';
  if (u.invitacionVigente) return 'vigente';
  if (u.invitadoEn) return 'vencida';
  return 'sin-invitar';
}

/** Igual que `ESPERA_ENTRE_LOTES_MS` del servidor: a quien se le mandó una hace menos de esto, el lote no la repite. */
const UNA_HORA_MS = 60 * 60 * 1000;

/**
 * A quién llega un «reenviar a todos»: activas que nunca han entrado, menos quien lo pulsa y menos a quien se le
 * mandó una invitación hace menos de una hora (el servidor tampoco la repite, y así el botón cuenta lo que falta).
 */
export function porInvitar(
  lista: readonly UsuarioDelPanel[],
  yoId: string | null,
  ahora: number = Date.now(),
): UsuarioDelPanel[] {
  return lista.filter((u) => {
    if (!u.activo || u.ultimoAcceso || u.id === yoId) return false;
    const ultima = u.invitadoEn ? new Date(u.invitadoEn).getTime() : NaN;
    return !(Number.isFinite(ultima) && ahora - ultima < UNA_HORA_MS);
  });
}

export function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function cumpleEstado(u: UsuarioDelPanel, estado: EstadoCuenta): boolean {
  switch (estado) {
    case 'activas':
      return u.activo;
    case 'sin-estrenar':
      return u.activo && !u.ultimoAcceso;
    case 'sin-acceso':
      return !u.activo;
    default:
      return true;
  }
}

export function filtrarUsuarios(
  lista: readonly UsuarioDelPanel[],
  f: FiltroUsuarios,
): UsuarioDelPanel[] {
  const palabras = normalizar(f.texto).split(/\s+/).filter(Boolean);
  return lista.filter((u) => {
    if (esCuentaDeFamilia(u.rol) !== (f.ambito === 'familias')) return false;
    if (f.rol !== 'todos' && u.rol !== f.rol) return false;
    if (!cumpleEstado(u, f.estado)) return false;
    if (palabras.length === 0) return true;
    const pajar = normalizar(`${u.nombre} ${u.email}`);
    return palabras.every((p) => pajar.includes(p));
  });
}

/** Cuántas cuentas hay de cada rol, para los chips del filtro. Solo los que existen. */
export function rolesPresentes(lista: readonly UsuarioDelPanel[]): Array<[Rol, number]> {
  const conteo = new Map<Rol, number>();
  for (const u of lista) conteo.set(u.rol, (conteo.get(u.rol) ?? 0) + 1);
  return [...conteo.entries()];
}

/** Hay algo escrito o elegido que acote la lista. La pestaña (`ambito`) no cuenta: no se «quita». */
export function hayFiltro(f: FiltroUsuarios): boolean {
  return f.texto.trim() !== '' || f.rol !== 'todos' || f.estado !== 'todas';
}

/** Vuelve todo a «sin acotar» sin cambiar de pestaña. */
export const sinFiltros = (f: FiltroUsuarios): FiltroUsuarios => ({ ...FILTRO_INICIAL, ambito: f.ambito });
