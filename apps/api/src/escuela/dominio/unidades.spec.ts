import {
  consecuenciaDeMover,
  dondeUnidadPublicada,
  estadoDeUnidad,
  finDelDia,
  insertarEn,
  planDePlantilla,
  validarUnidadesDePlantilla,
  visiblePorUnidad,
} from './unidades';

const ZONA = 'America/Mexico_City';
// Lunes 7 de diciembre de 2026, 10:00 en Puebla (16:00 UTC).
const AHORA = new Date('2026-12-07T16:00:00Z');

describe('estadoDeUnidad', () => {
  it('borrador sin fecha, programada en el futuro y publicada en el pasado', () => {
    expect(estadoDeUnidad({ publicaEn: null }, AHORA)).toBe('BORRADOR');
    expect(estadoDeUnidad({ publicaEn: new Date('2026-12-15T13:00:00Z') }, AHORA)).toBe('PROGRAMADA');
    expect(estadoDeUnidad({ publicaEn: new Date('2026-12-01T13:00:00Z') }, AHORA)).toBe('PUBLICADA');
    expect(estadoDeUnidad({ publicaEn: AHORA }, AHORA)).toBe('PUBLICADA');
  });
});

describe('visibilidad para la familia', () => {
  it('sin unidad se ve; en unidad solo si ya se publicó', () => {
    expect(visiblePorUnidad({ unidadId: null }, AHORA)).toBe(true);
    expect(visiblePorUnidad({ unidadId: 'u1', unidad: { publicaEn: null } }, AHORA)).toBe(false);
    expect(visiblePorUnidad({ unidadId: 'u1', unidad: { publicaEn: new Date('2026-12-20T00:00:00Z') } }, AHORA)).toBe(false);
    expect(visiblePorUnidad({ unidadId: 'u1', unidad: { publicaEn: new Date('2026-12-01T00:00:00Z') } }, AHORA)).toBe(true);
  });

  it('el filtro de Prisma deja pasar sin unidad o unidad publicada hasta ahora', () => {
    expect(dondeUnidadPublicada(AHORA)).toEqual({
      OR: [{ unidadId: null }, { unidad: { publicaEn: { lte: AHORA } } }],
    });
  });
});

describe('insertarEn', () => {
  it('mueve dentro de la lista y acota el índice', () => {
    expect(insertarEn(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b']);
    expect(insertarEn(['a', 'b', 'c'], 'a', 99)).toEqual(['b', 'c', 'a']);
    expect(insertarEn(['a', 'b'], 'x', 1)).toEqual(['a', 'x', 'b']);
    expect(insertarEn(['a', 'b'], 'x', -5)).toEqual(['x', 'a', 'b']);
  });
});

describe('finDelDia', () => {
  it('23:59:59.999 hora de Puebla', () => {
    expect(finDelDia(new Date('2026-12-18T18:00:00Z'), ZONA).toISOString()).toBe('2026-12-19T05:59:59.999Z');
  });
});

describe('consecuenciaDeMover', () => {
  const unidad2 = {
    id: 'u2',
    iniciaEn: new Date('2026-12-15T06:00:00Z'),
    terminaEn: new Date('2026-12-18T18:00:00Z'),
    publicaEn: new Date('2026-12-15T13:00:00Z'),
  };

  it('la fecha fuera de la unidad se ajusta a su último día (el ejemplo del boceto)', () => {
    const r = consecuenciaDeMover(
      { venceEn: new Date('2027-01-12T05:59:00Z'), unidadId: 'u3' },
      { publicaEn: null },
      unidad2,
      AHORA,
      ZONA,
    );
    expect(r.nuevaFecha?.toISOString()).toBe('2026-12-19T05:59:59.999Z');
    expect(r.visibilidad).toBe('IGUAL'); // borrador → programada: la familia sigue sin verla
  });

  it('dentro de las fechas no cambia nada', () => {
    const r = consecuenciaDeMover(
      { venceEn: new Date('2026-12-17T05:59:00Z'), unidadId: null },
      null,
      unidad2,
      AHORA,
      ZONA,
    );
    expect(r.nuevaFecha).toBeNull();
    expect(r.visibilidad).toBe('SE_OCULTA');
  });

  it('sin fecha de entrega no se inventa una; salir de un borrador la muestra', () => {
    const r = consecuenciaDeMover({ venceEn: null, unidadId: 'u3' }, { publicaEn: null }, null, AHORA, ZONA);
    expect(r).toEqual({ nuevaFecha: null, visibilidad: 'SE_MUESTRA' });
  });
});

describe('plantilla', () => {
  it('valida nombres, repetidos y que los % no pasen de 100', () => {
    expect(validarUnidadesDePlantilla([])).toEqual({ ok: false, error: 'La plantilla necesita al menos una unidad.' });
    expect(validarUnidadesDePlantilla([{ titulo: ' ' }])).toMatchObject({ ok: false });
    expect(validarUnidadesDePlantilla([{ titulo: 'A' }, { titulo: 'a' }])).toMatchObject({ ok: false });
    expect(validarUnidadesDePlantilla([{ titulo: 'A', pesoPct: 60 }, { titulo: 'B', pesoPct: 50 }])).toEqual({
      ok: false,
      error: 'Los porcentajes suman 110 %; no pueden pasar de 100 %.',
    });
    expect(validarUnidadesDePlantilla([{ titulo: ' Números ', pesoPct: '30' }, { titulo: 'Fracciones' }])).toEqual({
      ok: true,
      unidades: [
        { titulo: 'Números', pesoPct: 30, semanas: null },
        { titulo: 'Fracciones', pesoPct: null, semanas: null },
      ],
    });
  });

  it('empata por posición, crea las que faltan y no borra las que sobran', () => {
    const plan = planDePlantilla(
      [
        { id: 'a', titulo: 'Uno', pesoPct: null },
        { id: 'b', titulo: 'Dos', pesoPct: null },
        { id: 'c', titulo: 'Extra del maestro', pesoPct: 10 },
      ],
      [
        { titulo: 'Números con signo', pesoPct: 30, semanas: null },
        { titulo: 'Fracciones', pesoPct: 30, semanas: null },
      ],
    );
    expect(plan.crear).toEqual([]);
    expect(plan.actualizar).toEqual([
      { id: 'a', titulo: 'Números con signo', pesoPct: 30, orden: 0 },
      { id: 'b', titulo: 'Fracciones', pesoPct: 30, orden: 1 },
      { id: 'c', titulo: 'Extra del maestro', pesoPct: 10, orden: 2 },
    ]);
    const plan2 = planDePlantilla([], [{ titulo: 'Única', pesoPct: null, semanas: 2 }]);
    expect(plan2.crear).toEqual([{ titulo: 'Única', pesoPct: null, orden: 0 }]);
  });
});
