import {
  CADUCIDAD_MINUTOS,
  ESPERA_TOPE_MS,
  MAX_INTENTOS,
  caducaEn,
  esperaMs,
  estaCaducado,
  resolverDesenlace,
} from './politica-reintento';

const T0 = new Date('2026-09-07T14:00:00.000Z');

describe('politica-reintento', () => {
  it('la espera crece al doble y se topa a los 30 minutos', () => {
    expect(esperaMs(1)).toBe(60_000);
    expect(esperaMs(2)).toBe(120_000);
    expect(esperaMs(3)).toBe(240_000);
    expect(esperaMs(4)).toBe(480_000);
    expect(esperaMs(9)).toBe(ESPERA_TOPE_MS);
    expect(esperaMs(50)).toBe(ESPERA_TOPE_MS);
  });

  it('un envío exitoso queda ENVIADO con la hora y sin error', () => {
    const d = resolverDesenlace({
      tipo: 'BOLETA',
      creadoEn: T0,
      intentos: 3,
      ahora: T0,
      resultado: { ok: true },
    });
    expect(d).toEqual({
      estado: 'ENVIADO',
      proximoIntentoEn: null,
      enviadaEn: T0,
      error: null,
    });
  });

  it('un fallo temporal reprograma; el intento 5 ya es FALLIDO', () => {
    const temporal = { ok: false, error: 'WhatsApp HTTP 503: upstream' };
    const primero = resolverDesenlace({
      tipo: 'BOLETA',
      creadoEn: T0,
      intentos: 1,
      ahora: T0,
      resultado: temporal,
    });
    expect(primero.estado).toBe('PENDIENTE');
    expect(primero.proximoIntentoEn).toEqual(new Date(T0.getTime() + 60_000));
    expect(primero.error).toContain('503');

    const ultimo = resolverDesenlace({
      tipo: 'BOLETA',
      creadoEn: T0,
      intentos: MAX_INTENTOS,
      ahora: T0,
      resultado: temporal,
    });
    expect(ultimo.estado).toBe('FALLIDO');
    expect(ultimo.proximoIntentoEn).toBeNull();
    expect(ultimo.error).toContain(`agotados ${MAX_INTENTOS} intentos`);
  });

  it('un fallo permanente no gasta reintentos: FALLIDO al primero', () => {
    const d = resolverDesenlace({
      tipo: 'BOLETA',
      creadoEn: T0,
      intentos: 1,
      ahora: T0,
      resultado: {
        ok: false,
        permanente: true,
        error: 'WhatsApp: el tipo BOLETA no tiene plantilla aprobada en Meta.',
      },
    });
    expect(d.estado).toBe('FALLIDO');
    expect(d.proximoIntentoEn).toBeNull();
    expect(d.error).toContain('no tiene plantilla');
  });

  it('cada tipo caduca según su urgencia: inasistencia en horas, boleta en días', () => {
    expect(CADUCIDAD_MINUTOS.INASISTENCIA).toBe(240);
    expect(CADUCIDAD_MINUTOS.ENTRADA).toBe(60);
    expect(CADUCIDAD_MINUTOS.BOLETA).toBe(7 * 24 * 60);

    const creado = new Date('2026-09-07T13:00:00.000Z');
    expect(caducaEn('INASISTENCIA', creado)).toEqual(new Date('2026-09-07T17:00:00.000Z'));
    expect(estaCaducado('INASISTENCIA', creado, new Date('2026-09-07T16:59:00Z'))).toBe(false);
    expect(estaCaducado('INASISTENCIA', creado, new Date('2026-09-07T17:00:00Z'))).toBe(true);
    // El mismo instante no caduca una boleta.
    expect(estaCaducado('BOLETA', creado, new Date('2026-09-07T17:00:00Z'))).toBe(false);
  });

  it('no reprograma un reintento para después de la caducidad: lo descarta', () => {
    // Aviso de entrada creado hace 59 minutos: caduca en 1 minuto, y la espera
    // del cuarto intento son 8. Insistir sería mandarlo caducado.
    const creado = new Date(T0.getTime() - 59 * 60_000);
    const d = resolverDesenlace({
      tipo: 'ENTRADA',
      creadoEn: creado,
      intentos: 4,
      ahora: T0,
      resultado: { ok: false, error: 'timeout' },
    });
    expect(d.estado).toBe('DESCARTADO');
    expect(d.error).toContain('caducó antes del siguiente intento');
  });
});
