import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import type { PaseDeClase } from '../../../lib/api';
import { aplicarPuerta, detalleDePuerta, porRevisar, resumenDePuerta, sinDecidir, textoBotonPuerta } from './pase-con-puerta';

type A = PaseDeClase['alumnos'][number];
const a = (id: string, puerta: A['puerta'], extra: Partial<A> = {}): A => ({
  id,
  nombre: id,
  estado: null,
  puerta,
  horaEntrada: puerta === 'DENTRO' ? '07:18' : null,
  horaSalida: puerta === 'SALIO' ? '09:40' : null,
  sugerido: puerta === 'DENTRO' ? 'PRESENTE' : puerta === 'SIN_ENTRADA' ? 'FALTA' : null,
  ...extra,
});

describe('pase en un toque (web)', () => {
  const grupo = [a('ana', 'DENTRO'), a('diego', 'SIN_ENTRADA'), a('tomas', 'SALIO'), a('lu', 'SIN_ENTRADA'), a('x', 'INCIERTO')];

  it('cuenta lo que dice la puerta', () => {
    assert.deepEqual(resumenDePuerta(grupo), { dentro: 1, sinEntrada: 2, salio: 1, inciertos: 1 });
    assert.equal(textoBotonPuerta(resumenDePuerta(grupo)), 'Todos presentes menos 2');
    assert.equal(textoBotonPuerta(resumenDePuerta([a('ana', 'DENTRO')])), 'Todos presentes');
  });

  it('«Revisa estos» lleva primero a quien no entró, luego a quien salió', () => {
    const { revisa, dentro } = porRevisar(grupo);
    assert.deepEqual(revisa.map((x) => x.id), ['diego', 'lu', 'tomas', 'x']);
    assert.deepEqual(dentro.map((x) => x.id), ['ana']);
  });

  it('el botón marca presente y falta, y deja sin marcar a quien salió', () => {
    const todos = Object.fromEntries(grupo.map((x) => [x.id, 'PRESENTE' as const]));
    const m = aplicarPuerta(grupo, todos);
    assert.deepEqual(m, { ana: 'PRESENTE', diego: 'FALTA', tomas: null, lu: 'FALTA', x: null });
    assert.equal(sinDecidir(grupo, m), 2);
  });

  it('no pisa un pase que ya se había guardado', () => {
    const ya = [a('diego', 'SIN_ENTRADA', { estado: 'JUSTIFICADA' })];
    assert.deepEqual(aplicarPuerta(ya, { diego: 'JUSTIFICADA' }), { diego: 'JUSTIFICADA' });
  });

  it('sin puerta no cambia nada', () => {
    const sin = [a('ana', null)];
    assert.deepEqual(aplicarPuerta(sin, { ana: 'PRESENTE' }), { ana: 'PRESENTE' });
    assert.equal(detalleDePuerta(sin[0]!), null);
  });

  it('texto bajo el nombre', () => {
    assert.equal(detalleDePuerta(a('ana', 'DENTRO')), 'entró 7:18');
    assert.equal(detalleDePuerta(a('d', 'SIN_ENTRADA')), 'sin entrada hoy');
    assert.equal(detalleDePuerta(a('t', 'SALIO')), 'salió 9:40 · decide tú');
  });
});
