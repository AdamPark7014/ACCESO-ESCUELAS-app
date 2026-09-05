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

  it('una puerta sin sentido configurado no produce retardos', () => {
    // No sabemos si venía llegando o se estaba yendo: cuenta como presente,
    // sin juicio de puntualidad.
    const r = evaluarAccesoEscolar({
      ...base,
      sentido: 'DESCONOCIDO',
      hora: '08:10',
      jornada,
    });
    expect(r.clasificacion).toBe('ENTRADA');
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

/**
 * El método que la nube no dice. Al proyectar un evento ya ocurrido no
 * sabemos con qué credencial se presentó la persona, y suponer «facial»
 * activaría reglas que a esas alturas no cierran ninguna puerta: solo
 * borrarían del expediente la asistencia de un niño que sí llegó.
 */
describe('método desconocido', () => {
  it('no corre las reglas del facial: sin consentimiento igual cuenta', () => {
    const r = evaluarAccesoEscolar({
      ...base,
      metodo: 'desconocido',
      facialPermitido: false,
      enroladoEnCicloVigente: false,
    });
    expect(r.permitido).toBe(true);
    expect(r.clasificacion).toBe('ENTRADA');
  });

  it('preescolar sin credencial alterna tampoco se penaliza al proyectar', () => {
    const r = evaluarAccesoEscolar({
      ...base,
      metodo: 'desconocido',
      nivel: 'PREESCOLAR',
      credencialAlterna: false,
    });
    expect(r.codigo).toBe('PERMITIDO');
  });

  it('lo que sí sigue mandando: el alumno dado de baja no cuenta al entrar', () => {
    const r = evaluarAccesoEscolar({
      ...base,
      metodo: 'desconocido',
      alumnoActivo: false,
    });
    expect(r.codigo).toBe('ALUMNO_INACTIVO');
    expect(r.clasificacion).toBe('NINGUNA');
  });
});
