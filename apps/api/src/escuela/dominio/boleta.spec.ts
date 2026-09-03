import { armarSnapshot, boletasVisiblesParaTutor } from './boleta';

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
