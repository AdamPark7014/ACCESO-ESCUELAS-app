// COPIA del contrato /control/v1 de la consola central de Zynora
// (repo ZYNORA-CONSOLA-app, packages/contrato/src/cliente.ts, commit ae68cc3).
// No se edita aquí: se cambia allá y se vuelve a copiar.
/**
 * Lado consola del contrato: firma y manda cada comando a una SaaS.
 * También trae el emisor de eventos que usa cada SaaS hacia la consola.
 */
import { firmar } from './firma';
import {
  PREFIJO,
  type AltaCliente,
  type CambioCliente,
  type ClienteRemoto,
  type EnlaceSoporte,
  type ErrorContrato,
  type Evento,
  type Manifiesto,
  type Movimiento,
  type Pagina,
  type PuntoMetrica,
} from './tipos';

export class ErrorRemoto extends Error {
  /** 0 = no hubo respuesta (red, tiempo agotado). */
  readonly estado: number;
  readonly cuerpo?: ErrorContrato;
  constructor(estado: number, mensaje: string, cuerpo?: ErrorContrato) {
    super(mensaje);
    this.estado = estado;
    this.cuerpo = cuerpo;
  }
  /** Vale la pena reintentar: red, tiempo, 5xx, 429 o una alta todavía en curso. */
  get reintentable(): boolean {
    return this.estado === 0 || this.estado >= 500 || this.estado === 429 || this.cuerpo?.error === 'en-curso';
  }
}

export interface OpcionesCliente {
  /** Origen de la SaaS, sin barra final: `https://api.escuela.mx`. */
  base: string;
  privada: string;
  idLlave: string;
  tiempoMs?: number;
  fetch?: typeof fetch;
  /** Reloj para la firma (pruebas). */
  ahora?: () => number;
}

export class ClienteControl {
  private readonly o: Required<Omit<OpcionesCliente, 'fetch'>> & { fetch: typeof fetch };
  constructor(o: OpcionesCliente) {
    this.o = { tiempoMs: 15_000, fetch: globalThis.fetch, ahora: Date.now, ...o, base: o.base.replace(/\/+$/, '') };
  }

  manifiesto(): Promise<Manifiesto> {
    return this.pedir('GET', '/manifiesto');
  }
  alta(d: AltaCliente, llaveIdempotencia: string): Promise<ClienteRemoto> {
    return this.pedir('POST', '/clientes', d, { 'idempotency-key': llaveIdempotencia });
  }
  obtener(id: string): Promise<ClienteRemoto> {
    return this.pedir('GET', `/clientes/${encodeURIComponent(id)}`);
  }
  listar(cursor: string | null = null, limite = 100): Promise<Pagina<ClienteRemoto>> {
    const q = new URLSearchParams({ limite: String(limite) });
    if (cursor) q.set('cursor', cursor);
    return this.pedir('GET', `/clientes?${q}`);
  }
  cambiar(id: string, c: CambioCliente): Promise<ClienteRemoto> {
    return this.pedir('PATCH', `/clientes/${encodeURIComponent(id)}`, c);
  }
  metricas(id: string, desde: string, hasta: string): Promise<PuntoMetrica[]> {
    return this.pedir('GET', `/clientes/${encodeURIComponent(id)}/metricas?${new URLSearchParams({ desde, hasta })}`);
  }
  libro(cursor: string | null = null, limite = 200): Promise<Pagina<Movimiento>> {
    const q = new URLSearchParams({ limite: String(limite) });
    if (cursor) q.set('cursor', cursor);
    return this.pedir('GET', `/libro?${q}`);
  }
  soporte(id: string, quien: string): Promise<EnlaceSoporte> {
    return this.pedir('POST', `/soporte/${encodeURIComponent(id)}`, { quien });
  }

  private async pedir<T>(metodo: string, sub: string, cuerpo?: unknown, extra: Record<string, string> = {}): Promise<T> {
    const ruta = PREFIJO + sub;
    const texto = cuerpo === undefined ? '' : JSON.stringify(cuerpo);
    const cab = {
      ...firmar({ metodo, ruta, cuerpo: texto }, this.o.privada, this.o.idLlave, this.o.ahora()),
      ...extra,
      accept: 'application/json',
      ...(texto ? { 'content-type': 'application/json' } : {}),
    };
    let r: Response;
    try {
      r = await this.o.fetch(this.o.base + ruta, {
        method: metodo,
        headers: cab,
        body: texto || undefined,
        signal: AbortSignal.timeout(this.o.tiempoMs),
        redirect: 'error',
      });
    } catch (e) {
      throw new ErrorRemoto(0, `Sin respuesta del producto: ${(e as Error).name}.`);
    }
    const leido = await r.text();
    let json: unknown = undefined;
    try {
      json = leido ? JSON.parse(leido) : undefined;
    } catch {
      /* cuerpo no JSON */
    }
    if (!r.ok) {
      const err = json as ErrorContrato | undefined;
      throw new ErrorRemoto(r.status, err?.mensaje ?? `El producto respondió ${r.status}.`, err?.error ? err : undefined);
    }
    return json as T;
  }
}

/** Para la SaaS: manda un evento firmado a la consola. */
export async function enviarEvento(
  urlConsola: string,
  evento: Evento,
  privada: string,
  idLlave: string,
  f: typeof fetch = globalThis.fetch,
): Promise<void> {
  const url = new URL('/eventos', urlConsola);
  const texto = JSON.stringify(evento);
  const r = await f(url, {
    method: 'POST',
    headers: { ...firmar({ metodo: 'POST', ruta: url.pathname, cuerpo: texto }, privada, idLlave), 'content-type': 'application/json' },
    body: texto,
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  });
  // 200 y 409 (ya recibido) cuentan como entregado: la bandeja lo marca.
  if (!r.ok && r.status !== 409) throw new ErrorRemoto(r.status, `La consola respondió ${r.status}.`);
}
