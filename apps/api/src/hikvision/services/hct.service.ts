import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { crearApi, HctClient, type HctApi } from '@hik/client';

/**
 * Dueño único de la conexión con Hik-Connect for Teams.
 *
 * Es singleton a propósito: el límite de 5 req/s es de la CUENTA, así que
 * todo el proceso tiene que compartir el mismo limitador. Si algún día
 * inyectas otro HctClient en otro lado, rompes el límite sin darte cuenta.
 */
@Injectable()
export class HctService implements OnModuleInit {
  private readonly logger = new Logger(HctService.name);
  private readonly cliente: HctClient;
  readonly api: HctApi;

  constructor(private readonly config: ConfigService) {
    this.cliente = new HctClient({
      serverAddress: this.config.get<string>(
        'HCT_SERVER_ADDRESS',
        'https://ius.hikcentralconnect.com',
      ),
      appKey: this.config.get<string>('HCT_APP_KEY', ''),
      secretKey: this.config.get<string>('HCT_SECRET_KEY', ''),
      reqPorSegundo: Number(this.config.get('HCT_REQ_POR_SEGUNDO', 5)),
      timeoutMs: Number(this.config.get('HCT_TIMEOUT_MS', 15_000)) || 15_000,
    });
    this.api = crearApi(this.cliente);
  }

  get configurado(): boolean {
    return this.cliente.configurado;
  }

  /**
   * No revienta el arranque si faltan credenciales: la API tiene que poder
   * levantar para poder decirte qué le falta.
   */
  async onModuleInit() {
    if (!this.configurado) {
      this.logger.warn(
        'Sin HCT_APP_KEY / HCT_SECRET_KEY — las rutas de Hikvision responderán 503.',
      );
      return;
    }
    try {
      const sesion = await this.cliente.sesionActiva();
      this.logger.log(`Conectado a ${sesion.areaDomain} (usuario ${sesion.userId})`);
    } catch (e) {
      this.logger.error(`No se pudo autenticar al arrancar: ${(e as Error).message}`);
    }
  }

  /** Estado de la conexión, para el panel y para `npm run hik:doctor`. */
  async diagnostico() {
    if (!this.configurado) {
      return { configurado: false as const };
    }
    const sesion = await this.cliente.sesionActiva();
    return {
      configurado: true as const,
      areaDomain: sesion.areaDomain,
      userId: sesion.userId,
      tokenRenuevaEn: new Date(sesion.renovarEn).toISOString(),
    };
  }
}
