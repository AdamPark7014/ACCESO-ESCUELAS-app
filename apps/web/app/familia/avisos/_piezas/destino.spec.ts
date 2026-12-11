import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enlaceDeAviso } from './destino';

const aviso = (tipo: string, alumnoId: string | null = 'al-1', creadoEn = '2026-12-09T15:30:00.000Z') =>
  ({ tipo, alumnoId, creadoEn }) as Parameters<typeof enlaceDeAviso>[0];

test('una entrada o una salida abre el día del aviso, no el de hoy', () => {
  for (const tipo of ['ENTRADA', 'SALIDA', 'RESUMEN_DIARIO']) {
    const e = enlaceDeAviso(aviso(tipo));
    assert.deepEqual(e, { href: '/asistencia?fecha=2026-12-09', etiqueta: 'Ver el día' }, tipo);
  }
});

test('el día del aviso se cuenta en la zona del colegio: las 23:30 de México siguen siendo ese día', () => {
  // 2026-12-10T05:30Z = 9 de diciembre, 23:30 en la Ciudad de México.
  const e = enlaceDeAviso(aviso('ENTRADA', 'al-1', '2026-12-10T05:30:00.000Z'));
  assert.equal(e?.href, '/asistencia?fecha=2026-12-09');
});

test('una inasistencia lleva a justificar, con el hijo ya elegido', () => {
  assert.deepEqual(enlaceDeAviso(aviso('INASISTENCIA', 'al-7')), {
    href: '/familia/justificantes?hijo=al-7',
    etiqueta: 'Justificar',
  });
  assert.equal(enlaceDeAviso(aviso('INASISTENCIA', null))?.href, '/familia/justificantes');
});

test('un cobro lleva a los pagos y un permiso a su bloque de la portada', () => {
  assert.deepEqual(enlaceDeAviso(aviso('COBRO')), { href: '/colegiaturas', etiqueta: 'Ver pagos' });
  assert.deepEqual(enlaceDeAviso(aviso('CONSENTIMIENTO')), { href: '/familia#rostro', etiqueta: 'Ver el permiso' });
});

test('solo accesos: ningún aviso lleva a una pantalla académica guardada', () => {
  for (const tipo of ['TAREA', 'CALIFICACION', 'BOLETA', 'COMUNICADO', 'MENSAJE', 'CONDUCTA', 'REUNION', 'DIGEST_SEMANAL', 'FALTA_A_CLASE']) {
    assert.equal(enlaceDeAviso(aviso(tipo)), null, tipo);
  }
});
