import test from 'node:test';
import assert from 'node:assert/strict';

import type { MensajeRevisado, ReporteDeConversacion } from '../../../lib/api-mensajes';
import {
  AVISO_APERTURA_REGISTRADA,
  accesoAReportadas,
  contarOcultos,
  etiquetaDeOrigen,
  marcasDeOculto,
  participantes,
  quienReporto,
  sePuedeRevisar,
  veces,
} from './reportadas';

const msg = (o: Partial<MensajeRevisado>): MensajeRevisado =>
  ({ id: 'm', lado: 'DOCENTE', cuerpo: 'x', creadoEn: '2026-12-05T10:00:00Z', leidoEn: null, ocultoPorDocente: false, ocultoPorFamilia: false, ...o }) as MensajeRevisado;

test('la confirmación dice que la apertura queda registrada con nombre, hora y conversación', () => {
  assert.equal(AVISO_APERTURA_REGISTRADA, 'Esta apertura queda registrada con tu nombre, la hora y la conversación.');
});

test('quién reportó: con su lado, o la alerta automática', () => {
  assert.equal(quienReporto({ reportadoPor: { nombre: 'Ana Pérez', lado: 'TUTOR' } }), 'Ana Pérez (familia)');
  assert.equal(quienReporto({ reportadoPor: { nombre: 'Carlos Ruiz', lado: 'DOCENTE' } }), 'Carlos Ruiz (maestro o maestra)');
  assert.equal(quienReporto({ reportadoPor: { nombre: 'Alerta automática', lado: null } }), 'Alerta automática');
});

test('los participantes y el origen', () => {
  assert.equal(participantes({ docente: { id: '1', nombre: 'Carlos Ruiz' }, familia: { id: '2', nombre: 'Familia Pérez' } }), 'Carlos Ruiz y Familia Pérez');
  assert.equal(etiquetaDeOrigen('ALERTA'), 'Alerta automática');
  assert.equal(etiquetaDeOrigen('REPORTE' as ReporteDeConversacion['origen']), 'Reporte de una persona');
});

test('cuántas veces se ha abierto', () => {
  assert.equal(veces(0), 'Aún no se ha abierto');
  assert.equal(veces(1), 'Se ha abierto 1 vez');
  assert.equal(veces(4), 'Se ha abierto 4 veces');
});

test('un mensaje oculto lleva su marca: por la maestra, por la familia o por las dos', () => {
  assert.deepEqual(marcasDeOculto(msg({})), []);
  assert.deepEqual(marcasDeOculto(msg({ ocultoPorDocente: true })), ['Oculto por el maestro o la maestra']);
  assert.deepEqual(marcasDeOculto(msg({ ocultoPorFamilia: true })), ['Oculto por la familia']);
  assert.equal(marcasDeOculto(msg({ ocultoPorDocente: true, ocultoPorFamilia: true })).length, 2);
});

test('se cuentan los mensajes ocultos por cualquiera de los lados', () => {
  assert.equal(contarOcultos([msg({}), msg({ ocultoPorDocente: true }), msg({ ocultoPorFamilia: true, ocultoPorDocente: true })]), 2);
  assert.equal(contarOcultos([]), 0);
});

test('solo un reporte abierto se puede revisar', () => {
  assert.equal(sePuedeRevisar({ estado: 'ABIERTO' }), true);
  assert.equal(sePuedeRevisar({ estado: 'ATENDIDO' }), false);
});

test('la pantalla de reportadas: solo con la capacidad, y una dirección sin asignar lo sabe', () => {
  assert.equal(accesoAReportadas(false, 'TODO'), 'NO');
  assert.equal(accesoAReportadas(false, 'SIN_ASIGNAR'), 'NO');
  assert.equal(accesoAReportadas(true, 'TODO'), 'SI');
  assert.equal(accesoAReportadas(true, 'RECORTADO'), 'SI');
  assert.equal(accesoAReportadas(true, undefined), 'SI');
  assert.equal(accesoAReportadas(true, null), 'SI');
  assert.equal(accesoAReportadas(true, 'SIN_ASIGNAR'), 'SIN_ASIGNAR');
});
