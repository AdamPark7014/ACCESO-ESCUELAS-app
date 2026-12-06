import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard, esRutaDelAltaDeDosPasos } from './jwt-auth.guard';
import { AuthService } from '../auth.service';
import { CLAVE_PUBLICO } from '../decoradores/publico.decorator';

function contexto(headers: Record<string, string> = {}, ruta: { method?: string; originalUrl?: string } = {}) {
  const req: { headers: Record<string, string>; usuario?: unknown; method?: string; originalUrl?: string } = { headers, ...ruta };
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

describe('JwtAuthGuard — la obligatoriedad de la verificación en dos pasos (DOS_PASOS_OBLIGATORIO)', () => {
  const auth = { validarToken: jest.fn() } as unknown as AuthService;
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as unknown as Reflector;
  const guard = new JwtAuthGuard(auth, reflector);
  const pendiente = { id: 'u1', rol: 'DIRECTOR', tenantId: 't1', debeActivar2fa: true };
  const llamar = (metodo: string, url: string) =>
    guard.canActivate(contexto({ authorization: 'Bearer t' }, { method: metodo, originalUrl: url }).ctx);

  beforeEach(() => jest.clearAllMocks());

  it('una cuenta que debe activarla solo llega a quién soy, su estado y el alta', async () => {
    (auth.validarToken as jest.Mock).mockResolvedValue(pendiente);
    for (const [m, u] of [
      ['GET', '/api/auth/yo'],
      ['GET', '/api/auth/2fa/estado'],
      ['POST', '/api/auth/2fa/iniciar'],
      ['POST', '/api/auth/2fa/confirmar'],
      ['POST', '/auth/2fa/confirmar'],
      ['GET', '/api/auth/yo?x=1'],
    ]) {
      await expect(llamar(m, u)).resolves.toBe(true);
    }
  });

  it('todo lo demás da 403 DOS_PASOS_REQUERIDO, con el actor colgado para la bitácora', async () => {
    (auth.validarToken as jest.Mock).mockResolvedValue(pendiente);
    for (const [m, u] of [
      ['GET', '/api/tenants/t1/alumnos'],
      ['POST', '/api/tenants/t1/usuarios'],
      ['GET', '/api/auth/2fa/iniciar'],
      ['POST', '/api/auth/yo'],
      ['POST', '/api/auth/2fa/desactivar'],
      ['POST', '/api/auth/2fa/respaldo/regenerar'],
      ['POST', '/api/auth/cambiar-password'],
      ['GET', '/api/tenants/t1/auth/yo'],
      ['GET', '/api/x/api/auth/yo'],
    ]) {
      const { ctx, req } = contexto({ authorization: 'Bearer t' }, { method: m, originalUrl: u });
      const error = await guard.canActivate(ctx).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({ code: 'DOS_PASOS_REQUERIDO' });
      expect(req.usuario).toBe(pendiente);
    }
  });

  it('con la bandera apagada (validarToken no marca a nadie) no cierra nada', async () => {
    (auth.validarToken as jest.Mock).mockResolvedValue({ id: 'u1', rol: 'DIRECTOR', tenantId: 't1' });
    await expect(llamar('GET', '/api/tenants/t1/alumnos')).resolves.toBe(true);
    await expect(llamar('POST', '/api/tenants/t1/usuarios')).resolves.toBe(true);
  });

  it('esRutaDelAltaDeDosPasos compara método y ruta completa, no un trozo', () => {
    expect(esRutaDelAltaDeDosPasos('GET', '/api/auth/yo/')).toBe(true);
    expect(esRutaDelAltaDeDosPasos('get', '/api/auth/yo')).toBe(true);
    expect(esRutaDelAltaDeDosPasos('GET', '/api/auth/yo/algo')).toBe(false);
    expect(esRutaDelAltaDeDosPasos('GET', undefined)).toBe(false);
    expect(esRutaDelAltaDeDosPasos(undefined, '/api/auth/yo')).toBe(false);
  });
});
