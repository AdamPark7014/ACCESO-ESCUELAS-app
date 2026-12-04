import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { columnasQueSeEsconden, kpisPorFila } from './ajuste-responsivo';

describe('reparto de los indicadores', () => {
  it('cinco indicadores en un portátil de 1366 son tres y dos, no cuatro y una huérfana', () => {
    // 1366 con el menú lateral: la tarjeta de indicadores mide ~1054 px.
    assert.equal(kpisPorFila(5, 1054), 3);
  });

  it('con sitio de sobra caben todos en una fila', () => {
    assert.equal(kpisPorFila(5, 1232), 5);
    assert.equal(kpisPorFila(4, 1232), 4);
    assert.equal(kpisPorFila(3, 1054), 3);
  });

  it('siete son cuatro y tres; seis son tres y tres', () => {
    assert.equal(kpisPorFila(7, 1054), 4);
    assert.equal(kpisPorFila(6, 1054), 3);
  });

  it('en el teléfono es una columna, sean los que sean', () => {
    for (const n of [1, 2, 3, 4, 5, 8]) assert.equal(kpisPorFila(n, 358), 1);
  });

  it('en una tablet vertical de 772 px caben tres, y cuatro se reparten de dos en dos', () => {
    assert.equal(kpisPorFila(3, 772), 3);
    assert.equal(kpisPorFila(4, 772), 2);
  });

  it('nunca devuelve más columnas que indicadores ni menos de una', () => {
    assert.equal(kpisPorFila(2, 3000), 2);
    assert.equal(kpisPorFila(0, 1000), 1);
    assert.equal(kpisPorFila(1, 1000), 1);
  });
});

describe('columnas que se esconden para que la tabla quepa', () => {
  // El padrón de alumnos: 1208 px de mínimos.
  const padron = [
    { field: 'nombre', minWidth: 220 },
    { field: 'grupo', minWidth: 200 },
    { field: 'nivelTexto', width: 100 },
    { field: 'familia', minWidth: 180 },
    { field: 'tutores', minWidth: 200 },
    { field: 'autorizoRostro', width: 120 },
    { field: 'activo', width: 100 },
    { field: 'ficha', width: 88 },
  ];
  const orden = ['nivelTexto', 'activo', 'familia', 'autorizoRostro', 'tutores'];

  it('si cabe no esconde nada', () => {
    assert.deepEqual(columnasQueSeEsconden(padron, orden, 1232), []);
  });

  it('esconde de la primera a la última de la lista y para en cuanto cabe', () => {
    // 1366 con menú: 1054 px. Total 1208 → fuera Nivel (1108) → fuera Situación (1008 ≤ 1034).
    assert.deepEqual(columnasQueSeEsconden(padron, orden, 1054), ['nivelTexto', 'activo']);
    // Tablet vertical: 772 px. Quedan Alumno, Grupo, Rostro?, Ficha según lo que haga falta.
    const fuera = columnasQueSeEsconden(padron, orden, 772);
    assert.deepEqual(fuera, ['nivelTexto', 'activo', 'familia', 'autorizoRostro', 'tutores'].slice(0, fuera.length));
    const quedan = padron.filter((c) => !fuera.includes(c.field)).reduce((s, c) => s + (c.minWidth ?? c.width ?? 100), 0);
    assert.ok(quedan <= 772 - 20, `quedan ${quedan}px y no caben`);
  });

  it('las columnas fuera de la lista no se esconden nunca, aunque no quepa', () => {
    const fuera = columnasQueSeEsconden(padron, orden, 300);
    assert.ok(!fuera.includes('nombre') && !fuera.includes('grupo') && !fuera.includes('ficha'));
  });

  it('una lista con un campo que no existe se lo salta sin romperse', () => {
    assert.deepEqual(columnasQueSeEsconden(padron, ['no-existe', 'nivelTexto'], 1100), ['nivelTexto']);
  });

  it('sin ancho medido todavía no esconde nada', () => {
    assert.deepEqual(columnasQueSeEsconden(padron, orden, 0), []);
  });
});
