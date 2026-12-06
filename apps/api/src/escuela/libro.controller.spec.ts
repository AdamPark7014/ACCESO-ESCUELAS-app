import { ForbiddenException } from '@nestjs/common';
import { CLAVE_ROLES } from '../auth/decoradores/roles.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { LibroController } from './libro.controller';

/* ══════════════════════════════════════════════════════════════════════════
   La familia ve las notas de SUS hijos en la app (06-12-2026)

   `familia/hijos/:alumnoId/promedios` y `…/calificaciones` son las dos puertas
   por las que el teléfono del tutor lee lo académico de un hijo. Lo que se
   prueba aquí es el candado: solo TUTOR, solo un hijo suyo, y nunca uno de
   universidad (ahí el alumno decide quién ve sus datos).
   ══════════════════════════════════════════════════════════════════════════ */

const tutor: UsuarioActual = {
  id: 'u-1',
  email: 'tutor@colegio.mx',
  nombre: 'Tutor Apellido',
  rol: 'TUTOR',
  tenantId: 't-1',
  tutorId: 'tut-1',
};

function armar(nivel: string, exigir?: jest.Mock) {
  const libro = {
    promediosDeAlumno: jest.fn().mockResolvedValue({ materias: [] }),
    calificacionesDeAlumno: jest.fn().mockResolvedValue({ materias: [] }),
  };
  const familia = {
    resolverTutorId: jest.fn().mockReturnValue('tut-1'),
    exigirAlumnoDelTutor: exigir ?? jest.fn().mockResolvedValue({ alumno: { nivel } }),
  };
  return { libro, familia, controlador: new LibroController(libro as never, familia as never) };
}

describe('LibroController — lo académico de un hijo, para su familia', () => {
  it.each(['promediosDeHijo', 'calificacionesDeHijo'] as const)('%s es solo del TUTOR', (metodo) => {
    expect(Reflect.getMetadata(CLAVE_ROLES, LibroController.prototype[metodo])).toEqual(['TUTOR']);
  });

  it('las calificaciones salen del mismo servicio que «Mis calificaciones» del alumno', async () => {
    const { libro, familia, controlador } = armar('SECUNDARIA');
    await expect(controlador.calificacionesDeHijo('t-1', 'al-1', tutor)).resolves.toEqual({ materias: [] });
    expect(familia.exigirAlumnoDelTutor).toHaveBeenCalledWith('t-1', 'tut-1', 'al-1');
    expect(libro.calificacionesDeAlumno).toHaveBeenCalledWith('t-1', 'al-1');
  });

  it.each(['promediosDeHijo', 'calificacionesDeHijo'] as const)(
    '%s: un alumno de universidad no se le enseña a su familia',
    async (metodo) => {
      const { libro, controlador } = armar('UNIVERSIDAD');
      await expect(controlador[metodo]('t-1', 'al-1', tutor)).rejects.toBeInstanceOf(ForbiddenException);
      expect(libro.calificacionesDeAlumno).not.toHaveBeenCalled();
      expect(libro.promediosDeAlumno).not.toHaveBeenCalled();
    },
  );

  it('si no es su hijo, el error del candado sube y no se consulta nada', async () => {
    const ajeno = jest.fn().mockRejectedValue(new ForbiddenException('No es tu hijo.'));
    const { libro, controlador } = armar('PRIMARIA', ajeno);
    await expect(controlador.calificacionesDeHijo('t-1', 'al-9', tutor)).rejects.toBeInstanceOf(ForbiddenException);
    expect(libro.calificacionesDeAlumno).not.toHaveBeenCalled();
  });
});
