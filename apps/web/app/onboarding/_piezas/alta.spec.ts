import test from 'node:test';
import assert from 'node:assert/strict';

import type { UsuarioDelPanel } from '../../../lib/api';
import { construirPasos, medirProgreso, type DatosDelAlta } from './alta';

const vacio: DatosDelAlta = {
  conexion: null,
  conexionIlegible: false,
  sitios: [],
  niveles: [],
  resumen: null,
  salud: null,
  familias: [],
  marca: { tenantId: 't', slug: 's', nombre: 'Colegio Demo', marcaColorPrimario: null, marcaLogoUrl: null, marcaNombreCorto: null },
  ciclos: [],
  grupos: [],
  usuarios: [],
  yoId: 'yo',
};

const ciclo = { id: 'c1', tenantId: 't', nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-16', vigente: true };
const grupo = { id: 'g1', tenantId: 't', cicloId: 'c1', nombre: '1° A', nivel: 'PRIMARIA' as const, ciclo };
const cuenta = (id: string, rol: UsuarioDelPanel['rol'], ultimoAcceso: string | null = null, activo = true): UsuarioDelPanel => ({
  id, email: `${id}@x.mx`, nombre: id, rol, activo, tenantId: 't', ultimoAcceso, creadoEn: '2026-12-01',
});

const paso = (d: DatosDelAlta, id: string) => construirPasos(d).find((p) => p.id === id)!;

test('empieza por lo que todo colegio necesita y deja los torniquetes al final, opcionales', () => {
  const pasos = construirPasos(vacio);
  assert.deepEqual(
    pasos.map((p) => p.id),
    ['marca', 'ciclo', 'grupos', 'personal', 'padron', 'portal', 'recordatorios', 'conexion', 'puertas', 'permisos', 'rostro'],
  );
  for (const id of ['conexion', 'puertas', 'permisos', 'rostro']) {
    const p = pasos.find((x) => x.id === id)!;
    assert.equal(p.grupo, 'torniquetes', id);
    assert.equal(p.opcional, true, id);
    assert.equal(p.cuenta, false, id);
  }
  for (const id of ['marca', 'ciclo', 'grupos', 'personal', 'padron', 'portal']) {
    assert.equal(pasos.find((x) => x.id === id)!.cuenta, true, id);
  }
});

test('un colegio sin torniquetes puede llegar al cien por ciento', () => {
  const d: DatosDelAlta = {
    ...vacio,
    marca: { ...vacio.marca!, marcaNombreCorto: 'Demo', marcaColorPrimario: '#1b4d3e' },
    ciclos: [ciclo],
    grupos: [grupo],
    usuarios: [cuenta('yo', 'ADMIN', '2026-12-01'), cuenta('ana', 'DOCENTE', '2026-12-02')],
    resumen: { alumnos: 10, tutores: 8 } as never,
    familias: [{ tutores: [{ usuario: { activo: true } }] }] as never,
  };
  const p = medirProgreso(construirPasos(d));
  assert.equal(p.porcentaje, 100);
  assert.equal(p.siguiente, null);
  assert.equal(p.opcionalesPendientes, 4);
});

test('marca: sin nada pendiente, con nombre corto solo a medias, con nombre y color lista', () => {
  assert.equal(paso(vacio, 'marca').estado, 'pendiente');
  const solo = { ...vacio, marca: { ...vacio.marca!, marcaNombreCorto: 'Demo' } };
  assert.equal(paso(solo, 'marca').estado, 'parcial');
  assert.match(paso(solo, 'marca').detalle, /Falta el logo y el color/);
  const completo = { ...vacio, marca: { ...vacio.marca!, marcaNombreCorto: 'Demo', marcaLogoUrl: 'https://x.mx/l.png' } };
  assert.equal(paso(completo, 'marca').estado, 'listo');
  assert.equal(paso({ ...vacio, marca: null }, 'marca').estado, 'desconocido');
});

test('ciclo y grupos: sin ciclo vigente no hay dónde crear grupos', () => {
  assert.equal(paso(vacio, 'ciclo').estado, 'pendiente');
  assert.equal(paso(vacio, 'grupos').estado, 'bloqueado');
  const viejo = { ...vacio, ciclos: [{ ...ciclo, vigente: false }] };
  assert.equal(paso(viejo, 'ciclo').estado, 'parcial');
  assert.equal(paso(viejo, 'grupos').estado, 'bloqueado');
  const conCiclo = { ...vacio, ciclos: [ciclo] };
  assert.equal(paso(conCiclo, 'ciclo').estado, 'listo');
  assert.equal(paso(conCiclo, 'grupos').estado, 'pendiente');
  assert.equal(paso({ ...conCiclo, grupos: [grupo] }, 'grupos').estado, 'listo');
  // un grupo de OTRO ciclo no cuenta para el vigente
  assert.equal(paso({ ...conCiclo, grupos: [{ ...grupo, cicloId: 'otro' }] }, 'grupos').estado, 'pendiente');
});

test('personal: no cuenta la propia cuenta, ni las familias, ni las desactivadas', () => {
  const d = (usuarios: UsuarioDelPanel[] | null) => paso({ ...vacio, usuarios }, 'personal');
  assert.equal(d([cuenta('yo', 'ADMIN', '2026-12-01')]).estado, 'pendiente');
  assert.equal(d([cuenta('yo', 'ADMIN'), cuenta('tut', 'TUTOR'), cuenta('baja', 'CAJA', null, false)]).estado, 'pendiente');
  assert.equal(d([cuenta('yo', 'ADMIN'), cuenta('ana', 'CAJA')]).estado, 'parcial');
  assert.match(d([cuenta('yo', 'ADMIN'), cuenta('ana', 'CAJA')]).detalle, /0 de 1 del personal ya entraron/);
  assert.equal(d([cuenta('yo', 'ADMIN'), cuenta('ana', 'CAJA', '2026-12-02')]).estado, 'listo');
  assert.equal(d(null).estado, 'desconocido');
});

test('un paso de torniquetes que no se pudo consultar no vuelve dudoso el porcentaje', () => {
  const sano = { ...vacio, resumen: { alumnos: 0, tutores: 0 } as never };
  const p = medirProgreso(construirPasos({ ...sano, conexionIlegible: true, sitios: null, niveles: null, salud: null }));
  assert.equal(p.incompleto, false);
  assert.equal(medirProgreso(construirPasos({ ...sano, ciclos: null })).incompleto, true);
});

test('familias lleva a subir alumnos y familias desde Excel (asistente, bloque 2)', () => {
  assert.equal(paso(vacio, 'padron').enlace?.href, '/onboarding/asistente?paso=alumnos');
});

test('asistente: materias y carga se miden contra el servidor y se encadenan', () => {
  const med = (materiasDeGrado: number, celdas: number, conTitular: number) => ({
    grupos: 4,
    materiasDeGrado,
    carga: { celdas, cursos: conTitular, conTitular },
  });
  const conGrupos = { ...vacio, ciclos: [{ id: 'c1', nombre: '2026-2027', vigente: true }] as never, grupos: [grupo] };
  // Sin el campo, los pasos no salen (pantallas viejas).
  assert.equal(construirPasos(conGrupos).some((p) => p.id === 'materias'), false);
  assert.equal(paso({ ...conGrupos, asistente: med(0, 0, 0) }, 'materias').estado, 'pendiente');
  assert.equal(paso({ ...conGrupos, asistente: med(0, 0, 0) }, 'carga').estado, 'bloqueado');
  assert.equal(paso({ ...conGrupos, asistente: med(20, 40, 0) }, 'carga').estado, 'pendiente');
  assert.equal(paso({ ...conGrupos, asistente: med(20, 40, 12) }, 'carga').estado, 'parcial');
  assert.equal(paso({ ...conGrupos, asistente: med(20, 40, 40) }, 'carga').estado, 'listo');
  assert.equal(paso({ ...conGrupos, asistente: null }, 'materias').estado, 'desconocido');
  const ids = construirPasos({ ...conGrupos, asistente: med(1, 1, 1) }).map((p) => p.id);
  assert.deepEqual(ids.slice(0, 7), ['marca', 'ciclo', 'grupos', 'materias', 'personal', 'carga', 'padron']);
  assert.equal(paso({ ...conGrupos, asistente: med(1, 1, 1) }, 'grupos').enlace?.href, '/onboarding/asistente?paso=estructura');
});

test('asistente: el plan de cobro se mide contra el servidor y va antes del padrón (bloque 4)', () => {
  const med = (planesConPrecio: number, cargos: number) => ({
    grupos: 4,
    materiasDeGrado: 1,
    carga: { celdas: 1, cursos: 1, conTitular: 1 },
    cobro: { planesConPrecio, cargos },
  });
  const conGrupos = { ...vacio, ciclos: [{ id: 'c1', nombre: '2026-2027', vigente: true }] as never, grupos: [grupo] };
  assert.equal(paso({ ...conGrupos, asistente: med(0, 0) }, 'cobro').estado, 'pendiente');
  assert.equal(paso({ ...vacio, asistente: med(0, 0) }, 'cobro').estado, 'bloqueado');
  const listo = paso({ ...conGrupos, asistente: med(2, 660) }, 'cobro');
  assert.equal(listo.estado, 'listo');
  assert.equal(listo.detalle, '2 niveles con precios; 660 cargos generados.');
  assert.equal(listo.enlace?.href, '/onboarding/asistente?paso=cobro');
  const ids = construirPasos({ ...conGrupos, asistente: med(1, 0) }).map((p) => p.id);
  assert.deepEqual(ids.slice(0, 8), ['marca', 'ciclo', 'grupos', 'materias', 'personal', 'carga', 'cobro', 'padron']);
});
