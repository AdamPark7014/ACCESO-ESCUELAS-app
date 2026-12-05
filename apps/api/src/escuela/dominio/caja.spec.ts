import {
  armarCorte,
  esMedioDeCaja,
  puedeAnularCobro,
  puedeAnularPorRol,
  RAZON_SOLO_ADMINISTRACION,
  type PagoParaCorte,
} from './caja';
import { ventanaDelDia } from './zona-escolar';

const ZONA = 'America/Mexico_City';
const HOY = '2026-12-05';
// 12:00 de México = 18:00 UTC.
const hoyALas = (hora: number, min = 0) => new Date(Date.UTC(2026, 11, 5, hora + 6, min));
const ayer = new Date(Date.UTC(2026, 11, 4, 20, 0));
const vent = ventanaDelDia(HOY, ZONA);

const caja = { id: 'u-caja', rolReal: 'CAJA' };
const admin = { id: 'u-adm', rolReal: 'ADMIN' };

const pago = (over: Record<string, unknown> = {}) => ({
  medio: 'EFECTIVO',
  estado: 'PAGADO',
  usuarioId: 'u-caja',
  pagadoEn: hoyALas(10),
  ...over,
});

describe('puedeAnularCobro: solo administración (Adam, 05-12-2026)', () => {
  it('administración anula cualquier cobro de caja, de cualquier día y de cualquier cajera', () => {
    expect(puedeAnularCobro(admin, pago({ pagadoEn: ayer, usuarioId: 'u-otra' }))).toEqual({ puede: true });
    expect(puedeAnularCobro(admin, pago({ medio: 'TERMINAL' }))).toEqual({ puede: true });
    expect(puedeAnularCobro(admin, pago({ medio: 'TRANSFERENCIA' }))).toEqual({ puede: true });
  });

  it('el soporte de la plataforma (SUPER_ADMIN) tampoco: que lo pida la administración del colegio', () => {
    expect(puedeAnularCobro({ id: 'u-sup', rolReal: 'SUPER_ADMIN' }, pago())).toEqual({
      puede: false,
      razon: RAZON_SOLO_ADMINISTRACION,
    });
    expect(puedeAnularPorRol('SUPER_ADMIN')).toBe(false);
  });

  it.each(['CAJA', 'DIRECTOR', 'RECTOR', 'DIRECTOR_ACADEMICO', 'CONTROL_ESCOLAR', 'DOCENTE', 'TUTOR', 'ALUMNO'])(
    '%s no anula, ni lo suyo ni lo de hoy',
    (rol) => {
      const r = puedeAnularCobro({ id: 'u-x', rolReal: rol }, pago({ usuarioId: 'u-x' }));
      expect(r).toEqual({ puede: false, razon: RAZON_SOLO_ADMINISTRACION });
      expect(puedeAnularPorRol(rol)).toBe(false);
    },
  );

  it('la caja ya no anula ni su propio cobro del día', () => {
    const r = puedeAnularCobro(caja, pago());
    expect(r).toMatchObject({ puede: false });
    expect((r as { razon: string }).razon).toMatch(/Solo administración/);
  });

  it('un pago en línea no se anula en caja, ni siquiera por administración', () => {
    const r = puedeAnularCobro(admin, pago({ medio: 'STRIPE' }));
    expect(r).toMatchObject({ puede: false });
    expect((r as { razon: string }).razon).toMatch(/pasarela/);
  });

  it('uno ya anulado o sin acreditar no se vuelve a anular', () => {
    expect(puedeAnularCobro(admin, pago({ estado: 'ANULADO' }))).toMatchObject({
      puede: false,
      razon: expect.stringMatching(/ya está anulado/),
    });
    expect(puedeAnularCobro(admin, pago({ estado: 'PENDIENTE' }))).toMatchObject({ puede: false });
  });

  it('el «ya anulado» se dice igual a quien no puede anular (no es un permiso, es el estado)', () => {
    expect(puedeAnularCobro(caja, pago({ estado: 'ANULADO' }))).toMatchObject({
      puede: false,
      razon: expect.stringMatching(/ya está anulado/),
    });
  });
});

const p = (over: Partial<PagoParaCorte> & { id: string }): PagoParaCorte => ({
  medio: 'EFECTIVO',
  estado: 'PAGADO',
  montoCentavos: 100_000,
  pagadoEn: hoyALas(9),
  anuladoEn: null,
  usuarioId: 'u-caja',
  ...over,
});

describe('armarCorte', () => {
  it('suma por medio y separa lo de caja de lo que entró en línea', () => {
    const c = armarCorte(
      [
        p({ id: 'a', medio: 'EFECTIVO', montoCentavos: 300_000 }),
        p({ id: 'b', medio: 'EFECTIVO', montoCentavos: 200_000, pagadoEn: hoyALas(11) }),
        p({ id: 'c', medio: 'TERMINAL', montoCentavos: 150_000 }),
        p({ id: 'd', medio: 'STRIPE', montoCentavos: 400_000, usuarioId: 'u-tutor' }),
      ],
      vent,
    );
    expect(c.porMedio.map((m) => [m.medio, m.pagos, m.centavos])).toEqual([
      ['EFECTIVO', 2, 500_000],
      ['TERMINAL', 1, 150_000],
      ['TRANSFERENCIA', 0, 0],
      ['STRIPE', 1, 400_000],
    ]);
    expect(c.totales).toMatchObject({
      pagos: 4,
      cobradoCentavos: 1_050_000,
      enCajaCentavos: 650_000,
      enLineaCentavos: 400_000,
      netoCajaCentavos: 650_000,
    });
  });

  it('lo de caja sale en cero aunque no haya cobros, y lo de línea solo si hubo', () => {
    const c = armarCorte([], vent);
    expect(c.porMedio.map((m) => m.medio)).toEqual(['EFECTIVO', 'TERMINAL', 'TRANSFERENCIA']);
    expect(c.totales.cobradoCentavos).toBe(0);
  });

  it('lo cobrado en otro día no cuenta', () => {
    const c = armarCorte([p({ id: 'a', pagadoEn: ayer })], vent);
    expect(c.cobrados).toHaveLength(0);
  });

  it('un cobro anulado el mismo día sale en «anulados» y no suma al cobrado', () => {
    const c = armarCorte(
      [
        p({ id: 'a', montoCentavos: 300_000 }),
        p({
          id: 'x',
          estado: 'ANULADO',
          montoCentavos: 120_000,
          pagadoEn: hoyALas(9),
          anuladoEn: hoyALas(10),
        }),
      ],
      vent,
    );
    expect(c.cobrados.map((x) => x.id)).toEqual(['a']);
    expect(c.anulados).toMatchObject([{ id: 'x', deOtroDia: false }]);
    expect(c.totales.cobradoCentavos).toBe(300_000);
    expect(c.totales.anulados).toEqual({ pagos: 1, centavos: 120_000 });
    expect(c.totales.devueltoCentavos).toBe(0);
  });

  it('un cobro de ayer anulado hoy sale en «anulados» y se descuenta del neto del medio', () => {
    const c = armarCorte(
      [
        p({ id: 'a', montoCentavos: 300_000 }),
        p({
          id: 'x',
          estado: 'ANULADO',
          montoCentavos: 120_000,
          pagadoEn: ayer,
          anuladoEn: hoyALas(12),
        }),
      ],
      vent,
    );
    expect(c.anulados).toMatchObject([{ id: 'x', deOtroDia: true }]);
    expect(c.porMedio[0]).toMatchObject({
      medio: 'EFECTIVO',
      centavos: 300_000,
      devueltoCentavos: 120_000,
      netoCentavos: 180_000,
    });
    expect(c.totales.netoCajaCentavos).toBe(180_000);
  });

  it('el corte de un día no cambia porque el cobro se anule después: sigue contando ese día', () => {
    const manana = new Date(Date.UTC(2026, 11, 6, 16, 0));
    const c = armarCorte(
      [p({ id: 'x', estado: 'ANULADO', montoCentavos: 120_000, anuladoEn: manana })],
      vent,
    );
    expect(c.cobrados).toMatchObject([{ id: 'x', anuladoDespues: true }]);
    expect(c.totales.cobradoCentavos).toBe(120_000);
    expect(c.anulados).toHaveLength(0);
  });

  it('reparte lo de caja por cajera (la que cobró) y suma su efectivo', () => {
    const c = armarCorte(
      [
        p({ id: 'a', montoCentavos: 100_000, usuarioId: 'u-1' }),
        p({ id: 'b', montoCentavos: 250_000, usuarioId: 'u-2' }),
        p({ id: 'c', medio: 'TERMINAL', montoCentavos: 50_000, usuarioId: 'u-2' }),
        p({ id: 'd', medio: 'STRIPE', montoCentavos: 900_000, usuarioId: 'u-tutor' }),
      ],
      vent,
    );
    expect(c.porCajero).toEqual([
      { cajeroId: 'u-2', pagos: 2, centavos: 300_000, efectivoCentavos: 250_000 },
      { cajeroId: 'u-1', pagos: 1, centavos: 100_000, efectivoCentavos: 100_000 },
    ]);
  });

  it('respeta el borde del día: las 00:00 locales entran, las del día siguiente no', () => {
    const c = armarCorte(
      [
        p({ id: 'justo', pagadoEn: vent.inicio }),
        p({ id: 'fuera', pagadoEn: vent.fin }),
        p({ id: 'ultimo', pagadoEn: new Date(vent.fin.getTime() - 1) }),
      ],
      vent,
    );
    expect(c.cobrados.map((x) => x.id).sort()).toEqual(['justo', 'ultimo']);
  });
});

describe('esMedioDeCaja', () => {
  it('efectivo, terminal y transferencia pasan por la ventanilla; la pasarela no', () => {
    expect(['EFECTIVO', 'TERMINAL', 'TRANSFERENCIA'].every(esMedioDeCaja)).toBe(true);
    expect(esMedioDeCaja('STRIPE')).toBe(false);
    expect(esMedioDeCaja('MERCADOPAGO')).toBe(false);
  });
});
