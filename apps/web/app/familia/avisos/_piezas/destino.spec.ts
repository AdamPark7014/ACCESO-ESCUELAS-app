import test from 'node:test';
import assert from 'node:assert/strict';

import type { DestinoAviso } from '@escuela/dominio';
import { enlaceDeAviso, enlaceDeAvisoAlumno, esMensajeDelMaestro } from './destino';

const con = (destino: DestinoAviso | null | undefined) => ({ destino });

test('una tarea nueva abre esa tarea en el aula, con su curso', () => {
  const e = enlaceDeAviso(con({ tipo: 'TAREA', cursoId: 'cu1', tareaId: 'ta1', mensaje: false }));
  assert.deepEqual(e, { href: '/aula?curso=cu1&tarea=ta1', etiqueta: 'Ver la tarea' });
});

test('el mensaje del maestro abre la misma tarea, pero el botón dice lo que es', () => {
  const d: DestinoAviso = { tipo: 'TAREA', cursoId: 'cu1', tareaId: 'ta1', mensaje: true };
  assert.deepEqual(enlaceDeAviso(con(d)), {
    href: '/aula?curso=cu1&tarea=ta1',
    etiqueta: 'Leer el mensaje',
  });
  assert.equal(esMensajeDelMaestro(con(d)), true);
});

test('una calificación abre el expediente de ESE hijo en sus calificaciones', () => {
  const e = enlaceDeAviso(
    con({ tipo: 'CALIFICACION', alumnoId: 'sim-al-001', cursoId: 'cu1', tareaId: 'ta1' }),
  );
  assert.deepEqual(e, { href: '/alumnos/sim-al-001#como-va', etiqueta: 'Ver la calificación' });
});

test('una boleta abre esa boleta, no la lista de boletas', () => {
  const e = enlaceDeAviso(con({ tipo: 'BOLETA', boletaId: 'bo1', alumnoId: 'al1' }));
  assert.deepEqual(e, { href: '/boletas?boleta=bo1', etiqueta: 'Abrir la boleta' });
});

test('los ids se escapan: un id raro no rompe la dirección', () => {
  const e = enlaceDeAviso(con({ tipo: 'BOLETA', boletaId: 'a&b=c', alumnoId: 'al1' }));
  assert.equal(e?.href, '/boletas?boleta=a%26b%3Dc');
});

test('sin destino (conducta, entrada, cobro) no hay botón', () => {
  assert.equal(enlaceDeAviso(con(null)), null);
  assert.equal(enlaceDeAviso(con(undefined)), null);
  assert.equal(esMensajeDelMaestro(con(null)), false);
});

test('una tarea nueva no es un mensaje del maestro', () => {
  assert.equal(
    esMensajeDelMaestro(con({ tipo: 'TAREA', cursoId: 'cu1', tareaId: 'ta1', mensaje: false })),
    false,
  );
});

test('el alumno: una tarea nueva y una calificación abren la MISMA tarea, con su entrega y su nota', () => {
  const tarea = enlaceDeAvisoAlumno(con({ tipo: 'TAREA', cursoId: 'cu1', tareaId: 'ta1', mensaje: false }));
  assert.deepEqual(tarea, { href: '/aula?curso=cu1&tarea=ta1', etiqueta: 'Ver la tarea' });
  const nota = enlaceDeAvisoAlumno(con({ tipo: 'CALIFICACION', alumnoId: 'al1', cursoId: 'cu1', tareaId: 'ta1' }));
  // No va al expediente `/alumnos/<id>` de la familia: el alumno no entra ahí.
  assert.deepEqual(nota, { href: '/aula?curso=cu1&tarea=ta1', etiqueta: 'Ver mi calificación' });
});

test('el alumno: el mensaje del maestro y la boleta', () => {
  assert.equal(
    enlaceDeAvisoAlumno(con({ tipo: 'TAREA', cursoId: 'cu1', tareaId: 'ta1', mensaje: true }))?.etiqueta,
    'Leer el mensaje',
  );
  assert.deepEqual(enlaceDeAvisoAlumno(con({ tipo: 'BOLETA', boletaId: 'bo1', alumnoId: 'al1' })), {
    href: '/boletas?boleta=bo1',
    etiqueta: 'Abrir mi boleta',
  });
});

test('el alumno: sin destino no hay botón, y los ids se escapan', () => {
  assert.equal(enlaceDeAvisoAlumno(con(null)), null);
  assert.equal(enlaceDeAvisoAlumno(con(undefined)), null);
  assert.equal(
    enlaceDeAvisoAlumno(con({ tipo: 'TAREA', cursoId: 'a b', tareaId: 'c&d', mensaje: false }))?.href,
    '/aula?curso=a%20b&tarea=c%26d',
  );
});
