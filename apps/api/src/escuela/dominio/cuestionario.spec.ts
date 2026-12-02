import {
  calificarCuestionario,
  esCorrecta,
  leerNumero,
  limpiarRespuesta,
  mezclar,
  paraContestar,
  validarPregunta,
  type Pregunta,
} from './cuestionario';

const om: Pregunta = {
  id: 'p1',
  tipo: 'OPCION_MULTIPLE',
  enunciado: '¿Capital de Puebla?',
  puntos: 2,
  opciones: [
    { id: 'a', texto: 'Puebla' },
    { id: 'b', texto: 'Cholula' },
  ],
  correcta: ['a'],
};
const varias: Pregunta = { ...om, id: 'p2', correcta: ['a', 'b'] };
const vf: Pregunta = {
  id: 'p3',
  tipo: 'VERDADERO_FALSO',
  enunciado: 'El agua hierve a 100 °C',
  puntos: 1,
  correcta: true,
};
const corta: Pregunta = {
  id: 'p4',
  tipo: 'RESPUESTA_CORTA',
  enunciado: 'Capital de México',
  puntos: 1,
  correcta: ['Ciudad de México', 'CDMX'],
};
const num: Pregunta = {
  id: 'p5',
  tipo: 'NUMERICA',
  enunciado: 'π con dos decimales',
  puntos: 1,
  correcta: { valor: 3.14, tolerancia: 0.01 },
};

describe('esCorrecta', () => {
  it('opción múltiple exige todas las correctas y ninguna de más', () => {
    expect(esCorrecta(om, ['a'])).toBe(true);
    expect(esCorrecta(om, 'a')).toBe(true);
    expect(esCorrecta(varias, ['a'])).toBe(false);
    expect(esCorrecta(varias, ['b', 'a'])).toBe(true);
    expect(esCorrecta(om, ['a', 'b'])).toBe(false);
  });

  it('respuesta corta ignora mayúsculas, acentos y espacios', () => {
    expect(esCorrecta(corta, '  ciudad de MEXICO ')).toBe(true);
    expect(esCorrecta(corta, 'cdmx')).toBe(true);
    expect(esCorrecta(corta, 'Puebla')).toBe(false);
  });

  it('numérica con tolerancia y coma decimal', () => {
    expect(esCorrecta(num, 3.15)).toBe(true);
    expect(esCorrecta(num, '3,14')).toBe(true);
    expect(esCorrecta(num, 3.2)).toBe(false);
  });

  it('verdadero o falso solo con booleano', () => {
    expect(esCorrecta(vf, true)).toBe(true);
    expect(esCorrecta(vf, 'true' as never)).toBe(false);
  });
});

describe('calificarCuestionario', () => {
  it('suma puntos y lleva a 0–100', () => {
    const r = calificarCuestionario([om, vf, corta, num], { p1: ['a'], p3: false, p4: 'CDMX' });
    expect(r).toMatchObject({ puntos: 3, posibles: 5, calificacion: 60 });
  });
});

describe('paraContestar', () => {
  it('nunca manda la respuesta correcta', () => {
    for (const p of [om, vf, corta, num])
      expect(JSON.stringify(paraContestar(p))).not.toContain('correcta"');
    expect(paraContestar(varias)).toMatchObject({ variasCorrectas: true });
  });
});

describe('validarPregunta', () => {
  it('rechaza preguntas que no se pueden calificar', () => {
    expect(validarPregunta({ ...om, correcta: ['z'] })).not.toBeNull();
    expect(validarPregunta({ ...om, opciones: [{ id: 'a', texto: 'x' }] })).not.toBeNull();
    expect(validarPregunta({ ...corta, correcta: ['  '] })).not.toBeNull();
    expect(validarPregunta({ ...vf, correcta: 'si' })).not.toBeNull();
    expect(validarPregunta(om)).toBeNull();
  });
});

describe('mezclar', () => {
  it('mismo orden para la misma semilla, distinto entre alumnos, sin perder elementos', () => {
    const l = ['a', 'b', 'c', 'd', 'e', 'f'];
    expect(mezclar(l, 'al-1:1')).toEqual(mezclar(l, 'al-1:1'));
    expect(mezclar(l, 'al-1:1').sort()).toEqual(l);
    expect(mezclar(l, 'al-1:1')).not.toEqual(mezclar(l, 'al-2:1'));
  });

  it('numérica: vacío no es cero y «1,000» es mil', () => {
    const p = { id: 'n', tipo: 'NUMERICA' as const, enunciado: 'x', puntos: 1, correcta: { valor: 0, tolerancia: 0 } };
    expect(esCorrecta(p, '')).toBe(false);
    expect(esCorrecta(p, '   ')).toBe(false);
    expect(leerNumero('1,000')).toBe(1000);
    expect(leerNumero('3,5')).toBe(3.5);
    expect(leerNumero('1,000.5')).toBe(1000.5);
    expect(leerNumero('12abc')).toBeNull();
  });

  it('opciones con clave repetida no se guardan', () => {
    expect(
      validarPregunta({
        tipo: 'OPCION_MULTIPLE',
        enunciado: 'x',
        puntos: 1,
        opciones: [{ id: 'a', texto: 'uno' }, { id: 'a', texto: 'dos' }],
        correcta: ['a'],
      }),
    ).toMatch(/clave/);
  });

  it('limpiarRespuesta tira objetos y listas con no-textos', () => {
    expect(limpiarRespuesta({ a: 1 })).toBeUndefined();
    expect(limpiarRespuesta(['a', 2])).toBeUndefined();
    expect(limpiarRespuesta(['a', 'b'])).toEqual(['a', 'b']);
    expect(limpiarRespuesta(Number.NaN)).toBeUndefined();
  });
});
