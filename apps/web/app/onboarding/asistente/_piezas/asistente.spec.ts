import test from 'node:test';
import assert from 'node:assert/strict';

import {
  agregarNivel,
  ajustarFila,
  nivelesDeTabla,
  pasoDeLaUrl,
  tablaDeNiveles,
  totalesDeTabla,
} from './asistente';

test('la tabla de estructura va y vuelve igual que la pide la API', () => {
  const niveles = [
    {
      nivel: 'PRIMARIA' as const,
      grados: 3,
      gruposPorGrado: 1,
      cupo: null,
      turno: 'Matutino',
      porGrado: [
        { grado: 1, gruposPorGrado: 3, cupo: 28 },
        { grado: 2, gruposPorGrado: 2, cupo: 30 },
        { grado: 3, gruposPorGrado: 2, cupo: 30 },
      ],
    },
  ];
  const t = tablaDeNiveles(niveles);
  assert.deepEqual(
    t.filas.map((f) => `${f.grado}:${f.letras}:${f.cupo}`),
    ['1:3:28', '2:2:30', '3:2:30'],
  );
  assert.deepEqual(nivelesDeTabla(t), niveles);
  assert.deepEqual(totalesDeTabla(t), { grupos: 7, lugares: 3 * 28 + 4 * 30 });
});

test('agregar un nivel trae sus grados; ajustar respeta los límites', () => {
  let t = agregarNivel({ filas: [], turnos: {} }, 'PREESCOLAR');
  assert.equal(t.filas.length, 3);
  assert.equal(t.turnos.PREESCOLAR, 'Matutino');
  t = ajustarFila(t, 'PREESCOLAR', 2, { letras: 40, cupo: 0 });
  assert.deepEqual(t.filas[1], { nivel: 'PREESCOLAR', grado: 2, letras: 26, cupo: 1 });
  t = ajustarFila(t, 'PREESCOLAR', 2, { cupo: null });
  assert.equal(t.filas[1]!.cupo, null);
  assert.equal(totalesDeTabla(t).lugares, null);
});

test('el asistente ya no tiene pasos de materias ni de carga: una URL vieja cae en la estructura', async () => {
  const { PASOS_DEL_ASISTENTE } = await import('./asistente');
  assert.deepEqual([...PASOS_DEL_ASISTENTE], ['estructura', 'personal', 'cobro', 'alumnos']);
  assert.equal(pasoDeLaUrl('personal'), 'personal');
  assert.equal(pasoDeLaUrl('materias'), 'estructura');
  assert.equal(pasoDeLaUrl('carga'), 'estructura');
  assert.equal(pasoDeLaUrl('otra'), 'estructura');
  assert.equal(pasoDeLaUrl(null), 'estructura');
});

test('cobro: el paso va antes de alumnos y los campos de pesos se leen como la escuela los escribe', async () => {
  const { PASOS_DEL_ASISTENTE, centavosDeTexto, textoDePesos, fechaDeVencimiento, mesDelPeriodo } = await import(
    './asistente'
  );
  assert.deepEqual([...PASOS_DEL_ASISTENTE].slice(-2), ['cobro', 'alumnos']);
  assert.equal(pasoDeLaUrl('cobro'), 'cobro');
  assert.equal(centavosDeTexto('4,200'), 420_000);
  assert.equal(centavosDeTexto('$3 500.5'), 350_050);
  assert.equal(centavosDeTexto(''), 0);
  assert.equal(centavosDeTexto('4.555'), null);
  assert.equal(centavosDeTexto('mil'), null);
  assert.equal(textoDePesos(420_000), '4200');
  assert.equal(textoDePesos(420_050), '4200.50');
  assert.equal(textoDePesos(0), '');
  assert.equal(fechaDeVencimiento('2026-09-10'), '10 sep 2026');
  assert.equal(mesDelPeriodo('2027-01'), 'Enero');
});
