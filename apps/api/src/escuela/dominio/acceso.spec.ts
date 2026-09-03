import { evaluarAccesoEscolar, type ContextoAcceso } from './acceso';

const base: ContextoAcceso = {
  alumnoActivo: true,
  nivel: 'PRIMARIA',
  credencialAlterna: false,
  metodo: 'facial',
  facialPermitido: true,
  dispositivoOnline: true,
};

describe('acceso escolar', () => {
  it('abre si hay consentimiento y el dispositivo está en línea', () => {
    expect(evaluarAccesoEscolar(base)).toEqual({
      permitido: true,
      codigo: 'PERMITIDO',
      openGate: true,
      clasificacion: 'ENTRADA',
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

describe('salir nunca se niega (ADR-0010)', () => {
  it('deja salir aunque el alumno esté inactivo y sin consentimiento', () => {
    const r = evaluarAccesoEscolar({
      ...base,
      sentido: 'SALIDA',
      alumnoActivo: false,
      facialPermitido: false,
      enroladoEnCicloVigente: false,
    });
    expect(r.permitido).toBe(true);
    expect(r.openGate).toBe(true);
    expect(r.clasificacion).toBe('SALIDA');
  });

  it('deja salir aunque el dispositivo esté caído', () => {
    const r = evaluarAccesoEscolar({ ...base, sentido: 'SALIDA', dispositivoOnline: false });
    expect(r.permitido).toBe(true);
  });

  it('el anti-passback no aplica a la salida', () => {
    const r = evaluarAccesoEscolar({
      ...base,
      sentido: 'SALIDA',
      antiPassbackMin: 30,
      minutosDesdeUltimoPasoMismoSentido: 1,
    });
    expect(r.permitido).toBe(true);
  });
});

describe('re-enrolamiento por ciclo', () => {
  it('niega un rostro enrolado en un ciclo anterior', () => {
    const r = evaluarAccesoEscolar({ ...base, enroladoEnCicloVigente: false });
    expect(r.codigo).toBe('REENROLAMIENTO_REQUERIDO');
    expect(r.openGate).toBe(false);
  });

  it('el QR del mismo alumno sigue sirviendo mientras se re-enrola', () => {
    const r = evaluarAccesoEscolar({
      ...base,
      metodo: 'qr',
      credencialAlterna: true,
      enroladoEnCicloVigente: false,
    });
    expect(r.permitido).toBe(true);
  });

  it('sin el dato, no se bloquea a nadie', () => {
    expect(evaluarAccesoEscolar(base).permitido).toBe(true);
  });
});

describe('jornada y retardo', () => {
  const jornada = { entradaDesde: '07:00', entradaHasta: '07:45' };

  it('dentro de la ventana es entrada puntual', () => {
    const r = evaluarAccesoEscolar({ ...base, hora: '07:30', jornada });
    expect(r.clasificacion).toBe('ENTRADA');
  });

  it('pasada la hora límite cuenta como retardo, pero deja entrar', () => {
    const r = evaluarAccesoEscolar({ ...base, hora: '08:10', jornada });
    expect(r.clasificacion).toBe('RETARDO');
    expect(r.openGate).toBe(true);
  });

  it('justo en el límite todavía es puntual', () => {
    expect(evaluarAccesoEscolar({ ...base, hora: '07:45', jornada }).clasificacion).toBe(
      'ENTRADA',
    );
  });

  it('sin jornada configurada no inventa retardos', () => {
    expect(evaluarAccesoEscolar({ ...base, hora: '23:59' }).clasificacion).toBe('ENTRADA');
  });

  it('con hora ilegible no inventa retardos', () => {
    expect(evaluarAccesoEscolar({ ...base, hora: '25:99', jornada }).clasificacion).toBe(
      'ENTRADA',
    );
  });
});

describe('anti-passback lógico', () => {
  it('rechaza el segundo paso dentro de la ventana', () => {
    const r = evaluarAccesoEscolar({
      ...base,
      antiPassbackMin: 30,
      minutosDesdeUltimoPasoMismoSentido: 2,
    });
    expect(r.codigo).toBe('ANTIPASSBACK');
  });

  it('permite el paso una vez cerrada la ventana', () => {
    const r = evaluarAccesoEscolar({
      ...base,
      antiPassbackMin: 30,
      minutosDesdeUltimoPasoMismoSentido: 31,
    });
    expect(r.permitido).toBe(true);
  });

  it('sin ventana configurada no aplica', () => {
    const r = evaluarAccesoEscolar({ ...base, minutosDesdeUltimoPasoMismoSentido: 1 });
    expect(r.permitido).toBe(true);
  });

  it('el primer paso del día no tiene con qué comparar', () => {
    const r = evaluarAccesoEscolar({
      ...base,
      antiPassbackMin: 30,
      minutosDesdeUltimoPasoMismoSentido: null,
    });
    expect(r.permitido).toBe(true);
  });
});
