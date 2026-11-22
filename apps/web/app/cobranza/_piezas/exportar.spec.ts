import test from 'node:test';
import assert from 'node:assert/strict';

import { aCsv } from '../../alumnos/_piezas/csv';
import { COLUMNAS_CSV_CARGOS, centavosATexto } from './exportar';
import type { FilaCargo } from './dinero';

test('centavos a texto sin flotantes', () => {
  assert.equal(centavosATexto(30000), '300.00');
  assert.equal(centavosATexto(30050), '300.50');
  assert.equal(centavosATexto(5), '0.05');
  assert.equal(centavosATexto(0), '0.00');
  assert.equal(centavosATexto(-1999), '-19.99');
  // Caso clásico de coma flotante: 0.1 + 0.2.
  assert.equal(centavosATexto(10 + 20), '0.30');
});

test('el CSV de cargos lleva estado y quién paga en castellano', () => {
  const fila = {
    id: 'c1',
    alumno: 'Ana Ruiz',
    alumnoId: 'a',
    familiaId: 'f',
    familia: 'Familia Ruiz, Pérez',
    ciclo: '2026-2027',
    cicloId: 'ci',
    quienPaga: 'FAMILIA',
    estado: 'VENCIDO',
    montoCentavos: 30050,
    motivo: null,
    buscable: '',
    intentos: 2,
    ultimoProveedor: null,
    simulado: false,
    motivoPago: null,
    registradoPorId: null,
  } as FilaCargo;
  const csv = aCsv(COLUMNAS_CSV_CARGOS, [fila]);
  const [, renglon] = csv.replace('﻿', '').split('\r\n');
  assert.equal(renglon, 'Ana Ruiz,"Familia Ruiz, Pérez",2026-2027,Vencido,La familia,300.5,No,,2');
});
