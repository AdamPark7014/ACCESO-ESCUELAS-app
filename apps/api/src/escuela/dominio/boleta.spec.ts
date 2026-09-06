import {
  CALIFICACION_APROBATORIA,
  CALIFICACION_MAXIMA,
  CALIFICACION_MINIMA,
  armarSnapshot,
  boletasVisiblesParaTutor,
  claveDePeriodo,
  esAprobatoria,
  esClavePeriodoCanonica,
  pesosEquitativos,
  promedioDePeriodo,
  promedioFinalPonderado,
  promedioParcialPonderado,
  puedeCapturarseEn,
  tramosDelCiclo,
  validarCalificacion,
  veredictoPesos,
} from './boleta';

describe('boleta / calificaciones', () => {
  it('el snapshot incluye nombre del curso y valor', () => {
    const snapshot = armarSnapshot([
      {
        cursoId: 'c1',
        cursoNombre: 'Matemáticas',
        valor: 9.5,
        comentario: 'Excelente',
      },
      {
        cursoId: 'c2',
        cursoNombre: 'Español',
        valor: 8,
      },
    ]);

    expect(snapshot).toEqual([
      {
        cursoId: 'c1',
        cursoNombre: 'Matemáticas',
        valor: 9.5,
        comentario: 'Excelente',
      },
      {
        cursoId: 'c2',
        cursoNombre: 'Español',
        valor: 8,
        comentario: '',
      },
    ]);
    expect(snapshot[0].cursoNombre).toBe('Matemáticas');
    expect(snapshot[0].valor).toBe(9.5);
  });

  it('oculta boletas no publicadas al tutor', () => {
    const boletas = [
      { id: 'b1', publicada: false, periodo: 'P1' },
      { id: 'b2', publicada: true, periodo: 'P1' },
      { id: 'b3', publicada: false, periodo: 'P2' },
    ];

    const visibles = boletasVisiblesParaTutor(boletas);

    expect(visibles).toHaveLength(1);
    expect(visibles[0].id).toBe('b2');
    expect(visibles.every((b) => b.publicada)).toBe(true);
  });
});

// ══════════════════════════════════════════════════════════════════════════
// S3-ACADEMICO
// ══════════════════════════════════════════════════════════════════════════

describe('la escala del colegio', () => {
  /**
   * Estos valores son un espejo de `apps/web/lib/api.ts`. Si alguien los
   * cambia en un lado y no en el otro, esta prueba no lo detecta —pero el
   * comentario del dominio dice dónde está el otro lado—. Lo que sí se prueba
   * es que el API deja de aceptar cualquier número, que antes era el agujero.
   */
  it('la escala es la que ya usan las pantallas, no otra', () => {
    expect([CALIFICACION_MINIMA, CALIFICACION_MAXIMA, CALIFICACION_APROBATORIA]).toEqual([
      0, 100, 60,
    ]);
  });

  it('aprueba a partir del mínimo aprobatorio, no por encima', () => {
    expect(esAprobatoria(CALIFICACION_APROBATORIA)).toBe(true);
    expect(esAprobatoria(CALIFICACION_APROBATORIA - 0.1)).toBe(false);
  });

  it('acepta la coma decimal, que en México se teclea tanto como el punto', () => {
    expect(validarCalificacion('8,5')).toEqual({ ok: true, valor: 8.5 });
  });

  it('rechaza lo que está fuera de escala y lo que no es número', () => {
    expect(validarCalificacion(250)).toMatchObject({ ok: false, codigo: 'FUERA_DE_ESCALA' });
    expect(validarCalificacion(-1)).toMatchObject({ ok: false, codigo: 'FUERA_DE_ESCALA' });
    expect(validarCalificacion('aprobado')).toMatchObject({ ok: false, codigo: 'NO_ES_NUMERO' });
  });
});

describe('pesos de los periodos', () => {
  const p = (nombre: string, peso: number) => ({ id: nombre, nombre, peso });

  it('dos mitades cuadran', () => {
    expect(veredictoPesos([p('T1', 0.5), p('T2', 0.5)])).toMatchObject({ cuadra: true, suma: 1 });
  });

  it('tres tercios de tres decimales cuadran dentro de la tolerancia de la columna', () => {
    // 0.333 × 3 = 0.999. `peso` es Decimal(4,3): exigir el 1 clavado volvería
    // imposible el caso más común que existe.
    const v = veredictoPesos([p('T1', 0.333), p('T2', 0.333), p('T3', 0.333)]);
    expect(v.suma).toBe(0.999);
    expect(v.cuadra).toBe(true);
  });

  it('dos de tres trimestres NO cuadran, y dice cuánto falta', () => {
    const v = veredictoPesos([p('T1', 0.333), p('T2', 0.333)]);
    expect(v.cuadra).toBe(false);
    expect(v.faltante).toBeCloseTo(0.334, 3);
  });

  it('un ciclo sin periodos nunca cuadra', () => {
    expect(veredictoPesos([])).toMatchObject({ cuadra: false, periodos: 0 });
  });

  it('marca los pesos imposibles aparte del redondeo', () => {
    const v = veredictoPesos([p('T1', 1.5), p('T2', -0.5)]);
    expect(v.invalidos.map((x) => x.nombre)).toEqual(['T1', 'T2']);
  });

  it('el reparto equitativo suma 1 exacto: el sobrante se va al último', () => {
    expect(pesosEquitativos(3)).toEqual([0.333, 0.333, 0.334]);
    expect(pesosEquitativos(3).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    expect(pesosEquitativos(4)).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(pesosEquitativos(0)).toEqual([]);
  });
});

describe('el promedio se deriva', () => {
  it('el promedio del periodo es la media de lo capturado', () => {
    expect(promedioDePeriodo([{ valor: 90 }, { valor: 80 }, { valor: 85 }])).toBe(85);
  });

  it('sin calificaciones no hay promedio, y eso no es un cero', () => {
    expect(promedioDePeriodo([])).toBeNull();
  });

  const tramo = (nombre: string, peso: number, promedio: number | null) => ({
    periodoId: nombre,
    nombre,
    peso,
    promedio,
  });

  it('la final pondera por peso, no promedia los promedios', () => {
    const r = promedioFinalPonderado([
      tramo('T1', 0.25, 60),
      tramo('T2', 0.25, 60),
      tramo('T3', 0.5, 100),
    ]);
    // Media simple daría 73.3; ponderada da 80.
    expect(r).toMatchObject({ ok: true, promedio: 80, aprobado: true });
  });

  it('SE NIEGA a dar la final si los pesos no suman 1', () => {
    const r = promedioFinalPonderado([tramo('T1', 0.333, 90), tramo('T2', 0.333, 90)]);
    expect(r).toMatchObject({ ok: false, codigo: 'PESOS_NO_SUMAN_UNO' });
    // Y no se normaliza en silencio: no hay número que devolver.
    expect(r).not.toHaveProperty('promedio');
  });

  it('se niega también si falta el promedio de un periodo', () => {
    const r = promedioFinalPonderado([tramo('T1', 0.5, 90), tramo('T2', 0.5, null)]);
    expect(r).toMatchObject({ ok: false, codigo: 'PERIODOS_SIN_PROMEDIO' });
  });

  it('sin periodos dados de alta lo dice, en vez de devolver 0', () => {
    expect(promedioFinalPonderado([])).toMatchObject({ ok: false, codigo: 'SIN_PERIODOS' });
  });

  it('el parcial sí contesta a media marcha, y confiesa sobre cuánto peso va', () => {
    const r = promedioParcialPonderado([
      tramo('T1', 0.333, 90),
      tramo('T2', 0.333, 60),
      tramo('T3', 0.334, null),
    ]);
    expect(r.promedio).toBe(75);
    expect(r.pesoCubierto).toBeCloseTo(0.666, 3);
    expect(r.esParcial).toBe(true);
  });

  it('el parcial es null si no hay nada capturado', () => {
    expect(promedioParcialPonderado([tramo('T1', 0.5, null)]).promedio).toBeNull();
  });
});

describe('la clave del periodo', () => {
  it('reconoce la forma que ya pinta la web', () => {
    expect(esClavePeriodoCanonica('2026-T1')).toBe(true);
    expect(esClavePeriodoCanonica('2026-B3')).toBe(true);
    expect(claveDePeriodo(2026, 'T', 2)).toBe('2026-T2');
  });

  it('«2do bimestre» no es una clave canónica', () => {
    expect(esClavePeriodoCanonica('2do bimestre')).toBe(false);
    expect(esClavePeriodoCanonica('B2')).toBe(false);
  });

  it('trocea el ciclo en tramos consecutivos y sin huecos', () => {
    const tramos = tramosDelCiclo(
      new Date('2026-08-17T00:00:00.000Z'),
      new Date('2027-07-10T00:00:00.000Z'),
      3,
    );
    expect(tramos).toHaveLength(3);
    expect(tramos[0]?.termina.getTime()).toBe(tramos[1]?.inicia.getTime());
    expect(tramos[2]?.termina.toISOString()).toBe('2027-07-10T00:00:00.000Z');
  });
});

describe('captura contra el catálogo', () => {
  it('sin periodo en el catálogo, la cadena se rechaza', () => {
    expect(puedeCapturarseEn(null)).toMatchObject({
      ok: false,
      codigo: 'PERIODO_DESCONOCIDO',
    });
  });

  it('con el periodo cerrado ya no se captura', () => {
    expect(
      puedeCapturarseEn({ nombre: '2026-T1', cerradoEn: new Date('2027-01-10') }),
    ).toMatchObject({ ok: false, codigo: 'PERIODO_CERRADO' });
  });

  it('abierto, se puede', () => {
    expect(puedeCapturarseEn({ nombre: '2026-T1', cerradoEn: null })).toEqual({ ok: true });
  });
});
