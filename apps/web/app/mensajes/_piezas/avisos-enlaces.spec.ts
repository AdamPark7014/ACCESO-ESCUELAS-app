import test from 'node:test';
import assert from 'node:assert/strict';

import type { DestinoAviso } from '@escuela/dominio';
import { enlaceDeAviso, enlaceDeAvisoAlumno } from '../../familia/avisos/_piezas/destino';

// Los avisos de la campana abren el registro exacto: un comunicado abre su pestaña y su tarjeta; un mensaje, su
// conversación. (La parte vieja de `enlaceDeAviso` la prueba `destino.spec.ts`.)

const con = (destino: DestinoAviso | null | undefined) => ({ destino });

test('un aviso de comunicado abre la pestaña de comunicados con ese comunicado', () => {
  const d = { tipo: 'COMUNICADO', comunicadoId: 'cm_1' } as unknown as DestinoAviso;
  assert.deepEqual(enlaceDeAviso(con(d)), {
    href: '/mensajes?pestana=comunicados&comunicado=cm_1',
    etiqueta: 'Leer el comunicado',
  });
});

test('un aviso de conversación abre esa conversación', () => {
  const d = { tipo: 'CONVERSACION', conversacionId: 'cv_7' } as unknown as DestinoAviso;
  assert.deepEqual(enlaceDeAviso(con(d)), { href: '/mensajes?c=cv_7', etiqueta: 'Abrir la conversación' });
});

test('el alumno con cuenta recibe comunicados, pero no conversa: su aviso de conversación no lleva a ningún lado', () => {
  const com = { tipo: 'COMUNICADO', comunicadoId: 'cm_1' } as unknown as DestinoAviso;
  const conv = { tipo: 'CONVERSACION', conversacionId: 'cv_7' } as unknown as DestinoAviso;
  assert.deepEqual(enlaceDeAvisoAlumno(con(com)), {
    href: '/mensajes?pestana=comunicados&comunicado=cm_1',
    etiqueta: 'Leer el comunicado',
  });
  assert.equal(enlaceDeAvisoAlumno(con(conv)), null);
});

test('un id raro en el aviso no se cuela en la dirección', () => {
  const d = { tipo: 'CONVERSACION', conversacionId: '../../admin' } as unknown as DestinoAviso;
  const e = enlaceDeAviso(con(d));
  assert.ok(e === null || !e.href.includes('..'));
});
