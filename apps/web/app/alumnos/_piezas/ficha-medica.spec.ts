import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import type { FichaMedica } from '../../../lib/api';
import { borradorDesde, entradaDesde, estaVacia, fraseDeAlerta, motivoNoEdita, telefonoLegible } from './ficha-medica';

const vacia: FichaMedica = {
  alumnoId: 'a1',
  tipoSangre: null,
  alergias: [],
  padecimientos: '',
  medicamentos: [],
  indicaciones: '',
  contactos: [],
  seguroAseguradora: null,
  seguroPoliza: null,
  medicoNombre: null,
  medicoTelefono: null,
  version: null,
  actualizadaEn: null,
  actualizadaPor: null,
  alerta: false,
  puedeEditar: true,
  motivoNoEdita: null,
};

describe('ficha médica en pantalla', () => {
  it('la alerta nombra las alergias graves, no las leves', () => {
    assert.equal(
      fraseDeAlerta({
        alergias: [
          { sustancia: 'Penicilina', reaccion: '', gravedad: 'GRAVE' },
          { sustancia: 'Polvo', reaccion: '', gravedad: 'LEVE' },
          { sustancia: 'Nuez', reaccion: '', gravedad: 'GRAVE' },
        ],
        padecimientos: 'Asma',
      }),
      'Alergias graves a Penicilina y Nuez y tiene un padecimiento.',
    );
    assert.equal(fraseDeAlerta({ alergias: [{ sustancia: 'Polvo', reaccion: '', gravedad: 'LEVE' }], padecimientos: '' }), null);
    assert.equal(fraseDeAlerta({ alergias: [], padecimientos: 'Epilepsia' }), 'Tiene un padecimiento.');
  });

  it('el teléfono se lee como se marca', () => {
    assert.equal(telefonoLegible('2221234567'), '222 123 4567');
    assert.equal(telefonoLegible('522221234567'), '+52 222 123 4567');
  });

  it('una ficha sin nada escrito está vacía aunque tenga versión', () => {
    assert.equal(estaVacia({ ...vacia, version: '2026-12-02T00:00:00.000Z' }), true);
    assert.equal(estaVacia({ ...vacia, indicaciones: 'Llamar a la mamá' }), false);
  });

  it('una ficha nueva arranca con un contacto en blanco y los renglones vacíos no se mandan', () => {
    const b = borradorDesde(vacia);
    assert.equal(b.contactos.length, 1);
    b.alergias.push({ sustancia: '  ', reaccion: '', gravedad: 'LEVE' });
    b.medicamentos.push({ nombre: 'Salbutamol', dosis: '', horario: '' });
    const e = entradaDesde(b);
    assert.equal(e.contactos.length, 0);
    assert.equal(e.alergias.length, 0);
    assert.equal(e.medicamentos.length, 1);
  });

  it('explica por qué no puede editar', () => {
    assert.match(motivoNoEdita('SIN_CONSENTIMIENTO_SALUD') ?? '', /Ficha médica/);
    assert.match(motivoNoEdita('ES_DOCENTE') ?? '', /consultarla/);
    assert.equal(motivoNoEdita(null), null);
  });
});
