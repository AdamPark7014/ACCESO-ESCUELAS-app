import { puntosMaximosRubrica, tutorPuedeEntregar } from './lms';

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
