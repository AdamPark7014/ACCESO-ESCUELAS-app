import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import type { Incidencia } from '../../../lib/api';
import { ahoraParaInput, familiaSabe, ordenar } from './incidencias';

const base = (id: string, estado: Incidencia['estado'], gravedad: Incidencia['gravedad'], ocurrioEn: string): Incidencia => ({
  id, estado, gravedad, ocurrioEn,
  alumno: { id: 'a', nombre: 'Ana', grupo: '3-A' }, tipo: 'CONDUCTA', lugar: '', descripcion: '', medidas: '',
  reportadaPor: null, creadaEn: ocurrioEn, avisadaEn: null, enteradoEn: null, cerradaEn: null, cierre: '',
  seguimientos: [], puede: { seguimiento: false, cerrar: false, avisar: false, enterado: false },
});

describe('incidencias en pantalla', () => {
  it('lo abierto y grave va primero; lo cerrado al final aunque sea reciente', () => {
    const r = ordenar([
      base('cerrada-nueva', 'CERRADA', 'GRAVE', '2026-12-02T10:00:00Z'),
      base('leve', 'ABIERTA', 'LEVE', '2026-12-02T09:00:00Z'),
      base('grave', 'EN_SEGUIMIENTO', 'GRAVE', '2026-11-30T09:00:00Z'),
    ]);
    assert.deepEqual(r.map((i) => i.id), ['grave', 'leve', 'cerrada-nueva']);
  });

  it('dice si la familia sabe', () => {
    assert.equal(familiaSabe({ avisadaEn: null, enteradoEn: null }), 'La familia no ha sido avisada');
    assert.equal(familiaSabe({ avisadaEn: 'x', enteradoEn: null }), 'Avisada; aún no la lee');
    assert.equal(familiaSabe({ avisadaEn: 'x', enteradoEn: 'y' }), 'La familia está enterada');
  });

  it('la hora para el campo es la local, sin segundos', () => {
    assert.equal(ahoraParaInput(new Date(2026, 11, 2, 8, 5)), '2026-12-02T08:05');
  });
});
