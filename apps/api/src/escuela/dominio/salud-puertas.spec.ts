import { evaluarSaludPuertas, VENTANA_SILENCIO_MIN } from './salud-puertas';

const AHORA = '2026-09-03T15:00:00.000Z';
const haceMin = (m: number) => new Date(Date.parse(AHORA) - m * 60_000).toISOString();

describe('salud de puertas', () => {
  it('una puerta con pasos recientes está activa', () => {
    const [r] = evaluarSaludPuertas({
      ahora: AHORA,
      puertas: [
        { puertaId: 'p1', nombre: 'Principal', sitioId: 's1', ultimoEventoEn: haceMin(10) },
      ],
    });
    expect(r.estado).toBe('ACTIVA');
    expect(r.minutosSinEventos).toBe(10);
  });

  it('marca silenciosa la puerta muda mientras el plantel sí registra', () => {
    const r = evaluarSaludPuertas({
      ahora: AHORA,
      puertas: [
        { puertaId: 'p1', nombre: 'Principal', sitioId: 's1', ultimoEventoEn: haceMin(5) },
        { puertaId: 'p2', nombre: 'Primaria', sitioId: 's1', ultimoEventoEn: haceMin(600) },
      ],
    });
    expect(r[0].estado).toBe('ACTIVA');
    expect(r[1].estado).toBe('SILENCIOSA');
    expect(r[1].minutosSinEventos).toBe(600);
  });

  it('de noche, con el plantel entero en calma, no alerta de nada', () => {
    const r = evaluarSaludPuertas({
      ahora: AHORA,
      puertas: [
        { puertaId: 'p1', nombre: 'Principal', sitioId: 's1', ultimoEventoEn: haceMin(700) },
        { puertaId: 'p2', nombre: 'Primaria', sitioId: 's1', ultimoEventoEn: haceMin(800) },
      ],
    });
    expect(r.every((x) => x.estado === 'ACTIVA')).toBe(true);
  });

  it('no contagia el silencio entre planteles distintos', () => {
    const r = evaluarSaludPuertas({
      ahora: AHORA,
      puertas: [
        { puertaId: 'p1', nombre: 'Norte', sitioId: 's1', ultimoEventoEn: haceMin(5) },
        { puertaId: 'p2', nombre: 'Sur', sitioId: 's2', ultimoEventoEn: haceMin(900) },
      ],
    });
    expect(r[1].estado).toBe('ACTIVA');
  });

  it('una puerta que nunca vio un paso queda como sin datos', () => {
    const [r] = evaluarSaludPuertas({
      ahora: AHORA,
      puertas: [{ puertaId: 'p1', nombre: 'Nueva', sitioId: 's1', ultimoEventoEn: null }],
    });
    expect(r.estado).toBe('SIN_DATOS');
    expect(r.minutosSinEventos).toBeNull();
  });

  it('justo en el borde de la ventana todavía cuenta como activa', () => {
    const [r] = evaluarSaludPuertas({
      ahora: AHORA,
      puertas: [
        {
          puertaId: 'p1',
          nombre: 'Principal',
          sitioId: 's1',
          ultimoEventoEn: haceMin(VENTANA_SILENCIO_MIN),
        },
      ],
    });
    expect(r.estado).toBe('ACTIVA');
  });

  it('rechaza un «ahora» inválido en vez de calcular basura', () => {
    expect(() => evaluarSaludPuertas({ ahora: 'ayer', puertas: [] })).toThrow();
  });
});
