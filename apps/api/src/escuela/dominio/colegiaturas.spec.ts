import {
  comisionCentavos,
  descuentoDeBeca,
  desglosar,
  folioRecibo,
  mesesDeAtraso,
  partirEnParcialidades,
  periodoValido,
  type ReglaRecargo,
} from './colegiaturas';

const SIN: ReglaRecargo = { modo: 'NINGUNO', valor: 0, diasGracia: 0, mensual: false, topeBps: 0 };
const VENCE = new Date('2026-09-10T05:59:00Z');
const cargo = { montoCentavos: 450_000, descuentoCentavos: 0, venceEn: VENCE, aplicaRecargo: true };

describe('colegiaturas (dominio)', () => {
  it('al corriente: paga la base menos la beca', () => {
    const d = desglosar({ ...cargo, descuentoCentavos: 225_000 }, SIN, new Date('2026-09-01'));
    expect(d).toMatchObject({ totalCentavos: 225_000, recargoCentavos: 0, vencido: false });
  });

  it('recargo de 10 % una vez después de 5 días de gracia', () => {
    const regla: ReglaRecargo = {
      modo: 'PORCENTAJE',
      valor: 1000,
      diasGracia: 5,
      mensual: false,
      topeBps: 0,
    };
    expect(desglosar(cargo, regla, new Date('2026-09-14T12:00:00Z')).recargoCentavos).toBe(0);
    const d = desglosar(cargo, regla, new Date('2026-12-01T12:00:00Z'));
    expect(d).toMatchObject({ recargoCentavos: 45_000, totalCentavos: 495_000, mesesRecargo: 1 });
  });

  it('recargo mensual fijo con tope', () => {
    const regla: ReglaRecargo = {
      modo: 'FIJO',
      valor: 20_000,
      diasGracia: 0,
      mensual: true,
      topeBps: 1000,
    };
    // 3 meses de atraso = $600, pero el tope es 10 % de $4,500 = $450.
    const d = desglosar(cargo, regla, new Date('2026-12-05T12:00:00Z'));
    expect(d.mesesRecargo).toBe(3);
    expect(d.recargoCentavos).toBe(45_000);
  });

  it('el recargo se calcula sobre lo que se debe, no sobre la base becada', () => {
    const regla: ReglaRecargo = {
      modo: 'PORCENTAJE',
      valor: 1000,
      diasGracia: 0,
      mensual: false,
      topeBps: 0,
    };
    const d = desglosar({ ...cargo, descuentoCentavos: 450_000 }, regla, new Date('2026-12-01'));
    expect(d).toMatchObject({ recargoCentavos: 0, totalCentavos: 0 });
  });

  it('un concepto sin recargo (uniforme) no lo lleva', () => {
    const regla: ReglaRecargo = {
      modo: 'FIJO',
      valor: 20_000,
      diasGracia: 0,
      mensual: false,
      topeBps: 0,
    };
    expect(
      desglosar({ ...cargo, aplicaRecargo: false }, regla, new Date('2026-12-01')).recargoCentavos,
    ).toBe(0);
  });

  it('meses de atraso: empezado cuenta', () => {
    expect(mesesDeAtraso(VENCE, new Date(VENCE.getTime() + 1000), 0)).toBe(1);
    expect(mesesDeAtraso(VENCE, new Date(VENCE.getTime() + 31 * 86_400_000), 0)).toBe(2);
  });

  it('beca por porcentaje y por monto, nunca más que el cargo', () => {
    expect(descuentoDeBeca(450_000, 'PORCENTAJE', 5000)).toBe(225_000);
    expect(descuentoDeBeca(450_000, 'MONTO', 999_999_999)).toBe(450_000);
    expect(descuentoDeBeca(450_000, 'PORCENTAJE', 20_000)).toBe(450_000);
  });

  it('comisión de 1 %: hacia abajo, con mínimo y nunca más que el cobro', () => {
    expect(comisionCentavos(450_000, 100)).toBe(4_500);
    expect(comisionCentavos(199, 100)).toBe(1);
    expect(comisionCentavos(1_000, 100, 300)).toBe(300);
    expect(comisionCentavos(100, 100, 300)).toBe(100);
    expect(comisionCentavos(450_000, 0)).toBe(0);
  });

  it('parcialidades suman exacto y caen cada mes', () => {
    const p = partirEnParcialidades(1_000_001, 3, new Date('2026-09-10T05:59:00Z'), 'MES');
    expect(p.map((x) => x.montoCentavos)).toEqual([333_335, 333_333, 333_333]);
    expect(p.reduce((s, x) => s + x.montoCentavos, 0)).toBe(1_000_001);
    expect(p[2].venceEn.toISOString()).toBe('2026-11-10T05:59:00.000Z');
    expect(() => partirEnParcialidades(1000, 1, new Date(), 'MES')).toThrow();
  });

  it('folio y periodo', () => {
    expect(folioRecibo(123)).toBe('R-000123');
    expect(periodoValido('2026-09')).toBe(true);
    expect(periodoValido('')).toBe(true);
    expect(periodoValido('2026-13')).toBe(false);
  });

  it('parcialidades desde el 31 de enero caen el último día de cada mes', () => {
    const p = partirEnParcialidades(300_000, 3, new Date('2027-01-31T12:00:00Z'), 'MES');
    expect(p.map((x) => x.venceEn.toISOString().slice(0, 10))).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
    ]);
  });
});
