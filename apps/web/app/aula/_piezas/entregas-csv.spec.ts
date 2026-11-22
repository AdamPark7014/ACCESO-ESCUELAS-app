import test from 'node:test';
import assert from 'node:assert/strict';

import { csvDeEntregas } from './entregas-csv';

const base = {
  enElGrupo: true,
  entregaId: null,
  entrego: false,
  enviadaEn: null,
  fueraDePlazo: null,
  calificacion: null,
  observacion: 'privada',
  calificadaEn: null,
  calificadaPor: null,
  registradaPor: null,
};

test('csv de entregas: estados, comillas, fórmulas neutralizadas y sin retroalimentación', () => {
  const csv = csvDeEntregas([
    { ...base, alumnoId: 'a', nombre: 'Ana, Sofía' },
    { ...base, alumnoId: 'b', nombre: '=HYPERLINK("x")', entrego: true, entregaId: 'e', enviadaEn: '2026-11-20T15:00:00Z', fueraDePlazo: true },
    { ...base, alumnoId: 'c', nombre: 'Iker', entrego: true, entregaId: 'e2', enviadaEn: '2026-11-19T15:00:00Z', calificacion: 0 },
  ] as never);
  const l = csv.split('\r\n');
  assert.equal(l[0], 'Alumno,Estado,Entregada,Fuera de plazo,Calificación');
  assert.equal(l[1], '"Ana, Sofía",Sin entregar,,,');
  assert.equal(l[2], `"'=HYPERLINK(""x"")",Por calificar,2026-11-20,Sí,`);
  assert.equal(l[3], 'Iker,Calificada,2026-11-19,,0');
  assert.equal(csv.includes('privada'), false);
});
