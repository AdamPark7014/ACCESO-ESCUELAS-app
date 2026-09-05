import {
  evaluarConsentimiento,
  hayConsentimientoFacialVigente,
  puedeEnrolarRostro,
} from './consentimiento';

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

/**
 * El espejo `Persona.consintioBiometricos` es lo que de verdad decide si el
 * torniquete acepta la cara. Se escribía a mano y mentía en las dos
 * direcciones; ahora se deriva de aquí.
 */
describe('sigue habiendo autorización para el rostro', () => {
  const firma = (extra: Partial<Parameters<typeof hayConsentimientoFacialVigente>[0][0]> = {}) => ({
    proposito: 'FACIAL_BIOMETRICO' as const,
    estado: 'OTORGADO' as const,
    medio: 'FIRMA_ELECTRONICA' as const,
    avisoHash: 'aviso-v1',
    tutorPuedeConsentir: true,
    ...extra,
  });

  it('sin firmas, no', () => {
    expect(hayConsentimientoFacialVigente([])).toBe(false);
  });

  it('con una firma buena, sí', () => {
    expect(hayConsentimientoFacialVigente([firma()])).toBe(true);
  });

  it('si el padre revoca pero la madre sigue autorizando, el niño NO pierde la cara', () => {
    // Este era el fallo: `revocar` apagaba el espejo a secas y dejaba a un
    // alumno sin entrar con el rostro porque UNO de sus tutores se echó atrás.
    expect(
      hayConsentimientoFacialVigente([firma({ estado: 'REVOCADO' }), firma()]),
    ).toBe(true);
  });

  it('si el único tutor pierde la facultad, se acabó', () => {
    // Y este era el otro: desvincular no tocaba el espejo, así que el niño
    // seguía pasando con la cara sin nadie con derecho detrás.
    expect(hayConsentimientoFacialVigente([firma({ tutorPuedeConsentir: false })])).toBe(false);
  });

  it('una autorización de otro propósito no sirve para el rostro', () => {
    expect(hayConsentimientoFacialVigente([firma({ proposito: 'IMAGEN_ALUMNO' })])).toBe(false);
  });

  it('un aviso viejo NO quita la autorización, y eso es a propósito', () => {
    // La diferencia con `puedeEnrolarRostro`: enrolar con un aviso viejo no
    // vale, pero seguir reconociendo un rostro ya enrolado sí. Si esto mirara
    // el hash, publicar un aviso nuevo dejaría al plantel entero en la calle.
    const vieja = [firma({ avisoHash: 'aviso-v0' })];
    expect(puedeEnrolarRostro(aviso, vieja)).toEqual({
      permitido: false,
      motivo: 'AVISO_DESACTUALIZADO',
    });
    expect(hayConsentimientoFacialVigente(vieja)).toBe(true);
  });
});
