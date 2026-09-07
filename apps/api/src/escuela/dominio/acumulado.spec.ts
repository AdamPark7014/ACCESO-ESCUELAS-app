import {
  acumularAlumno,
  diasDelRango,
  diasHabilesDe,
  esFinDeSemana,
  estaJustificado,
  modaDeFaltas,
  MINIMO_ALUMNOS_PARA_COMPARAR,
  type AlumnoParaAcumular,
  type DiaNoLaborableRef,
} from './acumulado';

/* Semana de referencia: lunes 2026-08-31 a viernes 2026-09-04, con el fin de
   semana pegado por delante y por detrás para que las pruebas lo pisen. */

const alumno = (parcial: Partial<AlumnoParaAcumular> = {}): AlumnoParaAcumular => ({
  alumnoId: 'a1',
  nivel: 'PRIMARIA',
  grupoId: 'g1',
  diasConEntrada: [],
  diasConRetardo: [],
  justificantes: [],
  ...parcial,
});

describe('diasDelRango', () => {
  it('incluye los dos extremos', () => {
    expect(diasDelRango('2026-08-31', '2026-09-02')).toEqual([
      '2026-08-31',
      '2026-09-01',
      '2026-09-02',
    ]);
  });

  it('un solo día devuelve ese día', () => {
    expect(diasDelRango('2026-09-02', '2026-09-02')).toEqual(['2026-09-02']);
  });

  it('un rango invertido no devuelve nada, no explota', () => {
    expect(diasDelRango('2026-09-05', '2026-09-01')).toEqual([]);
  });

  it('cruza el cambio de horario sin saltar ni repetir un día', () => {
    // México movía el reloj a finales de octubre. Anclar a mediodía UTC es lo
    // que impide el clásico 25-26-26-28.
    const dias = diasDelRango('2026-10-24', '2026-10-28');
    expect(dias).toEqual([
      '2026-10-24',
      '2026-10-25',
      '2026-10-26',
      '2026-10-27',
      '2026-10-28',
    ]);
  });

  it('tiene tope: un rango absurdo no cuelga el proceso', () => {
    expect(diasDelRango('2020-01-01', '2030-01-01')).toHaveLength(400);
  });
});

describe('esFinDeSemana', () => {
  it('sábado y domingo sí; el resto no', () => {
    expect(esFinDeSemana('2026-09-05')).toBe(true); // sábado
    expect(esFinDeSemana('2026-09-06')).toBe(true); // domingo
    expect(esFinDeSemana('2026-09-04')).toBe(false); // viernes
    expect(esFinDeSemana('2026-08-31')).toBe(false); // lunes
  });
});

describe('diasHabilesDe', () => {
  it('quita los fines de semana', () => {
    expect(diasHabilesDe('2026-08-31', '2026-09-06', 'PRIMARIA', [])).toEqual([
      '2026-08-31',
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
    ]);
  });

  it('un día no laborable sin nivel cierra para todos', () => {
    const dias: DiaNoLaborableRef[] = [{ fecha: '2026-09-02', nivel: null }];
    expect(diasHabilesDe('2026-08-31', '2026-09-04', 'PRIMARIA', dias)).not.toContain(
      '2026-09-02',
    );
    expect(diasHabilesDe('2026-08-31', '2026-09-04', 'SECUNDARIA', dias)).not.toContain(
      '2026-09-02',
    );
  });

  it('un día no laborable de un nivel NO le quita el día a los demás', () => {
    // El consejo técnico de preescolar no es festivo de secundaria. Contarlo
    // como cerrado para todos regalaría un día hábil a media escuela.
    const dias: DiaNoLaborableRef[] = [{ fecha: '2026-09-02', nivel: 'PREESCOLAR' }];
    expect(diasHabilesDe('2026-08-31', '2026-09-04', 'PREESCOLAR', dias)).not.toContain(
      '2026-09-02',
    );
    expect(diasHabilesDe('2026-08-31', '2026-09-04', 'SECUNDARIA', dias)).toContain(
      '2026-09-02',
    );
  });
});

describe('estaJustificado', () => {
  it('los extremos del justificante entran', () => {
    const j = [{ desde: '2026-09-01', hasta: '2026-09-03' }];
    expect(estaJustificado('2026-09-01', j)).toBe(true);
    expect(estaJustificado('2026-09-03', j)).toBe(true);
    expect(estaJustificado('2026-09-04', j)).toBe(false);
  });
});

describe('acumularAlumno', () => {
  const habiles = ['2026-08-31', '2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04'];

  it('sin entradas, todos los días hábiles son falta', () => {
    const r = acumularAlumno(alumno(), habiles);
    expect(r).toMatchObject({ diasHabiles: 5, presentes: 0, faltas: 5, faltasJustificadas: 0 });
  });

  it('con entradas todos los días, cero faltas', () => {
    const r = acumularAlumno(alumno({ diasConEntrada: habiles }), habiles);
    expect(r).toMatchObject({ presentes: 5, faltas: 0 });
  });

  it('un retardo cuenta como presente, no como falta', () => {
    // Es la decisión que más importa de todo el archivo: decirle a una madre
    // que su hijo faltó cuando estuvo todo el día en clase es mentir.
    const r = acumularAlumno(
      alumno({ diasConEntrada: habiles, diasConRetardo: ['2026-09-02'] }),
      habiles,
    );
    expect(r.faltas).toBe(0);
    expect(r.presentes).toBe(5);
    expect(r.retardos).toBe(1);
  });

  it('lo justificado se resta de las faltas y se reporta aparte', () => {
    const r = acumularAlumno(
      alumno({
        diasConEntrada: ['2026-08-31', '2026-09-04'],
        justificantes: [{ desde: '2026-09-01', hasta: '2026-09-02' }],
      }),
      habiles,
    );
    expect(r).toMatchObject({ presentes: 2, faltas: 1, faltasJustificadas: 2 });
  });

  it('una entrada en sábado no regala un día presente', () => {
    const r = acumularAlumno(
      alumno({ diasConEntrada: [...habiles, '2026-09-05'] }),
      habiles,
    );
    expect(r.presentes).toBe(5);
    expect(r.diasHabiles).toBe(5);
  });

  it('un retardo en un día que no es hábil no se cuenta', () => {
    const r = acumularAlumno(
      alumno({ diasConEntrada: ['2026-09-05'], diasConRetardo: ['2026-09-05'] }),
      habiles,
    );
    expect(r.retardos).toBe(0);
  });

  it('las entradas repetidas del mismo día cuentan una vez', () => {
    const r = acumularAlumno(
      alumno({ diasConEntrada: ['2026-08-31', '2026-08-31', '2026-08-31'] }),
      habiles,
    );
    expect(r.presentes).toBe(1);
    expect(r.faltas).toBe(4);
  });

  it('presentes + faltas + justificadas siempre suman los días hábiles', () => {
    const r = acumularAlumno(
      alumno({
        diasConEntrada: ['2026-08-31'],
        justificantes: [{ desde: '2026-09-02', hasta: '2026-09-02' }],
      }),
      habiles,
    );
    expect(r.presentes + r.faltas + r.faltasJustificadas).toBe(r.diasHabiles);
  });
});

describe('modaDeFaltas', () => {
  it('no compara grupos pequeños: devuelve null, nunca cero', () => {
    // Con cuatro alumnos, «tu hijo lleva 4 y el grupo 1» deja deducir los
    // ajenos. `null` significa «no se compara»; un 0 sería una afirmación.
    expect(modaDeFaltas([0, 1, 2, 3])).toBeNull();
    expect(MINIMO_ALUMNOS_PARA_COMPARAR).toBe(5);
  });

  it('devuelve el valor más frecuente', () => {
    expect(modaDeFaltas([0, 1, 1, 1, 7, 9])).toBe(1);
  });

  it('en empate gana el más bajo', () => {
    // Darle al papá la moda alta le regala una excusa que el dato no sostiene.
    expect(modaDeFaltas([1, 1, 4, 4, 9])).toBe(1);
  });

  it('un solo alumno con muchas faltas no arrastra la referencia', () => {
    // Es la razón de usar moda y no promedio: el promedio aquí sale 4.
    const grupo = [0, 0, 0, 0, 0, 24];
    expect(modaDeFaltas(grupo)).toBe(0);
    const promedio = grupo.reduce((a, b) => a + b, 0) / grupo.length;
    expect(promedio).toBe(4);
  });
});
