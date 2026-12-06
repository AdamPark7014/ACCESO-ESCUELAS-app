import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { NIVELES_ESCOLARES } from './enums';
import {
  ESCALA_DE_BOLETA,
  ETIQUETA_DE_RESULTADO,
  PRESENTACIONES_DE_BOLETA,
  RESULTADOS_DE_MATERIA,
  UMBRAL_EXCELENTE,
  UMBRAL_MUY_BIEN,
  gradoDeGrupo,
  presentacionDeBoleta,
  resultadoDeCalificacion,
} from './boleta-alumno';
import { UNIDADES_POR_NIVEL, nombreDeGrupo } from './estructura';

describe('qué versión de la boleta le toca al alumno: nivel y grado', () => {
  it('preescolar, en sus tres grados, lleva la versión visual simple', () => {
    for (const grado of [1, 2, 3, null, undefined]) {
      assert.equal(presentacionDeBoleta('PREESCOLAR', grado), 'VISUAL', String(grado));
    }
  });

  it('primaria de 1.º a 3.º es visual; de 4.º a 6.º lleva color por materia', () => {
    const esperado = { 1: 'VISUAL', 2: 'VISUAL', 3: 'VISUAL', 4: 'CON_COLOR', 5: 'CON_COLOR', 6: 'CON_COLOR' } as const;
    for (const [grado, version] of Object.entries(esperado)) {
      assert.equal(presentacionDeBoleta('PRIMARIA', Number(grado)), version, `${grado}.º`);
    }
  });

  it('una primaria sin grado conocido recibe la del medio: trae la cifra y el color', () => {
    for (const grado of [null, undefined, 0, -1, 1.5, Number.NaN]) {
      assert.equal(presentacionDeBoleta('PRIMARIA', grado), 'CON_COLOR', String(grado));
    }
  });

  it('de secundaria en adelante es la boleta completa, sea cual sea el grado', () => {
    for (const nivel of ['SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD']) {
      for (const grado of [null, 1, 3, 6, 12]) {
        assert.equal(presentacionDeBoleta(nivel, grado), 'COMPLETA', `${nivel} ${grado}`);
      }
    }
  });

  it('un nivel que no se conoce recibe la completa', () => {
    for (const nivel of [null, undefined, '', 'KINDER', 'primaria']) {
      assert.equal(presentacionDeBoleta(nivel, 1), 'COMPLETA', String(nivel));
    }
  });

  it('toda combinación real de nivel y grado cae en una de las tres versiones', () => {
    for (const nivel of NIVELES_ESCOLARES) {
      for (let grado = 1; grado <= UNIDADES_POR_NIVEL[nivel].max; grado++) {
        assert.ok(PRESENTACIONES_DE_BOLETA.includes(presentacionDeBoleta(nivel, grado)), `${nivel} ${grado}`);
      }
    }
  });
});

describe('el grado de un grupo: de `grado` y, en los grupos anteriores a la estructura, de su nombre', () => {
  it('manda `grado` cuando existe', () => {
    assert.equal(gradoDeGrupo({ grado: 4, nombre: '1o Primaria A' }), 4);
  });

  it('lo lee de cada nombre que el sistema genera', () => {
    for (const nivel of NIVELES_ESCOLARES) {
      for (let grado = 1; grado <= UNIDADES_POR_NIVEL[nivel].max; grado++) {
        const nombre = nombreDeGrupo({ nivel, grado, letra: 'A', programa: 'Derecho' });
        // Universidad empieza por la carrera: ahí no hay versión por grado y no se lee.
        if (nivel === 'UNIVERSIDAD') continue;
        assert.equal(gradoDeGrupo({ grado: null, nombre }), grado, nombre);
      }
    }
  });

  it('lo lee de los nombres escritos a mano de antes', () => {
    assert.equal(gradoDeGrupo({ nombre: '3°A' }), 3);
    assert.equal(gradoDeGrupo({ nombre: '2 A prim' }), 2);
    assert.equal(gradoDeGrupo({ nombre: 'primero A' }), 1);
    assert.equal(gradoDeGrupo({ nombre: 'Sexto B' }), 6);
    assert.equal(gradoDeGrupo({ nombre: '  4º Primaria ' }), 4);
  });

  it('lo que no se puede leer es null: no se adivina', () => {
    for (const g of [null, undefined, {}, { nombre: '' }, { nombre: 'Maternal A' }, { nombre: 'Grupo especial' }, { grado: 0, nombre: 'x' }]) {
      assert.equal(gradoDeGrupo(g as never), null, JSON.stringify(g));
    }
  });
});

describe('la carita y el color de cada materia: una lectura de la escala de siempre', () => {
  it('la escala es la del plantel: de 0 a 100 con 60 de mínima aprobatoria', () => {
    assert.deepEqual({ ...ESCALA_DE_BOLETA }, { minima: 0, maxima: 100, aprobatoria: 60 });
  });

  it('en los cortes manda la cifra de arriba', () => {
    const casos: Array<[number, string]> = [
      [100, 'EXCELENTE'],
      [UMBRAL_EXCELENTE, 'EXCELENTE'],
      [UMBRAL_EXCELENTE - 0.1, 'MUY_BIEN'],
      [UMBRAL_MUY_BIEN, 'MUY_BIEN'],
      [UMBRAL_MUY_BIEN - 0.1, 'BIEN'],
      [ESCALA_DE_BOLETA.aprobatoria, 'BIEN'],
      [ESCALA_DE_BOLETA.aprobatoria - 0.1, 'A_REFORZAR'],
      [0, 'A_REFORZAR'],
    ];
    for (const [valor, esperado] of casos) assert.equal(resultadoDeCalificacion(valor), esperado, String(valor));
  });

  it('una cifra fuera de la escala o que no es número no se pinta como nada', () => {
    for (const valor of [-1, 100.1, Number.NaN, Number.POSITIVE_INFINITY, null, undefined]) {
      assert.equal(resultadoDeCalificacion(valor as never), null, String(valor));
    }
  });

  it('«A reforzar» es exactamente lo que la boleta completa llama no aprobatoria', () => {
    for (let v = 0; v <= 100; v += 0.5) {
      assert.equal(resultadoDeCalificacion(v) === 'A_REFORZAR', v < ESCALA_DE_BOLETA.aprobatoria, String(v));
    }
  });

  it('cada resultado tiene una etiqueta corta y distinta', () => {
    const etiquetas = RESULTADOS_DE_MATERIA.map((r) => ETIQUETA_DE_RESULTADO[r]);
    assert.equal(new Set(etiquetas).size, RESULTADOS_DE_MATERIA.length);
    for (const e of etiquetas) assert.ok(e.length > 0 && e.length <= 12, e);
  });
});
