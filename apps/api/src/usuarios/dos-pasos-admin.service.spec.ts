import 'reflect-metadata';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { UsuariosController } from './usuarios.controller';
import { DosPasosAdminService } from './dos-pasos-admin.service';
import type { UsuarioActual } from '../auth/tipos';

/**
 * Restablecer la verificación en dos pasos de otra cuenta (la directora perdió el teléfono): quién puede, qué
 * se borra, que nadie lo haga sobre sí y que quede en la bitácora con el motivo. Pedido de la coordinación, 05-12-2026.
 */

const MOTIVO = 'Perdió su teléfono y pidió entrar de nuevo.';
const admin = { id: 'adm', rol: 'ADMIN', email: 'adm@colegio.mx', tenantId: 't1' } as UsuarioActual;
const directora = {
  id: 'dir',
  email: 'dir@colegio.mx',
  nombre: 'Directora',
  rol: 'DIRECTOR',
  totpActivo: true,
  totpSecreto: 'v1.secreto-cifrado',
};

function armar(destino: Record<string, unknown> | null = directora) {
  const prisma = {
    usuario: {
      findFirst: jest.fn().mockResolvedValue(destino),
      update: jest.fn().mockResolvedValue({}),
    },
    codigoRespaldoDosPasos: { deleteMany: jest.fn().mockResolvedValue({ count: 10 }) },
    $transaction: jest.fn(async (ops: unknown[]) => Promise.all(ops)),
  };
  const bitacora = { registrar: jest.fn().mockResolvedValue(undefined) };
  return { prisma, bitacora, svc: new DosPasosAdminService(prisma as never, bitacora as never) };
}

describe('administración restablece la verificación en dos pasos de otra cuenta', () => {
  it('apaga el segundo paso, borra el secreto y los códigos de respaldo y cierra las sesiones abiertas de esa cuenta', async () => {
    const { prisma, svc } = armar();
    await expect(svc.restablecer(admin, 't1', 'dir', MOTIVO)).resolves.toEqual({ ok: true });
    expect(prisma.usuario.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'dir', tenantId: 't1' } }));
    const datos = prisma.usuario.update.mock.calls[0][0];
    expect(datos.where).toEqual({ id: 'dir' });
    expect(datos.data).toMatchObject({ totpActivo: false, totpSecreto: null });
    expect(datos.data.sesionesValidasDesde).toBeInstanceOf(Date);
    expect(prisma.codigoRespaldoDosPasos.deleteMany).toHaveBeenCalledWith({ where: { usuarioId: 'dir' } });
  });

  it('queda en la bitácora del plantel con quién, a quién, el motivo y por qué vía', async () => {
    const { bitacora, svc } = armar();
    await svc.restablecer(admin, 't1', 'dir', MOTIVO, { ip: '10.0.0.5', userAgent: 'prueba' });
    expect(bitacora.registrar).toHaveBeenCalledTimes(1);
    expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({
      accion: 'usuarios.2fa-restablecido',
      exito: true,
      codigo: 200,
      tenantId: 't1',
      usuario: admin,
      ip: '10.0.0.5',
      detalle: { destinoId: 'dir', destinoEmail: 'dir@colegio.mx', destinoRol: 'DIRECTOR', motivo: MOTIVO, via: 'administracion' },
    });
  });

  it('nadie restablece su propia verificación: ni administración sobre sí, y no se toca nada', async () => {
    const { prisma, bitacora, svc } = armar({ ...directora, id: 'adm', rol: 'ADMIN' });
    await expect(svc.restablecer(admin, 't1', 'adm', MOTIVO)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
    expect(prisma.codigoRespaldoDosPasos.deleteMany).not.toHaveBeenCalled();
    // el intento negado también queda
    expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({
      accion: 'usuarios.2fa-restablecer-negado',
      exito: false,
      codigo: 403,
      detalle: { negado: 'propia-cuenta', motivo: MOTIVO },
    });
  });

  it('un papel que entra «como» administración (rectoría, dirección académica…) no restablece: se mira el rol real', async () => {
    for (const real of ['RECTOR', 'DIRECTOR_ACADEMICO', 'DIRECTOR', 'CONTROL_ESCOLAR', 'CAJA', 'DOCENTE']) {
      const { prisma, svc } = armar();
      const como = { ...admin, id: 'otro', rol: 'ADMIN', rolReal: real } as unknown as UsuarioActual;
      await expect(svc.restablecer(como, 't1', 'dir', MOTIVO)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.usuario.update).not.toHaveBeenCalled();
    }
  });

  it('administración de OTRO plantel no puede, aunque llegue a la ruta', async () => {
    const { prisma, svc } = armar();
    const ajena = { ...admin, tenantId: 't2' } as UsuarioActual;
    await expect(svc.restablecer(ajena, 't1', 'dir', MOTIVO)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.usuario.findFirst).not.toHaveBeenCalled();
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('la cuenta tiene que ser de ESE plantel', async () => {
    const { prisma, bitacora, svc } = armar(null);
    await expect(svc.restablecer(admin, 't1', 'dir-de-otro-plantel', MOTIVO)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
    expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({ exito: false, codigo: 404 });
  });

  it('una cuenta sin verificación no tiene qué restablecer, y el intento queda en la bitácora', async () => {
    const { prisma, bitacora, svc } = armar({ ...directora, totpActivo: false, totpSecreto: null });
    await expect(svc.restablecer(admin, 't1', 'dir', MOTIVO)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
    expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({ exito: false, codigo: 409, detalle: { negado: 'sin-2fa' } });
  });

  it('la cuenta del soporte de la plataforma no se toca desde el colegio, aunque tenga plantel en la base', async () => {
    const { prisma, bitacora, svc } = armar({ ...directora, id: 'sa-con-plantel', rol: 'SUPER_ADMIN' });
    await expect(svc.restablecer(admin, 't1', 'sa-con-plantel', MOTIVO)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
    expect(prisma.codigoRespaldoDosPasos.deleteMany).not.toHaveBeenCalled();
    expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({ codigo: 403, detalle: { negado: 'destino-super-admin' } });
  });

  it('un alta a medias (secreto sin activar) sí se limpia: la persona puede empezar de cero', async () => {
    const { prisma, svc } = armar({ ...directora, totpActivo: false });
    await svc.restablecer(admin, 't1', 'dir', MOTIVO);
    expect(prisma.usuario.update).toHaveBeenCalled();
  });
});

describe('el soporte de la plataforma (SUPER_ADMIN)', () => {
  it('NO restablece por la API a secas (sin plantel anclado)', async () => {
    const { prisma, bitacora, svc } = armar();
    const soporte = { id: 'sa', rol: 'SUPER_ADMIN', email: 'sa@zynora.mx', tenantId: null } as UsuarioActual;
    await expect(svc.restablecer(soporte, 't1', 'dir', MOTIVO)).rejects.toThrow(/sesión de soporte/);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
    expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({ accion: 'usuarios.2fa-restablecer-negado', exito: false });
    // la bitácora lleva el plantel de quien actúa (aquí ninguno), no el que pidió: ese va al detalle
    expect(bitacora.registrar.mock.calls[0][0].tenantId).toBeNull();
    expect(bitacora.registrar.mock.calls[0][0].detalle.tenantSolicitado).toBe('t1');
  });

  it('sí desde la sesión de soporte que abre la consola para ESE plantel, y queda dicho', async () => {
    const { bitacora, svc } = armar();
    const sesion = { id: 'sa', rol: 'SUPER_ADMIN', email: 'sa@zynora.mx', tenantId: 't1', enSoporte: true } as UsuarioActual;
    await expect(svc.restablecer(sesion, 't1', 'dir', MOTIVO)).resolves.toEqual({ ok: true });
    expect(bitacora.registrar.mock.calls[0][0].detalle).toMatchObject({ via: 'soporte', motivo: MOTIVO });
  });

  it('un SUPER_ADMIN con plantel en la base pero con sesión normal (sin el token de la consola) NO restablece', async () => {
    const { prisma, svc } = armar();
    const sinConsola = { id: 'sa', rol: 'SUPER_ADMIN', email: 'sa@zynora.mx', tenantId: 't1' } as UsuarioActual;
    await expect(svc.restablecer(sinConsola, 't1', 'dir', MOTIVO)).rejects.toThrow(/sesión de soporte/);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('la sesión de soporte de un plantel no sirve para otro', async () => {
    const { prisma, svc } = armar();
    const sesion = { id: 'sa', rol: 'SUPER_ADMIN', email: 'sa@zynora.mx', tenantId: 't2', enSoporte: true } as UsuarioActual;
    await expect(svc.restablecer(sesion, 't1', 'dir', MOTIVO)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });
});

describe('la ruta HTTP', () => {
  it('es POST …/usuarios/:id/dos-pasos/restablecer, con freno por minuto y sin el interceptor (el servicio ya registra)', () => {
    const THROTTLER_LIMIT = 'THROTTLER:LIMIT';
    const proto = UsuariosController.prototype.restablecerDosPasos;
    expect(Reflect.getMetadata('path', proto)).toBe(':id/dos-pasos/restablecer');
    expect(Reflect.getMetadata('method', proto)).toBe(1); // RequestMethod.POST
    expect(Reflect.getMetadata(THROTTLER_LIMIT + 'default', proto)).toBe(10);
    expect(Reflect.getMetadata('noAuditar', proto)).toBe(true);
  });

  it('el motivo es obligatorio: la validación del DTO lo exige y lo recorta', async () => {
    const { validate } = await import('class-validator');
    const { plainToInstance } = await import('class-transformer');
    const { RestablecerDosPasosDto } = await import('./dto/dos-pasos.dto');
    const dto = (m: unknown) => plainToInstance(RestablecerDosPasosDto, { motivo: m });
    expect(await validate(dto(undefined))).not.toHaveLength(0);
    expect(await validate(dto(''))).not.toHaveLength(0);
    expect(await validate(dto('   corto   '))).not.toHaveLength(0);
    expect(await validate(dto('x'.repeat(301)))).not.toHaveLength(0);
    expect(await validate(dto(`   ${MOTIVO}   `))).toHaveLength(0);
    expect((dto(`   ${MOTIVO}   `) as { motivo: string }).motivo).toBe(MOTIVO);
  });
});
