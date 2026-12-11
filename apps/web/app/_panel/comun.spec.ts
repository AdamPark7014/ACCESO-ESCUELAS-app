import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dato, formatearSilencio, frase, plural, saludoDelDia, type Traido } from './comun';

describe('piezas comunes de las portadas', () => {
  it('el saludo sigue la hora del colegio (México, UTC-6 en diciembre), no la del equipo', () => {
    assert.equal(saludoDelDia(new Date('2026-12-11T14:00:00Z')), 'Buenos días'); // 8:00
    assert.equal(saludoDelDia(new Date('2026-12-11T17:59:00Z')), 'Buenos días'); // 11:59
    assert.equal(saludoDelDia(new Date('2026-12-11T18:00:00Z')), 'Buenas tardes'); // 12:00
    assert.equal(saludoDelDia(new Date('2026-12-12T01:59:00Z')), 'Buenas tardes'); // 19:59
    assert.equal(saludoDelDia(new Date('2026-12-12T02:00:00Z')), 'Buenas noches'); // 20:00
    // De madrugada sigue siendo «buenos días»: nadie saluda con «buenas noches» a las 4 a. m.
    assert.equal(saludoDelDia(new Date('2026-12-11T10:00:00Z')), 'Buenos días'); // 4:00
  });

  it('plural: el uno es solo el uno, el cero y el resto van en plural', () => {
    assert.equal(plural(1, 'alumno', 'alumnos'), 'alumno');
    assert.equal(plural(0, 'alumno', 'alumnos'), 'alumnos');
    assert.equal(plural(2, 'alumno', 'alumnos'), 'alumnos');
    assert.equal(plural(null, 'alumno', 'alumnos'), 'alumnos');
  });

  it('frase: coma, «y» antes del último, mayúscula y punto', () => {
    assert.equal(frase(['los lectores reportan']), 'Los lectores reportan.');
    assert.equal(frase(['a', 'b']), 'A y b.');
    assert.equal(frase(['a', 'b', 'c']), 'A, b y c.');
  });

  it('el silencio de un lector se lee en minutos, horas o días, nunca en miles de minutos', () => {
    assert.equal(formatearSilencio(45), '45 min');
    assert.equal(formatearSilencio(60), '1 hora');
    assert.equal(formatearSilencio(300), '5 horas');
    assert.equal(formatearSilencio(4622), '3 días');
  });

  it('dato: solo existe cuando la respuesta llegó; cargando, vedado y fallo son nulos', () => {
    const listo: Traido<number> = { estado: 'listo', dato: 7 };
    assert.equal(dato(listo), 7);
    assert.equal(dato<number>({ estado: 'cargando' }), null);
    assert.equal(dato<number>({ estado: 'vedado' }), null);
    assert.equal(dato<number>({ estado: 'falló', error: new Error('x') }), null);
  });
});
