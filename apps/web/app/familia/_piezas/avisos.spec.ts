/**
 * La bandeja de avisos sabiendo de quién es cada uno, comprobado.
 *
 * Los dos casos delicados, y son los dos de omisión:
 *
 * - Un aviso **sin** `alumnoId` es de la familia entera. Ni se reparte entre
 *   los hijos (saldría tres veces) ni se esconde (son los de dinero).
 * - Un aviso de un alumno que **ya no está** en el expediente sigue en la
 *   bandeja, sin etiqueta. Borrar de la vista algo que la escuela mandó es peor
 *   que enseñarlo sin nombre.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { HijoPortalFamilia } from '@escuela/dominio';
import type { AvisoDelPortal } from '../../../lib/api';

import { avisosDeAcceso, conteoPorHijo, esAvisoDeAcceso, etiquetarAvisos, filtrarAvisos } from './avisos';

function aviso(d: {
  id?: string;
  alumnoId?: string | null;
  titulo?: string;
  leido?: boolean;
}): AvisoDelPortal {
  return {
    id: d.id ?? 'n-1',
    tenantId: 't',
    tutorId: 'tut-1',
    alumnoId: d.alumnoId ?? null,
    canal: 'PORTAL',
    tipo: 'ENTRADA',
    titulo: d.titulo ?? 'Entrada al plantel',
    cuerpo: 'cuerpo',
    leidaEn: d.leido ? '2026-09-30T10:00:00Z' : null,
    enviadaEn: null,
    error: null,
    creadoEn: '2026-09-30T09:00:00Z',
  } as unknown as AvisoDelPortal;
}

function hijo(nombre: string, id = `alu-${nombre}`): HijoPortalFamilia {
  return {
    id,
    nivel: 'PRIMARIA',
    persona: { id: `per-${nombre}`, nombre },
    grupo: { id: 'g-1', nombre: '3B' },
    tutores: [],
  } as unknown as HijoPortalFamilia;
}

const SOFIA = hijo('Sofía Ramírez López', 'alu-sofia');
const MATEO = hijo('Mateo Ramírez López', 'alu-mateo');

/* ══════════════════════════════════════════════════════════════════════════
   De quién es cada aviso
   ══════════════════════════════════════════════════════════════════════════ */

test('sin avisos la bandeja está vacía y no es un error', () => {
  assert.deepEqual(etiquetarAvisos([], [SOFIA]), []);
});

test('el aviso de un hijo se etiqueta con su nombre de pila', () => {
  // El completo no cabe en una etiqueta de móvil, y en una familia el apellido
  // es el mismo para los tres: no distingue nada.
  const [e] = etiquetarAvisos([aviso({ alumnoId: 'alu-sofia' })], [SOFIA, MATEO]);
  assert.equal(e!.hijo, 'Sofía');
  assert.equal(e!.hijoId, 'alu-sofia');
});

test('tres «Entrada al plantel» seguidas dejan de ser indistinguibles', () => {
  // El defecto entero. Sin etiqueta, la madre lee el mismo título tres veces y
  // no sabe cuál de sus hijos entró.
  const etiquetados = etiquetarAvisos(
    [
      aviso({ id: 'a', alumnoId: 'alu-sofia' }),
      aviso({ id: 'b', alumnoId: 'alu-mateo' }),
      aviso({ id: 'c', alumnoId: 'alu-sofia' }),
    ],
    [SOFIA, MATEO],
  );
  assert.deepEqual(
    etiquetados.map((e) => e.hijo),
    ['Sofía', 'Mateo', 'Sofía'],
  );
});

test('el aviso sin alumno es de la familia y no se reparte entre los hijos', () => {
  // Un cobro del ciclo o un resumen semanal. Repartirlo lo enseñaría tres
  // veces; esconderlo dejaría fuera justo los de dinero.
  const etiquetados = etiquetarAvisos([aviso({ alumnoId: null })], [SOFIA, MATEO]);
  assert.equal(etiquetados.length, 1);
  assert.equal(etiquetados[0]!.hijoId, null);
  assert.equal(etiquetados[0]!.hijo, null);
});

test('el aviso de un hijo que ya no está en el expediente se queda, sin etiqueta', () => {
  // Baja, cambio de colegio o corrección del vínculo. El aviso sigue siendo
  // suyo y borrarlo de la vista es peor que no poder nombrarlo.
  const etiquetados = etiquetarAvisos([aviso({ alumnoId: 'alu-fantasma' })], [SOFIA]);
  assert.equal(etiquetados.length, 1, 'no se tira');
  assert.equal(etiquetados[0]!.hijo, null, 'y no se le inventa un nombre');
  assert.equal(etiquetados[0]!.hijoId, null);
});

test('el orden de la bandeja no se toca', () => {
  // Llega ordenada por fecha desde el servidor y así se queda: etiquetar no es
  // reordenar.
  const etiquetados = etiquetarAvisos(
    [aviso({ id: 'a' }), aviso({ id: 'b' }), aviso({ id: 'c' })],
    [SOFIA],
  );
  assert.deepEqual(
    etiquetados.map((e) => e.aviso.id),
    ['a', 'b', 'c'],
  );
});

/* ══════════════════════════════════════════════════════════════════════════
   El conteo de los filtros
   ══════════════════════════════════════════════════════════════════════════ */

test('cada hijo tiene su cuenta de sin leer y de total', () => {
  const etiquetados = etiquetarAvisos(
    [
      aviso({ id: 'a', alumnoId: 'alu-sofia' }),
      aviso({ id: 'b', alumnoId: 'alu-sofia', leido: true }),
      aviso({ id: 'c', alumnoId: 'alu-mateo' }),
    ],
    [SOFIA, MATEO],
  );
  assert.deepEqual(conteoPorHijo(etiquetados, [SOFIA, MATEO]), [
    { hijoId: 'alu-sofia', hijo: 'Sofía', sinLeer: 1, total: 2 },
    { hijoId: 'alu-mateo', hijo: 'Mateo', sinLeer: 1, total: 1 },
  ]);
});

test('el hijo sin un solo aviso aparece igual, con cero', () => {
  // Un filtro que aparece y desaparece según el día es un filtro que no se
  // aprende a usar.
  const etiquetados = etiquetarAvisos([aviso({ alumnoId: 'alu-sofia' })], [SOFIA, MATEO]);
  const cuentas = conteoPorHijo(etiquetados, [SOFIA, MATEO]);
  assert.equal(cuentas.length, 2);
  assert.deepEqual(cuentas[1], { hijoId: 'alu-mateo', hijo: 'Mateo', sinLeer: 0, total: 0 });
});

test('la fila de «la familia» solo sale cuando hay avisos que son de la familia', () => {
  const soloDeHijos = etiquetarAvisos([aviso({ alumnoId: 'alu-sofia' })], [SOFIA]);
  assert.deepEqual(
    conteoPorHijo(soloDeHijos, [SOFIA]).map((c) => c.hijoId),
    ['alu-sofia'],
    'un botón que siempre dice (0) ocupa una línea de móvil para nada',
  );

  const conFamilia = etiquetarAvisos(
    [aviso({ id: 'a', alumnoId: 'alu-sofia' }), aviso({ id: 'b', alumnoId: null })],
    [SOFIA],
  );
  assert.deepEqual(
    conteoPorHijo(conFamilia, [SOFIA]).map((c) => [c.hijoId, c.total]),
    [
      ['alu-sofia', 1],
      [null, 1],
    ],
  );
});

test('el aviso de un hijo desaparecido se cuenta con los de la familia y no se pierde', () => {
  const etiquetados = etiquetarAvisos([aviso({ alumnoId: 'alu-fantasma' })], [SOFIA]);
  const cuentas = conteoPorHijo(etiquetados, [SOFIA]);
  assert.deepEqual(
    cuentas.map((c) => [c.hijoId, c.total]),
    [
      ['alu-sofia', 0],
      [null, 1],
    ],
  );
});

test('el orden de los filtros es el de los hijos, con la familia al final', () => {
  const etiquetados = etiquetarAvisos([aviso({ alumnoId: null })], [SOFIA, MATEO]);
  assert.deepEqual(
    conteoPorHijo(etiquetados, [SOFIA, MATEO]).map((c) => c.hijo),
    ['Sofía', 'Mateo', 'De la familia'],
  );
});

/* ══════════════════════════════════════════════════════════════════════════
   Los filtros
   ══════════════════════════════════════════════════════════════════════════ */

const TRES = () =>
  etiquetarAvisos(
    [
      aviso({ id: 'a', alumnoId: 'alu-sofia' }),
      aviso({ id: 'b', alumnoId: 'alu-mateo', leido: true }),
      aviso({ id: 'c', alumnoId: null }),
    ],
    [SOFIA, MATEO],
  );

test('sin filtro se enseñan todos', () => {
  assert.equal(filtrarAvisos(TRES()).length, 3);
});

test('filtrar por un hijo deja solo los suyos', () => {
  assert.deepEqual(
    filtrarAvisos(TRES(), { hijoId: 'alu-sofia' }).map((e) => e.aviso.id),
    ['a'],
  );
});

test('filtrar por «la familia» es filtrar por null, y no es lo mismo que no filtrar', () => {
  // La distinción que el tipo tiene que sostener: `undefined` es «todos» y
  // `null` es «los que no son de ningún hijo». Un `hijoId?: string` a secas
  // no puede expresar la segunda y dejaría el filtro de familia sin escribir.
  assert.deepEqual(
    filtrarAvisos(TRES(), { hijoId: null }).map((e) => e.aviso.id),
    ['c'],
  );
});

test('los dos filtros se aplican a la vez', () => {
  assert.deepEqual(
    filtrarAvisos(TRES(), { soloSinLeer: true }).map((e) => e.aviso.id),
    ['a', 'c'],
  );
  assert.deepEqual(filtrarAvisos(TRES(), { hijoId: 'alu-mateo', soloSinLeer: true }), []);
});

test('solo accesos: se cuentan entradas, salidas, inasistencia, cobros y permisos; lo académico no', () => {
  for (const tipo of ['ENTRADA', 'SALIDA', 'INASISTENCIA', 'COBRO', 'CONSENTIMIENTO', 'RESUMEN_DIARIO']) {
    assert.equal(esAvisoDeAcceso({ tipo } as never), true, tipo);
  }
  for (const tipo of ['TAREA', 'CALIFICACION', 'BOLETA', 'COMUNICADO', 'MENSAJE', 'CONDUCTA', 'REUNION', 'DIGEST_SEMANAL', 'FALTA_A_CLASE']) {
    assert.equal(esAvisoDeAcceso({ tipo } as never), false, tipo);
  }
});

test('avisosDeAcceso conserva el orden y no toca la lista original', () => {
  const lista = [
    aviso({ id: 'a', titulo: 'A' }),
    { ...aviso({ id: 'b' }), tipo: 'TAREA' } as unknown as AvisoDelPortal,
    { ...aviso({ id: 'c' }), tipo: 'COBRO' } as unknown as AvisoDelPortal,
  ];
  assert.deepEqual(avisosDeAcceso(lista).map((a) => a.id), ['a', 'c']);
  assert.equal(lista.length, 3);
});
