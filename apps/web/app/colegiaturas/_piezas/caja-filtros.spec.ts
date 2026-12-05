import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cuantosCobros,
  filtrosAConsulta,
  filtrosIniciales,
  hayFiltros,
  rangoActivo,
  rangoRapido,
  resumenDeAlumnos,
  resumenDeConceptos,
  textoDePagina,
} from './caja-filtros';

const HOY = '2026-12-05';

describe('filtros del historial de caja', () => {
  it('los atajos son días del colegio: hoy, ayer, 7 días y el mes en curso', () => {
    assert.deepEqual(rangoRapido('hoy', HOY), { desde: HOY, hasta: HOY });
    assert.deepEqual(rangoRapido('ayer', HOY), { desde: '2026-12-04', hasta: '2026-12-04' });
    assert.deepEqual(rangoRapido('7dias', HOY), { desde: '2026-11-29', hasta: HOY });
    assert.deepEqual(rangoRapido('mes', HOY), { desde: '2026-12-01', hasta: HOY });
  });

  it('ayer cruza el cambio de mes y de año sin salirse del calendario', () => {
    assert.deepEqual(rangoRapido('ayer', '2026-03-01'), { desde: '2026-02-28', hasta: '2026-02-28' });
    assert.deepEqual(rangoRapido('7dias', '2027-01-03'), { desde: '2026-12-28', hasta: '2027-01-03' });
  });

  it('reconoce qué atajo está puesto (para marcarlo) y null si son fechas a mano', () => {
    assert.equal(rangoActivo(HOY, HOY, HOY), 'hoy');
    assert.equal(rangoActivo('2026-12-04', '2026-12-04', HOY), 'ayer');
    assert.equal(rangoActivo('2026-12-02', '2026-12-05', HOY), null);
  });

  it('arranca en «hoy, todo» y avisa cuándo hay algo que quitar', () => {
    const f = filtrosIniciales(HOY);
    assert.deepEqual(f, { desde: HOY, hasta: HOY, medio: '', estado: '', cajeroId: '', q: '' });
    assert.equal(hayFiltros(f, HOY), false);
    assert.equal(hayFiltros({ ...f, medio: 'EFECTIVO' }, HOY), true);
    assert.equal(hayFiltros({ ...f, q: '  ' }, HOY), false);
    assert.equal(hayFiltros({ ...f, desde: '2026-12-01' }, HOY), true);
  });

  it('a la consulta no van los filtros vacíos y la búsqueda se recorta', () => {
    const c = filtrosAConsulta({ ...filtrosIniciales(HOY), q: '  sofia  ', medio: 'TERMINAL' }, 2);
    assert.deepEqual(c, {
      desde: HOY,
      hasta: HOY,
      medio: 'TERMINAL',
      estado: undefined,
      cajeroId: undefined,
      q: 'sofia',
      pagina: 2,
      porPagina: 25,
    });
  });

  it('un rango invertido se endereza en vez de devolver una lista vacía', () => {
    const c = filtrosAConsulta({ ...filtrosIniciales(HOY), desde: '2026-12-05', hasta: '2026-12-01' }, 1);
    assert.equal(c.desde, '2026-12-01');
    assert.equal(c.hasta, '2026-12-05');
  });
});

describe('textos de la lista de pagos', () => {
  it('resume conceptos y alumnos sin desbordar la fila', () => {
    assert.equal(resumenDeConceptos([]), '—');
    assert.equal(resumenDeConceptos(['Colegiatura octubre']), 'Colegiatura octubre');
    assert.equal(resumenDeConceptos(['Colegiatura octubre', 'Colegiatura noviembre']), 'Colegiatura octubre y 1 más');
    assert.equal(resumenDeAlumnos([]), 'Sin alumno');
    assert.equal(resumenDeAlumnos(['Sofía', 'Mateo', 'Luis']), 'Sofía y 2 más');
  });

  it('el paginador nunca dice «página 0 de 0» y el conteo respeta el singular', () => {
    assert.equal(textoDePagina(0, 0), 'Página 1 de 1');
    assert.equal(textoDePagina(3, 8), 'Página 3 de 8');
    assert.equal(cuantosCobros(1), '1 cobro');
    assert.equal(cuantosCobros(0), '0 cobros');
    assert.equal(cuantosCobros(12), '12 cobros');
  });
});
