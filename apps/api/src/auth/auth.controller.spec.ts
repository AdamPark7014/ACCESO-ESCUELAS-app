import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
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

  it('en una sesión de soporte (SUPER_ADMIN anclado a un plantel) no se cambia la contraseña: el token nuevo perdería el ancla', async () => {
    const usuarios = { cambiarPasswordPropia: jest.fn() };
    const auth = { renovarSesion: jest.fn() };
    const ctrl = new AuthController(auth as never, usuarios as never, {} as never, {} as never);
    const dto = { passwordActual: 'vieja-123456', passwordNueva: 'nueva-123456' };
    await expect(
      ctrl.cambiarPassword({ id: 'sa', rol: 'SUPER_ADMIN', tenantId: 't1', enSoporte: true } as never, dto),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(usuarios.cambiarPasswordPropia).not.toHaveBeenCalled();
    expect(auth.renovarSesion).not.toHaveBeenCalled();
    // el mismo SUPER_ADMIN sin plantel (entró por la consola) sí cambia la suya
    usuarios.cambiarPasswordPropia.mockResolvedValue({ ok: true });
    auth.renovarSesion.mockResolvedValue('jwt');
    await ctrl.cambiarPassword({ id: 'sa', rol: 'SUPER_ADMIN', tenantId: null } as never, dto);
    expect(auth.renovarSesion).toHaveBeenCalledWith('sa');
  });
});

describe('verificación en dos pasos: las rutas', () => {
  const limite = (metodo: keyof AuthController) =>
    Reflect.getMetadata(THROTTLER_LIMIT + 'default', AuthController.prototype[metodo] as object);
  const req = { headers: { 'user-agent': 'prueba' }, ip: '10.0.0.9' } as never;

  it('el desafío, el alta, regenerar y apagar tienen freno por minuto', () => {
    for (const m of ['verificar2fa', 'confirmar2fa', 'regenerarRespaldo', 'desactivar2fa'] as const) {
      expect(limite(m)).toBe(10);
    }
  });

  it('verificar: con `respaldo` se canjea un código de respaldo; con `codigo`, el de la app', async () => {
    const auth = { verificarRespaldo: jest.fn().mockResolvedValue('r'), verificar2fa: jest.fn().mockResolvedValue('c') };
    const ctrl = new AuthController(auth as never, {} as never, {} as never, {} as never);
    await expect(ctrl.verificar2fa({ desafio: 'd', respaldo: 'K7M2P-9XQ4T' }, req)).resolves.toBe('r');
    expect(auth.verificarRespaldo).toHaveBeenCalledWith('d', 'K7M2P-9XQ4T', { ip: '10.0.0.9', userAgent: 'prueba' });
    await expect(ctrl.verificar2fa({ desafio: 'd', codigo: '123456' }, req)).resolves.toBe('c');
    expect(auth.verificar2fa).toHaveBeenCalledWith('d', '123456', { ip: '10.0.0.9', userAgent: 'prueba' });
    expect(auth.verificarRespaldo).toHaveBeenCalledTimes(1);
  });

  it('alta, regenerar y apagar no se hacen desde una sesión de soporte', async () => {
    const auth = {
      exigirFueraDeSoporte: jest.fn(() => {
        throw new ForbiddenException('soporte');
      }),
      iniciar2fa: jest.fn(),
      confirmar2fa: jest.fn(),
      regenerarRespaldo: jest.fn(),
      desactivar2fa: jest.fn(),
    };
    const ctrl = new AuthController(auth as never, {} as never, {} as never, {} as never);
    const sa = { id: 'sa', rol: 'SUPER_ADMIN', tenantId: 't1' } as never;
    expect(() => ctrl.iniciar2fa(sa)).toThrow(ForbiddenException);
    expect(() => ctrl.confirmar2fa(sa, { codigo: '1' })).toThrow(ForbiddenException);
    expect(() => ctrl.regenerarRespaldo(sa, { codigo: '1' })).toThrow(ForbiddenException);
    expect(() => ctrl.desactivar2fa(sa, { codigo: '1' })).toThrow(ForbiddenException);
    expect(auth.iniciar2fa).not.toHaveBeenCalled();
    expect(auth.confirmar2fa).not.toHaveBeenCalled();
  });

  it('el desafío es público (se llega sin sesión) y el estado y el alta exigen sesión', () => {
    const publico = (m: keyof AuthController) =>
      Reflect.getMetadata('esPublico', AuthController.prototype[m] as object) ??
      Reflect.getMetadata('isPublic', AuthController.prototype[m] as object);
    expect(publico('verificar2fa')).toBeTruthy();
    for (const m of ['estado2fa', 'iniciar2fa', 'confirmar2fa', 'regenerarRespaldo', 'desactivar2fa'] as const) {
      expect(publico(m)).toBeFalsy();
    }
  });
});

describe('GET /auth/yo: oferta libre', () => {
  const armar = (ofertaLibre: boolean, alcance?: string) => {
    const auth = {
      tenantConOfertaLibre: jest.fn().mockResolvedValue(ofertaLibre),
      alcanceDeDireccion: jest.fn().mockResolvedValue(alcance),
      nivelDelAlumno: jest.fn(),
    };
    return { auth, ctrl: new AuthController(auth as never, {} as never, {} as never, {} as never) };
  };

  it('la dirección de un plantel con universidad lleva ofertaLibre=true (la web enseña Oferta, Planes y Citas)', async () => {
    const { auth, ctrl } = armar(true, 'TODO');
    const r = (await ctrl.yo({ id: 'u1', rol: 'DIRECTOR', tenantId: 't1' } as never)) as { ofertaLibre?: boolean; direccionAlcance?: string };
    expect(auth.tenantConOfertaLibre).toHaveBeenCalledWith('t1');
    expect(r.ofertaLibre).toBe(true);
    expect(r.direccionAlcance).toBe('TODO');
  });

  it('en un plantel solo K-12 lleva ofertaLibre=false', async () => {
    const { ctrl } = armar(false);
    const r = (await ctrl.yo({ id: 'u1', rol: 'ADMIN', tenantId: 't1' } as never)) as { ofertaLibre?: boolean };
    expect(r.ofertaLibre).toBe(false);
  });

  it('sin plantel (consola) es false y no consulta', async () => {
    const { auth, ctrl } = armar(true);
    const r = (await ctrl.yo({ id: 'u1', rol: 'SUPER_ADMIN', tenantId: null } as never)) as { ofertaLibre?: boolean };
    expect(r.ofertaLibre).toBe(false);
    expect(auth.tenantConOfertaLibre).not.toHaveBeenCalled();
  });
});
