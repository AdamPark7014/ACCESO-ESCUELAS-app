import {
  claveDeMateria,
  cursosVigentesDe,
  derivarCatalogoDeMaterias,
  docenteVigente,
  parejasSospechosas,
  puntosMaximosRubrica,
  tutorPuedeEntregar,
  validarVigencia,
} from './lms';

describe('lms dominio', () => {
  describe('puntosMaximosRubrica', () => {
    it('suma los maxPuntos de cada criterio', () => {
      expect(
        puntosMaximosRubrica([
          { maxPuntos: 40 },
          { maxPuntos: 30 },
          { maxPuntos: 30 },
        ]),
      ).toBe(100);
    });

    it('devuelve 0 sin criterios', () => {
      expect(puntosMaximosRubrica([])).toBe(0);
    });
  });

  describe('tutorPuedeEntregar', () => {
    it('permite a no-tutor sin mirar relación', () => {
      expect(
        tutorPuedeEntregar({ rol: 'DOCENTE', tutorId: null, relacionExiste: false }),
      ).toEqual({ ok: true });
    });

    it('niega si el tutor entrega por un alumno ajeno', () => {
      expect(
        tutorPuedeEntregar({
          rol: 'TUTOR',
          tutorId: 'tutor-1',
          relacionExiste: false,
        }),
      ).toEqual({ ok: false, codigo: 'ALUMNO_NO_VINCULADO' });
    });

    it('permite si hay RelacionTutorAlumno', () => {
      expect(
        tutorPuedeEntregar({
          rol: 'TUTOR',
          tutorId: 'tutor-1',
          relacionExiste: true,
        }),
      ).toEqual({ ok: true });
    });

    it('niega tutor sin expediente', () => {
      expect(
        tutorPuedeEntregar({
          rol: 'TUTOR',
          tutorId: null,
          relacionExiste: true,
        }),
      ).toEqual({ ok: false, codigo: 'TUTOR_SIN_EXPEDIENTE' });
    });
  });
});

// ══════════════════════════════════════════════════════════════════════════
// S3-ACADEMICO
// ══════════════════════════════════════════════════════════════════════════

describe('vigencia del docente', () => {
  const marzo = new Date('2027-03-01T08:00:00.000Z');
  const mayo = new Date('2027-05-01T08:00:00.000Z');
  const abril = new Date('2027-04-01T08:00:00.000Z');

  it('sin `hasta` sigue dando el curso', () => {
    expect(docenteVigente({ desde: marzo, hasta: null }, mayo)).toBe(true);
  });

  it('la suplente de marzo deja de ver el grupo en mayo', () => {
    const suplencia = { desde: marzo, hasta: new Date('2027-04-30T00:00:00.000Z') };
    expect(docenteVigente(suplencia, abril)).toBe(true);
    expect(docenteVigente(suplencia, mayo)).toBe(false);
  });

  it('`hasta` es exclusivo: el día que se pone ya no ve nada', () => {
    const corte = new Date('2027-05-01T00:00:00.000Z');
    expect(docenteVigente({ desde: marzo, hasta: corte }, corte)).toBe(false);
  });

  it('una asignación que aún no empieza no cuenta', () => {
    expect(docenteVigente({ desde: mayo, hasta: null }, marzo)).toBe(false);
  });

  it('cursosVigentesDe deja fuera las vencidas y no repite', () => {
    const asignaciones = [
      { cursoId: 'c1', usuarioId: 'u1', desde: marzo, hasta: null },
      { cursoId: 'c1', usuarioId: 'u1', desde: marzo, hasta: null },
      { cursoId: 'c2', usuarioId: 'u1', desde: marzo, hasta: new Date('2027-04-01T00:00:00.000Z') },
      { cursoId: 'c3', usuarioId: 'u2', desde: marzo, hasta: null },
    ];
    expect(cursosVigentesDe(asignaciones, 'u1', mayo)).toEqual(['c1']);
  });

  it('rechaza una vigencia que termina antes de empezar', () => {
    expect(validarVigencia(mayo, marzo)).toMatchObject({ ok: false, codigo: 'FECHAS_INVERTIDAS' });
    expect(validarVigencia(marzo, mayo)).toEqual({ ok: true });
    expect(validarVigencia(marzo, null)).toEqual({ ok: true });
  });
});

describe('catálogo de materias derivado de los nombres de curso', () => {
  it('pliega mayúsculas, acentos y espacios de sobra', () => {
    expect(claveDeMateria('  MATEMÁTICAS  ')).toBe('matematicas');
    expect(claveDeMateria('Matemáticas')).toBe(claveDeMateria('matematicas'));
    expect(claveDeMateria('Formación Cívica y Ética')).toBe('formacion civica y etica');
  });

  it('NO pliega los romanos: «Matemáticas II» es otra materia', () => {
    expect(claveDeMateria('Matemáticas II')).not.toBe(claveDeMateria('Matemáticas'));
  });

  it('agrupa los cursos del plantel en una materia por nombre', () => {
    const catalogo = derivarCatalogoDeMaterias([
      { id: 'c1', nombre: 'Matemáticas' },
      { id: 'c2', nombre: 'matemáticas' },
      { id: 'c3', nombre: 'Español' },
    ]);

    expect(catalogo.materias).toHaveLength(2);
    const mate = catalogo.materias.find((m) => m.clave === 'matematicas');
    expect(mate?.cursoIds.sort()).toEqual(['c1', 'c2']);
    expect(mate?.variantes.sort()).toEqual(['Matemáticas', 'matemáticas']);
  });

  it('un curso sin nombre se aparta en vez de crear una materia vacía', () => {
    const catalogo = derivarCatalogoDeMaterias([
      { id: 'c1', nombre: '   ' },
      { id: 'c2', nombre: 'Química' },
    ]);
    expect(catalogo.cursosSinNombre).toEqual(['c1']);
    expect(catalogo.materias).toHaveLength(1);
  });

  it('reporta las candidatas a estar escritas de dos formas, pero no las fusiona', () => {
    const catalogo = derivarCatalogoDeMaterias([
      { id: 'c1', nombre: 'Matemáticas' },
      { id: 'c2', nombre: 'Matemáticas 1o' },
    ]);

    expect(catalogo.materias).toHaveLength(2);
    expect(catalogo.sospechosas).toEqual([
      {
        claveCorta: 'matematicas',
        claveLarga: 'matematicas 1o',
        nombreCorto: 'Matemáticas',
        nombreLargo: 'Matemáticas 1o',
        motivo: 'UNA_ES_PREFIJO_DE_LA_OTRA',
      },
    ]);
  });

  it('«Español» y «Español II» salen como sospechosas, no como una sola', () => {
    const pares = parejasSospechosas([
      { clave: 'espanol', nombre: 'Español' },
      { clave: 'espanol ii', nombre: 'Español II' },
      { clave: 'quimica', nombre: 'Química' },
    ]);
    expect(pares).toHaveLength(1);
    expect(pares[0]?.nombreLargo).toBe('Español II');
  });
});
