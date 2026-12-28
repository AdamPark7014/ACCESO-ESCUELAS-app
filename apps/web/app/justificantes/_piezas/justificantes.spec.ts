import test from 'node:test';
import assert from 'node:assert/strict';
import type { Justificante } from '../../../lib/api';
import {
  CRITERIOS_VACIOS,
  REVISION_LEGIBLE,
  atajosDeRango,
  cuentasDe,
  estadoDe,
  faltaEnFormulario,
  fechaCorta,
  filtrarJustificantes,
  justificaLaFalta,
  ordenarJustificantes,
  leeElMotivoDelJustificante,
  puedeDescargarElComprobante,
  rangoLegible,
  resumenParaConfirmar,
} from './justificantes';

const HOY = '2026-11-20'; // viernes

function j(p: Partial<Justificante> = {}): Justificante {
  return {
    id: p.id ?? 'j1',
    alumnoId: p.alumnoId ?? 'a1',
    alumno: p.alumno === undefined ? 'Ana Gómez' : p.alumno,
    desde: p.desde ?? HOY,
    hasta: p.hasta ?? HOY,
    dias: p.dias ?? 1,
    // `null` es lo que manda la API a quien no puede leer la categoría: no se confunde con «no dijeron nada».
    motivo: p.motivo === undefined ? 'Cita médica' : p.motivo,
    categoria: p.categoria === undefined ? 'CITA_MEDICA' : p.categoria,
    notaReservada: p.notaReservada === undefined ? null : p.notaReservada,
    registradoPorId: null,
    tutorId: null,
    tutor: p.tutor === undefined ? 'Marisol Gómez' : p.tutor,
    creadoEn: p.creadoEn ?? '2026-11-19T15:00:00.000Z',
    // Los de estas pruebas vienen aprobados salvo que se diga otra cosa (05-12-2026, e).
    estado: p.estado ?? 'APROBADO',
    revisadoEn: null,
    revisadoPor: null,
    motivoRechazo: null,
    comprobante: null,
  };
}

test('la fecha se lee en castellano y sin correrse por la zona del navegador', () => {
  assert.equal(fechaCorta('2026-11-20'), 'vie 20 nov');
  assert.equal(fechaCorta('basura'), 'basura');
});

test('un día suelto no repite la fecha; un rango dice cuántos días', () => {
  assert.equal(rangoLegible(j()), 'vie 20 nov');
  assert.equal(
    rangoLegible(j({ desde: '2026-11-16', hasta: '2026-11-20', dias: 5 })),
    'lun 16 nov → vie 20 nov · 5 días',
  );
});

test('vigente, próximo o pasado, con los bordes incluidos', () => {
  assert.equal(estadoDe(j({ desde: HOY, hasta: HOY }), HOY), 'VIGENTE');
  assert.equal(estadoDe(j({ desde: '2026-11-18', hasta: HOY }), HOY), 'VIGENTE');
  assert.equal(estadoDe(j({ desde: '2026-11-23', hasta: '2026-11-24' }), HOY), 'PROXIMO');
  assert.equal(estadoDe(j({ desde: '2026-11-10', hasta: '2026-11-19' }), HOY), 'PASADO');
});

test('la búsqueda también mira la nota reservada, que solo ve quien ya puede abrir el justificante', () => {
  const lista = [j({ id: '1', categoria: 'OTRO', motivo: 'Otro motivo', notaReservada: 'Viaje a Cancún' }), j({ id: '2' })];
  assert.deepEqual(
    filtrarJustificantes(lista, { ...CRITERIOS_VACIOS, busqueda: 'cancun' }, HOY, () => undefined).map((x) => x.id),
    ['1'],
  );
});

test('sin motivo ni nota (rol que no los recibe) la búsqueda sigue funcionando y no encuentra «null»', () => {
  const lista = [j({ id: '1', motivo: null, categoria: null, notaReservada: null })];
  const f = (busqueda: string) => filtrarJustificantes(lista, { ...CRITERIOS_VACIOS, busqueda }, HOY, () => undefined).map((x) => x.id);
  assert.deepEqual(f('gomez'), ['1']);
  assert.deepEqual(f('null'), []);
  assert.deepEqual(f('cita'), []);
});

test('el resumen de los diálogos no deja comillas vacías cuando el motivo no llega', () => {
  assert.equal(resumenParaConfirmar(j({ desde: '2026-11-20', hasta: '2026-11-20', motivo: 'Enfermedad' })), 'Cubre vie 20 nov · «Enfermedad».');
  const sin = resumenParaConfirmar(j({ desde: '2026-11-20', hasta: '2026-11-20', motivo: null }));
  assert.equal(sin, 'Cubre vie 20 nov.');
  assert.doesNotMatch(sin, /«|»|null/);
});

test('solo administración, prefectura y control escolar leen el motivo en el panel; el resto ve el aviso', () => {
  const ven = ['ADMIN', 'PREFECTO', 'CONTROL_ESCOLAR', 'TUTOR'] as const;
  const noVen = ['DIRECTOR', 'RECTOR', 'RECEPCION', 'ORIENTADOR', 'DOCENTE', 'SUPER_ADMIN', 'OPERADOR', 'CAJA', 'DIRECTOR_ACADEMICO'] as const;
  for (const rol of ven) assert.equal(leeElMotivoDelJustificante(rol), true, rol);
  for (const rol of noVen) assert.equal(leeElMotivoDelJustificante(rol), false, rol);
  assert.equal(leeElMotivoDelJustificante(undefined), false);
});

test('el comprobante se descarga con la misma regla que el motivo: los demás no ven un botón que daría 403', () => {
  for (const rol of ['ADMIN', 'PREFECTO', 'CONTROL_ESCOLAR', 'TUTOR'] as const) assert.equal(puedeDescargarElComprobante(rol), true, rol);
  for (const rol of ['DIRECTOR', 'RECTOR', 'RECEPCION', 'DOCENTE', 'SUPER_ADMIN', 'ORIENTADOR', 'CAJA', 'OPERADOR', 'DIRECTOR_ACADEMICO'] as const) {
    assert.equal(puedeDescargarElComprobante(rol), false, rol);
  }
  assert.equal(puedeDescargarElComprobante(undefined), false);
});

test('la búsqueda ignora acentos y mira alumno, motivo, tutor y grupo', () => {
  const lista = [j({ id: '1' }), j({ id: '2', alumnoId: 'a2', alumno: 'Luis Pérez', motivo: 'Viaje', tutor: null })];
  const grupos = (id: string) => (id === 'a2' ? { grupoId: 'g2', grupo: '3o Primaria B' } : { grupoId: 'g1', grupo: 'Kínder 2 A' });
  const f = (busqueda: string) => filtrarJustificantes(lista, { ...CRITERIOS_VACIOS, busqueda }, HOY, grupos).map((x) => x.id);
  assert.deepEqual(f('gomez'), ['1']);
  assert.deepEqual(f('viaje'), ['2']);
  assert.deepEqual(f('kinder'), ['1']);
  assert.deepEqual(f('luis 3o'), ['2']);
  assert.deepEqual(filtrarJustificantes(lista, { ...CRITERIOS_VACIOS, grupoId: 'g2' }, HOY, grupos).map((x) => x.id), ['2']);
});

test('un alumno que ya no está en el padrón no rompe el filtro por grupo: queda fuera', () => {
  const r = filtrarJustificantes([j()], { ...CRITERIOS_VACIOS, grupoId: 'g1' }, HOY, () => undefined);
  assert.equal(r.length, 0);
});

test('orden de trabajo: hoy, luego lo que viene y al final lo pasado', () => {
  const lista = [
    j({ id: 'pasado-viejo', desde: '2026-11-01', hasta: '2026-11-02' }),
    j({ id: 'proximo-lejos', desde: '2026-12-01', hasta: '2026-12-01' }),
    j({ id: 'hoy' }),
    j({ id: 'pasado-reciente', desde: '2026-11-18', hasta: '2026-11-19' }),
    j({ id: 'proximo-cerca', desde: '2026-11-23', hasta: '2026-11-23' }),
  ];
  assert.deepEqual(ordenarJustificantes(lista, HOY).map((x) => x.id), [
    'hoy',
    'proximo-cerca',
    'proximo-lejos',
    'pasado-reciente',
    'pasado-viejo',
  ]);
});

test('las cuentas distinguen justificantes de alumnos', () => {
  const c = cuentasDe([j({ id: '1' }), j({ id: '2', desde: '2026-11-25', hasta: '2026-11-25' })], HOY);
  assert.deepEqual(c, { total: 2, vigentes: 1, proximos: 1, porRevisar: 0, alumnos: 1 });
});

/* Decisión de Adam, 05-12-2026 (e): vale solo cuando prefectura o control escolar lo aprueba. */
test('uno por revisar o rechazado no justifica la falta ni cuenta como «vigente»', () => {
  assert.equal(justificaLaFalta(j({ estado: 'APROBADO' })), true);
  assert.equal(justificaLaFalta(j({ estado: 'PENDIENTE' })), false);
  assert.equal(justificaLaFalta(j({ estado: 'RECHAZADO' })), false);
  const c = cuentasDe(
    [j({ id: '1' }), j({ id: '2', estado: 'PENDIENTE' }), j({ id: '3', estado: 'RECHAZADO' })],
    HOY,
  );
  assert.deepEqual(c, { total: 3, vigentes: 1, proximos: 0, porRevisar: 1, alumnos: 1 });
});

test('la cola de quien aprueba va primero (lo más viejo arriba) y lo rechazado al final', () => {
  const lista = [
    j({ id: 'aprobado-hoy' }),
    j({ id: 'rechazado', estado: 'RECHAZADO' }),
    j({ id: 'pendiente-nuevo', estado: 'PENDIENTE', desde: '2026-11-20' }),
    j({ id: 'pendiente-viejo', estado: 'PENDIENTE', desde: '2026-11-18', hasta: '2026-11-18' }),
  ];
  assert.deepEqual(ordenarJustificantes(lista, HOY).map((x) => x.id), [
    'pendiente-viejo',
    'pendiente-nuevo',
    'aprobado-hoy',
    'rechazado',
  ]);
});

test('el filtro «por revisar» y el de «cubre hoy» no mezclan lo que no vale', () => {
  const lista = [j({ id: 'ok' }), j({ id: 'pend', estado: 'PENDIENTE' }), j({ id: 'rech', estado: 'RECHAZADO' })];
  const sin = () => undefined;
  const r = (c: Partial<typeof CRITERIOS_VACIOS>) =>
    filtrarJustificantes(lista, { ...CRITERIOS_VACIOS, ...c }, HOY, sin).map((x) => x.id);
  assert.deepEqual(r({ estado: 'POR_REVISAR' }), ['pend']);
  assert.deepEqual(r({ estado: 'RECHAZADO' }), ['rech']);
  assert.deepEqual(r({ estado: 'VIGENTE' }), ['ok']);
});

test('cada punto de la revisión tiene su texto, y el pendiente avisa que no vale todavía', () => {
  assert.equal(REVISION_LEGIBLE.PENDIENTE.texto, 'Por revisar');
  assert.match(REVISION_LEGIBLE.PENDIENTE.ayuda, /no vale/i);
  assert.equal(REVISION_LEGIBLE.APROBADO.texto, 'Aprobado');
  assert.equal(REVISION_LEGIBLE.RECHAZADO.texto, 'Rechazado');
});

test('«esta semana» va de lunes a viernes, también si hoy es domingo', () => {
  const semana = atajosDeRango(HOY).find((a) => a.clave === 'semana')!;
  assert.deepEqual([semana.desde, semana.hasta], ['2026-11-16', '2026-11-20']);
  const domingo = atajosDeRango('2026-11-22').find((a) => a.clave === 'semana')!;
  assert.deepEqual([domingo.desde, domingo.hasta], ['2026-11-16', '2026-11-20']);
  const mes = atajosDeRango(HOY).find((a) => a.clave === 'mes')!;
  assert.deepEqual([mes.desde, mes.hasta], ['2026-11-01', '2026-11-30']);
});

test('el formulario dice qué le falta antes de mandarlo', () => {
  const ok = { alumnoId: 'a1', desde: HOY, hasta: HOY, categoria: 'ENFERMEDAD' as const, nota: '' };
  assert.equal(faltaEnFormulario(ok), null);
  assert.match(faltaEnFormulario({ ...ok, alumnoId: null })!, /alumno/);
  assert.match(faltaEnFormulario({ ...ok, hasta: '2026-11-19' })!, /anterior/);
  assert.match(faltaEnFormulario({ ...ok, categoria: null })!, /elige el motivo/i);
  // Una nota sin categoría tampoco vale: el formulario nuevo no manda el «motivo de antes».
  assert.match(faltaEnFormulario({ ...ok, categoria: null, nota: 'Gripa' })!, /elige el motivo/i);
  // «Otro motivo» sin nota no dice nada; con enfermedad o cita médica la nota es opcional.
  assert.match(faltaEnFormulario({ ...ok, categoria: 'OTRO', nota: '   ' })!, /nota/i);
  assert.equal(faltaEnFormulario({ ...ok, categoria: 'OTRO', nota: 'Viaje familiar' }), null);
  assert.equal(faltaEnFormulario({ ...ok, categoria: 'CITA_MEDICA', nota: '' }), null);
  assert.match(faltaEnFormulario({ ...ok, nota: 'a'.repeat(301) })!, /300/);
  assert.match(faltaEnFormulario({ ...ok, hasta: '2027-12-01' })!, /180/);
  assert.match(faltaEnFormulario({ ...ok, desde: '' })!, /fechas/);
});
