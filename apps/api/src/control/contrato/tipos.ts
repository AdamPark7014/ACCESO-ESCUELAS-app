// COPIA del contrato /control/v1 de la consola central de Zynora
// (repo ZYNORA-CONSOLA-app, packages/contrato/src/tipos.ts, commit ae68cc3).
// No se edita aquí: se cambia allá y se vuelve a copiar.
/**
 * Tipos del contrato `/control/v1` entre la consola de Zynora y cada SaaS.
 * Es la única pieza que ambos lados comparten; cambiarla de forma
 * incompatible obliga a publicar `/control/v2` y convivir con las dos.
 */
import { revisarEsquema, esObjeto, type EsquemaCliente, type ErrorCampo } from './esquema';

export const VERSION_CONTRATO = '1';
export const PREFIJO = '/control/v1';

export const CAPACIDADES = [
  'suspender', // PATCH estado=suspendido corta el acceso de todo el cliente
  'baja', // PATCH estado=baja (conserva datos según ley; no borra)
  'soporte', // POST soporte/:id da un enlace de entrada de un solo uso
  'cobro', // el producto cobra a usuarios finales y reporta el libro
  'metricas',
] as const;
export type Capacidad = (typeof CAPACIDADES)[number];

export interface MetricaDeclarada {
  clave: string; // `alumnos`, `accesos`, `cobrado`
  titulo: string;
  unidad: 'conteo' | 'centavos' | 'porcentaje';
  /** suma: se suman los días del periodo; ultimo: vale el último día. */
  agregado: 'suma' | 'ultimo';
}

export interface PlanDeclarado {
  clave: string;
  titulo: string;
  /** Cómo se cobra el plan; la consola guarda el precio vigente. */
  cobro: 'por-usuario-anual' | 'mensual' | 'anual' | 'por-transaccion' | 'sin-costo';
}

export interface Manifiesto {
  versionContrato: typeof VERSION_CONTRATO;
  producto: string; // clave estable: `escolar`, `gimnasio`
  nombre: string; // nombre comercial (la marca que ven sus usuarios)
  descripcion?: string;
  /** Versión del esquema; súbela cuando cambien los campos. */
  versionEsquema: number;
  esquemaCliente: EsquemaCliente;
  planes: PlanDeclarado[];
  metricas: MetricaDeclarada[];
  capacidades: Capacidad[];
  moneda: string; // ISO 4217
}

export type EstadoCliente = 'activo' | 'suspendido' | 'baja';

export interface AdminInicial {
  nombre: string;
  correo: string;
}

export interface AltaCliente {
  /** Id del cliente en la consola; el producto lo guarda como referencia. */
  idConsola: string;
  nombre: string;
  plan: string;
  admin: AdminInicial;
  campos: Record<string, unknown>;
}

export interface CambioCliente {
  nombre?: string;
  plan?: string;
  estado?: EstadoCliente;
  /** Motivo obligatorio al suspender o dar de baja; queda en la bitácora. */
  motivo?: string;
  campos?: Record<string, unknown>;
}

export interface ClienteRemoto {
  id: string; // id del tenant dentro del producto
  idConsola?: string;
  nombre: string;
  plan: string;
  estado: EstadoCliente;
  campos: Record<string, unknown>;
  creadoEn: string;
}

export interface Pagina<T> {
  elementos: T[];
  /** null = no hay más. */
  siguiente: string | null;
}

export interface PuntoMetrica {
  dia: string; // AAAA-MM-DD en la zona del cliente
  valores: Record<string, number>;
}

export const TIPOS_MOVIMIENTO = ['cobro', 'comision', 'devolucion', 'disputa', 'dispersion'] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

export interface Movimiento {
  /** Id único y estable en el producto: la consola descarta repetidos. */
  id: string;
  clienteId: string;
  tipo: TipoMovimiento;
  /** Centavos; negativo en devoluciones y disputas perdidas. */
  montoCentavos: number;
  moneda: string;
  pasarela?: string;
  referencia?: string;
  ocurrioEn: string;
}

export const TIPOS_EVENTO = [
  'cliente.activado',
  'cliente.cambiado',
  'movimiento.registrado',
  'uso.reportado',
] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];

export interface Evento {
  id: string; // único por producto
  tipo: TipoEvento;
  producto: string;
  clienteId: string;
  ocurrioEn: string;
  datos: Record<string, unknown>;
}

export interface EnlaceSoporte {
  url: string;
  venceEn: string;
}

/** Error que el contrato devuelve siempre con esta forma. */
export interface ErrorContrato {
  error: string; // clave estable: `validacion`, `no-existe`, `firma`, `conflicto`
  mensaje: string;
  detalles?: ErrorCampo[];
}

/** Revisa un manifiesto antes de registrarlo en la consola. */
export function revisarManifiesto(m: unknown): ErrorCampo[] {
  if (!esObjeto(m)) return [{ ruta: '', mensaje: 'El manifiesto debe ser un objeto.' }];
  const e: ErrorCampo[] = [];
  if (m.versionContrato !== VERSION_CONTRATO) e.push({ ruta: 'versionContrato', mensaje: `Debe ser «${VERSION_CONTRATO}».` });
  if (typeof m.producto !== 'string' || !/^[a-z][a-z0-9-]{1,39}$/.test(m.producto)) {
    e.push({ ruta: 'producto', mensaje: 'Clave en minúsculas, de 2 a 40 caracteres.' });
  }
  if (typeof m.nombre !== 'string' || !m.nombre.trim()) e.push({ ruta: 'nombre', mensaje: 'Falta el nombre.' });
  if (!Number.isInteger(m.versionEsquema) || (m.versionEsquema as number) < 1) {
    e.push({ ruta: 'versionEsquema', mensaje: 'Entero desde 1.' });
  }
  if (typeof m.moneda !== 'string' || !/^[A-Z]{3}$/.test(m.moneda)) e.push({ ruta: 'moneda', mensaje: 'Código ISO de 3 letras.' });
  for (const err of revisarEsquema(m.esquemaCliente)) {
    e.push({ ruta: `esquemaCliente${err.ruta && err.ruta !== '(raíz)' ? '.' + err.ruta : ''}`, mensaje: err.mensaje });
  }
  if (!Array.isArray(m.planes) || m.planes.length === 0) e.push({ ruta: 'planes', mensaje: 'Al menos un plan.' });
  else {
    const vistos = new Set<string>();
    m.planes.forEach((p, i) => {
      if (!esObjeto(p) || typeof p.clave !== 'string' || typeof p.titulo !== 'string') {
        e.push({ ruta: `planes.${i}`, mensaje: 'Cada plan tiene clave y título.' });
      } else if (vistos.has(p.clave)) e.push({ ruta: `planes.${i}`, mensaje: 'Clave de plan repetida.' });
      else vistos.add(p.clave);
    });
  }
  if (!Array.isArray(m.metricas)) e.push({ ruta: 'metricas', mensaje: 'Lista de métricas (puede ir vacía).' });
  else m.metricas.forEach((x, i) => {
    if (!esObjeto(x) || typeof x.clave !== 'string' || typeof x.titulo !== 'string') {
      e.push({ ruta: `metricas.${i}`, mensaje: 'Cada métrica tiene clave y título.' });
    }
  });
  if (!Array.isArray(m.capacidades)) e.push({ ruta: 'capacidades', mensaje: 'Lista de capacidades.' });
  else for (const c of m.capacidades) {
    if (!(CAPACIDADES as readonly string[]).includes(String(c))) e.push({ ruta: 'capacidades', mensaje: `Capacidad desconocida: «${String(c)}».` });
  }
  return e;
}
