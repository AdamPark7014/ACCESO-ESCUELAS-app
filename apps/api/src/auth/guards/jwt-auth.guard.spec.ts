import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard';
import { AuthService } from '../auth.service';
import { CLAVE_PUBLICO } from '../decoradores/publico.decorator';

function contexto(headers: Record<string, string> = {}) {
  const req: { headers: Record<string, string>; usuario?: unknown } = { headers };
  return {
    req,
    ctx: {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => req }),
    } as never,
  };
}

describe('JwtAuthGuard', () => {
  const auth = { validarToken: jest.fn() } as unknown as AuthService;
  const reflector = { getAllAndOverride: jest.fn() } as unknown as Reflector;
  const guard = new JwtAuthGuard(auth, reflector);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('deja pasar rutas marcadas con @Publico sin mirar el token', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(true);
    const { ctx } = contexto();

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(auth.validarToken).not.toHaveBeenCalled();
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(CLAVE_PUBLICO, expect.any(Array));
  });

  it('rechaza con 401 si falta Authorization en ruta protegida', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    const { ctx } = contexto();

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('valida el Bearer y adjunta el usuario al request', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    (auth.validarToken as jest.Mock).mockResolvedValue({ id: 'u1', rol: 'ADMIN' });
    const { ctx, req } = contexto({ authorization: 'Bearer tok-demo' });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(auth.validarToken).toHaveBeenCalledWith('tok-demo');
    expect(req.usuario).toEqual({ id: 'u1', rol: 'ADMIN' });
  });
});
