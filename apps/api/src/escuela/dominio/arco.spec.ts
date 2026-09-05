import {
  DIAS_EJECUCION_ARCO,
  DIAS_PRORROGA_ARCO,
  DIAS_RESPUESTA_ARCO,
  diasHabilesEntre,
  esHabil,
  relojArco,
  soloFecha,
  sumarDiasHabiles,
  sumarDiasNaturales,
} from './arco';

describe('días hábiles', () => {
  it('el sábado y el domingo no son hábiles', () => {
    expect(esHabil('2026-03-06')).toBe(true); // viernes
    expect(esHabil('2026-03-07')).toBe(false); // sábado
    expect(esHabil('2026-03-08')).toBe(false); // domingo
    expect(esHabil('2026-03-09')).toBe(true); // lunes
  });

  it('sumar un día hábil a un viernes cae en lunes', () => {
    expect(sumarDiasHabiles('2026-03-06', 1)).toBe('2026-03-09');
  });

  it('cuenta hábiles con signo: negativo si la meta ya quedó atrás', () => {
    expect(diasHabilesEntre('2026-03-06', '2026-03-09')).toBe(1);
    expect(diasHabilesEntre('2026-03-09', '2026-03-06')).toBe(-1);
    expect(diasHabilesEntre('2026-03-09', '2026-03-09')).toBe(0);
  });

  it('rechaza días negativos en lugar de retroceder en silencio', () => {
    expect(() => sumarDiasHabiles('2026-03-09', -1)).toThrow();
  });
});

describe('relojArco', () => {
  const recibidaEn = '2026-03-01T12:00:00.000Z';

  it('vence respuesta a 20 días hábiles desde recepción (fecha congelada)', () => {
    const r = relojArco({
      recibidaEn,
      ahora: '2026-03-05T08:00:00.000Z',
    });
    expect(r.venceRespuesta).toBe(sumarDiasHabiles(recibidaEn, DIAS_RESPUESTA_ARCO));
    expect(r.venceRespuesta).toBe('2026-03-27');
    expect(r.venceEjecucion).toBeNull();
    expect(r.enRiesgo).toBe(false);
  });

  it('el plazo hábil es más largo que el natural y nunca vence en fin de semana', () => {
    // Regresión: contar naturales daba 2026-03-21, que además era domingo.
    // La ley cuenta hábiles (art. 2 fr. VIII).
    const natural = sumarDiasNaturales(recibidaEn, DIAS_RESPUESTA_ARCO);
    const r = relojArco({ recibidaEn, ahora: '2026-03-05T08:00:00.000Z' });
    expect(natural).toBe('2026-03-21');
    expect(r.venceRespuesta > natural).toBe(true);
    expect(esHabil(r.venceRespuesta)).toBe(true);
  });

  it('la prórroga única dura un periodo igual y cuelga del plazo original', () => {
    const r = relojArco({
      recibidaEn,
      ahora: '2026-03-18T00:00:00.000Z',
      prorrogaUsada: true,
    });
    expect(DIAS_PRORROGA_ARCO).toBe(DIAS_RESPUESTA_ARCO);
    expect(r.venceRespuesta).toBe(
      sumarDiasHabiles(sumarDiasHabiles(recibidaEn, DIAS_RESPUESTA_ARCO), DIAS_PRORROGA_ARCO),
    );
    expect(r.venceRespuesta).toBe('2026-04-24');
  });

  it('en riesgo cuando faltan ≤5 días hábiles para responder', () => {
    const r = relojArco({
      recibidaEn,
      ahora: '2026-03-20T00:00:00.000Z',
    });
    expect(soloFecha(r.venceRespuesta)).toBe('2026-03-27');
    expect(r.enRiesgo).toBe(true);
  });

  it('no está en riesgo si aún faltan más de 5 hábiles', () => {
    const r = relojArco({
      recibidaEn,
      ahora: '2026-03-17T00:00:00.000Z',
    });
    expect(r.enRiesgo).toBe(false);
  });

  it('en riesgo si ya venció el plazo de respuesta', () => {
    const r = relojArco({
      recibidaEn,
      ahora: '2026-04-02T00:00:00.000Z',
    });
    expect(r.enRiesgo).toBe(true);
  });

  it('vence ejecución a 15 días hábiles desde la concesión', () => {
    const respondidaEn = '2026-03-10T15:00:00.000Z';
    const r = relojArco({
      recibidaEn,
      ahora: '2026-03-12T00:00:00.000Z',
      respondidaEn,
      concedida: true,
    });
    expect(r.venceEjecucion).toBe(sumarDiasHabiles(respondidaEn, DIAS_EJECUCION_ARCO));
    expect(r.venceEjecucion).toBe('2026-03-31');
    expect(r.enRiesgo).toBe(false);
  });

  it('una solicitud ya ejecutada sale del reloj y deja de estar en riesgo', () => {
    // Regresión: el reloj solo miraba respondidaEn, así que un trámite
    // cumplido seguía apareciendo «en riesgo» para siempre y el tablero de la
    // escuela acumulaba urgencias que ya nadie tenía que atender.
    const vencido = {
      recibidaEn,
      ahora: '2026-06-01T00:00:00.000Z',
      respondidaEn: '2026-03-10T15:00:00.000Z',
      concedida: true,
    };
    expect(relojArco(vencido).enRiesgo).toBe(true);
    expect(relojArco({ ...vencido, ejecutadaEn: '2026-03-12T10:00:00.000Z' }).enRiesgo).toBe(
      false,
    );
  });

  it('sin concesión no hay venceEjecucion aunque haya respondidaEn', () => {
    const r = relojArco({
      recibidaEn,
      ahora: '2026-03-12T00:00:00.000Z',
      respondidaEn: '2026-03-10T15:00:00.000Z',
      concedida: false,
    });
    expect(r.venceEjecucion).toBeNull();
    expect(r.enRiesgo).toBe(false);
  });
});

/**
 * El plazo se cuenta desde el día del PLANTEL. Antes se contaba desde el día
 * UTC, y para todo lo presentado después de las 18:00 de México eso regalaba
 * un día que la ley no da.
 */
describe('el reloj arranca en el día de México, no en el de Greenwich', () => {
  it('una solicitud de las 19:30 se recibe HOY, no mañana', () => {
    // Martes 1 de septiembre, 19:30 en México = miércoles 2, 01:30 en UTC.
    const recibida = new Date('2026-09-02T01:30:00Z');
    expect(soloFecha(recibida)).toBe('2026-09-01');
  });

  it('y por eso vence un día antes de lo que decía', () => {
    const recibida = new Date('2026-09-02T01:30:00Z');
    const reloj = relojArco({ recibidaEn: recibida, ahora: new Date('2026-09-05T18:00:00Z') });
    // 20 hábiles desde el martes 1: el 29, no el 30.
    expect(reloj.venceRespuesta).toBe('2026-09-29');
  });

  it('antes del mediodía no cambia nada: es el mismo día en las dos zonas', () => {
    expect(soloFecha(new Date('2026-09-02T15:00:00Z'))).toBe('2026-09-02');
  });

  it('una fecha suelta se respeta tal cual, no tiene hora que convertir', () => {
    expect(soloFecha('2026-09-01')).toBe('2026-09-01');
  });
});
