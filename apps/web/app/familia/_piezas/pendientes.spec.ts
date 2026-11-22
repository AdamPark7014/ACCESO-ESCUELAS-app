/**
 * La tira de pendientes del portal, comprobada.
 *
 * Lo que más importa fijar: `null` no es cero (nada de «Al día» mientras una
 * fuente no ha contestado) y los permisos se cuentan solo donde este tutor
 * puede firmar.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type {
  CargoConAlumno,
  ConsentimientoDelPortal,
  HijoPortalFamilia,
  Notificacion,
} from '@escuela/dominio';

import { pendientesDeLaFamilia, permisosSinFirmar, type EntradaPendientes } from './pendientes';
import type { TareaProxima } from './tareas';

const AHORA = new Date('2026-11-23T15:00:00.000Z');
const PROPOSITOS = ['FACIAL_BIOMETRICO', 'COMUNICACIONES', 'LMS'];
const pesos = (c: number) => `$${(c / 100).toFixed(2)}`;

function hijo(id: string, puedeConsentir = true): HijoPortalFamilia {
  return {
    id,
    nivel: 'PRIMARIA',
    persona: { id: `p-${id}`, nombre: `Niño ${id}` },
    grupo: null,
    tutores: [{ parentesco: 'madre', puedeConsentir }],
  } as unknown as HijoPortalFamilia;
}

const aviso = (leida: boolean) =>
  ({ id: Math.random().toString(), leidaEn: leida ? AHORA.toISOString() : null }) as unknown as Notificacion;

const cargo = (estado: string, montoCentavos = 30_000) =>
  ({ id: Math.random().toString(), estado, montoCentavos }) as unknown as CargoConAlumno;

const firma = (alumnoId: string, proposito: string, estado = 'OTORGADO') =>
  ({ id: `${alumnoId}-${proposito}`, alumnoId, proposito, estado }) as unknown as ConsentimientoDelPortal;

const tarea = (dias: number): TareaProxima => ({
  id: `t${dias}`,
  titulo: 'x',
  curso: 'c',
  cursoId: 'c',
  hijo: 'h',
  hijoId: 'h',
  venceEn: new Date(AHORA.getTime() + dias * 86_400_000).toISOString(),
  entregada: null,
});

function entrada(parcial: Partial<EntradaPendientes>): EntradaPendientes {
  return {
    avisos: [],
    cargos: [],
    tareas: [],
    hijos: [hijo('a')],
    consentimientos: PROPOSITOS.map((p) => firma('a', p)),
    propositos: PROPOSITOS,
    pesos,
    ahora: AHORA,
    ...parcial,
  };
}

test('siempre son cuatro y en el mismo orden', () => {
  const r = pendientesDeLaFamilia(entrada({}));
  assert.deepEqual(
    r.map((p) => p.clave),
    ['avisos', 'pagos', 'entregas', 'permisos'],
  );
  assert.ok(r.every((p) => p.tono === 'ok'));
});

test('null no es cero: mientras no contesta, se dice que se consulta', () => {
  const r = pendientesDeLaFamilia(
    entrada({ avisos: null, cargos: null, tareas: null, consentimientos: null }),
  );
  assert.ok(r.every((p) => p.tono === 'cargando'));
  assert.ok(r.every((p) => !/día|corriente|Listo/.test(p.cifra)));
});

test('avisos: cuenta solo los no leídos', () => {
  const [a] = pendientesDeLaFamilia(entrada({ avisos: [aviso(false), aviso(true), aviso(false)] }));
  assert.equal(a!.cifra, '2');
  assert.equal(a!.texto, 'avisos sin leer');
  const [uno] = pendientesDeLaFamilia(entrada({ avisos: [aviso(false)] }));
  assert.equal(uno!.texto, 'aviso sin leer');
});

test('pagos: suma en centavos solo PENDIENTE y VENCIDO; vencido es urgente', () => {
  const r = pendientesDeLaFamilia(
    entrada({ cargos: [cargo('PENDIENTE'), cargo('PAGADO'), cargo('CONDONADO'), cargo('PENDIENTE', 15_050)] }),
  );
  assert.equal(r[1]!.cifra, '$450.50');
  assert.equal(r[1]!.tono, 'atencion');
  const v = pendientesDeLaFamilia(entrada({ cargos: [cargo('VENCIDO')] }));
  assert.equal(v[1]!.tono, 'urgente');
});

test('entregas: solo las de los próximos siete días', () => {
  const r = pendientesDeLaFamilia(entrada({ tareas: [tarea(1), tarea(6), tarea(8), tarea(20)] }));
  assert.equal(r[2]!.cifra, '2');
});

test('permisos: solo los que este tutor puede firmar y no ha firmado', () => {
  const hijos = [hijo('a'), hijo('b'), hijo('abuela', false)];
  const firmas = [firma('a', 'FACIAL_BIOMETRICO'), firma('a', 'LMS', 'REVOCADO')];
  // a: le faltan COMUNICACIONES y LMS (revocado no cuenta); b: los tres; abuela: ninguno.
  assert.equal(permisosSinFirmar(hijos, firmas, PROPOSITOS), 5);
  const r = pendientesDeLaFamilia(entrada({ hijos, consentimientos: firmas }));
  assert.equal(r[3]!.cifra, '5');
  assert.match(r[3]!.texto, /por ti/);
});

test('sin hijos de los que pueda firmar, no hay nada por firmar', () => {
  assert.equal(permisosSinFirmar([hijo('x', false)], [], PROPOSITOS), 0);
});
