import { test } from 'node:test';
import assert from 'node:assert/strict';

import { cuotasCubiertas, cuotasPorPagar, juntarPorHijo, type Cuota } from './cuota';

const cuota = (extra: Record<string, unknown> = {}) =>
  ({
    id: 'q1',
    alumnoId: 'a1',
    estado: 'PENDIENTE',
    quienPaga: 'FAMILIA',
    montoCentavos: 20_000,
    pagadoEn: null,
    motivoCondonacion: null,
    ciclo: { nombre: '2026-2027' },
    alumno: { persona: { nombre: 'Valentina' } },
    ...extra,
  }) as unknown as Cuota;

const hijo = (alumnoId: string, pendientes: string[] = []) => ({ alumnoId, nombre: alumnoId, grupo: '1A', pendientes });

test('la cuota va en el bloque de su hijo y no se mezcla con sus colegiaturas', () => {
  const [a1, a2] = juntarPorHijo([hijo('a1', ['c1']), hijo('a2')], [cuota()]);
  assert.deepEqual([a1.pendientes, a1.cuotas.map((c) => c.id)], [['c1'], ['q1']]);
  assert.equal(a2.cuotas.length, 0);
});

test('un hijo que solo tiene cuota también sale, con su nombre', () => {
  const r = juntarPorHijo([], [cuota()]);
  assert.deepEqual(r.map((h) => h.nombre), ['Valentina']);
});

test('ya pagada no ocupa el bloque del hijo', () => {
  assert.equal(juntarPorHijo([], [cuota({ estado: 'PAGADO' })]).length, 0);
});

test('solo es deuda de la familia lo abierto que le toca a ella', () => {
  const r = cuotasPorPagar([
    cuota(),
    cuota({ id: 'q2', estado: 'VENCIDO' }),
    cuota({ id: 'q3', quienPaga: 'ESCUELA' }),
    cuota({ id: 'q4', estado: 'PAGADO' }),
  ]);
  assert.deepEqual(r.map((c) => c.id), ['q1', 'q2']);
});

test('lo cubierto dice si no hubo cobro', () => {
  const [pagada, simulada, condonada] = cuotasCubiertas([
    cuota({ estado: 'PAGADO' }),
    cuota({ estado: 'PAGADO', simulado: true }),
    cuota({ estado: 'CONDONADO', motivoCondonacion: 'beca' }),
  ]);
  assert.equal(pagada.nota, null);
  assert.match(simulada.nota ?? '', /No se te cobró nada/);
  assert.equal(condonada.nota, 'Condonada por el colegio: beca');
});
