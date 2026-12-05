import {
  claveAvisoBoleta,
  claveAvisoCalificacion,
  claveAvisoMensaje,
  claveAvisoTarea,
  refDeAviso,
} from './avisos-academicos';

describe('refDeAviso: de la llave de idempotencia al registro (A-01)', () => {
  it('es la inversa de las cuatro llaves que escribe el productor', () => {
    expect(refDeAviso(claveAvisoTarea('ta1', 'tu1'))).toEqual({ tipo: 'TAREA', id: 'ta1' });
    expect(refDeAviso(claveAvisoMensaje('co1', 'tu1'))).toEqual({ tipo: 'MENSAJE', id: 'co1' });
    expect(refDeAviso(claveAvisoCalificacion('en1', new Date('2026-12-05T01:00:00Z'), 'tu1'))).toEqual({
      tipo: 'CALIFICACION',
      id: 'en1',
    });
    expect(refDeAviso(claveAvisoBoleta('bo1', 'tu1'))).toEqual({ tipo: 'BOLETA', id: 'bo1' });
  });

  it.each([
    null,
    undefined,
    '',
    'tarea',
    'tarea::tu1',
    // Llaves de otros productores: no son de este y no se inventa un destino.
    'inasistencia:al1:2026-12-04',
    'conducta:in1:tu1',
    'digest:tu1:2026-W49',
    // Forma que no es la nuestra.
    'tarea:ta1',
    'calificacion:en1:tu1',
    'boleta:bo1:tu1:extra',
  ])('%p no apunta a ningún registro', (clave) => {
    expect(refDeAviso(clave)).toBeNull();
  });
});
