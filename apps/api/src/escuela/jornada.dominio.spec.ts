import {
  clasificarPasoObservado,
  esHoraValida,
  horaLocalHhMm,
  JORNADA_POR_OMISION,
  minutosDeHhMm,
  NIVELES,
  type PasoObservado,
} from './jornada.dominio';

const MX = 'America/Mexico_City';
/** Tijuana sí cambia de horario: es donde un «-6» a mano se rompe. */
const TJ = 'America/Tijuana';

describe('horaLocalHhMm', () => {
  it('13:40 UTC son las 07:40 en el colegio', () => {
    expect(horaLocalHhMm(new Date('2026-09-03T13:40:00.000Z'), MX)).toBe('07:40');
  });

  it('01:48 UTC del día siguiente son las 19:48 de hoy', () => {
    // La ventana exacta del fallo que ya costó caro: a esa hora el panel
    // enseñaba cero marcajes con la escuela abierta.
    expect(horaLocalHhMm(new Date('2026-09-05T01:48:00.000Z'), MX)).toBe('19:48');
  });

  it('la medianoche local no se desborda', () => {
    expect(horaLocalHhMm(new Date('2026-09-03T06:00:00.000Z'), MX)).toBe('00:00');
  });

  it('Tijuana no es Puebla: la misma hora UTC da otra hora local', () => {
    const instante = new Date('2026-09-03T14:00:00.000Z');
    expect(horaLocalHhMm(instante, MX)).toBe('08:00');
    expect(horaLocalHhMm(instante, TJ)).toBe('07:00');
  });
});

describe('formato de hora', () => {
  it.each(['00:00', '07:30', '23:59'])('«%s» es válida', (h) => {
    expect(esHoraValida(h)).toBe(true);
  });

  it.each(['7:30', '24:00', '07:60', '0730', '', null, 7])(
    '«%s» no lo es',
    (h) => {
      expect(esHoraValida(h)).toBe(false);
    },
  );

  it('minutosDeHhMm cuenta desde la medianoche', () => {
    expect(minutosDeHhMm('08:00')).toBe(480);
    expect(minutosDeHhMm('25:00')).toBeNull();
  });
});

describe('jornada de fábrica', () => {
  it('cubre los cuatro niveles', () => {
    expect(Object.keys(JORNADA_POR_OMISION).sort()).toEqual([...NIVELES].sort());
  });

  it('preescolar entra más tarde que secundaria; ese es el punto del modelo', () => {
    const preescolar = minutosDeHhMm(JORNADA_POR_OMISION.PREESCOLAR.entradaHasta)!;
    const secundaria = minutosDeHhMm(JORNADA_POR_OMISION.SECUNDARIA.entradaHasta)!;
    expect(preescolar).toBeGreaterThan(secundaria);
  });

  it('ninguna ventana está invertida', () => {
    for (const nivel of NIVELES) {
      const j = JORNADA_POR_OMISION[nivel];
      expect(minutosDeHhMm(j.entradaHasta)!).toBeGreaterThanOrEqual(
        minutosDeHhMm(j.entradaDesde)!,
      );
    }
  });
});

describe('clasificarPasoObservado', () => {
  const base: PasoObservado = {
    alumnoActivo: true,
    nivel: 'PRIMARIA',
    credencialAlterna: false,
    sentido: 'ENTRADA',
    exitoso: true,
    ocurrioEn: new Date('2026-09-03T13:40:00.000Z'), // 07:40 local
    zona: MX,
    jornada: { entradaDesde: '07:30', entradaHasta: '08:00' },
  };

  it('antes del límite es ENTRADA', () => {
    expect(clasificarPasoObservado(base)).toBe('ENTRADA');
  });

  it('después del límite es RETARDO', () => {
    expect(
      clasificarPasoObservado({
        ...base,
        ocurrioEn: new Date('2026-09-03T14:30:00.000Z'), // 08:30 local
      }),
    ).toBe('RETARDO');
  });

  it('justo en el límite todavía es puntual', () => {
    expect(
      clasificarPasoObservado({
        ...base,
        ocurrioEn: new Date('2026-09-03T14:00:00.000Z'), // 08:00 local
      }),
    ).toBe('ENTRADA');
  });

  it('sin jornada no inventa retardos', () => {
    expect(
      clasificarPasoObservado({
        ...base,
        jornada: null,
        ocurrioEn: new Date('2026-09-03T20:00:00.000Z'),
      }),
    ).toBe('ENTRADA');
  });

  it('un intento fallido de entrada no es asistencia', () => {
    expect(clasificarPasoObservado({ ...base, exitoso: false })).toBe('NINGUNA');
  });

  it('el alumno dado de baja que entra no cuenta', () => {
    expect(clasificarPasoObservado({ ...base, alumnoActivo: false })).toBe('NINGUNA');
  });

  it('no corre las reglas del facial: el consentimiento se exige en la puerta', () => {
    // El paso ya ocurrió. Negarlo aquí no cierra nada, solo borra del
    // expediente la asistencia de un niño que sí llegó.
    expect(
      clasificarPasoObservado({
        ...base,
        nivel: 'PREESCOLAR',
        credencialAlterna: false,
      }),
    ).toBe('ENTRADA');
  });

  describe('salir nunca se niega (ADR-0010)', () => {
    const salida: PasoObservado = { ...base, sentido: 'SALIDA' };

    it('con el alumno dado de baja', () => {
      expect(clasificarPasoObservado({ ...salida, alumnoActivo: false })).toBe('SALIDA');
    });

    it('con el intento marcado fallido', () => {
      expect(clasificarPasoObservado({ ...salida, exitoso: false })).toBe('SALIDA');
    });

    it('con el anti-passback encendido y un paso hace un minuto', () => {
      expect(
        clasificarPasoObservado({
          ...salida,
          antiPassbackMin: 30,
          minutosDesdeUltimoPasoMismoSentido: 1,
        }),
      ).toBe('SALIDA');
    });

    it('a deshoras, fuera de cualquier jornada', () => {
      expect(
        clasificarPasoObservado({
          ...salida,
          ocurrioEn: new Date('2026-09-04T04:00:00.000Z'), // 22:00 local
        }),
      ).toBe('SALIDA');
    });
  });

  describe('anti-passback lógico', () => {
    it('apagado no aplica', () => {
      expect(
        clasificarPasoObservado({
          ...base,
          antiPassbackMin: 0,
          minutosDesdeUltimoPasoMismoSentido: 1,
        }),
      ).toBe('ENTRADA');
    });

    it('encendido, el segundo paso dentro de la ventana no cuenta dos veces', () => {
      expect(
        clasificarPasoObservado({
          ...base,
          antiPassbackMin: 30,
          minutosDesdeUltimoPasoMismoSentido: 2,
        }),
      ).toBe('NINGUNA');
    });

    it('el primer paso del día no tiene con qué compararse', () => {
      expect(
        clasificarPasoObservado({
          ...base,
          antiPassbackMin: 30,
          minutosDesdeUltimoPasoMismoSentido: null,
        }),
      ).toBe('ENTRADA');
    });
  });

  it('sentido desconocido cuenta como presente, sin juicio de puntualidad', () => {
    expect(
      clasificarPasoObservado({
        ...base,
        sentido: 'DESCONOCIDO',
        ocurrioEn: new Date('2026-09-03T14:30:00.000Z'), // 08:30 local
      }),
    ).toBe('ENTRADA');
  });
});
