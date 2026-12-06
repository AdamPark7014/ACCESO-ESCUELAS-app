import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { base32, cifrar, codigoEn, descifrar, verificarCodigo } from './totp';

/** CUENTAS-F1 — verificación en dos pasos (TOTP) y cierre de sesiones. */

const SECRETO_JWT = 'secreto-de-prueba-largo';
// Vector de RFC 6238 (SHA-1): semilla ASCII "12345678901234567890".
const SEMILLA = base32(Buffer.from('12345678901234567890'));

describe('TOTP', () => {
  it('cumple los vectores del RFC 6238', () => {
    expect(codigoEn(SEMILLA, 59_000)).toBe('287082');
    expect(codigoEn(SEMILLA, 1_111_111_109_000)).toBe('081804');
    expect(codigoEn(SEMILLA, 2_000_000_000_000)).toBe('279037');
  });

  it('acepta un paso de desfase y nada más', () => {
    const t = 1_700_000_000_000;
    expect(verificarCodigo(SEMILLA, codigoEn(SEMILLA, t - 30_000), t)).toBe(true);
    expect(verificarCodigo(SEMILLA, codigoEn(SEMILLA, t - 90_000), t)).toBe(false);
    expect(verificarCodigo(SEMILLA, 'abc123', t)).toBe(false);
  });

  it('el secreto se guarda cifrado y se recupera igual', () => {
    const guardado = cifrar(SEMILLA, SECRETO_JWT);
    expect(guardado).not.toContain(SEMILLA);
    expect(descifrar(guardado, SECRETO_JWT)).toBe(SEMILLA);
    expect(() => descifrar(guardado, 'otra-llave')).toThrow();
  });
});

describe('login con 2FA', () => {
  async function armar(over: Record<string, unknown> = {}, env: Record<string, string> = {}) {
    const usuario = {
      id: 'u1',
      email: 'dir@colegio.mx',
      nombre: 'Directora',
      rol: 'DIRECTOR',
      tenantId: 't1',
      tutorId: null,
      alumnoId: null,
      activo: true,
      passwordHash: await bcrypt.hash('buena-contraseña', 4),
      intentosFallidos: 0,
      bloqueadoHasta: null,
      totpActivo: true,
      totpSecreto: cifrar(SEMILLA, SECRETO_JWT),
      sesionesValidasDesde: null,
      alumno: null,
      ...over,
    };
    const prisma = {
      usuario: {
        findUnique: jest.fn().mockResolvedValue(usuario),
        update: jest.fn().mockResolvedValue({ ...usuario, intentosFallidos: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const jwt = new JwtService({ secret: SECRETO_JWT, signOptions: { expiresIn: '8h' } });
    const config = { get: (k: string, d?: string) => (k === 'JWT_SECRET' ? SECRETO_JWT : (env[k] ?? d)) };
    const svc = new AuthService(prisma as never, jwt, config as never, { registrar: jest.fn() } as never);
    return { prisma, svc, jwt };
  }

  it('la contraseña sola entrega un desafío, no una sesión', async () => {
    const { svc } = await armar();
    const r = (await svc.login('dir@colegio.mx', 'buena-contraseña')) as { requiere2fa?: boolean; desafio?: string; accessToken?: string };
    expect(r.requiere2fa).toBe(true);
    expect(r.accessToken).toBeUndefined();
    await expect(svc.validarToken(r.desafio!)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('el desafío más el código correcto entrega la sesión', async () => {
    const { svc } = await armar();
    const { desafio } = (await svc.login('dir@colegio.mx', 'buena-contraseña')) as { desafio: string };
    const r = await svc.verificar2fa(desafio, codigoEn(SEMILLA, Date.now()));
    expect(r.accessToken).toEqual(expect.any(String));
  });

  it('un código malo suma al bloqueo', async () => {
    const { prisma, svc } = await armar();
    const { desafio } = (await svc.login('dir@colegio.mx', 'buena-contraseña')) as { desafio: string };
    await expect(svc.verificar2fa(desafio, '000000')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.usuario.update.mock.calls.at(-1)[0].data).toEqual({ intentosFallidos: { increment: 1 } });
  });

  it('un token emitido antes de cambiar la contraseña ya no vale', async () => {
    const { svc, jwt } = await armar({ totpActivo: false, sesionesValidasDesde: new Date(Date.now() + 5_000) });
    const viejo = await jwt.signAsync({ sub: 'u1', email: 'dir@colegio.mx', rol: 'DIRECTOR', tid: 't1' });
    await expect(svc.validarToken(viejo)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('una escuela suspendida desde la consola no entra ni sigue con su sesión', async () => {
    const { svc, jwt } = await armar({ totpActivo: false, tenant: { activo: false } });
    await expect(svc.login('dir@colegio.mx', 'buena-contraseña')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    const token = await jwt.signAsync({ sub: 'u1', email: 'dir@colegio.mx', rol: 'DIRECTOR', tid: 't1' });
    await expect(svc.validarToken(token)).rejects.toThrow('suspendida');
  });

  // La obligatoriedad quedó detrás de `DOS_PASOS_OBLIGATORIO`, apagada por omisión (pedido de la coordinación, 05-12-2026):
  // antes la API mandaba `debeActivar2fa` siempre y la web no la leía.
  it('dirección sin 2FA entra pero se le pide activarla, solo con la bandera encendida', async () => {
    const { svc } = await armar({ totpActivo: false }, { DOS_PASOS_OBLIGATORIO: 'true' });
    const r = (await svc.login('dir@colegio.mx', 'buena-contraseña')) as { debeActivar2fa?: boolean };
    expect(r.debeActivar2fa).toBe(true);
  });

  it('con la bandera apagada (la omisión) dirección sin 2FA entra y no se le pide nada', async () => {
    const { svc } = await armar({ totpActivo: false });
    const r = (await svc.login('dir@colegio.mx', 'buena-contraseña')) as { debeActivar2fa?: boolean; accessToken?: string };
    expect(r.accessToken).toEqual(expect.any(String));
    expect(r.debeActivar2fa).toBe(false);
  });
});
