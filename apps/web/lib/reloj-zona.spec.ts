import test from 'node:test';
import assert from 'node:assert/strict';

import { ZONA_ESCOLAR, fechaEscolarDeHoy, zonaUsable } from './reloj';

test('una zona que el navegador no conoce no tumba la pantalla: se usa la del colegio por omisión', () => {
  assert.equal(zonaUsable('America/No_Existe'), ZONA_ESCOLAR);
  assert.equal(zonaUsable(null), ZONA_ESCOLAR);
  assert.equal(zonaUsable('America/Tijuana'), 'America/Tijuana');
});

test('el día escolar de hoy se puede pedir en la zona del plantel', () => {
  // Martes 23:30 en Tijuana es ya miércoles 00:30 en la capital.
  const ahora = new Date('2026-09-16T06:30:00Z');
  assert.equal(fechaEscolarDeHoy(ahora), '2026-09-16');
  assert.equal(fechaEscolarDeHoy(ahora, 'America/Tijuana'), '2026-09-15');
});
