import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { HctService } from '../hikvision/services/hct.service';

describe('HealthController', () => {
  it('responde ok y hikvisionConfigurado=false sin credenciales', async () => {
    const modulo = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: HctService, useValue: { configurado: false } }],
    }).compile();

    const ctrl = modulo.get(HealthController);
    expect(ctrl.estado()).toEqual({ ok: true, hikvisionConfigurado: false });
  });

  it('responde hikvisionConfigurado=true cuando el servicio ya tiene AK/SK', async () => {
    const modulo = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: HctService, useValue: { configurado: true } }],
    }).compile();

    const ctrl = modulo.get(HealthController);
    expect(ctrl.estado()).toEqual({ ok: true, hikvisionConfigurado: true });
  });
});
