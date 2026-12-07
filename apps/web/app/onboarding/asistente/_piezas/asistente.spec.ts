import test from 'node:test';
import assert from 'node:assert/strict';

import type { CargaDelNivel } from '../../../../lib/api-asistente';
import {
  agregarNivel,
  ajustarFila,
  asignacionInicial,
  avanceDeCarga,
  avisosDeTope,
  cambiosDeCarga,
  celda,
  horasProyectadas,
  nivelesDeTabla,
  nombreCorto,
  pasoDeLaUrl,
  tablaDeNiveles,
  titularDaTodas,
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

const carga: CargaDelNivel = {
  ciclo: '2026-2027',
  nivel: 'PRIMARIA',
  grupos: [
    { id: 'g1a', nombre: '1o Primaria A', grado: 1, letra: 'A' },
    { id: 'g1b', nombre: '1o Primaria B', grado: 1, letra: 'B' },
  ],
  materiasPorGrado: {
    1: [
      { materiaId: 'len', nombre: 'Lenguajes', horasSemana: 10 },
      { materiaId: 'ing', nombre: 'Inglés', horasSemana: 3 },
    ],
  },
  celdas: [{ grupoId: 'g1a', materiaId: 'ing', cursoId: 'c1', usuarioId: 'smith' }],
  docentes: [
    { id: 'ana', nombre: 'Ana Ruiz', rol: 'DOCENTE', topeHorasSemana: 12, horas: 0 },
    { id: 'smith', nombre: 'John Smith', rol: 'DOCENTE', topeHorasSemana: 4, horas: 5 },
  ],
};

test('«la titular da todas» llena el renglón y respeta a la de inglés', () => {
  const a = titularDaTodas(carga, asignacionInicial(carga), 'g1a', 'ana');
  assert.equal(a[celda('g1a', 'len')], 'ana');
  assert.equal(a[celda('g1a', 'ing')], 'smith');
  assert.equal(titularDaTodas(carga, a, 'g1a', 'ana', true)[celda('g1a', 'ing')], 'ana');
});

test('horas proyectadas y aviso de tope (no bloquea)', () => {
  let a = titularDaTodas(carga, asignacionInicial(carga), 'g1a', 'ana');
  a = { ...a, [celda('g1b', 'ing')]: 'smith' };
  const h = horasProyectadas(carga, a);
  // Smith ya daba 5 h en total, 3 de ellas aquí: 2 de otros niveles + 3 + 3.
  assert.equal(h.get('smith'), 8);
  assert.equal(h.get('ana'), 10);
  assert.deepEqual(avisosDeTope(carga, a), [{ usuarioId: 'smith', nombre: 'John Smith', horas: 8, tope: 4 }]);
  assert.deepEqual(avanceDeCarga(carga, a), { celdas: 4, conMaestro: 3 });
  assert.deepEqual(cambiosDeCarga(carga, a), [
    { grupoId: 'g1a', materiaId: 'len', usuarioId: 'ana' },
    { grupoId: 'g1b', materiaId: 'ing', usuarioId: 'smith' },
  ]);
});

test('paso de la URL y nombre corto', () => {
  assert.equal(pasoDeLaUrl('carga'), 'carga');
  assert.equal(pasoDeLaUrl('otra'), 'estructura');
  assert.equal(pasoDeLaUrl(null), 'estructura');
  assert.equal(nombreCorto('Rosa María Juárez'), 'R. María Juárez');
  assert.equal(nombreCorto('Ana'), 'Ana');
});

test('sinNivel quita solo el paréntesis del nivel', async () => {
  const { sinNivel } = await import('./asistente');
  assert.equal(sinNivel('Lenguajes (Primaria)'), 'Lenguajes');
  assert.equal(sinNivel('Ética, Naturaleza y Sociedades (Preescolar)'), 'Ética, Naturaleza y Sociedades');
  assert.equal(sinNivel('Inglés (avanzado)'), 'Inglés (avanzado)');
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
