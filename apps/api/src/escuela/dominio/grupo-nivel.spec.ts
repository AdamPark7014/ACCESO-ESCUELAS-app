import { grupoAdmiteAlNivel, mensajeGrupoDeOtroNivel } from './grupo-nivel';

describe('grupo y nivel del alumno (B-17)', () => {
  it('un alumno cabe en un grupo de su mismo nivel', () => {
    expect(grupoAdmiteAlNivel('PRIMARIA', 'PRIMARIA')).toBe(true);
    expect(grupoAdmiteAlNivel('UNIVERSIDAD', 'UNIVERSIDAD')).toBe(true);
  });

  it('uno de primaria no entra a un grupo de universidad: es el caso del recorrido', () => {
    expect(grupoAdmiteAlNivel('PRIMARIA', 'UNIVERSIDAD')).toBe(false);
  });

  it.each([
    ['PREESCOLAR', 'PRIMARIA'],
    ['PRIMARIA', 'SECUNDARIA'],
    ['SECUNDARIA', 'PREPARATORIA'],
    ['PREPARATORIA', 'UNIVERSIDAD'],
    ['UNIVERSIDAD', 'PREPARATORIA'],
  ])('%s no entra a un grupo de %s', (alumno, grupo) => {
    expect(grupoAdmiteAlNivel(alumno, grupo)).toBe(false);
  });

  it('el mensaje dice qué grupo, de qué nivel y qué hacer, sin constantes del enum', () => {
    const m = mensajeGrupoDeOtroNivel({
      grupo: 'Ing. en Sistemas 3er cuatrimestre',
      nivelDelGrupo: 'UNIVERSIDAD',
      nivelDelAlumno: 'PRIMARIA',
    });
    expect(m).toContain('«Ing. en Sistemas 3er cuatrimestre»');
    expect(m).toContain('es de universidad');
    expect(m).toContain('el alumno es de primaria');
    expect(m).not.toMatch(/[A-Z]{6,}/);
  });
});
