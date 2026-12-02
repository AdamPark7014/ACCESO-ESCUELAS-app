import { calificarConRubrica, type CriterioConNiveles } from './rubrica';

const criterios: CriterioConNiveles[] = [
  {
    id: 'tesis',
    nombre: 'Tesis',
    maxPuntos: 4,
    niveles: [
      { id: 't4', puntos: 4 },
      { id: 't2', puntos: 2 },
    ],
  },
  {
    id: 'arg',
    nombre: 'Argumentos',
    maxPuntos: 4,
    niveles: [
      { id: 'a3', puntos: 3 },
      { id: 'a1', puntos: 1 },
    ],
  },
  {
    id: 'ort',
    nombre: 'Ortografía',
    maxPuntos: 2,
    niveles: [
      { id: 'o2', puntos: 2 },
      { id: 'o9', puntos: 9 },
    ],
  },
];

describe('calificarConRubrica', () => {
  it('suma los niveles y lo lleva a la escala de 0 a 100', () => {
    const r = calificarConRubrica(criterios, [
      { criterioId: 'tesis', nivelId: 't4' },
      { criterioId: 'arg', nivelId: 'a3', comentario: '  Falta un contraargumento ' },
      { criterioId: 'ort', nivelId: 'o2' },
    ]);
    expect(r).toMatchObject({ ok: true, completa: true, calificacion: 90 });
    if (r.ok) expect(r.evaluaciones[1].comentario).toBe('Falta un contraargumento');
  });

  it('incompleta: guarda lo evaluado pero no da calificación', () => {
    const r = calificarConRubrica(criterios, [{ criterioId: 'tesis', nivelId: 't2' }]);
    expect(r).toMatchObject({ ok: true, completa: false, calificacion: null });
  });

  it('un nivel que vale más que el criterio se topa en el máximo del criterio', () => {
    const r = calificarConRubrica(criterios, [
      { criterioId: 'tesis', nivelId: 't4' },
      { criterioId: 'arg', nivelId: 'a3' },
      { criterioId: 'ort', nivelId: 'o9' },
    ]);
    expect(r).toMatchObject({ ok: true, calificacion: 90 });
  });

  it('rechaza un nivel de otro criterio, un criterio ajeno o repetido', () => {
    expect(calificarConRubrica(criterios, [{ criterioId: 'tesis', nivelId: 'a3' }]).ok).toBe(false);
    expect(calificarConRubrica(criterios, [{ criterioId: 'otro', nivelId: 't4' }]).ok).toBe(false);
    expect(
      calificarConRubrica(criterios, [
        { criterioId: 'tesis', nivelId: 't4' },
        { criterioId: 'tesis', nivelId: 't2' },
      ]).ok,
    ).toBe(false);
  });
});
