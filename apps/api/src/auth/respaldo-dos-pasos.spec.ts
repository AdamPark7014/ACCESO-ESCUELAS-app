import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService, ROLES_CON_2FA, banderaEncendida } from './auth.service';
import {
  CODIGOS_DE_RESPALDO,
  huellaDeCodigoRespaldo,
  nuevoCodigoRespaldo,
  nuevosCodigosRespaldo,
  normalizarCodigoRespaldo,
} from './codigos-respaldo';
import { base32, cifrar, codigoEn } from './totp';

/**
 * Alta, desafío y códigos de respaldo de la verificación en dos pasos, y la bandera que la vuelve obligatoria
 * (`DOS_PASOS_OBLIGATORIO`, apagada por omisión). Prisma va simulado: lo que se prueba aquí es la regla, no la base.
 */

const SECRETO_JWT = 'secreto-de-prueba-largo';
const SEMILLA = base32(Buffer.from('12345678901234567890'));
const bueno = () => codigoEn(SEMILLA, Date.now());
const malo = () => (bueno() === '000000' ? '111111' : '000000');

type Fila = { huella: string; usadoEn: Date | null; usuarioId: string };

async function armar(over: Record<string, unknown> = {}, env: Record<string, string | undefined> = {}) {
  const usuario: Record<string, unknown> = {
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
    totpActivo: false,
    totpSecreto: null,
    sesionesValidasDesde: null,
    alumno: null,
    tenant: { activo: true },
    ...over,
  };
  const codigos: Fila[] = [];
  const prisma = {
    usuario: {
      findUnique: jest.fn().mockImplementation(async () => usuario),
      findUniqueOrThrow: jest.fn().mockImplementation(async () => usuario),
      update: jest.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
        // el incremento atómico de `registrarFallo` devuelve el contador
        if (data.totpActivo !== undefined) usuario.totpActivo = data.totpActivo;
        if (data.totpSecreto !== undefined) usuario.totpSecreto = data.totpSecreto;
        if (data.sesionesValidasDesde !== undefined) usuario.sesionesValidasDesde = data.sesionesValidasDesde;
        return { ...usuario, intentosFallidos: 1 };
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    codigoRespaldoDosPasos: {
      deleteMany: jest.fn().mockImplementation(async ({ where }: { where: { usuarioId: string } }) => {
        const antes = codigos.length;
        for (let i = codigos.length - 1; i >= 0; i--) if (codigos[i].usuarioId === where.usuarioId) codigos.splice(i, 1);
        return { count: antes - codigos.length };
      }),
      createMany: jest.fn().mockImplementation(async ({ data }: { data: Array<{ usuarioId: string; huella: string }> }) => {
        for (const d of data) codigos.push({ usuarioId: d.usuarioId, huella: d.huella, usadoEn: null });
        return { count: data.length };
      }),
      updateMany: jest.fn().mockImplementation(
        async ({ where, data }: { where: { usuarioId: string; huella: string; usadoEn: null }; data: { usadoEn: Date } }) => {
          const fila = codigos.find((c) => c.usuarioId === where.usuarioId && c.huella === where.huella && c.usadoEn === null);
          if (!fila) return { count: 0 };
          fila.usadoEn = data.usadoEn;
          return { count: 1 };
        },
      ),
      count: jest.fn().mockImplementation(
        async ({ where }: { where: { usuarioId: string; usadoEn: null } }) =>
          codigos.filter((c) => c.usuarioId === where.usuarioId && c.usadoEn === null).length,
      ),
    },
    $transaction: jest.fn().mockImplementation(async (ops: unknown) => (Array.isArray(ops) ? Promise.all(ops) : ops)),
  };
  const jwt = new JwtService({ secret: SECRETO_JWT, signOptions: { expiresIn: '8h' } });
  const config = { get: (k: string, d?: string) => (k === 'JWT_SECRET' ? SECRETO_JWT : (env[k] ?? d)) };
  const bitacora = { registrar: jest.fn() };
  const svc = new AuthService(prisma as never, jwt, config as never, bitacora as never);
  return { prisma, svc, jwt, bitacora, usuario, codigos };
}

const conApp = { totpActivo: true, totpSecreto: cifrar(SEMILLA, SECRETO_JWT) };

describe('códigos de respaldo (formato)', () => {
  it('son 10, distintos entre sí, de diez caracteres sin confusiones y con guion en medio', () => {
    const codigos = nuevosCodigosRespaldo();
    expect(codigos).toHaveLength(CODIGOS_DE_RESPALDO);
    expect(new Set(codigos).size).toBe(CODIGOS_DE_RESPALDO);
    for (const c of codigos) {
      expect(c).toMatch(/^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/);
      expect(normalizarCodigoRespaldo(c)).toBe(c.replace('-', ''));
    }
  });

  it('se escribe como cada quien lo teclea: con o sin guion, espacios y minúsculas', () => {
    const c = nuevoCodigoRespaldo();
    const crudo = c.replace('-', '');
    expect(normalizarCodigoRespaldo(c.toLowerCase())).toBe(crudo);
    expect(normalizarCodigoRespaldo(` ${crudo.slice(0, 5)} ${crudo.slice(5)} `)).toBe(crudo);
  });

  it('lo que no tiene la forma de un código no se compara (ni gasta un intento a ciegas)', () => {
    expect(normalizarCodigoRespaldo('123456')).toBeNull();
    expect(normalizarCodigoRespaldo('ABCDE-FGHIJ'.replace('I', '1'))).toBeNull(); // el 1 no está en el alfabeto
    expect(normalizarCodigoRespaldo('')).toBeNull();
    expect(normalizarCodigoRespaldo(undefined)).toBeNull();
    expect(normalizarCodigoRespaldo('A'.repeat(500))).toBeNull();
  });

  it('la huella no es el código, es estable y depende de la llave del servidor', () => {
    const n = normalizarCodigoRespaldo(nuevoCodigoRespaldo()) as string;
    const h = huellaDeCodigoRespaldo(n, SECRETO_JWT);
    expect(h).not.toContain(n);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaDeCodigoRespaldo(n, SECRETO_JWT)).toBe(h);
    expect(huellaDeCodigoRespaldo(n, 'otra-llave-del-servidor')).not.toBe(h);
  });
});

describe('la bandera de obligatoriedad', () => {
  it('apagada por omisión: solo estas palabras la encienden', () => {
    for (const v of [undefined, '', '0', 'false', 'no', 'apagado', 'talvez']) expect(banderaEncendida(v)).toBe(false);
    for (const v of ['1', 'true', 'TRUE', ' si ', 'sí', 'on']) expect(banderaEncendida(v)).toBe(true);
  });

  it('apagada: la dirección sin 2FA entra y NO se le exige activar nada', async () => {
    const { svc } = await armar({ totpActivo: false });
    const r = (await svc.login('dir@colegio.mx', 'buena-contraseña')) as { debeActivar2fa?: boolean; accessToken?: string };
    expect(r.accessToken).toEqual(expect.any(String));
    expect(r.debeActivar2fa).toBe(false);
  });

  it('apagada: validarToken no marca a nadie y el guard no tiene qué cerrar', async () => {
    const { svc, jwt } = await armar({ rol: 'ADMIN' });
    const token = await jwt.signAsync({ sub: 'u1', email: 'a@c.mx', rol: 'ADMIN', tid: 't1' });
    const u = await svc.validarToken(token);
    expect(u).not.toHaveProperty('debeActivar2fa');
  });

  it('encendida: los roles de ROLES_CON_2FA sin verificación deben activarla; los demás no', async () => {
    for (const rol of ['SUPER_ADMIN', 'ADMIN', 'DIRECTOR', 'RECTOR', 'DIRECTOR_ACADEMICO']) {
      const { svc } = await armar({ rol }, { DOS_PASOS_OBLIGATORIO: 'true' });
      expect(svc.exigeDosPasos(rol, false)).toBe(true);
      expect(svc.exigeDosPasos(rol, true)).toBe(false);
    }
    const { svc } = await armar({}, { DOS_PASOS_OBLIGATORIO: 'true' });
    for (const rol of ['DOCENTE', 'TUTOR', 'ALUMNO', 'PREFECTO', 'RECEPCION', 'OPERADOR', 'ORIENTADOR']) {
      expect(svc.exigeDosPasos(rol, false)).toBe(false);
    }
  });

  it('encendida: login y validarToken lo dicen (el guard cierra lo demás)', async () => {
    const { svc, jwt } = await armar({ rol: 'ADMIN' }, { DOS_PASOS_OBLIGATORIO: '1' });
    const r = (await svc.login('dir@colegio.mx', 'buena-contraseña')) as { debeActivar2fa?: boolean };
    expect(r.debeActivar2fa).toBe(true);
    const token = await jwt.signAsync({ sub: 'u1', email: 'a@c.mx', rol: 'ADMIN', tid: 't1' });
    expect((await svc.validarToken(token)).debeActivar2fa).toBe(true);
  });

  it('encendida: la sesión de soporte de la consola no se bloquea (ya pidió su 2FA y la firma)', async () => {
    const { svc, jwt } = await armar({ rol: 'SUPER_ADMIN', tenantId: null }, { DOS_PASOS_OBLIGATORIO: '1' });
    const token = await jwt.signAsync({ sub: 'u1', email: 's@c.mx', rol: 'SUPER_ADMIN', tid: 't1', sop: { t: 't1', q: 'soporte' } });
    expect(await svc.validarToken(token)).not.toHaveProperty('debeActivar2fa');
  });

  it('quien activó su verificación POR GUSTO pasa por el desafío con la bandera apagada o encendida', async () => {
    for (const env of [{}, { DOS_PASOS_OBLIGATORIO: 'true' }] as Array<Record<string, string | undefined>>) {
      const { svc } = await armar({ ...conApp, rol: 'DOCENTE' }, env);
      const r = (await svc.login('dir@colegio.mx', 'buena-contraseña')) as { requiere2fa?: boolean; accessToken?: string };
      expect(r.requiere2fa).toBe(true);
      expect(r.accessToken).toBeUndefined();
    }
  });
});

describe('alta: confirmar el código de la app', () => {
  it('con el código bueno activa, entrega los 10 códigos UNA vez y un token nuevo para esta sesión', async () => {
    const { svc, prisma, codigos } = await armar({ totpSecreto: cifrar(SEMILLA, SECRETO_JWT) });
    const r = await svc.confirmar2fa('u1', bueno());
    expect(r.activo).toBe(true);
    expect(r.codigosRespaldo).toHaveLength(10);
    expect(r.accessToken).toEqual(expect.any(String));
    // se activó y se cerraron las demás sesiones
    const datos = prisma.usuario.update.mock.calls.find((c) => c[0].data.totpActivo === true)![0].data;
    expect(datos.totpActivo).toBe(true);
    expect(datos.sesionesValidasDesde).toBeInstanceOf(Date);
    // lo guardado son huellas: ningún código en claro llega a la base
    expect(codigos).toHaveLength(10);
    const guardado = JSON.stringify(prisma.codigoRespaldoDosPasos.createMany.mock.calls);
    for (const c of r.codigosRespaldo) {
      expect(guardado).not.toContain(c);
      expect(guardado).not.toContain(c.replace('-', ''));
      expect(codigos.some((f) => f.huella === huellaDeCodigoRespaldo(normalizarCodigoRespaldo(c) as string, SECRETO_JWT))).toBe(true);
    }
  });

  it('el token que devuelve sobrevive al cierre de sesiones que provoca el alta (y el de antes no)', async () => {
    const { svc, jwt } = await armar({ totpSecreto: cifrar(SEMILLA, SECRETO_JWT) });
    // la sesión con la que se hizo el alta, emitida hace un rato
    const iat = Math.floor(Date.now() / 1000) - 120;
    const anterior = await jwt.signAsync({ sub: 'u1', email: 'a@c.mx', rol: 'DIRECTOR', tid: 't1', iat });
    await expect(svc.validarToken(anterior)).resolves.toMatchObject({ id: 'u1' });
    const r = await svc.confirmar2fa('u1', bueno());
    await expect(svc.validarToken(anterior)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(svc.validarToken(r.accessToken)).resolves.toMatchObject({ id: 'u1' });
  });

  it('un código malo no activa nada, suma al bloqueo y no entrega códigos', async () => {
    const { svc, prisma, codigos } = await armar({ totpSecreto: cifrar(SEMILLA, SECRETO_JWT) });
    await expect(svc.confirmar2fa('u1', malo())).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.usuario.update.mock.calls.at(-1)![0].data).toEqual({ intentosFallidos: { increment: 1 } });
    expect(prisma.usuario.update.mock.calls.some((c) => c[0].data.totpActivo === true)).toBe(false);
    expect(codigos).toHaveLength(0);
  });

  it('con la cuenta bloqueada ni el código bueno activa nada', async () => {
    const { svc, prisma } = await armar({
      totpSecreto: cifrar(SEMILLA, SECRETO_JWT),
      bloqueadoHasta: new Date(Date.now() + 600_000),
    });
    await expect(svc.confirmar2fa('u1', bueno())).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('sin haber iniciado el alta no hay nada que confirmar', async () => {
    const { svc } = await armar();
    await expect(svc.confirmar2fa('u1', bueno())).rejects.toBeInstanceOf(BadRequestException);
  });

  it('desde una sesión de soporte (SUPER_ADMIN anclado a un plantel) no se toca el 2FA: el token nuevo perdería el ancla', async () => {
    const { svc } = await armar();
    // La sesión de soporte la marca `validarToken` con `enSoporte` (viene del token `sop` de la consola).
    expect(() =>
      svc.exigirFueraDeSoporte({ id: 'sa', rol: 'SUPER_ADMIN', tenantId: 't1', enSoporte: true } as never),
    ).toThrow(ForbiddenException);
    expect(() => svc.exigirFueraDeSoporte({ id: 'sa', rol: 'SUPER_ADMIN', tenantId: null } as never)).not.toThrow();
    // Un SUPER_ADMIN con plantel en la base por un dato raro no es una sesión de soporte.
    expect(() => svc.exigirFueraDeSoporte({ id: 'sa', rol: 'SUPER_ADMIN', tenantId: 't1' } as never)).not.toThrow();
    expect(() => svc.exigirFueraDeSoporte({ id: 'u', rol: 'ADMIN', tenantId: 't1' } as never)).not.toThrow();
  });
});

describe('desafío: el código de respaldo', () => {
  async function conCodigos() {
    const ctx = await armar(conApp);
    const alta = await ctx.svc.regenerarRespaldo('u1', bueno());
    const { desafio } = (await ctx.svc.login('dir@colegio.mx', 'buena-contraseña')) as { desafio: string };
    return { ...ctx, codigosRespaldo: alta.codigosRespaldo, desafio };
  }

  it('un código de respaldo entrega la sesión y dice cuántos quedan', async () => {
    const { svc, desafio, codigosRespaldo } = await conCodigos();
    const r = await svc.verificarRespaldo(desafio, codigosRespaldo[0]);
    expect(r.accessToken).toEqual(expect.any(String));
    expect(r.respaldoRestantes).toBe(9);
  });

  it('sirve UNA sola vez: el mismo código otra vez es 401', async () => {
    const { svc, desafio, codigosRespaldo } = await conCodigos();
    await svc.verificarRespaldo(desafio, codigosRespaldo[3]);
    await expect(svc.verificarRespaldo(desafio, codigosRespaldo[3])).rejects.toBeInstanceOf(UnauthorizedException);
    // los otros nueve siguen sirviendo
    const r = await svc.verificarRespaldo(desafio, codigosRespaldo[4]);
    expect(r.respaldoRestantes).toBe(8);
  });

  it('dos peticiones a la vez con el mismo código: solo una entra', async () => {
    const { svc, desafio, codigosRespaldo } = await conCodigos();
    const r = await Promise.allSettled([
      svc.verificarRespaldo(desafio, codigosRespaldo[0]),
      svc.verificarRespaldo(desafio, codigosRespaldo[0]),
    ]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(r.filter((x) => x.status === 'rejected')).toHaveLength(1);
  });

  it('se acepta como lo teclea la gente: minúsculas, sin guion', async () => {
    const { svc, desafio, codigosRespaldo } = await conCodigos();
    const r = await svc.verificarRespaldo(desafio, codigosRespaldo[1].toLowerCase().replace('-', ' '));
    expect(r.accessToken).toEqual(expect.any(String));
  });

  it('un código equivocado o con forma de basura cuenta como intento fallido y queda en la bitácora', async () => {
    const { svc, desafio, prisma, bitacora } = await conCodigos();
    for (const mal of [nuevoCodigoRespaldo(), '123456', 'hola']) {
      prisma.usuario.update.mockClear();
      await expect(svc.verificarRespaldo(desafio, mal)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(prisma.usuario.update.mock.calls.at(-1)![0].data).toEqual({ intentosFallidos: { increment: 1 } });
    }
    expect(bitacora.registrar.mock.calls.filter((c) => c[0].accion === 'auth.2fa-respaldo-fallido')).toHaveLength(3);
  });

  it('el código de respaldo de OTRA cuenta no sirve, aunque sea válido y esté sin usar', async () => {
    const { svc, desafio, codigos } = await conCodigos();
    const ajeno = nuevoCodigoRespaldo();
    codigos.push({
      usuarioId: 'u2',
      huella: huellaDeCodigoRespaldo(normalizarCodigoRespaldo(ajeno) as string, SECRETO_JWT),
      usadoEn: null,
    });
    await expect(svc.verificarRespaldo(desafio, ajeno)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(codigos.find((c) => c.usuarioId === 'u2')!.usadoEn).toBeNull();
  });

  it('usar uno queda en la bitácora con cuántos quedan (sin el código)', async () => {
    const { svc, desafio, codigosRespaldo, bitacora } = await conCodigos();
    await svc.verificarRespaldo(desafio, codigosRespaldo[0]);
    const entrada = bitacora.registrar.mock.calls.map((c) => c[0]).find((e) => e.accion === 'auth.2fa-respaldo-usado');
    expect(entrada).toMatchObject({ exito: true, detalle: { restantes: 9 } });
    expect(JSON.stringify(bitacora.registrar.mock.calls)).not.toContain(codigosRespaldo[0]);
  });

  it('con la cuenta bloqueada ni el código bueno entra, y un desafío vencido o ajeno no se acepta', async () => {
    const { svc, desafio, codigosRespaldo, usuario } = await conCodigos();
    usuario.bloqueadoHasta = new Date(Date.now() + 600_000);
    await expect(svc.verificarRespaldo(desafio, codigosRespaldo[0])).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(svc.verificarRespaldo('no-es-un-jwt', codigosRespaldo[0])).rejects.toThrow('venció');
    const { jwt } = await armar();
    const sesion = await jwt.signAsync({ sub: 'u1', email: 'a@c.mx', rol: 'DIRECTOR', tid: 't1' });
    await expect(svc.verificarRespaldo(sesion, codigosRespaldo[0])).rejects.toThrow('Desafío inválido');
  });
});

describe('regenerar los códigos de respaldo', () => {
  it('pide el código de la app; con él, 10 nuevos y los anteriores dejan de servir', async () => {
    const { svc, codigos } = await armar(conApp);
    const primeros = (await svc.regenerarRespaldo('u1', bueno())).codigosRespaldo;
    const nuevos = (await svc.regenerarRespaldo('u1', bueno())).codigosRespaldo;
    expect(nuevos).toHaveLength(10);
    expect(nuevos.some((c) => primeros.includes(c))).toBe(false);
    expect(codigos).toHaveLength(10); // reemplazó, no sumó
    const { desafio } = (await svc.login('dir@colegio.mx', 'buena-contraseña')) as { desafio: string };
    await expect(svc.verificarRespaldo(desafio, primeros[0])).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(svc.verificarRespaldo(desafio, nuevos[0])).resolves.toMatchObject({ respaldoRestantes: 9 });
  });

  it('con un código de la app equivocado no cambia nada y suma al bloqueo', async () => {
    const { svc, prisma, codigos } = await armar(conApp);
    await svc.regenerarRespaldo('u1', bueno());
    const antes = codigos.map((c) => c.huella);
    prisma.usuario.update.mockClear();
    await expect(svc.regenerarRespaldo('u1', malo())).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.usuario.update.mock.calls.at(-1)![0].data).toEqual({ intentosFallidos: { increment: 1 } });
    expect(codigos.map((c) => c.huella)).toEqual(antes);
  });

  it('un código de respaldo NO sirve para regenerar (hace falta el teléfono)', async () => {
    const { svc } = await armar(conApp);
    const { codigosRespaldo } = await svc.regenerarRespaldo('u1', bueno());
    await expect(svc.regenerarRespaldo('u1', codigosRespaldo[0])).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sin la verificación activa no hay nada que regenerar', async () => {
    const { svc } = await armar();
    await expect(svc.regenerarRespaldo('u1', bueno())).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('estado y apagado', () => {
  it('estado: activa, cuántos códigos quedan y si el rol la exige (solo con la bandera)', async () => {
    const apagada = await armar(conApp);
    await apagada.svc.regenerarRespaldo('u1', bueno());
    expect(await apagada.svc.estado2fa('u1')).toEqual({ activo: true, respaldoRestantes: 10, obligatorio: false, disponible: true });
    const encendida = await armar(conApp, { DOS_PASOS_OBLIGATORIO: 'true' });
    expect(await encendida.svc.estado2fa('u1')).toMatchObject({ activo: true, obligatorio: true });
    const sinAlta = await armar();
    expect(await sinAlta.svc.estado2fa('u1')).toEqual({ activo: false, respaldoRestantes: 0, obligatorio: false, disponible: true });
  });

  const OPCIONALES = ['TUTOR', 'ALUMNO', 'DOCENTE', 'PREFECTO', 'RECEPCION', 'ORIENTADOR', 'OPERADOR'];

  it('«Mi cuenta» la ofrece como opcional a los roles que no la llevan obligatoria (decisión de Adam, 06-12-2026)', async () => {
    // Con DOS_PASOS_PARA_TODOS, que se enciende cuando las apps de 4c37fd2 (que piden el segundo paso) estén publicadas.
    for (const rol of OPCIONALES) {
      const { svc } = await armar({ rol }, { DOS_PASOS_OBLIGATORIO: 'true', DOS_PASOS_PARA_TODOS: 'true' });
      expect(await svc.estado2fa('u1')).toEqual({ activo: false, respaldoRestantes: 0, obligatorio: false, disponible: true });
    }
  });

  it('sin DOS_PASOS_PARA_TODOS no se le ofrece a quien no la lleva obligatoria (una app vieja lo dejaría fuera)', async () => {
    for (const rol of OPCIONALES) {
      const { svc } = await armar({ rol }, { DOS_PASOS_OBLIGATORIO: 'true' });
      expect(await svc.estado2fa('u1')).toMatchObject({ obligatorio: false, disponible: false });
      // Quien ya la activó la sigue viendo, para poder apagarla o regenerar sus códigos.
      const conLaSuya = await armar({ rol, ...conApp });
      expect(await conLaSuya.svc.estado2fa('u1')).toMatchObject({ activo: true, disponible: true });
    }
    // Los obligados la ven aunque la bandera de obligación esté apagada.
    expect(await (await armar()).svc.estado2fa('u1')).toMatchObject({ disponible: true });
  });

  it('la lista de obligados es la que eligió Adam, ni un rol más ni uno menos', () => {
    expect([...ROLES_CON_2FA].sort()).toEqual(
      ['ADMIN', 'CAJA', 'CONTROL_ESCOLAR', 'DIRECTOR', 'DIRECTOR_ACADEMICO', 'RECTOR', 'SUPER_ADMIN'],
    );
  });

  it('apagar la verificación pide un código vigente y borra también los códigos de respaldo', async () => {
    const { svc, codigos } = await armar(conApp);
    await svc.regenerarRespaldo('u1', bueno());
    await expect(svc.desactivar2fa('u1', malo())).rejects.toBeInstanceOf(BadRequestException);
    expect(codigos).toHaveLength(10);
    await expect(svc.desactivar2fa('u1', bueno())).resolves.toEqual({ activo: false });
    expect(codigos).toHaveLength(0);
  });
});
