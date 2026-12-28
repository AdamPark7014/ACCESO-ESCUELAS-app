/**
 * Cliente de la OpenAPI de Hik-Connect for Teams (HCT) V2.15.0.
 *
 * Lo que este archivo ya resuelve y no tienes que volver a pensar:
 *  - token AK/SK con vigencia de 7 días, renovado antes de expirar
 *  - `areaDomain` tomado de la respuesta del token (nunca hardcodeado)
 *  - límite de 5 req/s
 *  - `errorCode` de HCT convertido en excepción con el subsistema identificado
 *
 * Referencia: docs/API-DOCS/HIKVISION/HikConnect-Team/README.md
 */
import { RateLimiter } from "./limiter";

export interface HctConfig {
  /** Dirección del servidor de tu región. México → https://ius.hikcentralconnect.com */
  serverAddress: string;
  appKey: string;
  secretKey: string;
  /** Baja este número si corres varias instancias contra el mismo appKey. */
  reqPorSegundo?: number;
  /**
   * Tope de espera por request HTTP a HCT (ms). Sin esto un hang de Hikvision
   * deja trabados crons y workers. Por omisión 15 s.
   */
  timeoutMs?: number;
}

interface Sesion {
  accessToken: string;
  areaDomain: string;
  userId: string;
  /** epoch en ms en el que dejamos de confiar en el token */
  renovarEn: number;
}

/** Faltan AK/SK. No es culpa de Hikvision: es configuración nuestra. */
export class HctSinCredenciales extends Error {
  readonly name = "HctSinCredenciales";
  constructor() {
    super(
      "Faltan HCT_APP_KEY / HCT_SECRET_KEY en el .env. Se generan en el portal HCT " +
        "con usuario super admin: Team Management > Team Configuration > API Integration.",
    );
  }
}

/** Un `errorCode` distinto de "0" devuelto por HCT. */
export class HctError extends Error {
  constructor(
    readonly errorCode: string,
    readonly subsistema: string,
    readonly path: string,
    mensaje: string,
  ) {
    super(`[${errorCode}] ${mensaje} (${subsistema} · ${path})`);
    this.name = "HctError";
  }
}

/** El prefijo del código dice qué subsistema falló — sirve para saber a quién culpar. */
function subsistemaDe(errorCode: string): string {
  if (errorCode.startsWith("OPEN")) return "gateway OpenAPI (token, cuotas, paginación)";
  if (errorCode.startsWith("VMS")) return "plataforma VMS (áreas, dispositivos, personas)";
  if (errorCode.startsWith("CCF")) return "interno (persona, tarjeta, huella, área)";
  if (errorCode.startsWith("EVZ")) return "registro/conectividad del dispositivo";
  if (errorCode.startsWith("LAP")) return "servicio LAP (timeout de llamada)";
  if (errorCode.startsWith("THD_ISAPI")) return "dispositivo vía ISAPI";
  return "desconocido";
}

export class HctClient {
  private sesion: Sesion | null = null;
  private renovando: Promise<Sesion> | null = null;
  private readonly limiter: RateLimiter;

  constructor(private readonly config: HctConfig) {
    this.limiter = new RateLimiter(config.reqPorSegundo ?? 5);
  }

  /** ¿Hay credenciales cargadas? El server arranca sin ellas para poder decirlo. */
  get configurado(): boolean {
    return Boolean(this.config.appKey && this.config.secretKey);
  }

  /** Token vigente. Se renueva solo; llámalo cuantas veces quieras. */
  async sesionActiva(): Promise<Sesion> {
    if (this.sesion && Date.now() < this.sesion.renovarEn) return this.sesion;
    if (this.renovando) return this.renovando;

    this.renovando = this.autenticar().finally(() => {
      this.renovando = null;
    });
    return this.renovando;
  }

  private async autenticar(): Promise<Sesion> {
    if (!this.configurado) {
      throw new HctSinCredenciales();
    }
    const base = this.config.serverAddress.replace(/\/$/, "");
    await this.limiter.esperarTurno();

    const res = await fetch(`${base}/api/hccgw/platform/v1/token/get`, {
      method: "POST",
      // Sin tope, una conexión colgada al pedir el token detenía la lectura de los torniquetes.
      signal: AbortSignal.timeout(this.timeoutMs()),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appKey: this.config.appKey, secretKey: this.config.secretKey }),
    });

    if (!res.ok) {
      throw new Error(`Hikvision respondió HTTP ${res.status} al pedir el token`);
    }

    const json: any = await res.json();
    if (json.errorCode !== "0") {
      throw new HctError(
        json.errorCode,
        subsistemaDe(json.errorCode),
        "/token/get",
        json.message ?? "no se pudo obtener el token",
      );
    }

    const { accessToken, expireTime, areaDomain, userId } = json.data;

    // expireTime viene en segundos. Renovamos 12 h antes para no vivir al filo.
    const expiraMs = Number(expireTime) * 1000;
    const renovarEn = Number.isFinite(expiraMs)
      ? expiraMs - 12 * 60 * 60 * 1000
      : Date.now() + 6 * 24 * 60 * 60 * 1000;

    this.sesion = {
      accessToken,
      userId,
      // El areaDomain de la respuesta manda. serverAddress solo es el punto de entrada.
      areaDomain: (areaDomain || base).replace(/\/$/, ""),
      renovarEn,
    };
    return this.sesion;
  }

  /** POST contra la API. `path` empieza con /api/hccgw/... */
  async post<T = any>(path: string, body: unknown = {}): Promise<T> {
    return this.request<T>("POST", path, body);
  }

  /** GET contra la API. */
  async get<T = any>(path: string): Promise<T> {
    return this.request<T>("GET", path);
  }

  private timeoutMs(): number {
    const n = this.config.timeoutMs;
    return typeof n === "number" && n > 0 ? n : 15_000;
  }

  private async fetchHct(
    areaDomain: string,
    path: string,
    metodo: "GET" | "POST",
    token: string,
    body?: unknown,
  ): Promise<Response> {
    return fetch(`${areaDomain}${path}`, {
      method: metodo,
      signal: AbortSignal.timeout(this.timeoutMs()),
      headers: {
        Token: token,
        Accept: "application/json, text/plain, */*",
        ...(metodo === "POST" ? { "Content-Type": "application/json;charset=utf-8" } : {}),
      },
      ...(metodo === "POST" ? { body: JSON.stringify(body ?? {}) } : {}),
    });
  }

  private async request<T>(metodo: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const sesion = await this.sesionActiva();
    await this.limiter.esperarTurno();

    let res: Response;
    try {
      res = await this.fetchHct(sesion.areaDomain, path, metodo, sesion.accessToken, body);
    } catch (e) {
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
        throw new Error(`Timeout HCT (${this.timeoutMs()} ms) en ${path}`);
      }
      throw e;
    }

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} en ${path}`);
    }

    const json: any = await res.json();
    if (json.errorCode !== "0") {
      // Token invalidado del lado del servidor: reintenta una vez con sesión nueva.
      if (String(json.errorCode).startsWith("OPEN") && /token/i.test(json.message ?? "")) {
        this.sesion = null;
        const reintento = await this.sesionActiva();
        await this.limiter.esperarTurno();
        let res2: Response;
        try {
          res2 = await this.fetchHct(
            reintento.areaDomain,
            path,
            metodo,
            reintento.accessToken,
            body,
          );
        } catch (e) {
          if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
            throw new Error(`Timeout HCT (${this.timeoutMs()} ms) en ${path}`);
          }
          throw e;
        }
        const json2: any = await res2.json();
        if (json2.errorCode === "0") return json2.data as T;
        throw new HctError(json2.errorCode, subsistemaDe(json2.errorCode), path, json2.message ?? "");
      }
      throw new HctError(json.errorCode, subsistemaDe(json.errorCode), path, json.message ?? "");
    }

    return json.data as T;
  }
}
