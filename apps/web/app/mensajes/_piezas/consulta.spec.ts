import test from 'node:test';
import assert from 'node:assert/strict';

import {
  armarHref,
  enlaceDeAcuses,
  enlaceDeComunicado,
  enlaceDeConversacion,
  leerConsulta,
  pestanaActiva,
  type ConsultaDeMensajes,
} from './consulta';

const params = (o: Record<string, string>) => new URLSearchParams(o);
const vacia: ConsultaDeMensajes = { pestana: null, conversacionId: null, contactoId: null, comunicadoId: null };

test('la dirección de un aviso de comunicado abre la pestaña y ese comunicado', () => {
  assert.equal(enlaceDeComunicado('cm1'), '/mensajes?pestana=comunicados&comunicado=cm1');
  assert.deepEqual(leerConsulta(params({ pestana: 'comunicados', comunicado: 'cm1' })), {
    pestana: 'comunicados',
    conversacionId: null,
    contactoId: null,
    comunicadoId: 'cm1',
  });
});

test('la dirección de un aviso de conversación abre esa conversación', () => {
  assert.equal(enlaceDeConversacion('cv_9'), '/mensajes?c=cv_9');
  assert.equal(leerConsulta(params({ c: 'cv_9' })).conversacionId, 'cv_9');
});

test('sin parámetros no hay nada abierto', () => {
  assert.deepEqual(leerConsulta(params({})), vacia);
  assert.deepEqual(leerConsulta(null), vacia);
  assert.deepEqual(leerConsulta(undefined), vacia);
  assert.equal(armarHref(), '/mensajes');
});

test('un id que no parece id se ignora: la dirección es dato de quien la escribió', () => {
  for (const malo of ['../../etc', 'a b', '<script>', 'x'.repeat(65), '', 'a/b', 'a?b=1']) {
    const c = leerConsulta(params({ c: malo, comunicado: malo, para: malo }));
    assert.equal(c.conversacionId, null, `c=${malo}`);
    assert.equal(c.comunicadoId, null, `comunicado=${malo}`);
    assert.equal(c.contactoId, null, `para=${malo}`);
  }
});

test('una pestaña desconocida se ignora', () => {
  assert.equal(leerConsulta(params({ pestana: 'admin' })).pestana, null);
  assert.equal(leerConsulta(params({ pestana: 'mensajes' })).pestana, 'mensajes');
});

test('armarHref pone la conversación antes que el contacto, y omite lo inválido', () => {
  assert.equal(armarHref({ conversacionId: 'c1', contactoId: 'p1' }), '/mensajes?c=c1');
  assert.equal(armarHref({ contactoId: 'p1' }), '/mensajes?para=p1');
  assert.equal(armarHref({ conversacionId: 'a b' }), '/mensajes');
  assert.equal(armarHref({ pestana: 'comunicados' }), '/mensajes?pestana=comunicados');
});

test('el detalle de acuses vive en su propia ruta y escapa el id', () => {
  assert.equal(enlaceDeAcuses('cm1'), '/mensajes/comunicados/cm1');
  assert.equal(enlaceDeAcuses('a/b'), '/mensajes/comunicados/a%2Fb');
});

test('qué pestaña se enseña: manda la URL si esa cuenta la tiene', () => {
  const ambas = ['mensajes', 'comunicados'] as const;
  assert.equal(pestanaActiva({ ...vacia, pestana: 'comunicados' }, ambas), 'comunicados');
  // Una pestaña que la cuenta no tiene no se abre aunque la URL la pida.
  assert.equal(pestanaActiva({ ...vacia, pestana: 'mensajes' }, ['comunicados']), 'comunicados');
});

test('un registro en la URL abre la pestaña de ese registro', () => {
  const ambas = ['mensajes', 'comunicados'] as const;
  assert.equal(pestanaActiva({ ...vacia, conversacionId: 'c1' }, ambas), 'mensajes');
  assert.equal(pestanaActiva({ ...vacia, contactoId: 'p1' }, ambas), 'mensajes');
  assert.equal(pestanaActiva({ ...vacia, comunicadoId: 'cm1' }, ambas), 'comunicados');
  // Sin esa pestaña, cae a la primera que sí tiene.
  assert.equal(pestanaActiva({ ...vacia, conversacionId: 'c1' }, ['comunicados']), 'comunicados');
});

test('sin pestañas no hay pestaña activa; por omisión, la primera', () => {
  assert.equal(pestanaActiva(vacia, []), null);
  assert.equal(pestanaActiva(vacia, ['mensajes', 'comunicados']), 'mensajes');
});
