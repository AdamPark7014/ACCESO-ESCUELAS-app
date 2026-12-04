import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { seccionesDeLanzadera, type FichaBase } from './lanzadera';

const FICHAS: FichaBase[] = [
  { href: '/', etiqueta: 'Panel', palabras: 'inicio portada', grupo: 'principal' },
  { href: '/inasistencia', etiqueta: 'Inasistencia', palabras: 'faltas ausentes', grupo: 'principal' },
  { href: '/alumnos', etiqueta: 'Alumnos', palabras: 'estudiantes padron', grupo: 'escuela' },
  { href: '/boletas', etiqueta: 'Boletas', palabras: 'calificaciones notas', grupo: 'escuela' },
  { href: '/usuarios', etiqueta: 'Usuarios', palabras: 'cuentas personal', grupo: 'gobierno' },
];

describe('lanzadera de módulos del teléfono', () => {
  it('sin búsqueda reparte por sección, en el orden del menú', () => {
    const s = seccionesDeLanzadera(FICHAS, '');
    assert.deepEqual(
      s.map((x) => x.titulo),
      ['Día a día', 'Escuela', 'Administración'],
    );
    assert.equal(s.reduce((n, x) => n + x.fichas.length, 0), FICHAS.length);
  });

  it('no pinta secciones vacías', () => {
    const s = seccionesDeLanzadera(
      FICHAS.filter((f) => f.grupo !== 'gobierno'),
      '   ',
    );
    assert.deepEqual(
      s.map((x) => x.titulo),
      ['Día a día', 'Escuela'],
    );
  });

  it('buscar usa los mismos sinónimos de la paleta: «faltas» encuentra Inasistencia', () => {
    const s = seccionesDeLanzadera(FICHAS, 'faltas');
    assert.equal(s.length, 1);
    assert.equal(s[0].titulo, null);
    assert.deepEqual(
      s[0].fichas.map((f) => f.href),
      ['/inasistencia'],
    );
  });

  it('lo que empieza igual que la etiqueta va primero', () => {
    const s = seccionesDeLanzadera(FICHAS, 'al');
    assert.equal(s[0].fichas[0].href, '/alumnos');
  });

  it('sin coincidencias no devuelve secciones (la pieza pinta «Nada coincide»)', () => {
    assert.deepEqual(seccionesDeLanzadera(FICHAS, 'zzzz'), []);
  });
});
