import 'reflect-metadata';
import { THROTTLER_LIMIT, THROTTLER_TTL } from '@nestjs/throttler/dist/throttler.constants';
import { AuthController } from './auth.controller';

describe('AuthController.login', () => {
  it('limita login a 10 req/min (más estricto que el global 120)', () => {
    const login = AuthController.prototype.login;
    expect(Reflect.getMetadata(THROTTLER_LIMIT + 'default', login)).toBe(10);
    expect(Reflect.getMetadata(THROTTLER_TTL + 'default', login)).toBe(60_000);
  });
});

describe('rutas públicas de contraseña', () => {
  const limite = (metodo: keyof AuthController) =>
    Reflect.getMetadata(THROTTLER_LIMIT + 'default', AuthController.prototype[metodo] as object);
  const esPublica = (metodo: keyof AuthController) =>
    Reflect.getMetadata('esPublico', AuthController.prototype[metodo] as object) ??
    Reflect.getMetadata('isPublic', AuthController.prototype[metodo] as object);

  it('«olvidé mi contraseña» y fijar contraseña tienen freno por IP, y comprobar un enlace también', () => {
    expect(limite('recuperar')).toBe(5);
    expect(limite('fijarPassword')).toBe(10);
    expect(limite('comprobarEnlace')).toBe(20);
  });

  it('las tres se pueden llamar sin sesión', () => {
    for (const m of ['recuperar', 'fijarPassword', 'comprobarEnlace'] as const) {
      expect(esPublica(m)).toBeTruthy();
    }
  });

  it('cambiar la contraseña propia devuelve un token nuevo para que ESTA sesión no se cierre con las demás', async () => {
    const usuarios = { cambiarPasswordPropia: jest.fn().mockResolvedValue({ ok: true }) };
    const auth = { renovarSesion: jest.fn().mockResolvedValue('jwt-nuevo') };
    const ctrl = new AuthController(auth as never, usuarios as never, {} as never, {} as never);
    const r = await ctrl.cambiarPassword({ id: 'u1' } as never, {
      passwordActual: 'vieja-123456',
      passwordNueva: 'nueva-123456',
    });
    expect(usuarios.cambiarPasswordPropia).toHaveBeenCalledWith({ id: 'u1' }, 'vieja-123456', 'nueva-123456');
    expect(auth.renovarSesion).toHaveBeenCalledWith('u1');
    expect(r).toEqual({ ok: true, accessToken: 'jwt-nuevo' });
  });
});
