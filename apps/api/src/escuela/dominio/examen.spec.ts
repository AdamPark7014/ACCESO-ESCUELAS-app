import {
  calificarCuestionario,
  contarEspacios,
  esCorrecta,
  faltantesDelSorteo,
  fraccionAcertada,
  limpiarRespuesta,
  paraContestar,
  sortearPreguntas,
  validarPregunta,
  type Pregunta,
  type PreguntaDeBanco,
} from './cuestionario';

const relacionar: Pregunta = {
  id: 'r1',
  tipo: 'RELACIONAR',
  enunciado: 'Relaciona cada compuesto con su enlace',
  puntos: 4,
  opciones: [
    { id: 'a', texto: 'NaCl', lado: 'izq' },
    { id: 'b', texto: 'H2O', lado: 'izq' },
    { id: 'c', texto: 'Cu', lado: 'izq' },
    { id: 'd', texto: 'CH4', lado: 'izq' },
    { id: '1', texto: 'Iónico', lado: 'der' },
    { id: '2', texto: 'Covalente polar', lado: 'der' },
    { id: '3', texto: 'Metálico', lado: 'der' },
    { id: '4', texto: 'Covalente no polar', lado: 'der' },
  ],
  correcta: { a: '1', b: '2', c: '3', d: '4' },
};
const ordenar: Pregunta = {
  id: 'o1',
  tipo: 'ORDENAR',
  enunciado: 'Ordena de menor a mayor',
  puntos: 3,
  opciones: [
    { id: 'x', texto: 'Átomo' },
    { id: 'y', texto: 'Molécula' },
    { id: 'z', texto: 'Célula' },
  ],
  correcta: ['x', 'y', 'z'],
};
const completar: Pregunta = {
  id: 'c1',
  tipo: 'COMPLETAR',
  enunciado: 'El agua hierve a ___ °C y se congela a ___ °C',
  puntos: 2,
  correcta: [['100', 'cien'], ['0', 'cero']],
};

describe('relacionar columnas', () => {
  it('da crédito parcial por cada pareja bien', () => {
    expect(fraccionAcertada(relacionar, ['a:1', 'b:2', 'c:4', 'd:3'])).toBe(0.5);
    expect(esCorrecta(relacionar, ['a:1', 'b:2', 'c:3', 'd:4'])).toBe(true);
  });
  it('solo cuenta la primera pareja de cada elemento (no se vale contestar todo)', () => {
    expect(fraccionAcertada(relacionar, ['a:2', 'a:1', 'b:2'])).toBe(0.25);
  });
  it('al alumno le llega la derecha revuelta y sin respuestas', () => {
    const v = paraContestar(relacionar) as { izquierda: { id: string }[]; derecha: { id: string }[] };
    expect(v.izquierda.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(v.derecha.map((x) => x.id)).not.toEqual(['1', '2', '3', '4']);
    expect(JSON.stringify(v)).not.toContain('correcta');
  });
  it('valida que cada elemento tenga pareja', () => {
    expect(validarPregunta(relacionar)).toBeNull();
    expect(validarPregunta({ ...relacionar, correcta: { a: '1' } })).toMatch(/pareja/);
  });
});

describe('ordenar', () => {
  it('cuenta las posiciones correctas', () => {
    expect(fraccionAcertada(ordenar, ['x', 'z', 'y'])).toBeCloseTo(1 / 3);
    expect(esCorrecta(ordenar, ['x', 'y', 'z'])).toBe(true);
  });
  it('repetir un elemento o dejar uno fuera vale cero', () => {
    expect(fraccionAcertada(ordenar, ['x', 'x', 'z'])).toBe(0);
    expect(fraccionAcertada(ordenar, ['x', 'y'])).toBe(0);
  });
  it('nunca llega ya ordenado', () => {
    const v = paraContestar(ordenar) as { opciones: { id: string }[] };
    expect(v.opciones.map((o) => o.id)).not.toEqual(['x', 'y', 'z']);
  });
});

describe('completar espacios', () => {
  it('cuenta espacios de tres o más guiones bajos', () => {
    expect(contarEspacios(completar.enunciado)).toBe(2);
    expect(contarEspacios('sin __ espacios')).toBe(0);
  });
  it('acepta cualquiera de las respuestas, sin acentos ni mayúsculas', () => {
    expect(fraccionAcertada(completar, ['Cien', 'uno'])).toBe(0.5);
    expect(esCorrecta(completar, ['100', 'CERO'])).toBe(true);
  });
  it('valida un espacio por respuesta', () => {
    expect(validarPregunta(completar)).toBeNull();
    expect(validarPregunta({ ...completar, correcta: [['100']] })).toMatch(/cada espacio/);
  });
});

describe('calificación con crédito parcial', () => {
  it('suma fracciones y redondea a centésimos', () => {
    const r = calificarCuestionario([relacionar, ordenar, completar], {
      r1: ['a:1', 'b:2', 'c:4', 'd:3'],
      o1: ['x', 'y', 'z'],
      c1: ['cien', ''],
    });
    expect(r.puntos).toBe(2 + 3 + 1);
    expect(r.posibles).toBe(9);
    expect(r.calificacion).toBe(66.7);
    expect(r.detalle.find((d) => d.preguntaId === 'o1')?.correcta).toBe(true);
    expect(r.detalle.find((d) => d.preguntaId === 'r1')?.correcta).toBe(false);
  });
  it('limpia listas de hasta 20 textos', () => {
    expect(limpiarRespuesta(['a:1', 'b:2'])).toEqual(['a:1', 'b:2']);
    expect(limpiarRespuesta(Array.from({ length: 21 }, () => 'x'))).toBeUndefined();
  });
});

describe('sorteo del banco', () => {
  const banco = (n: number, dificultad: PreguntaDeBanco['dificultad'], tema = 'Conceptos') =>
    Array.from({ length: n }, (_, i) => ({
      id: `${dificultad}-${i}`,
      tipo: 'VERDADERO_FALSO' as const,
      enunciado: `P${i}`,
      puntos: 1,
      correcta: true,
      dificultad,
      tema,
    }));
  const bancos = { q: [...banco(10, 'FACIL'), ...banco(10, 'MEDIA'), ...banco(4, 'DIFICIL')] };
  const reglas = [
    { bancoId: 'q', cantidad: 4, dificultad: 'FACIL' as const },
    { bancoId: 'q', cantidad: 4, dificultad: 'MEDIA' as const },
    { bancoId: 'q', cantidad: 2, dificultad: 'DIFICIL' as const },
  ];

  it('le toca la mezcla pedida, sin repetir', () => {
    const salen = sortearPreguntas(reglas, bancos, 'alumno1:intento1');
    expect(salen).toHaveLength(10);
    expect(new Set(salen.map((p) => p.id)).size).toBe(10);
    expect(salen.filter((p) => p.dificultad === 'DIFICIL')).toHaveLength(2);
  });
  it('es estable para el mismo alumno e intento, y distinto entre alumnos', () => {
    const a = sortearPreguntas(reglas, bancos, 'alumno1:intento1').map((p) => p.id);
    expect(sortearPreguntas(reglas, bancos, 'alumno1:intento1').map((p) => p.id)).toEqual(a);
    expect(sortearPreguntas(reglas, bancos, 'alumno2:intento9').map((p) => p.id)).not.toEqual(a);
  });
  it('avisa cuando el banco no alcanza, contando lo que ya usó otra regla', () => {
    expect(faltantesDelSorteo(reglas, bancos)).toEqual([]);
    expect(
      faltantesDelSorteo(
        [
          { bancoId: 'q', cantidad: 3, dificultad: 'DIFICIL' },
          { bancoId: 'q', cantidad: 2, dificultad: 'DIFICIL' },
        ],
        bancos,
      ),
    ).toEqual([{ indice: 1, faltan: 1 }]);
  });
  it('filtra por tema sin importar acentos', () => {
    const b = { t: [...banco(3, 'MEDIA', 'Estequiometría'), ...banco(3, 'FACIL', 'Otro')].map((p, i) => ({ ...p, id: `t${i}` })) };
    const salen = sortearPreguntas([{ bancoId: 't', cantidad: 3, tema: 'estequiometria' }], b, 's');
    expect(salen.every((p) => p.tema === 'Estequiometría')).toBe(true);
  });
});
