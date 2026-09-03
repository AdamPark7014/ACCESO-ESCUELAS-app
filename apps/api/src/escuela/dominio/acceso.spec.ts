import { evaluarAccesoEscolar } from './acceso';

const base = {
  alumnoActivo: true,
  nivel: 'PRIMARIA' as const,
  credencialAlterna: false,
  metodo: 'facial' as const,
  facialPermitido: true,
  dispositivoOnline: true,
};

describe('acceso escolar', () => {
  it('abre si hay consentimiento y el dispositivo está en línea', () => {
    expect(evaluarAccesoEscolar(base)).toEqual({
      permitido: true,
      codigo: 'PERMITIDO',
      openGate: true,
    });
  });

  it('niega facial sin consentimiento', () => {
    expect(evaluarAccesoEscolar({ ...base, facialPermitido: false }).codigo).toBe(
      'FACIAL_SIN_CONSENTIMIENTO',
    );
  });

  it('niega preescolar solo-facial sin credencial alterna', () => {
    expect(
      evaluarAccesoEscolar({
        ...base,
        nivel: 'PREESCOLAR',
        credencialAlterna: false,
      }).codigo,
    ).toBe('PREESCOLAR_REQUIERE_ALTERNA');
  });

  it('permite preescolar con QR aunque el facial esté enrolado', () => {
    expect(
      evaluarAccesoEscolar({
        ...base,
        nivel: 'PREESCOLAR',
        metodo: 'qr',
        credencialAlterna: true,
      }).openGate,
    ).toBe(true);
  });
});
