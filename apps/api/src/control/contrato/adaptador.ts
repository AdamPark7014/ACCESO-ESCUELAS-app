// COPIA del contrato /control/v1 de la consola central de Zynora
// (repo ZYNORA-CONSOLA-app, packages/contrato/src/adaptador.ts, commit ae68cc3).
// No se edita aquí: se cambia allá y se vuelve a copiar.
/**
 * Lado SaaS del contrato: un manejador sin framework que cada producto monta
 * en `/control/v1/*` (Nest, Next o Express lo envuelven en cinco líneas).
 *
 * Hace por el producto todo lo repetible: verifica la firma de la consola,
 * enruta, valida los campos contra el propio esquema del manifiesto, cuida la
 * idempotencia de las altas y da siempre errores con la misma forma. El
 * producto solo escribe sus manejadores (crear tenant, cambiarlo, listar…).
 */
import { validarValores, type ErrorCampo } from './esquema';
import { NoncesEnMemoria, verificar, type AlmacenNonces } from './firma';
import {
  PREFIJO,
  type AltaCliente,
  type CambioCliente,
  type ClienteRemoto,
  type EnlaceSoporte,
  type ErrorContrato,
  type Manifiesto,
  type Movimiento,
  type Pagina,
  type PuntoMetrica,
} from './tipos';
import { createHash } from 'node:crypto';

export class ErrorDeContrato extends Error {
  readonly estado: number;
  readonly clave: string;
  readonly detalles?: ErrorCampo[];
  constructor(estado: number, clave: string, mensaje: string, detalles?: ErrorCampo[]) {
    super(mensaje);
    this.estado = estado;
    this.clave = clave;
    this.detalles = detalles;
  }
}

export interface Manejadores {
  alta(d: AltaCliente): Promise<ClienteRemoto>;
  obtener(id: string): Promise<ClienteRemoto | null>;
  listar(cursor: string | null, limite: number): Promise<Pagina<ClienteRemoto>>;
  cambiar(id: string, c: CambioCliente): Promise<ClienteRemoto>;
  metricas?(id: string, desde: string, hasta: string): Promise<PuntoMetrica[]>;
  libro?(cursor: string | null, limite: number): Promise<Pagina<Movimiento>>;
  soporte?(id: string, quien: string): Promise<EnlaceSoporte>;
}

export interface RespuestaGuardada {
  huella: string;
  estado: number;
  cuerpo: unknown;
}

/** Recuerda las altas por `Idempotency-Key`. En producción, una tabla. */
export interface AlmacenIdempotencia {
  /** Reserva la llave. Devuelve la respuesta previa, 'en-curso', o null si quedó reservada. */
  reservar(llave: string, huella: string): Promise<RespuestaGuardada | 'en-curso' | null>;
  guardar(llave: string, r: RespuestaGuardada): Promise<void>;
  liberar(llave: string): Promise<void>;
}

export class IdempotenciaEnMemoria implements AlmacenIdempotencia {
  private m = new Map<string, RespuestaGuardada | 'en-curso'>();
  async reservar(llave: string, huella: string) {
    const v = this.m.get(llave);
    if (v === 'en-curso') return 'en-curso' as const;
    if (v) return v; // quien llama compara la huella
    void huella;
    this.m.set(llave, 'en-curso');
    return null;
  }
  async guardar(llave: string, r: RespuestaGuardada) {
    this.m.set(llave, r);
  }
  async liberar(llave: string) {
    this.m.delete(llave);
  }
}

export interface OpcionesAdaptador {
  manifiesto: Manifiesto;
  /** Llaves públicas de la consola aceptadas, por id. */
  llavesConsola: Record<string, string>;
  manejadores: Manejadores;
  nonces?: AlmacenNonces;
  idempotencia?: AlmacenIdempotencia;
  ahora?: () => number;
}

export interface PeticionEntrante {
  metodo: string;
  /** Ruta con query, empezando por `/control/v1`. */
  ruta: string;
  cabeceras: Record<string, string | string[] | undefined>;
  /** Cuerpo en texto exacto (sin parsear). */
  cuerpo: string;
}

export interface Respuesta {
  estado: number;
  cuerpo: unknown;
}

const LIMITE_MAX = 200;

export function crearAdaptador(o: OpcionesAdaptador): (p: PeticionEntrante) => Promise<Respuesta> {
  const nonces = o.nonces ?? new NoncesEnMemoria();
  const idem = o.idempotencia ?? new IdempotenciaEnMemoria();
  const ahora = o.ahora ?? Date.now;
  const caps = new Set(o.manifiesto.capacidades);

  return async (p) => {
    try {
      const v = await verificar({ metodo: p.metodo, ruta: p.ruta, cuerpo: p.cuerpo }, p.cabeceras, o.llavesConsola, nonces, ahora());
      if (!v.ok) throw new ErrorDeContrato(401, 'firma', `Petición rechazada: ${v.motivo}.`);
      const url = new URL(p.ruta, 'http://x');
      if (!url.pathname.startsWith(PREFIJO + '/')) throw new ErrorDeContrato(404, 'no-existe', 'Ruta desconocida.');
      const partes = url.pathname.slice(PREFIJO.length + 1).split('/').map(decodeURIComponent);
      const metodo = p.metodo.toUpperCase();
      const cuerpo = leerCuerpo(p.cuerpo);
      const q = url.searchParams;

      if (metodo === 'GET' && ruta(partes, 'manifiesto')) return ok(o.manifiesto);

      if (partes[0] === 'clientes' && partes.length === 1) {
        if (metodo === 'GET') {
          return ok(await o.manejadores.listar(q.get('cursor'), limite(q.get('limite'))));
        }
        if (metodo === 'POST') return await alta(cuerpo, p.cabeceras, p.cuerpo);
      }
      if (partes[0] === 'clientes' && partes.length === 2) {
        const id = partes[1];
        if (metodo === 'GET') {
          const c = await o.manejadores.obtener(id);
          if (!c) throw new ErrorDeContrato(404, 'no-existe', 'Ese cliente no existe en el producto.');
          return ok(c);
        }
        if (metodo === 'PATCH') return ok(await cambiar(id, cuerpo));
      }
      if (metodo === 'GET' && partes[0] === 'clientes' && partes[2] === 'metricas' && partes.length === 3) {
        if (!caps.has('metricas') || !o.manejadores.metricas) throw sinCapacidad('metricas');
        const desde = q.get('desde') ?? '';
        const hasta = q.get('hasta') ?? new Date(ahora()).toISOString().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || desde > hasta) {
          throw new ErrorDeContrato(400, 'validacion', 'Periodo inválido (desde y hasta AAAA-MM-DD).');
        }
        return ok(await o.manejadores.metricas(partes[1], desde, hasta));
      }
      if (metodo === 'GET' && ruta(partes, 'libro')) {
        if (!caps.has('cobro') || !o.manejadores.libro) throw sinCapacidad('cobro');
        return ok(await o.manejadores.libro(q.get('cursor'), limite(q.get('limite'))));
      }
      if (metodo === 'POST' && partes[0] === 'soporte' && partes.length === 2) {
        if (!caps.has('soporte') || !o.manejadores.soporte) throw sinCapacidad('soporte');
        const quien = typeof cuerpo.quien === 'string' && cuerpo.quien.trim() ? cuerpo.quien.trim() : '';
        if (!quien) throw new ErrorDeContrato(400, 'validacion', 'Falta quién entra (correo del equipo).');
        return ok(await o.manejadores.soporte(partes[1], quien));
      }
      throw new ErrorDeContrato(404, 'no-existe', 'Ruta desconocida.');
    } catch (e) {
      return aRespuesta(e);
    }
  };

  async function alta(cuerpo: Record<string, unknown>, cab: PeticionEntrante['cabeceras'], crudo: string): Promise<Respuesta> {
    const llave = cabecera(cab, 'idempotency-key');
    if (!llave || llave.length > 128) throw new ErrorDeContrato(400, 'validacion', 'Falta Idempotency-Key.');
    const d = revisarAlta(cuerpo);
    const huella = createHash('sha256').update(crudo).digest('hex');
    const previa = await idem.reservar(llave, huella);
    if (previa === 'en-curso') throw new ErrorDeContrato(409, 'en-curso', 'Esa alta ya se está procesando.');
    if (previa) {
      if (previa.huella !== huella) throw new ErrorDeContrato(409, 'conflicto', 'Idempotency-Key ya usada con otros datos.');
      return { estado: previa.estado, cuerpo: previa.cuerpo };
    }
    try {
      const creado = await o.manejadores.alta(d);
      const r = { huella, estado: 201, cuerpo: creado };
      await idem.guardar(llave, r);
      return { estado: 201, cuerpo: creado };
    } catch (e) {
      // Un error de validación o conflicto es definitivo: se recuerda.
      // Cualquier otro se libera para que la consola pueda reintentar.
      if (e instanceof ErrorDeContrato && e.estado < 500) {
        const r = aRespuesta(e);
        await idem.guardar(llave, { huella, ...r });
        return r;
      }
      await idem.liberar(llave);
      throw e;
    }
  }

  function revisarAlta(c: Record<string, unknown>): AltaCliente {
    const errores: ErrorCampo[] = [];
    const texto = (k: string, max = 200) => {
      const v = c[k];
      if (typeof v !== 'string' || !v.trim() || v.length > max) errores.push({ ruta: k, mensaje: 'Obligatorio.' });
      return typeof v === 'string' ? v.trim() : '';
    };
    const idConsola = texto('idConsola', 64);
    const nombre = texto('nombre');
    const plan = texto('plan', 64);
    if (plan && !o.manifiesto.planes.some((x) => x.clave === plan)) errores.push({ ruta: 'plan', mensaje: 'Plan que el producto no tiene.' });
    const admin = c.admin as Record<string, unknown> | undefined;
    const correo = typeof admin?.correo === 'string' ? admin.correo.trim().toLowerCase() : '';
    const nombreAdmin = typeof admin?.nombre === 'string' ? admin.nombre.trim() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) errores.push({ ruta: 'admin.correo', mensaje: 'Correo del administrador inválido.' });
    if (!nombreAdmin) errores.push({ ruta: 'admin.nombre', mensaje: 'Nombre del administrador obligatorio.' });
    const v = validarValores(o.manifiesto.esquemaCliente, c.campos ?? {}, 'alta');
    if (!v.ok) errores.push(...v.errores.map((x) => ({ ruta: `campos.${x.ruta}`, mensaje: x.mensaje })));
    if (errores.length) throw new ErrorDeContrato(422, 'validacion', 'Datos de alta inválidos.', errores);
    return { idConsola, nombre, plan, admin: { nombre: nombreAdmin, correo }, campos: v.ok ? v.valores : {} };
  }

  async function cambiar(id: string, c: Record<string, unknown>): Promise<ClienteRemoto> {
    const errores: ErrorCampo[] = [];
    const cambio: CambioCliente = {};
    for (const k of Object.keys(c)) {
      if (!['nombre', 'plan', 'estado', 'motivo', 'campos'].includes(k)) errores.push({ ruta: k, mensaje: 'Campo desconocido.' });
    }
    if (c.nombre !== undefined) {
      if (typeof c.nombre !== 'string' || !c.nombre.trim()) errores.push({ ruta: 'nombre', mensaje: 'No puede ir vacío.' });
      else cambio.nombre = c.nombre.trim();
    }
    if (c.plan !== undefined) {
      if (!o.manifiesto.planes.some((x) => x.clave === c.plan)) errores.push({ ruta: 'plan', mensaje: 'Plan que el producto no tiene.' });
      else cambio.plan = c.plan as string;
    }
    if (c.estado !== undefined) {
      if (!['activo', 'suspendido', 'baja'].includes(String(c.estado))) errores.push({ ruta: 'estado', mensaje: 'Estado inválido.' });
      else {
        cambio.estado = c.estado as CambioCliente['estado'];
        if (cambio.estado === 'suspendido' && !caps.has('suspender')) throw sinCapacidad('suspender');
        if (cambio.estado === 'baja' && !caps.has('baja')) throw sinCapacidad('baja');
        if (cambio.estado !== 'activo' && (typeof c.motivo !== 'string' || c.motivo.trim().length < 5)) {
          errores.push({ ruta: 'motivo', mensaje: 'Di el motivo (al menos 5 caracteres).' });
        }
      }
    }
    if (typeof c.motivo === 'string') cambio.motivo = c.motivo.trim().slice(0, 500);
    if (c.campos !== undefined) {
      const v = validarValores(o.manifiesto.esquemaCliente, c.campos, 'edicion');
      if (!v.ok) errores.push(...v.errores.map((x) => ({ ruta: `campos.${x.ruta}`, mensaje: x.mensaje })));
      else cambio.campos = v.valores;
    }
    if (errores.length) throw new ErrorDeContrato(422, 'validacion', 'Cambio inválido.', errores);
    if (Object.keys(cambio).filter((k) => k !== 'motivo').length === 0) {
      throw new ErrorDeContrato(400, 'validacion', 'No hay nada que cambiar.');
    }
    return o.manejadores.cambiar(id, cambio);
  }
}

function ruta(partes: string[], nombre: string): boolean {
  return partes.length === 1 && partes[0] === nombre;
}

function limite(v: string | null): number {
  const n = Number(v ?? 50);
  return Number.isInteger(n) && n > 0 ? Math.min(n, LIMITE_MAX) : 50;
}

function leerCuerpo(s: string): Record<string, unknown> {
  if (!s) return {};
  try {
    const v = JSON.parse(s);
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v;
  } catch {
    /* abajo */
  }
  throw new ErrorDeContrato(400, 'validacion', 'El cuerpo debe ser un objeto JSON.');
}

function cabecera(c: PeticionEntrante['cabeceras'], n: string): string | undefined {
  const v = Object.entries(c).find(([k]) => k.toLowerCase() === n)?.[1];
  return Array.isArray(v) ? v[0] : v;
}

function sinCapacidad(c: string): ErrorDeContrato {
  return new ErrorDeContrato(501, 'sin-capacidad', `Este producto no declara la capacidad «${c}».`);
}

function ok(cuerpo: unknown): Respuesta {
  return { estado: 200, cuerpo };
}

function aRespuesta(e: unknown): Respuesta {
  if (e instanceof ErrorDeContrato) {
    const cuerpo: ErrorContrato = { error: e.clave, mensaje: e.message };
    if (e.detalles) cuerpo.detalles = e.detalles;
    return { estado: e.estado, cuerpo };
  }
  // Nunca se filtra el mensaje interno: puede traer datos del producto.
  return { estado: 500, cuerpo: { error: 'interno', mensaje: 'Error interno del producto.' } satisfies ErrorContrato };
}
