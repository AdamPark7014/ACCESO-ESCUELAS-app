import { DispositivosService } from './dispositivos.service';

const EN = (h: string) => new Date(`2026-12-28T${h}:00.000Z`);

describe('DispositivosService', () => {
  it('registrar reasigna el teléfono a quien entró ahora y lo reactiva', async () => {
    const upsert = jest.fn(async (_: any) => ({}));
    const svc = new DispositivosService({ dispositivoPush: { upsert } } as never);
    await svc.registrar('t1', 'u2', { token: 'fid-1', plataforma: 'ANDROID' });
    const { where, update } = upsert.mock.calls[0][0];
    expect(where).toEqual({ token: 'fid-1' });
    expect(update).toMatchObject({ usuarioId: 'u2', tenantId: 't1', activo: true, retiradoEn: null, motivoRetiro: null });
  });

  it('retirar solo toca el teléfono propio', async () => {
    const updateMany = jest.fn(async (_: any) => ({ count: 0 }));
    const svc = new DispositivosService({ dispositivoPush: { updateMany } } as never);
    await svc.retirar('u1', 'fid-1');
    expect(updateMany.mock.calls[0][0].where).toEqual({ token: 'fid-1', usuarioId: 'u1', activo: true });
  });

  it('un teléfono registrado antes del cambio de contraseña ya no recibe', async () => {
    const fila = (id: string, registradoEn: Date, sesionesValidasDesde: Date | null) => ({
      id,
      token: `fid-${id}`,
      plataforma: 'ANDROID',
      registradoEn,
      usuario: { tutorId: 'tu1', sesionesValidasDesde },
    });
    const findMany = jest.fn(async (_: any) => [
      fila('viejo', EN('08:00'), EN('09:00')),
      fila('nuevo', EN('10:00'), EN('09:00')),
      fila('sin-cambios', EN('07:00'), null),
    ]);
    const svc = new DispositivosService({ dispositivoPush: { findMany } } as never);
    const r = await svc.deTutores(['tu1']);
    expect(r.get('tu1')!.map((d) => d.id)).toEqual(['nuevo', 'sin-cambios']);
    expect(findMany.mock.calls[0][0].where).toMatchObject({ activo: true, usuario: { activo: true, rol: 'TUTOR' } });
  });
});
