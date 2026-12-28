import { ConfigService } from '@nestjs/config';
import { HctService } from './hct.service';

describe('HctService', () => {
  it('diagnostico sin AK/SK → configurado false (no pega a red)', async () => {
    const config = {
      get: (_key: string, def?: string) => def ?? '',
    } as unknown as ConfigService;

    const svc = new HctService(config);
    await expect(svc.diagnostico()).resolves.toEqual({ configurado: false });
    expect(svc.configurado).toBe(false);
  });

  it('onModuleInit no revienta sin credenciales', async () => {
    const config = {
      get: (_key: string, def?: string) => def ?? '',
    } as unknown as ConfigService;

    const svc = new HctService(config);
    await expect(svc.onModuleInit()).resolves.toBeUndefined();
  });

  it('diagnostico con claves pero sin respuesta de la nube → conectado false, no un error', async () => {
    const claves: Record<string, unknown> = { HCT_APP_KEY: 'clave-de-prueba', HCT_SECRET_KEY: 'secreto-de-prueba' };
    const config = { get: (k: string, def?: string) => claves[k] ?? def ?? '' } as unknown as ConfigService;

    const svc = new HctService(config);
    const cliente = (svc as unknown as { cliente: { sesionActiva: () => Promise<unknown> } }).cliente;
    cliente.sesionActiva = () => Promise.reject(new Error('fetch failed'));
    await expect(svc.diagnostico()).resolves.toEqual({ configurado: true, conectado: false });
  });
});
