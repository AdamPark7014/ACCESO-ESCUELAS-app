import { alcanceSoloMio, pideSoloMios } from './solo-mios';

describe('pideSoloMios', () => {
  it.each(['1', 'true', 'TRUE', ' 1 '])('«%s» pide lo propio', (v) => {
    expect(pideSoloMios(v)).toBe(true);
  });
  it('true también, venga como booleano', () => {
    expect(pideSoloMios(true)).toBe(true);
  });
  it.each([undefined, null, '', '0', 'false', 'si', 2, ['1']])('%p no lo pide', (v) => {
    expect(pideSoloMios(v)).toBe(false);
  });
});

describe('alcanceSoloMio', () => {
  const docente = {
    grupoIds: ['g-da', 'g-titular'],
    // Lo que VE (da + los de su titularidad)...
    cursoIds: ['c-da', 'c-ajeno-de-su-grupo'],
    // ...y lo que DA hoy.
    cursoIdsCalificables: ['c-da'],
  };

  it('sin el parámetro deja el alcance tal cual: no se recorta lo que el docente ve', () => {
    expect(alcanceSoloMio(docente, false)).toBe(docente);
  });

  it('con el parámetro, los cursos son solo los que da', () => {
    const r = alcanceSoloMio(docente, true);
    expect(r?.cursoIds).toEqual(['c-da']);
    // No se toca el original ni los grupos.
    expect(docente.cursoIds).toEqual(['c-da', 'c-ajeno-de-su-grupo']);
    expect(r?.grupoIds).toEqual(['g-da', 'g-titular']);
  });

  it('un alcance sin lista de «los que da» (tutor, alumno) no cambia', () => {
    const tutor = { grupoIds: ['g1'], alumnoIds: ['a1'] };
    expect(alcanceSoloMio(tutor, true)).toBe(tutor);
  });

  it('dirección (sin alcance) sigue sin alcance', () => {
    expect(alcanceSoloMio(undefined, true)).toBeUndefined();
  });

  it('un docente que no da nada con el parámetro recibe cero cursos, no el plantel', () => {
    const r = alcanceSoloMio({ grupoIds: ['g1'], cursoIds: ['c1'], cursoIdsCalificables: [] }, true);
    expect(r?.cursoIds).toEqual([]);
  });
});
