import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CandadosInasistenciaDto,
  DetectarInasistenciaDto,
  SembrarCalendarioDto,
} from './inasistencia.dto';

async function errores<T extends object>(cls: new () => T, plain: object) {
  const inst = plainToInstance(cls, plain, { enableImplicitConversion: false });
  return validate(inst);
}

describe('CandadosInasistenciaDto', () => {
  it('acepta lista vacía (plantel sin puertas ignoradas)', async () => {
    const errs = await errores(CandadosInasistenciaDto, { puertasIgnoradas: [] });
    expect(errs).toHaveLength(0);
  });

  it('acepta ids de puerta como strings', async () => {
    const inst = plainToInstance(CandadosInasistenciaDto, {
      puertasIgnoradas: ['p1', 'p2'],
    });
    const errs = await validate(inst);
    expect(errs).toHaveLength(0);
    expect(inst.puertasIgnoradas).toEqual(['p1', 'p2']);
  });

  it('rechaza cuerpo sin puertasIgnoradas', async () => {
    const errs = await errores(CandadosInasistenciaDto, {});
    expect(errs.some((e) => e.property === 'puertasIgnoradas')).toBe(true);
  });

  it('rechaza elementos que no son string', async () => {
    const errs = await errores(CandadosInasistenciaDto, { puertasIgnoradas: [1, 'p1'] });
    expect(errs.some((e) => e.property === 'puertasIgnoradas')).toBe(true);
  });
});

describe('DetectarInasistenciaDto — puertasIgnoradas en query', () => {
  it('parte una lista CSV como en ?puertasIgnoradas=p1,p2', async () => {
    const inst = plainToInstance(DetectarInasistenciaDto, {
      puertasIgnoradas: 'p1,p2',
    });
    const errs = await validate(inst);
    expect(errs).toHaveLength(0);
    expect(inst.puertasIgnoradas).toEqual(['p1', 'p2']);
  });

  it('deja pasar un arreglo ya parseado', async () => {
    const inst = plainToInstance(DetectarInasistenciaDto, {
      puertasIgnoradas: ['p3'],
    });
    expect(inst.puertasIgnoradas).toEqual(['p3']);
  });

  it('convierte toleranciaMin de texto a entero', async () => {
    const inst = plainToInstance(DetectarInasistenciaDto, { toleranciaMin: '90' });
    const errs = await validate(inst);
    expect(errs).toHaveLength(0);
    expect(inst.toleranciaMin).toBe(90);
  });

  it('rechaza fecha fuera de YYYY-MM-DD', async () => {
    const errs = await errores(DetectarInasistenciaDto, { fecha: '02-09-2026' });
    expect(errs.some((e) => e.property === 'fecha')).toBe(true);
  });
});

describe('SembrarCalendarioDto', () => {
  it('interpreta incluirEstimados=true desde query string', async () => {
    const inst = plainToInstance(SembrarCalendarioDto, { incluirEstimados: 'true' });
    const errs = await validate(inst);
    expect(errs).toHaveLength(0);
    expect(inst.incluirEstimados).toBe(true);
  });
});
