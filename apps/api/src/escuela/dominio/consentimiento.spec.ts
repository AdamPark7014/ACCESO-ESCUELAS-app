import { evaluarConsentimiento, puedeEnrolarRostro } from './consentimiento';

const aviso = { hash: 'aviso-v1' };

describe('puerta de consentimiento', () => {
  it('bloquea sin aviso vigente', () => {
    expect(puedeEnrolarRostro(null, [])).toEqual({
      permitido: false,
      motivo: 'SIN_AVISO_VIGENTE',
    });
  });

  it('bloquea sin consentimiento del tutor', () => {
    expect(puedeEnrolarRostro(aviso, [])).toEqual({
      permitido: false,
      motivo: 'SIN_CONSENTIMIENTO',
    });
  });

  it('bloquea si el aviso cambió y no reconsentieron', () => {
    const r = evaluarConsentimiento('FACIAL_BIOMETRICO', aviso, [
      {
        proposito: 'FACIAL_BIOMETRICO',
        estado: 'OTORGADO',
        medio: 'PORTAL_TUTOR',
        avisoHash: 'aviso-viejo',
        tutorPuedeConsentir: true,
      },
    ]);
    expect(r.motivo).toBe('AVISO_DESACTUALIZADO');
  });

  it('permite enrolar con consentimiento escrito sobre el aviso vigente', () => {
    expect(
      puedeEnrolarRostro(aviso, [
        {
          proposito: 'FACIAL_BIOMETRICO',
          estado: 'OTORGADO',
          medio: 'FIRMA_ELECTRONICA',
          avisoHash: 'aviso-v1',
          tutorPuedeConsentir: true,
        },
      ]),
    ).toEqual({ permitido: true });
  });

  it('la revocación gana', () => {
    const r = puedeEnrolarRostro(aviso, [
      {
        proposito: 'FACIAL_BIOMETRICO',
        estado: 'REVOCADO',
        medio: 'PORTAL_TUTOR',
        avisoHash: 'aviso-v1',
        tutorPuedeConsentir: true,
      },
    ]);
    expect(r).toEqual({ permitido: false, motivo: 'REVOCADO' });
  });
});
