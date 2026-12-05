import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import type { IntentoDeEntrega } from '../../../lib/api';
import {
  estadoDeMiEntrega,
  intentoDeLaRubrica,
  intentosRecientesPrimero,
  motivoSinEntrega,
} from './mi-entrega-logica';

const intento = (numero: number, parcial: Partial<IntentoDeEntrega> = {}): IntentoDeEntrega => ({
  id: `i${numero}`,
  numero,
  texto: null,
  enviadoEn: '2026-12-03T20:00:00.000Z',
  tarde: false,
  recibo: 'ABCD-1234',
  estado: 'ENVIADO',
  calificacion: null,
  observacion: null,
  calificadoEn: null,
  archivos: [],
  evaluaciones: [],
  ...parcial,
});

const evaluacion = { criterioId: 'c1', nivelId: 'n1', puntos: 4, comentario: null, criterio: { nombre: 'Fuentes', maxPuntos: 5 }, nivel: { nombre: 'Bueno' } };

describe('estadoDeMiEntrega', () => {
  it('sin intentos: sin entregar, o «en clase» si la tarea es en papel', () => {
    assert.equal(estadoDeMiEntrega({ tipoEntrega: 'ARCHIVO', intentos: [] }).clave, 'SIN_ENTREGAR');
    assert.equal(estadoDeMiEntrega({ tipoEntrega: 'PAPEL', intentos: [] }).clave, 'EN_PAPEL');
  });

  it('con un intento y sin nota publicada: entregada, por calificar', () => {
    const e = estadoDeMiEntrega({ tipoEntrega: 'AMBOS', intentos: [intento(1)] });
    assert.equal(e.clave, 'ENTREGADA');
    assert.equal(e.tono, 'neutro');
  });

  it('con nota publicada: calificada', () => {
    const e = estadoDeMiEntrega({
      tipoEntrega: 'AMBOS',
      intentos: [intento(1, { estado: 'CALIFICADO', calificacion: 88 })],
      entrega: { calificacion: 88 },
    });
    assert.equal(e.clave, 'CALIFICADA');
    assert.equal(e.tono, 'exito');
  });

  it('un intento devuelto manda sobre una nota vieja: hay que corregir', () => {
    const e = estadoDeMiEntrega({
      tipoEntrega: 'AMBOS',
      intentos: [intento(1, { estado: 'CALIFICADO', calificacion: 60 }), intento(2, { estado: 'DEVUELTO' })],
      entrega: { calificacion: 60 },
    });
    assert.equal(e.clave, 'DEVUELTA');
    assert.equal(e.tono, 'aviso');
  });

  it('exenta gana a todo', () => {
    assert.equal(
      estadoDeMiEntrega({ tipoEntrega: 'AMBOS', intentos: [], entrega: { calificacion: null, exenta: true } }).clave,
      'EXENTA',
    );
  });
});

describe('intentoDeLaRubrica', () => {
  it('es el último intento que trae niveles elegidos', () => {
    const a = intento(1, { evaluaciones: [evaluacion] });
    const b = intento(2, { evaluaciones: [] });
    assert.equal(intentoDeLaRubrica([a, b])?.numero, 1);
    const c = intento(3, { evaluaciones: [{ ...evaluacion, criterioId: 'c2' }] });
    assert.equal(intentoDeLaRubrica([a, b, c])?.numero, 3);
  });

  it('sin niveles elegidos no hay nada que marcar', () => {
    assert.equal(intentoDeLaRubrica([intento(1)]), null);
    assert.equal(intentoDeLaRubrica([intento(1, { evaluaciones: [{ ...evaluacion, nivelId: null, nivel: null }] })]), null);
  });
});

describe('intentosRecientesPrimero y motivoSinEntrega', () => {
  it('lo último que mandó va arriba, sin tocar el original', () => {
    const original = [intento(1), intento(2), intento(3)];
    assert.deepEqual(intentosRecientesPrimero(original).map((i) => i.numero), [3, 2, 1]);
    assert.deepEqual(original.map((i) => i.numero), [1, 2, 3]);
  });

  it('dice por qué ya no puede entregar', () => {
    assert.match(motivoSinEntrega(null) ?? '', /en clase/);
    assert.equal(motivoSinEntrega({ permitido: true, tarde: false, numero: 1, restantes: 1 }), null);
    assert.match(motivoSinEntrega({ permitido: false, motivo: 'CERRADA' }) ?? '', /cerró/);
    assert.match(motivoSinEntrega({ permitido: false, motivo: 'SIN_INTENTOS' }) ?? '', /intentos/);
    assert.match(motivoSinEntrega({ permitido: false, motivo: 'AUN_NO_ABRE' }) ?? '', /no abre/);
  });
});
