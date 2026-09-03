import { resolverQuienPaga, montoDeLista } from './cobranza';

describe('cobranza', () => {
  it('lista $300 MXN', () => {
    expect(montoDeLista()).toEqual({ centavos: 30000, pesos: 300, moneda: 'MXN' });
  });

  it('híbrido usa override o familia', () => {
    expect(resolverQuienPaga('HIBRIDO')).toBe('FAMILIA');
    expect(resolverQuienPaga('HIBRIDO', 'ESCUELA')).toBe('ESCUELA');
    expect(resolverQuienPaga('ESCUELA', 'FAMILIA')).toBe('ESCUELA');
  });
});
