import {
  destinoDeLaBase,
  direccionesSinAlcance,
  informe,
  type DireccionSinAlcance,
} from './verificar-alcance-direcciones';

/**
 * Antes de desplegar la decisión (a) hay que saber qué direcciones quedarían bloqueadas (sin nivel ni carrera):
 * el script solo lee, lista y sale con código distinto de cero si hay alguna.
 */

const AHORA = new Date('2026-12-05T18:00:00Z');

function prismaCon(filas: unknown[]) {
  const findMany = jest.fn().mockResolvedValue(filas);
  return { prisma: { usuario: { findMany } }, findMany };
}

describe('direccionesSinAlcance', () => {
  it('pregunta por las DIRECTOR activas de una escuela activa sin nivel ni carrera vigentes', async () => {
    const { prisma, findMany } = prismaCon([]);

    await direccionesSinAlcance(prisma as never, AHORA);

    const { where } = findMany.mock.calls[0][0];
    expect(where.rol).toBe('DIRECTOR');
    expect(where.activo).toBe(true);
    expect(where.tenant).toEqual({ activo: true });
    // «Vigente» es exactamente lo que lee `alcanceDeLaDireccion`: los dos papeles de dirección, ya iniciada, sin fin o con fin futuro.
    expect(where.alcances.none).toEqual({
      papel: { in: ['COORDINADOR_NIVEL', 'COORDINADOR_PROGRAMA'] },
      desde: { lte: AHORA },
      OR: [{ hasta: null }, { hasta: { gt: AHORA } }],
    });
  });

  it('solo lee: no hay ninguna operación de escritura en el cliente que se le da', async () => {
    const { prisma } = prismaCon([]);
    // El cliente de la prueba solo tiene `usuario.findMany`: cualquier escritura reventaría.
    await expect(direccionesSinAlcance(prisma as never, AHORA)).resolves.toEqual([]);
    expect(Object.keys(prisma)).toEqual(['usuario']);
    expect(Object.keys(prisma.usuario)).toEqual(['findMany']);
  });

  it('devuelve el correo y la escuela de cada una', async () => {
    const { prisma } = prismaCon([
      { id: 'u1', email: 'direccion@colegio.mx', tenantId: 't1', tenant: { nombre: 'Colegio Uno' } },
    ]);

    await expect(direccionesSinAlcance(prisma as never, AHORA)).resolves.toEqual([
      { usuarioId: 'u1', email: 'direccion@colegio.mx', tenantId: 't1', escuela: 'Colegio Uno' },
    ]);
  });
});

describe('informe', () => {
  const sin: DireccionSinAlcance[] = [
    { usuarioId: 'u1', email: 'direccion@colegio.mx', tenantId: 't1', escuela: 'Colegio Uno' },
  ];

  it('sin pendientes: sale limpio (código 0)', () => {
    const r = informe([], 'db:5432/escuela');
    expect(r.codigo).toBe(0);
    expect(r.texto).toMatch(/Se puede desplegar/);
  });

  it('con una sola dirección sin alcance: código 1, la nombra y dice cómo arreglarlo', () => {
    const r = informe(sin, 'db:5432/escuela');
    expect(r.codigo).toBe(1);
    expect(r.texto).toContain('direccion@colegio.mx');
    expect(r.texto).toContain('Colegio Uno');
    expect(r.texto).toMatch(/COORDINADOR_NIVEL/);
    expect(r.texto).toMatch(/bloqueadas/);
  });

  it('dice contra qué base corrió', () => {
    expect(informe([], 'db.interna:5432/escuela').texto).toContain('db.interna:5432/escuela');
  });
});

describe('destinoDeLaBase', () => {
  it('enseña servidor y base, nunca usuario ni contraseña', () => {
    const d = destinoDeLaBase('postgresql://usuario:secreto@db.interna:5432/escuela?schema=public');
    expect(d).toBe('db.interna:5432/escuela');
    expect(d).not.toMatch(/secreto|usuario/);
  });

  it('tolera una URL ausente o rota sin lanzar', () => {
    expect(destinoDeLaBase(undefined)).toMatch(/vacío/);
    expect(destinoDeLaBase('no es una url')).toMatch(/no se pudo leer/);
  });
});
