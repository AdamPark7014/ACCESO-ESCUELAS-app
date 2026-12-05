import { ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../tipos';
import { SoloAdministracionGuard } from './solo-administracion.guard';

function contexto(usuario: UsuarioActual | undefined) {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ usuario }) }),
  } as never;
}

const base = { id: 'u1', email: 'a@x.mx', tenantId: 't1' };

describe('SoloAdministracionGuard: cierra la ruta al soporte de la plataforma', () => {
  const guard = new SoloAdministracionGuard();

  it('SUPER_ADMIN recibe 403, con o sin plantel anclado', () => {
    for (const tenantId of ['t1', null]) {
      const u = { ...base, rol: 'SUPER_ADMIN', tenantId } as UsuarioActual;
      expect(() => guard.canActivate(contexto(u))).toThrow(ForbiddenException);
    }
  });

  it('una sesión de soporte de la consola es el mismo SUPER_ADMIN anclado al plantel: también 403', () => {
    // `validarToken` arma `rol: 'SUPER_ADMIN'` y pone `tenantId` desde la firma de la consola (`payload.sop.t`).
    const sesionDeSoporte = { ...base, rol: 'SUPER_ADMIN', tenantId: 'plantel-del-cliente' } as UsuarioActual;
    expect(() => guard.canActivate(contexto(sesionDeSoporte))).toThrow(/administración del colegio/);
  });

  it('el rol real manda aunque `rol` venga reescrito por un papel que entra «como» otro', () => {
    const u = { ...base, rol: 'DIRECTOR', rolReal: 'SUPER_ADMIN' } as UsuarioActual;
    expect(() => guard.canActivate(contexto(u))).toThrow(ForbiddenException);
  });

  it('administración pasa, y lo demás ya lo filtró RolesGuard antes (aquí no se vuelve a decidir)', () => {
    expect(guard.canActivate(contexto({ ...base, rol: 'ADMIN' } as UsuarioActual))).toBe(true);
    expect(guard.canActivate(contexto({ ...base, rol: 'DIRECTOR', rolReal: 'CAJA' } as UsuarioActual))).toBe(true);
  });

  it('una ruta pública (sin usuario) no tiene rol que revisar', () => {
    expect(guard.canActivate(contexto(undefined))).toBe(true);
  });
});
