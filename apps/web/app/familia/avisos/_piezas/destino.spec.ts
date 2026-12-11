import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Notificacion } from '@escuela/dominio';
import { enlaceDeAviso, enlaceDeAvisoAlumno, esMensajeDelMaestro } from './destino';

const con = (destino: unknown) => ({ destino }) as Pick<Notificacion, 'destino'>;

test('solo accesos: ningún aviso lleva a una pantalla académica guardada', () => {
  const d = { tipo: 'BOLETA', boletaId: 'bo1', alumnoId: 'al1' };
  assert.equal(enlaceDeAviso(con(d)), null);
  assert.equal(enlaceDeAvisoAlumno(con(d)), null);
  assert.equal(esMensajeDelMaestro(con({ tipo: 'TAREA', cursoId: 'c', tareaId: 't', mensaje: true })), false);
  assert.equal(enlaceDeAviso(con(null)), null);
});
