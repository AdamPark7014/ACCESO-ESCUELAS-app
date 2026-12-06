import test from 'node:test';
import assert from 'node:assert/strict';

import { LIMITES_COMUNICADO } from '@escuela/dominio';
import type { DestinosDisponibles } from '../../../lib/api-mensajes';
import {
  CLAVE_PLANTEL,
  MAX_BYTES_ADJUNTO,
  agregarArchivos,
  destinosParaEnviar,
  hayDondeElegir,
  motivoDeRechazo,
  normalizarSeleccion,
  opcionesDeDestinos,
  tieneContenido,
  tipoDeArchivo,
  validarComunicado,
  type ArchivoMinimo,
} from './formulario-comunicado';

const archivo = (name: string, size = 1000, type = ''): ArchivoMinimo => ({ name, size, type });
const MB = 1024 * 1024;

const destinos = (o: Partial<DestinosDisponibles> = {}): DestinosDisponibles => ({
  puedePlantel: false,
  tipos: [],
  niveles: [],
  programas: [],
  grupos: [],
  cursos: [],
  recortado: false,
  ...o,
});

/* ── Adjuntos ─────────────────────────────────────────────────────────── */

test('el tipo sale del navegador, o de la extensión si el navegador no lo sabe (.heic)', () => {
  assert.equal(tipoDeArchivo({ name: 'a.pdf', type: 'application/pdf' }), 'application/pdf');
  assert.equal(tipoDeArchivo({ name: 'foto.HEIC', type: '' }), 'image/heic');
  assert.equal(tipoDeArchivo({ name: 'raro.xyz', type: '' }), '');
});

test('un PDF y una imagen entran; lo demás, no, y dice por qué', () => {
  assert.equal(motivoDeRechazo(archivo('circular.pdf')), null);
  assert.equal(motivoDeRechazo(archivo('foto.jpg', 5000, 'image/jpeg')), null);
  assert.match(motivoDeRechazo(archivo('lista.xlsx', 5000, 'application/vnd.ms-excel')) ?? '', /no es un PDF ni una imagen/);
  assert.match(motivoDeRechazo(archivo('virus.exe')) ?? '', /no es un PDF ni una imagen/);
});

test('un archivo vacío no entra', () => {
  assert.match(motivoDeRechazo(archivo('vacio.pdf', 0)) ?? '', /vacío/);
});

test('25 MB caben; 25 MB y un byte, no', () => {
  assert.equal(motivoDeRechazo(archivo('a.pdf', MAX_BYTES_ADJUNTO)), null);
  assert.match(motivoDeRechazo(archivo('grande.pdf', MAX_BYTES_ADJUNTO + 1)) ?? '', /máximo es 25\.0 MB/);
});

test('hasta 5 archivos: el sexto se queda fuera y se dice', () => {
  const seis = ['1', '2', '3', '4', '5', '6'].map((n) => archivo(`${n}.pdf`, 100 + Number(n)));
  const r = agregarArchivos([], seis);
  assert.equal(r.lista.length, LIMITES_COMUNICADO.adjuntos);
  assert.equal(r.rechazados.length, 1);
  assert.equal(r.rechazados[0].nombre, '6.pdf');
  assert.match(r.rechazados[0].motivo, /hasta 5 adjuntos/);
});

test('un archivo repetido (mismo nombre y peso) no se agrega dos veces', () => {
  const a = archivo('circular.pdf', 1234);
  const r = agregarArchivos([a], [archivo('circular.pdf', 1234), archivo('circular.pdf', 9999)]);
  assert.deepEqual(r.lista.map((f) => f.size), [1234, 9999]);
  assert.equal(r.rechazados.length, 1);
  assert.match(r.rechazados[0].motivo, /ya está en la lista/);
});

test('lo válido entra aunque otro archivo del mismo lote se rechace', () => {
  const r = agregarArchivos([], [archivo('bien.pdf'), archivo('mal.exe'), archivo('foto.png', 10, 'image/png')]);
  assert.deepEqual(r.lista.map((f) => f.name), ['bien.pdf', 'foto.png']);
  assert.deepEqual(r.rechazados.map((x) => x.nombre), ['mal.exe']);
});

/* ── Destinos ─────────────────────────────────────────────────────────── */

test('un cargo sin nada que elegir recibe un selector vacío, y se sabe', () => {
  assert.equal(hayDondeElegir(destinos()), false);
  assert.equal(hayDondeElegir(destinos({ puedePlantel: true })), true);
  assert.equal(hayDondeElegir(destinos({ grupos: [{ id: 'g1', nombre: '3.º A', nivel: 'PRIMARIA' }] })), true);
});

test('las opciones salen en orden de sección y solo con lo que el servidor ofreció', () => {
  const o = opcionesDeDestinos(
    destinos({
      puedePlantel: true,
      niveles: [{ nivel: 'PRIMARIA', etiqueta: 'Primaria' } as DestinosDisponibles['niveles'][number]],
      grupos: [{ id: 'g1', nombre: '3.º A', nivel: 'PRIMARIA' }],
      cursos: [{ id: 'c1', nombre: 'Matemáticas', grupoId: 'g1', grupoNombre: '3.º A' }],
    }),
  );
  assert.deepEqual(o.map((x) => x.clave), [CLAVE_PLANTEL, 'NIVEL:PRIMARIA', 'GRUPO:g1', 'CURSO:c1']);
  assert.deepEqual(o.map((x) => x.seccion), ['Todo el colegio', 'Niveles', 'Grupos', 'Cursos']);
  assert.ok(o.every((x) => x.etiqueta.length > 0));
});

test('«Todo el colegio» ya incluye a los demás: se queda solo si se elige, y se va si se elige otro', () => {
  assert.deepEqual(normalizarSeleccion(['GRUPO:g1', 'PLANTEL'], 'PLANTEL'), ['PLANTEL']);
  assert.deepEqual(normalizarSeleccion(['PLANTEL', 'GRUPO:g1'], 'GRUPO:g1'), ['GRUPO:g1']);
  assert.deepEqual(normalizarSeleccion(['PLANTEL'], 'PLANTEL'), ['PLANTEL']);
  assert.deepEqual(normalizarSeleccion(['GRUPO:g1', 'GRUPO:g1', 'GRUPO:g2']), ['GRUPO:g1', 'GRUPO:g2']);
});

test('los destinos van al servidor tal como se eligieron, y una clave desconocida se ignora', () => {
  const op = opcionesDeDestinos(
    destinos({ grupos: [{ id: 'g1', nombre: '3.º A', nivel: 'PRIMARIA' }, { id: 'g2', nombre: '3.º B', nivel: 'PRIMARIA' }] }),
  );
  assert.deepEqual(destinosParaEnviar(['GRUPO:g2', 'GRUPO:g1', 'GRUPO:fantasma'], op), [
    { tipo: 'GRUPO', grupoId: 'g2' },
    { tipo: 'GRUPO', grupoId: 'g1' },
  ]);
});

/* ── Validación ───────────────────────────────────────────────────────── */

const bueno = { titulo: 'Junta de padres', cuerpo: 'Se invita a la junta del lunes.', destinos: ['GRUPO:g1'], archivos: [] as ArchivoMinimo[] };

test('un comunicado completo es válido', () => {
  const v = validarComunicado(bueno);
  assert.equal(v.valido, true);
  assert.deepEqual(v.errores, {});
});

test('título y comunicado vacíos, o solo espacios, no pasan', () => {
  const v = validarComunicado({ ...bueno, titulo: '   ', cuerpo: '\n ' });
  assert.equal(v.valido, false);
  assert.ok(v.errores.titulo);
  assert.ok(v.errores.cuerpo);
});

test('el título admite 160 y el cuerpo 5000; un carácter más no, y dice cuántos quitar', () => {
  assert.equal(validarComunicado({ ...bueno, titulo: 'a'.repeat(LIMITES_COMUNICADO.titulo) }).valido, true);
  const t = validarComunicado({ ...bueno, titulo: 'a'.repeat(LIMITES_COMUNICADO.titulo + 3) });
  assert.match(t.errores.titulo ?? '', /quita 3/);
  assert.equal(validarComunicado({ ...bueno, cuerpo: 'a'.repeat(LIMITES_COMUNICADO.cuerpo) }).valido, true);
  const c = validarComunicado({ ...bueno, cuerpo: 'a'.repeat(LIMITES_COMUNICADO.cuerpo + 1) });
  assert.match(c.errores.cuerpo ?? '', /quita 1/);
});

test('sin destinos no se manda; con demasiados, tampoco', () => {
  assert.ok(validarComunicado({ ...bueno, destinos: [] }).errores.destinos);
  const muchos = Array.from({ length: LIMITES_COMUNICADO.destinos + 1 }, (_, i) => `GRUPO:${i}`);
  assert.ok(validarComunicado({ ...bueno, destinos: muchos }).errores.destinos);
  const justos = muchos.slice(0, LIMITES_COMUNICADO.destinos);
  assert.equal(validarComunicado({ ...bueno, destinos: justos }).valido, true);
});

test('un adjunto que no es PDF ni imagen invalida el comunicado', () => {
  const v = validarComunicado({ ...bueno, archivos: [archivo('macro.docm')] });
  assert.equal(v.valido, false);
  assert.match(v.errores.archivos ?? '', /no es un PDF ni una imagen/);
});

test('más de 5 adjuntos invalida el comunicado', () => {
  const seis = ['1', '2', '3', '4', '5', '6'].map((n) => archivo(`${n}.pdf`));
  assert.match(validarComunicado({ ...bueno, archivos: seis }).errores.archivos ?? '', /hasta 5 adjuntos/);
});

test('el borrador «tiene contenido» con cualquier cosa escrita, elegida o adjunta', () => {
  assert.equal(tieneContenido({ titulo: '', cuerpo: '', destinos: [], archivos: [] }), false);
  assert.equal(tieneContenido({ titulo: '  ', cuerpo: ' ', destinos: [], archivos: [] }), false);
  assert.equal(tieneContenido({ titulo: 'a', cuerpo: '', destinos: [], archivos: [] }), true);
  assert.equal(tieneContenido({ titulo: '', cuerpo: '', destinos: ['PLANTEL'], archivos: [] }), true);
  assert.equal(tieneContenido({ titulo: '', cuerpo: '', destinos: [], archivos: [archivo('a.pdf')] }), true);
});
