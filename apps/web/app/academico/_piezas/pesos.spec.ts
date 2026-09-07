/**
 * Los pesos de los periodos, comprobados.
 *
 * Un peso mal puesto no rompe nada visible: cambia la calificación final de
 * todo el colegio y nadie se entera hasta que sale la boleta del ciclo. Por
 * eso lo que se fija aquí no es la aritmética —que es trivial— sino que el
 * navegador diga EXACTAMENTE lo mismo que el servidor, que es
 * `veredictoPesos()` y `pesosEquitativos()` de
 * `apps/api/src/escuela/dominio/boleta.ts`.
 *
 * Si una de estas pruebas se pone en rojo porque cambió el servidor, lo que
 * hay que cambiar es el código, no la expectativa: una pantalla que dice
 * «cuadra» sobre algo que el servidor rechaza es peor que no decir nada.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  explicarLaSuma,
  faltanteDePesos,
  pesoLegible,
  pesosCuadran,
  pesosInvalidos,
  repartoEquitativo,
  sumaDePesos,
  toleranciaDePesos,
  veredictoDeLaSuma,
} from './pesos';

test('tres tercios de Decimal(4,3) cuadran, aunque no sumen 1 exacto', () => {
  // Es el caso real del sembrado: 0.333 + 0.333 + 0.334. Exigir el 1 exacto
  // rechazaría un reparto que la base guarda perfecto.
  const pesos = [0.333, 0.333, 0.334];
  assert.equal(sumaDePesos(pesos), 1);
  assert.equal(pesosCuadran(pesos), true);
});

test('sin periodos NO cuadra: cero no es «todo en orden»', () => {
  assert.equal(pesosCuadran([]), false);
  assert.equal(veredictoDeLaSuma([]), 'sin-periodos');
});

test('dos trimestres de tres puestos no cuadran, y se dice cuánto falta', () => {
  const pesos = [0.333, 0.333];
  assert.equal(pesosCuadran(pesos), false);
  assert.equal(veredictoDeLaSuma(pesos), 'falta');
  assert.equal(faltanteDePesos(pesos), 0.334);
});

test('pasarse también es no cuadrar, y se distingue de quedarse corto', () => {
  const pesos = [0.5, 0.5, 0.5];
  assert.equal(veredictoDeLaSuma(pesos), 'sobra');
  assert.equal(faltanteDePesos(pesos), -0.5);
});

test('la tolerancia crece con el número de periodos, igual que en el servidor', () => {
  // `boleta.ts: toleranciaPesos` — max(n, 1) * 0.0005 + 1e-9.
  assert.equal(toleranciaDePesos(0), 0.0005 + 1e-9);
  assert.equal(toleranciaDePesos(3), 0.0015 + 1e-9);
  assert.equal(toleranciaDePesos(10), 0.005 + 1e-9);
});

test('la suma no arrastra colas de coma flotante', () => {
  // 0.1 + 0.2 en binario es 0.30000000000000004, y eso pintado en pantalla
  // hace que un director piense que tiene un dato corrupto.
  assert.equal(sumaDePesos([0.1, 0.2]), 0.3);
});

test('un peso fuera de [0,1] se señala aparte: eso nunca es redondeo', () => {
  const periodos = [
    { id: 'a', nombre: 'T1', peso: 0.5 },
    { id: 'b', nombre: 'T2', peso: 1.5 },
    { id: 'c', nombre: 'T3', peso: -0.2 },
  ];
  assert.deepEqual(
    pesosInvalidos(periodos).map((p) => p.id),
    ['b', 'c'],
  );
});

test('el reparto equitativo suma 1 exacto y el sobrante va al último', () => {
  // Determinista a propósito: mañana tiene que volver a salir igual.
  assert.deepEqual(repartoEquitativo(3), [0.333, 0.333, 0.334]);
  assert.deepEqual(repartoEquitativo(4), [0.25, 0.25, 0.25, 0.25]);
  assert.deepEqual(repartoEquitativo(1), [1]);
  assert.deepEqual(repartoEquitativo(0), []);

  for (const n of [2, 3, 5, 6, 7, 9]) {
    assert.equal(sumaDePesos(repartoEquitativo(n)), 1, `${n} periodos no suman 1`);
  }
});

test('el peso se enseña con un decimal: sin él, 0,333 y 0,334 se leen igual', () => {
  assert.equal(pesoLegible(0.333), '33,3 %');
  assert.equal(pesoLegible(0.334), '33,4 %');
  assert.equal(pesoLegible(0), '0,0 %');
  assert.equal(pesoLegible(1), '100,0 %');
  assert.equal(pesoLegible(Number.NaN), '—');
});

test('la explicación habla de la boleta, no de la aritmética', () => {
  // La frase tiene que contestar «¿y esto qué me rompe?», que es lo que un
  // director necesita saber para decidir si le urge.
  const falta = explicarLaSuma([0.333, 0.333]);
  assert.match(falta, /calificación final del ciclo no se calcula/);
  assert.match(falta, /66,6 %/);

  assert.match(explicarLaSuma([0.5, 0.5]), /ya se puede calcular/);
  assert.match(explicarLaSuma([]), /no se puede capturar/);
});
