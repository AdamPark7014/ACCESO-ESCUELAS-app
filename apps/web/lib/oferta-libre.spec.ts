import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { segunOfertaLibre, type BanderasDeUniversidad } from './oferta-libre';

const direccion: BanderasDeUniversidad & { rol: string; puedeGestionarProgramas: boolean } = {
  rol: 'DIRECTOR',
  puedeGestionarOferta: true,
  puedeAprobarOferta: true,
  puedePublicarOferta: true,
  puedeGestionarCitas: true,
  puedeGestionarBloqueos: true,
  puedeGestionarProgramas: true,
};

describe('segunOfertaLibre', () => {
  it('con universidad conserva Oferta y Citas', () => {
    const p = segunOfertaLibre(direccion, true);
    assert.equal(p.ofertaLibre, true);
    assert.equal(p.puedeGestionarOferta, true);
    assert.equal(p.puedeGestionarCitas, true);
  });
  it('solo K-12: quita Oferta, Citas y bloqueos, pero no Ciclos y grupos', () => {
    const p = segunOfertaLibre(direccion, false);
    assert.equal(p.ofertaLibre, false);
    assert.equal(p.puedeGestionarOferta, false);
    assert.equal(p.puedePublicarOferta, false);
    assert.equal(p.puedeGestionarCitas, false);
    assert.equal(p.puedeGestionarBloqueos, false);
    assert.equal(p.puedeGestionarProgramas, true);
  });
  it('sin dato en la sesión se trata como K-12', () => {
    assert.equal(segunOfertaLibre(direccion, undefined).puedeGestionarOferta, false);
  });
});
