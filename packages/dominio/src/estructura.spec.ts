import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CUPO_MAXIMO,
  ciclosSeTraslapan,
  gradosDe,
  nombreDeGrupo,
  validarCiclo,
  validarGrupo,
} from './estructura';

test('el nombre del grupo sale con las mismas convenciones de los grupos que ya existen', () => {
  assert.equal(nombreDeGrupo({ nivel: 'PREESCOLAR', grado: 2, letra: 'A' }), 'Kínder 2 A');
  assert.equal(nombreDeGrupo({ nivel: 'PRIMARIA', grado: 1, letra: 'A' }), '1o Primaria A');
  assert.equal(nombreDeGrupo({ nivel: 'SECUNDARIA', grado: 3, letra: 'B' }), '3o Secundaria B');
  assert.equal(nombreDeGrupo({ nivel: 'PREPARATORIA', grado: 1, letra: 'A' }), '1er Semestre A');
  assert.equal(nombreDeGrupo({ nivel: 'PREPARATORIA', grado: 3, letra: 'A' }), '3er Semestre A');
  assert.equal(nombreDeGrupo({ nivel: 'PREPARATORIA', grado: 5, letra: 'A' }), '5o Semestre A');
  assert.equal(
    nombreDeGrupo({ nivel: 'UNIVERSIDAD', grado: 3, programa: 'Derecho' }),
    'Derecho 3er cuatrimestre',
  );
  assert.equal(
    nombreDeGrupo({ nivel: 'UNIVERSIDAD', grado: 7, letra: 'B', programa: 'Ing. en Sistemas' }),
    'Ing. en Sistemas 7o cuatrimestre B',
  );
});

test('cada nivel tiene sus grados', () => {
  assert.deepEqual(gradosDe('PREESCOLAR'), [1, 2, 3]);
  assert.equal(gradosDe('PRIMARIA').length, 6);
  assert.equal(gradosDe('SECUNDARIA').length, 3);
  assert.equal(gradosDe('PREPARATORIA').length, 6);
  assert.equal(gradosDe('UNIVERSIDAD').length, 12);
});

test('un grupo valida grado, letra, cupo y carrera, y devuelve lo que se guarda', () => {
  const ok = validarGrupo({ nivel: 'PRIMARIA', grado: 4, letra: ' b ', cupo: 30 });
  assert.deepEqual(ok, {
    ok: true,
    valor: { nivel: 'PRIMARIA', grado: 4, letra: 'B', cupo: 30, nombre: '4o Primaria B' },
  });
  const sinCupo = validarGrupo({ nivel: 'PRIMARIA', grado: 1, letra: 'A' });
  assert.equal(sinCupo.ok && sinCupo.valor.cupo, null);

  const casos: Array<[Parameters<typeof validarGrupo>[0], RegExp]> = [
    [{ nivel: 'PRIMARIA', grado: 7, letra: 'A' }, /del 1 al 6/],
    [{ nivel: 'PRIMARIA', grado: 0, letra: 'A' }, /del 1 al 6/],
    [{ nivel: 'PRIMARIA', grado: 1.5, letra: 'A' }, /del 1 al 6/],
    [{ nivel: 'PRIMARIA', grado: 1, letra: '' }, /letra/],
    [{ nivel: 'PRIMARIA', grado: 1, letra: 'AB' }, /una sola/],
    [{ nivel: 'PRIMARIA', grado: 1, letra: '1' }, /una sola/],
    [{ nivel: 'PRIMARIA', grado: 1, letra: 'A', cupo: 0 }, /cupo/],
    [{ nivel: 'PRIMARIA', grado: 1, letra: 'A', cupo: CUPO_MAXIMO + 1 }, /cupo/],
    [{ nivel: 'PRIMARIA', grado: 1, letra: 'A', cupo: 2.5 }, /cupo/],
    [{ nivel: 'UNIVERSIDAD', grado: 3, letra: null }, /carrera/],
    [{ nivel: 'NADA' as never, grado: 1, letra: 'A' }, /nivel/],
  ];
  for (const [entrada, esperado] of casos) {
    const r = validarGrupo(entrada);
    assert.equal(r.ok, false, JSON.stringify(entrada));
    assert.match(r.ok ? '' : r.mensaje, esperado, JSON.stringify(entrada));
  }
});

test('en universidad la letra es opcional pero la carrera no', () => {
  const r = validarGrupo({ nivel: 'UNIVERSIDAD', grado: 3, programa: 'Derecho' });
  assert.equal(r.ok && r.valor.letra, null);
  assert.equal(r.ok && r.valor.nombre, 'Derecho 3er cuatrimestre');
});

test('un ciclo pide nombre, fechas reales y una duración razonable', () => {
  assert.deepEqual(validarCiclo({ nombre: '  2026-2027 ', inicia: '2026-08-24', termina: '2027-07-16' }), {
    ok: true,
    valor: { nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-16' },
  });
  // un ISO completo se corta al día
  const iso = validarCiclo({ nombre: '2026-2027', inicia: '2026-08-24T00:00:00.000Z', termina: '2027-07-16T00:00:00.000Z' });
  assert.equal(iso.ok && iso.valor.inicia, '2026-08-24');
  const casos: Array<[Parameters<typeof validarCiclo>[0], RegExp]> = [
    [{ nombre: 'ab', inicia: '2026-08-24', termina: '2027-07-16' }, /nombre/],
    [{ nombre: 'x'.repeat(41), inicia: '2026-08-24', termina: '2027-07-16' }, /nombre/],
    [{ nombre: '2026', inicia: 'ayer', termina: '2027-07-16' }, /fechas/],
    [{ nombre: '2026', inicia: '2026-02-31', termina: '2027-07-16' }, /fechas/],
    [{ nombre: '2026', inicia: '2027-07-16', termina: '2026-08-24' }, /después/],
    [{ nombre: '2026', inicia: '2026-08-24', termina: '2026-08-24' }, /después/],
    [{ nombre: '2026', inicia: '2026-08-24', termina: '2026-09-10' }, /al menos/],
    [{ nombre: '2026', inicia: '2026-01-01', termina: '2028-06-01' }, /no dura más/],
  ];
  for (const [entrada, esperado] of casos) {
    const r = validarCiclo(entrada);
    assert.equal(r.ok, false, JSON.stringify(entrada));
    assert.match(r.ok ? '' : r.mensaje, esperado, JSON.stringify(entrada));
  }
});

test('dos ciclos se traslapan si comparten aunque sea un día', () => {
  const a = { inicia: '2026-08-24', termina: '2027-07-16' };
  assert.equal(ciclosSeTraslapan(a, { inicia: '2027-07-16', termina: '2028-06-30' }), true);
  assert.equal(ciclosSeTraslapan(a, { inicia: '2027-07-17', termina: '2028-06-30' }), false);
  assert.equal(ciclosSeTraslapan({ inicia: '2027-07-17', termina: '2028-06-30' }, a), false);
  assert.equal(ciclosSeTraslapan(a, { inicia: '2026-01-01', termina: '2026-08-24' }), true);
  assert.equal(ciclosSeTraslapan(a, { inicia: '2026-09-01', termina: '2026-09-30' }), true);
});
