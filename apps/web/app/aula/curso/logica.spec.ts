import test from 'node:test';
import assert from 'node:assert/strict';

import {
  adelantoDeMover,
  columnasDe,
  diaEnZona,
  finDelDiaEn,
  moverAlDia,
  moverEntreColumnas,
  rejillaDelMes,
  SIN_UNIDAD,
  sumaDePesos,
  tituloDeArchivo,
} from './logica';
import type { ElementoDeUnidad, UnidadDelCurso } from '../../../lib/api-unidades';

const ZONA = 'America/Mexico_City';
const tarea = (id: string, venceEn: string | null = null): ElementoDeUnidad => ({
  tipo: 'TAREA',
  id,
  titulo: id,
  clase: 'TAREA',
  venceEn,
  abreEn: null,
  orden: 0,
});
const unidad = (id: string, extra: Partial<UnidadDelCurso> = {}): UnidadDelCurso => ({
  id,
  titulo: id,
  orden: 0,
  iniciaEn: null,
  terminaEn: null,
  pesoPct: null,
  publicaEn: null,
  estado: 'BORRADOR',
  elementos: [],
  ...extra,
});

test('mueve entre columnas y dentro de la misma', () => {
    const c = columnasDe([unidad('u1', { elementos: [tarea('a'), tarea('b')] }), unidad('u2')], [tarea('x')]);
    const c1 = moverEntreColumnas(c, 'TAREA:a', 'u2', 0);
    assert.deepEqual(c1.u1.map((e) => e.id), ['b']);
    assert.deepEqual(c1.u2.map((e) => e.id), ['a']);
    const c2 = moverEntreColumnas(c, 'TAREA:a', 'u1', 5);
    assert.deepEqual(c2.u1.map((e) => e.id), ['b', 'a']);
    const c3 = moverEntreColumnas(c, 'TAREA:x', 'u1', 1);
    assert.deepEqual(c3[SIN_UNIDAD], []);
    assert.deepEqual(c3.u1.map((e) => e.id), ['a', 'x', 'b']);
  });

test('fin del día en Puebla', () => {
    assert.equal(finDelDiaEn('2026-12-18T18:00:00Z', ZONA).toISOString(), '2026-12-19T05:59:59.999Z');
  });

test('adelanta el ajuste de fecha y si la familia la verá (el ejemplo del boceto)', () => {
    const destino = unidad('u2', { iniciaEn: '2026-12-15T06:00:00Z', terminaEn: '2026-12-18T18:00:00Z', estado: 'PUBLICADA' });
    const a = adelantoDeMover(tarea('t', '2027-01-12T05:59:00Z'), unidad('u3'), destino, ZONA);
    assert.equal(a.nuevaFecha?.toISOString(), '2026-12-19T05:59:59.999Z');
    assert.equal(a.visibilidad, 'SE_MUESTRA');
    assert.deepEqual(adelantoDeMover(tarea('t', '2026-12-17T05:59:00Z'), null, destino, ZONA), {
      nuevaFecha: null,
      visibilidad: 'IGUAL',
    });
  });

test('suma de % y títulos de archivo', () => {
    assert.equal(sumaDePesos([{ pesoPct: 30 }, { pesoPct: null }, { pesoPct: 25.5 }]), 55.5);
    assert.equal(tituloDeArchivo('Guia_fracciones-2.pdf'), 'Guia fracciones 2');
    assert.equal(tituloDeArchivo('.pdf'), 'Material');
  });

test('calendario: misma hora otro día y rejilla de lunes a domingo', () => {
  // Vence el jueves 17 a las 23:59 de Puebla; se suelta en el lunes 21.
  const nueva = moverAlDia('2026-12-18T05:59:00.000Z', '2026-12-21', ZONA);
  assert.equal(nueva.toISOString(), '2026-12-22T05:59:00.000Z');
  assert.equal(diaEnZona('2026-12-18T05:59:00.000Z', ZONA), '2026-12-17');
  const r = rejillaDelMes('2026-12-01');
  assert.equal(r[0][0], '2026-11-30');
  assert.equal(r.length, 5);
  assert.ok(r.every((s) => s.length === 7));
});
