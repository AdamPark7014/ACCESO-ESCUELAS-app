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
});
