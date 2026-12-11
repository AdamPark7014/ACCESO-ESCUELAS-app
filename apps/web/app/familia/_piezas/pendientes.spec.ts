/**
 * La tira de resumen de la portada, comprobada.
 *
 * Lo que más importa fijar: «todavía no lo sé» no es cero (nada de «Al día»
 * mientras una fuente no ha contestado), un 403 esconde la casilla, y los
 * permisos de rostro se cuentan solo donde este tutor puede firmar.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { ConsentimientoDelPortal, HijoPortalFamilia } from '@escuela/dominio';

import type { CargoDeuda } from './cargos';
import type { EstadoDelDia } from './dia-escolar';
import type { Carga } from './fuente';
import {
  casillaDeAvisos,
  casillaDeEntradas,
  casillaDePagos,
  casillaDeRostro,
  rostrosSinAutorizar,
} from './pendientes';

const pesos = (c: number) => `$${(c / 100).toFixed(2)}`;
const listo = <T>(datos: T): Carga<T> => ({ estado: 'listo', datos });
const CARGANDO: Carga<never> = { estado: 'cargando' };
const ERROR: Carga<never> = { estado: 'error', error: new Error('x') };
const PERMISO: Carga<never> = { estado: 'sin-permiso' };

function hijo(id: string, puedeConsentir = true): HijoPortalFamilia {
  return {
    id,
    nivel: 'PRIMARIA',
    persona: { id: `p-${id}`, nombre: `Niño ${id}` },
    grupo: null,
    tutores: [{ parentesco: 'madre', puedeConsentir }],
  } as unknown as HijoPortalFamilia;
}

const aviso = (leida: boolean) => ({ leidaEn: leida ? '2026-12-11T14:00:00.000Z' : null });

const cargo = (estado: string, montoCentavos = 30_000): CargoDeuda => ({
  id: Math.random().toString(),
  alumnoId: 'a1',
  estado,
  montoCentavos,
});

const firma = (alumnoId: string, proposito: string, estado = 'OTORGADO') =>
  ({ id: `${alumnoId}-${proposito}`, alumnoId, proposito, estado }) as unknown as ConsentimientoDelPortal;

const entro: EstadoDelDia = { tipo: 'dentro', entrada: '8:05 a.m.', entradaAMano: false, retardo: 'puntual' };
const salio: EstadoDelDia = { tipo: 'salio', entrada: '8:05 a.m.', entradaAMano: false, salida: '1:20 p.m.', retardo: 'puntual' };
const soloSalida: EstadoDelDia = { tipo: 'salio', entrada: null, entradaAMano: false, salida: '1:20 p.m.', retardo: 'sin-juzgar' };
const pronto: EstadoDelDia = {
  tipo: 'sin-paso',
  finDeSemana: false,
  horario: { esperado: false, limite: '8:45 a.m.', ventana: '' },
};
const tarde: EstadoDelDia = {
  tipo: 'sin-paso',
  finDeSemana: false,
  horario: { esperado: true, limite: '8:45 a.m.', ventana: '' },
};
const sabado: EstadoDelDia = { tipo: 'sin-paso', finDeSemana: true, horario: null };

// ── Entradas ───────────────────────────────────────────────────────────────

test('entradas: «2 de 3» cuenta a quien ya entró, haya salido o no', () => {
  const c = casillaDeEntradas(listo([entro, salio, pronto]))!;
  assert.equal(c.cifra, '2 de 3');
  assert.equal(c.texto, 'ya entraron');
  assert.equal(c.tono, 'neutro');
  assert.deepEqual(c.destino, { ancla: 'hoy' });
});

test('entradas: quien solo tiene salida NO cuenta como que entró', () => {
  assert.equal(casillaDeEntradas(listo([soloSalida]))!.cifra, '0 de 1');
});

test('entradas: todos adentro es buena noticia; con uno de un solo hijo, singular', () => {
  assert.equal(casillaDeEntradas(listo([entro, entro]))!.tono, 'ok');
  const uno = casillaDeEntradas(listo([entro]))!;
  assert.equal(uno.texto, 'ya entró');
  assert.equal(casillaDeEntradas(listo([pronto]))!.texto, 'todavía sin entrada');
});

test('entradas: pide atención solo cuando ya pasó la hora de alguien', () => {
  assert.equal(casillaDeEntradas(listo([entro, tarde]))!.tono, 'atencion');
  assert.equal(casillaDeEntradas(listo([entro, pronto]))!.tono, 'neutro');
});

test('entradas: en fin de semana no se dice «0 de 3»', () => {
  const c = casillaDeEntradas(listo([sabado, sabado]))!;
  assert.equal(c.cifra, 'Fin de semana');
  assert.equal(c.tono, 'neutro');
});

test('entradas: cargando y error son estados, no «0 de 0»', () => {
  assert.equal(casillaDeEntradas(CARGANDO)!.tono, 'cargando');
  assert.equal(casillaDeEntradas(ERROR)!.tono, 'error');
});

// ── Avisos ─────────────────────────────────────────────────────────────────

test('avisos: sin leer cuenta solo los que no tienen leidaEn', () => {
  const c = casillaDeAvisos(listo([aviso(false), aviso(true), aviso(false)]))!;
  assert.equal(c.cifra, '2');
  assert.equal(c.texto, 'avisos sin leer');
  assert.equal(c.tono, 'atencion');
  assert.deepEqual(c.destino, { ruta: '/familia/avisos' });
});

test('avisos: uno en singular y ninguno es «Al día»', () => {
  assert.equal(casillaDeAvisos(listo([aviso(false)]))!.texto, 'aviso sin leer');
  const alDia = casillaDeAvisos(listo([aviso(true)]))!;
  assert.equal(alDia.cifra, 'Al día');
  assert.equal(alDia.tono, 'ok');
});

test('avisos: «Al día» jamás sale mientras la fuente no contestó o falló', () => {
  assert.equal(casillaDeAvisos(CARGANDO)!.tono, 'cargando');
  assert.equal(casillaDeAvisos(ERROR)!.tono, 'error');
  assert.equal(casillaDeAvisos(ERROR)!.cifra, 'Sin datos');
});

test('avisos: un 403 esconde la casilla', () => {
  assert.equal(casillaDeAvisos(PERMISO), null);
});

// ── Pagos ──────────────────────────────────────────────────────────────────

test('pagos: suma en centavos solo lo pendiente y lo vencido', () => {
  const c = casillaDePagos(listo([cargo('PENDIENTE', 1_000), cargo('VENCIDO', 2_050), cargo('PAGADO', 99_999)]), pesos)!;
  assert.equal(c.cifra, '$30.50');
  assert.equal(c.texto, 'por pagar · 1 vencido');
  assert.equal(c.tono, 'urgente');
  assert.deepEqual(c.destino, { ruta: '/colegiaturas' });
});

test('pagos: sin vencidos pide atención pero no es urgente', () => {
  const c = casillaDePagos(listo([cargo('PENDIENTE')]), pesos)!;
  assert.equal(c.texto, 'por pagar');
  assert.equal(c.tono, 'atencion');
});

test('pagos: varios vencidos van en plural', () => {
  assert.equal(casillaDePagos(listo([cargo('VENCIDO'), cargo('VENCIDO')]), pesos)!.texto, 'por pagar · 2 vencidos');
});

test('pagos: sin deuda es «Al corriente», y solo con la cuenta en la mano', () => {
  const c = casillaDePagos(listo([cargo('PAGADO')]), pesos)!;
  assert.equal(c.cifra, 'Al corriente');
  assert.equal(c.tono, 'ok');
  assert.equal(casillaDePagos(CARGANDO, pesos)!.tono, 'cargando');
  assert.equal(casillaDePagos(ERROR, pesos)!.tono, 'error');
  assert.equal(casillaDePagos(PERMISO, pesos), null);
});

// ── Rostro ─────────────────────────────────────────────────────────────────

test('rostro: cuenta los hijos que este tutor puede firmar y aún no firma', () => {
  const hijos = [hijo('a'), hijo('b'), hijo('c')];
  assert.equal(rostrosSinAutorizar(hijos, []), 3);
  assert.equal(rostrosSinAutorizar(hijos, [firma('a', 'FACIAL_BIOMETRICO')]), 2);
});

test('rostro: un permiso retirado o de otro propósito no cuenta como firmado', () => {
  const hijos = [hijo('a')];
  assert.equal(rostrosSinAutorizar(hijos, [firma('a', 'FACIAL_BIOMETRICO', 'REVOCADO')]), 1);
  assert.equal(rostrosSinAutorizar(hijos, [firma('a', 'COMUNICACIONES')]), 1);
});

test('rostro: el hijo del que no puede consentir no es tarea suya', () => {
  assert.equal(rostrosSinAutorizar([hijo('a', false), hijo('b')], []), 1);
});

test('rostro: la casilla dice cuántos faltan y lleva a su sección', () => {
  const c = casillaDeRostro([hijo('a'), hijo('b')], listo([firma('a', 'FACIAL_BIOMETRICO')]))!;
  assert.equal(c.cifra, '1');
  assert.equal(c.texto, 'rostro sin autorizar');
  assert.equal(c.tono, 'atencion');
  assert.deepEqual(c.destino, { ancla: 'rostro' });
});

test('rostro: todo firmado es «Listo»; cargando, error y 403 son estados', () => {
  const todo = casillaDeRostro([hijo('a')], listo([firma('a', 'FACIAL_BIOMETRICO')]))!;
  assert.equal(todo.cifra, 'Listo');
  assert.equal(todo.tono, 'ok');
  assert.equal(casillaDeRostro([hijo('a')], CARGANDO)!.tono, 'cargando');
  assert.equal(casillaDeRostro([hijo('a')], ERROR)!.tono, 'error');
  assert.equal(casillaDeRostro([hijo('a')], PERMISO), null);
});
