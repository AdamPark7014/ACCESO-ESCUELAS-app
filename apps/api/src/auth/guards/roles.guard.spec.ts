import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccesosController } from '../../hikvision/controllers/accesos.controller';
import { PlataformaController } from '../../hikvision/controllers/plataforma.controller';
import { CLAVE_ROLES } from '../decoradores/roles.decorator';
import { RolesGuard } from './roles.guard';
import { BitacoraController } from '../../auditoria/bitacora.controller';
import { UsuariosController } from '../../usuarios/usuarios.controller';
import type { UsuarioActual } from '../tipos';

function contexto(usuario: UsuarioActual | undefined, permitidos: string[] | undefined) {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(permitidos),
  } as unknown as Reflector;
  const req = { usuario };
  return {
    guard: new RolesGuard(reflector),
    ctx: {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => req }),
    } as never,
  };
}

const admin: UsuarioActual = {
  id: 'u1',
  email: 'a@b.c',
  rol: 'ADMIN',
  tenantId: 't1',
};

describe('RolesGuard', () => {
  it('bitácora y usuarios son ADMIN-only (DIRECTOR no está en @Roles)', () => {
    expect(Reflect.getMetadata(CLAVE_ROLES, BitacoraController)).toEqual(['ADMIN']);
    expect(Reflect.getMetadata(CLAVE_ROLES, UsuariosController)).toEqual(['ADMIN']);
  });

  it('ADMIN-only: DIRECTOR recibe 403', () => {
    const { guard, ctx } = contexto({ ...admin, rol: 'DIRECTOR' }, ['ADMIN']);
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('ADMIN-only: ADMIN pasa; SUPER_ADMIN siempre pasa', () => {
    const adminCtx = contexto(admin, ['ADMIN']);
    expect(adminCtx.guard.canActivate(adminCtx.ctx)).toBe(true);

    const superCtx = contexto({ ...admin, rol: 'SUPER_ADMIN', tenantId: null }, ['ADMIN']);
    expect(superCtx.guard.canActivate(superCtx.ctx)).toBe(true);
  });

  it('GET accesos/eventos y plataforma/sitios exigen roles staff (DOCENTE fuera)', () => {
    expect(Reflect.getMetadata(CLAVE_ROLES, AccesosController.prototype.eventos)).toEqual(
      expect.arrayContaining(['ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION']),
    );
    expect(Reflect.getMetadata(CLAVE_ROLES, AccesosController.prototype.eventos)).not.toContain(
      'DOCENTE',
    );
    expect(Reflect.getMetadata(CLAVE_ROLES, AccesosController.prototype.eventos)).not.toContain(
      'TUTOR',
    );
    expect(Reflect.getMetadata(CLAVE_ROLES, PlataformaController.prototype.sitios)).toEqual(
      expect.arrayContaining(['ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION']),
    );
    expect(Reflect.getMetadata(CLAVE_ROLES, PlataformaController.prototype.sitios)).not.toContain(
      'DOCENTE',
    );
    expect(Reflect.getMetadata(CLAVE_ROLES, PlataformaController.prototype.sitios)).not.toContain(
      'TUTOR',
    );
    expect(Reflect.getMetadata(CLAVE_ROLES, PlataformaController.prototype.conexion)).not.toContain(
      'TUTOR',
    );
  });
});
