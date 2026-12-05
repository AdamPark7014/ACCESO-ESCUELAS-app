import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { hrefActivo } from './ruta-activa';

const ALUMNO = ['/mi-aula', '/mi-aula/calificaciones', '/horario', '/aula', '/calendario', '/boletas', '/mi-aula/avisos'];

describe('hrefActivo — una sola entrada encendida en el menú', () => {
  it('en «Mis calificaciones» solo ella, no también «Mis clases»', () => {
    assert.equal(hrefActivo(ALUMNO, '/mi-aula/calificaciones'), '/mi-aula/calificaciones');
  });

  it('en «Mis avisos» solo ella', () => {
    assert.equal(hrefActivo(ALUMNO, '/mi-aula/avisos'), '/mi-aula/avisos');
  });

  it('en «Mis clases» (exacta) se enciende «Mis clases»', () => {
    assert.equal(hrefActivo(ALUMNO, '/mi-aula'), '/mi-aula');
  });

  it('una subruta sin entrada propia enciende a su padre', () => {
    assert.equal(hrefActivo(ALUMNO, '/mi-aula/otra-cosa'), '/mi-aula');
    assert.equal(hrefActivo(ALUMNO, '/aula/libro'), '/aula');
  });

  it('un prefijo de texto no es una subruta: /aulas no enciende /aula', () => {
    assert.equal(hrefActivo(ALUMNO, '/aulas'), null);
  });

  it('el orden de la lista no cambia el resultado', () => {
    assert.equal(hrefActivo([...ALUMNO].reverse(), '/mi-aula/calificaciones'), '/mi-aula/calificaciones');
  });

  it('«/» solo con «/» exacto', () => {
    assert.equal(hrefActivo(['/', '/alumnos'], '/'), '/');
    assert.equal(hrefActivo(['/', '/alumnos'], '/alumnos'), '/alumnos');
    assert.equal(hrefActivo(['/'], '/alumnos'), null);
  });

  it('la familia: «Mi familia» y «Mis avisos» no se encienden juntas', () => {
    const familia = ['/familia', '/familia/avisos', '/familia/justificantes'];
    assert.equal(hrefActivo(familia, '/familia/avisos'), '/familia/avisos');
    assert.equal(hrefActivo(familia, '/familia'), '/familia');
  });
});
