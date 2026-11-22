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

export interface FiltroUsuarios {
  texto: string;
  rol: Rol | 'todos';
  estado: EstadoCuenta;
}

export const FILTRO_INICIAL: FiltroUsuarios = { texto: '', rol: 'todos', estado: 'todas' };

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

export function hayFiltro(f: FiltroUsuarios): boolean {
  return f.texto.trim() !== '' || f.rol !== 'todos' || f.estado !== 'todas';
}
