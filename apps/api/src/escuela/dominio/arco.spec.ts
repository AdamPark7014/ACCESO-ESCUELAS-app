import {
  DIAS_EJECUCION_ARCO,
  DIAS_PRORROGA_ARCO,
  DIAS_RESPUESTA_ARCO,
  relojArco,
  soloFecha,
  sumarDiasNaturales,
} from './arco';

describe('relojArco', () => {
  const recibidaEn = '2026-03-01T12:00:00.000Z';

  it('vence respuesta a 20 días naturales desde recepción (fecha congelada)', () => {
    const r = relojArco({
      recibidaEn,
      ahora: '2026-03-05T08:00:00.000Z',
    });
    expect(r.venceRespuesta).toBe(sumarDiasNaturales(recibidaEn, DIAS_RESPUESTA_ARCO));
    expect(r.venceRespuesta).toBe('2026-03-21');
    expect(r.venceEjecucion).toBeNull();
    expect(r.enRiesgo).toBe(false);
  });

  it('prórroga única suma 10 días al plazo original, no a la fecha del aviso', () => {
    const r = relojArco({
      recibidaEn,
      ahora: '2026-03-18T00:00:00.000Z',
      prorrogaUsada: true,
    });
    expect(r.venceRespuesta).toBe(
      sumarDiasNaturales(
        sumarDiasNaturales(recibidaEn, DIAS_RESPUESTA_ARCO),
        DIAS_PRORROGA_ARCO,
      ),
    );
    expect(r.venceRespuesta).toBe('2026-03-31');
  });

  it('en riesgo cuando faltan ≤5 días para responder', () => {
    const r = relojArco({
      recibidaEn,
      ahora: '2026-03-17T00:00:00.000Z',
    });
    expect(soloFecha(r.venceRespuesta)).toBe('2026-03-21');
    expect(r.enRiesgo).toBe(true);
  });

  it('en riesgo si ya venció el plazo de respuesta', () => {
    const r = relojArco({
      recibidaEn,
      ahora: '2026-03-25T00:00:00.000Z',
    });
    expect(r.enRiesgo).toBe(true);
  });

  it('vence ejecución a 15 días desde la concesión', () => {
    const respondidaEn = '2026-03-10T15:00:00.000Z';
    const r = relojArco({
      recibidaEn,
      ahora: '2026-03-12T00:00:00.000Z',
      respondidaEn,
      concedida: true,
    });
    expect(r.venceEjecucion).toBe(sumarDiasNaturales(respondidaEn, DIAS_EJECUCION_ARCO));
    expect(r.venceEjecucion).toBe('2026-03-25');
    expect(r.enRiesgo).toBe(false);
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
