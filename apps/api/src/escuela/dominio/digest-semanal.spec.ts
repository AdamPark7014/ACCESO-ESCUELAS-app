import {
  armarDigestSemanal,
  claveDigest,
  lunesDeLaSemana,
  promedioDe,
  type HijoParaDigest,
} from './digest-semanal';

describe('lunesDeLaSemana', () => {
  it('un lunes se queda en sí mismo', () => {
    expect(lunesDeLaSemana('2026-09-07')).toBe('2026-09-07'); // lun
  });

  it('un domingo apunta al lunes anterior', () => {
    expect(lunesDeLaSemana('2026-09-06')).toBe('2026-08-31'); // dom → lun 31 ago
  });

  it('un miércoles apunta al lunes de esa semana', () => {
    expect(lunesDeLaSemana('2026-09-09')).toBe('2026-09-07');
  });
});

describe('claveDigest', () => {
  it('es estable dentro de la misma semana', () => {
    expect(claveDigest('t1', '2026-09-08')).toBe(claveDigest('t1', '2026-09-10'));
  });

  it('cambia de semana a semana', () => {
    expect(claveDigest('t1', '2026-09-07')).not.toBe(claveDigest('t1', '2026-09-14'));
  });
});

describe('promedioDe', () => {
  it('lista vacía → null, no cero', () => {
    expect(promedioDe([])).toBeNull();
  });

  it('promedia', () => {
    expect(promedioDe([80, 100])).toBe(90);
  });
});

describe('armarDigestSemanal', () => {
  it('sin hijos no encola', () => {
    expect(armarDigestSemanal([])).toBeNull();
  });

  it('un hijo con las tres cifras', () => {
    const r = armarDigestSemanal([
      {
        nombre: 'Ana',
        faltas: 3,
        faltasTipicasDelGrupo: 1,
        promedio: 82.4,
        entregasPendientes: 2,
      },
    ]);
    expect(r).not.toBeNull();
    expect(r!.titulo).toMatch(/Resumen semanal/i);
    expect(r!.alumnoPrincipal).toBe('Ana');
    expect(r!.cuerpo).toContain('Ana: 3 faltas (salón 1)');
    expect(r!.cuerpo).toContain('promedio 82');
    expect(r!.cuerpo).toContain('2 entregas pendientes');
    expect(r!.cuerpo).not.toMatch(/\n/);
  });

  it('cero faltas y al día se dicen, no se callan', () => {
    const r = armarDigestSemanal([
      {
        nombre: 'Luis',
        faltas: 0,
        faltasTipicasDelGrupo: null,
        promedio: null,
        entregasPendientes: 0,
      },
    ]);
    expect(r!.cuerpo).toContain('sin faltas');
    expect(r!.cuerpo).toContain('sin califs aún');
    expect(r!.cuerpo).toContain('al día en entregas');
  });

  it('varios hijos van en una sola línea', () => {
    const r = armarDigestSemanal([
      {
        nombre: 'Ana',
        faltas: 1,
        faltasTipicasDelGrupo: null,
        promedio: 90,
        entregasPendientes: 0,
      },
      {
        nombre: 'Luis',
        faltas: 0,
        faltasTipicasDelGrupo: 0,
        promedio: 70,
        entregasPendientes: 1,
      },
    ]);
    expect(r!.cuerpo).toContain('Ana:');
    expect(r!.cuerpo).toContain('Luis:');
    expect(r!.cuerpo).toContain(' · ');
  });
});

describe('HijoParaDigest tipado', () => {
  it('acepta la forma mínima', () => {
    const h: HijoParaDigest = {
      nombre: 'X',
      faltas: 0,
      faltasTipicasDelGrupo: null,
      promedio: null,
      entregasPendientes: 0,
    };
    expect(h.nombre).toBe('X');
  });
});
