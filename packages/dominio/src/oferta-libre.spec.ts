import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { resolverNavegacion } from './acceso';
import { DESTINOS_DE_UNIVERSIDAD, navegacionSegunOfertaLibre } from './oferta-libre';

const nav = () => resolverNavegacion({ id: 'u', email: 'd@c.mx', nombre: 'D', rol: 'DIRECTOR', tenantId: 't', tutorId: null });
const claves = (n: ReturnType<typeof nav>) => n.destinos.map((d) => d.clave);

describe('navegacionSegunOfertaLibre', () => {
  it('sin universidad quita Oferta, Planes y Citas y apaga sus capacidades', () => {
    const n = navegacionSegunOfertaLibre(nav(), false);
    for (const c of DESTINOS_DE_UNIVERSIDAD) assert.ok(!claves(n).includes(c), c);
    assert.equal(n.capacidades.puedeGestionarOferta, false);
    assert.equal(n.capacidades.puedeGestionarBloqueos, false);
    assert.ok(claves(n).includes(n.inicio));
    assert.deepEqual(Object.keys(n).sort(), Object.keys(nav()).sort());
  });
  it('con universidad, o sin saberlo, deja el menú igual', () => {
    assert.deepEqual(navegacionSegunOfertaLibre(nav(), true), nav());
    assert.deepEqual(navegacionSegunOfertaLibre(nav(), null), nav());
  });
});
