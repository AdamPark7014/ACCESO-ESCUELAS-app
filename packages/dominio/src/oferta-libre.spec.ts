import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { resolverNavegacion } from './acceso';
import { DESTINOS_DE_UNIVERSIDAD, navegacionSegunOfertaLibre } from './oferta-libre';

const nav = () => resolverNavegacion({ id: 'u', email: 'd@c.mx', nombre: 'D', rol: 'DIRECTOR', tenantId: 't', tutorId: null });
const claves = (n: ReturnType<typeof nav>) => n.destinos.map((d) => d.clave);

describe('navegacionSegunOfertaLibre', () => {
});
