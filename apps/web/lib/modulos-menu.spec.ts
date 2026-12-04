import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { COLOR_MODULO } from '@escuela/diseno';
import { DESTINOS_NAVEGACION } from '@escuela/dominio';
import { MODULO_DE_RUTA, moduloDeRuta } from '../components/modulos-menu';

describe('color por módulo en el menú', () => {
  it('todo destino del menú tiene módulo (si no, saldría gris sin que nadie lo decidiera)', () => {
    const sinModulo = DESTINOS_NAVEGACION.map((d) => d.ruta).filter((r) => !(r in MODULO_DE_RUTA));
    assert.deepEqual(sinModulo, [], `destinos sin entrada en modulos-menu.ts: ${sinModulo.join(', ')}`);
  });

  it('los destinos fijos de la familia también (avisos y justificantes del tutor)', () => {
    assert.equal(moduloDeRuta('/familia/avisos'), 'avisos');
    assert.equal(moduloDeRuta('/familia/justificantes'), 'asistencia');
  });

  it('cada entrada apunta a un módulo que existe en la paleta', () => {
    for (const [ruta, modulo] of Object.entries(MODULO_DE_RUTA)) {
      assert.ok(modulo in COLOR_MODULO, `${ruta} apunta a «${modulo}», que no está en COLOR_MODULO`);
    }
  });

  it('el color dice de qué trata la pantalla, no a quién se la enseña', () => {
    assert.equal(moduloDeRuta('/asistencia'), 'asistencia');
    assert.equal(moduloDeRuta('/inasistencia'), 'asistencia');
    assert.equal(moduloDeRuta('/colegiaturas'), moduloDeRuta('/cobranza'));
    assert.equal(moduloDeRuta('/caseta'), moduloDeRuta('/reglas'));
  });
});
