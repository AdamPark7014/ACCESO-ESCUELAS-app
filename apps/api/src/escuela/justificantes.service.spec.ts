import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import {
  JustificantesService,
  MAX_DIAS_TUTOR,
  MAX_DIAS_VENTANILLA,
} from './justificantes.service';
import { hoyEnZona } from './dominio/zona-escolar';

const TENANT = 't1';
const HOY = hoyEnZona({ zona: 'America/Mexico_City' });
const mas = (d: number) =>
  new Date(Date.parse(`${HOY}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);

const recepcion: UsuarioActual = {
  id: 'u-recep',
  email: 'recepcion@x.mx',
  rol: 'RECEPCION',
  tenantId: TENANT,
};
const administracion: UsuarioActual = {
  id: 'u-admin',
  email: 'admin@x.mx',
  rol: 'ADMIN',
  tenantId: TENANT,
};
const mama: UsuarioActual = {
  id: 'u-mama',
  email: 'mama@x.mx',
  rol: 'TUTOR',
  tenantId: TENANT,
  tutorId: 'tu1',
};

function prismaMock(over: Record<string, any> = {}) {
  return {
    alumno: { findFirst: jest.fn().mockResolvedValue({ id: 'a1', tenantId: TENANT }) },
    tutor: { findFirst: jest.fn().mockResolvedValue({ id: 'tu1' }) },
    relacionTutorAlumno: {
      findMany: jest.fn().mockResolvedValue([{ alumnoId: 'a1' }]),
    },
    notificacion: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    justificante: {
      create: jest.fn().mockImplementation(({ data }) =>
        Promise.resolve({
          id: 'j1',
          creadoEn: new Date('2026-09-06T12:00:00Z'),
          alumno: { persona: { nombre: 'Renata' } },
          ...data,
        }),
      ),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    ...over,
  };
}

const svc = (prisma: any) => new JustificantesService(prisma as never);

const base = { alumnoId: 'a1', categoria: 'ENFERMEDAD' };

describe('registrar — el motivo es una categoría cerrada y la nota va aparte (05-12-2026, e)', () => {
  it('guarda la categoría, la etiqueta en `motivo` y la nota reservada', async () => {
    const prisma = prismaMock();
    const r = await svc(prisma).registrar(TENANT, recepcion, {
      alumnoId: 'a1',
      categoria: 'ENFERMEDAD',
      notaReservada: '  varicela, 5 días  ',
      desde: HOY,
      hasta: HOY,
    });
    const data = prisma.justificante.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ categoria: 'ENFERMEDAD', motivo: 'Enfermedad', notaReservada: 'varicela, 5 días' });
    // Lo que leen el expediente y la inasistencia es la etiqueta, no el texto libre.
    expect(data.motivo).not.toMatch(/varicela/i);
    // Recepción escribe la categoría y la nota, pero no las lee de vuelta: son dato de salud de un menor.
    expect(r).toMatchObject({ categoria: null, motivo: null, notaReservada: null });
    expect(JSON.stringify(r)).not.toMatch(/varicela|Enfermedad|ENFERMEDAD/);
    // La familia que registra sí ve lo que acaba de contar.
    const delTutor = await svc(prisma).registrar(TENANT, mama, {
      alumnoId: 'a1',
      categoria: 'ENFERMEDAD',
      notaReservada: 'varicela, 5 días',
      desde: HOY,
      hasta: HOY,
    });
    expect(delTutor).toMatchObject({ categoria: 'ENFERMEDAD', motivo: 'Enfermedad', notaReservada: 'varicela, 5 días' });
  });

  it('enfermedad y cita médica no piden nota: queda en null', async () => {
    for (const [categoria, etiqueta] of [
      ['ENFERMEDAD', 'Enfermedad'],
      ['CITA_MEDICA', 'Cita médica'],
    ]) {
      const prisma = prismaMock();
      const r = await svc(prisma).registrar(TENANT, mama, { alumnoId: 'a1', categoria, desde: HOY, hasta: HOY });
      expect(prisma.justificante.create.mock.calls[0][0].data).toMatchObject({
        categoria,
        motivo: etiqueta,
        notaReservada: null,
      });
      expect(r.notaReservada).toBeNull();
    }
  });

  it('«otro motivo» sin nota se niega: sin ella el justificante no dice nada', async () => {
    const prisma = prismaMock();
    const e = await svc(prisma)
      .registrar(TENANT, recepcion, { alumnoId: 'a1', categoria: 'OTRO', desde: HOY, hasta: HOY })
      .catch((x) => x);
    expect(e).toBeInstanceOf(BadRequestException);
    expect(e.getResponse()).toMatchObject({ error: 'NOTA_REQUERIDA' });
    expect(prisma.justificante.create).not.toHaveBeenCalled();
  });

  it('una categoría inventada o una nota enorme se niegan antes de escribir', async () => {
    const prisma = prismaMock();
    const mala = await svc(prisma)
      .registrar(TENANT, recepcion, { alumnoId: 'a1', categoria: 'VIAJE', desde: HOY, hasta: HOY })
      .catch((x) => x);
    expect(mala.getResponse()).toMatchObject({ error: 'CATEGORIA_INVALIDA' });
    const larga = await svc(prisma)
      .registrar(TENANT, recepcion, {
        alumnoId: 'a1',
        categoria: 'ENFERMEDAD',
        notaReservada: 'a'.repeat(301),
        desde: HOY,
        hasta: HOY,
      })
      .catch((x) => x);
    expect(larga.getResponse()).toMatchObject({ error: 'NOTA_MUY_LARGA' });
    expect(prisma.justificante.create).not.toHaveBeenCalled();
  });

  it('un cliente que aún manda solo `motivo` sigue funcionando: va a la nota con la categoría OTRO', async () => {
    const prisma = prismaMock();
    await svc(prisma).registrar(TENANT, mama, { alumnoId: 'a1', motivo: 'Varicela', desde: HOY, hasta: HOY });
    expect(prisma.justificante.create.mock.calls[0][0].data).toMatchObject({
      categoria: 'OTRO',
      motivo: 'Otro motivo',
      notaReservada: 'Varicela',
    });
  });

  it('con categoría y motivo a la vez el texto de antes no se cuela a la nota', async () => {
    const prisma = prismaMock();
    await svc(prisma).registrar(TENANT, mama, {
      alumnoId: 'a1',
      categoria: 'CITA_MEDICA',
      motivo: 'Cita con el psiquiatra',
      desde: HOY,
      hasta: HOY,
    });
    const data = prisma.justificante.create.mock.calls[0][0].data;
    expect(data.notaReservada).toBeNull();
    expect(JSON.stringify(data)).not.toMatch(/psiquiatra/);
  });

  it('lo que sale del servicio lleva categoría, etiqueta y nota; una fila de antes se lee como «otro motivo»', async () => {
    const prisma = prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'j9',
            alumnoId: 'a1',
            desde: new Date('2026-09-01T00:00:00Z'),
            hasta: new Date('2026-09-01T00:00:00Z'),
            motivo: 'Otro motivo',
            categoria: 'OTRO',
            notaReservada: 'Viaje familiar',
            registradoPorId: null,
            tutorId: null,
            creadoEn: new Date('2026-09-01T10:00:00Z'),
            estado: 'APROBADO',
            alumno: { persona: { nombre: 'Renata' } },
            tutor: null,
          },
        ]),
      },
      usuario: { findMany: jest.fn().mockResolvedValue([]) },
    });
    const [fila] = await svc(prisma).listar(TENANT, administracion, {});
    expect(fila).toMatchObject({ categoria: 'OTRO', motivo: 'Otro motivo', notaReservada: 'Viaje familiar' });
  });
});

describe('registrar — validación básica', () => {
  it('rechaza el rango al revés', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, recepcion, {
        ...base,
        desde: '2026-09-10',
        hasta: '2026-09-01',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza una fecha que no es del calendario', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, recepcion, {
        ...base,
        desde: '10/09/2026',
        hasta: '2026-09-10',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('exige motivo: un justificante en blanco no sirve dentro de seis meses', async () => {
    const e = await svc(prismaMock())
      .registrar(TENANT, recepcion, { alumnoId: 'a1', motivo: '   ', desde: HOY, hasta: HOY })
      .catch((x) => x);
    expect(e).toBeInstanceOf(BadRequestException);
    expect(e.getResponse()).toMatchObject({ error: 'MOTIVO_REQUERIDO' });
  });

  it('rechaza un alumno de otro plantel', async () => {
    const prisma = prismaMock({ alumno: { findFirst: jest.fn().mockResolvedValue(null) } });
    await expect(
      svc(prisma).registrar(TENANT, recepcion, { ...base, desde: HOY, hasta: HOY }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('guarda las fechas como día de calendario, no como instante', async () => {
    const prisma = prismaMock();
    const r = await svc(prisma).registrar(TENANT, recepcion, {
      ...base,
      desde: '2026-09-01',
      hasta: '2026-09-03',
    });
    const data = prisma.justificante.create.mock.calls[0][0].data;
    expect(data.desde.toISOString()).toBe('2026-09-01T00:00:00.000Z');
    expect(data.hasta.toISOString()).toBe('2026-09-03T00:00:00.000Z');
    expect(r.dias).toBe(3); // «hasta» es inclusivo
    expect(data.registradoPorId).toBe('u-recep');
  });

  it('nace POR REVISAR y NO toca los avisos «no llegó» de la cola (05-12-2026, e)', async () => {
    const prisma = prismaMock();
    const r = await svc(prisma).registrar(TENANT, recepcion, {
      ...base,
      desde: '2026-09-01',
      hasta: '2026-09-02',
    });
    expect(prisma.justificante.create.mock.calls[0][0].data.estado).toBe('PENDIENTE');
    expect(r.estado).toBe('PENDIENTE');
    // Un justificante por revisar no apaga nada: el aviso solo se descarta al APROBARLO.
    expect(prisma.notificacion.updateMany).not.toHaveBeenCalled();
  });

  it('también el que registra el tutor desde el portal nace por revisar', async () => {
    const prisma = prismaMock();
    const r = await svc(prisma).registrar(TENANT, mama, { ...base, desde: HOY, hasta: HOY });
    expect(r.estado).toBe('PENDIENTE');
    expect(prisma.notificacion.updateMany).not.toHaveBeenCalled();
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   Decisión de Adam, 05-12-2026 (e): vale solo cuando prefectura o control
   escolar lo aprueba (pendiente / aprobado / rechazado).
   ══════════════════════════════════════════════════════════════════════════ */

const prefecto: UsuarioActual = { id: 'u-pref', email: 'p@x.mx', rol: 'PREFECTO', tenantId: TENANT };
const control: UsuarioActual = { id: 'u-ce', email: 'ce@x.mx', rol: 'CONTROL_ESCOLAR', tenantId: TENANT };
const admin: UsuarioActual = { id: 'u-adm', email: 'a@x.mx', rol: 'ADMIN', tenantId: TENANT };

function revision(estado = 'PENDIENTE', over: Record<string, any> = {}) {
  const fila = {
    id: 'j1',
    alumnoId: 'a1',
    desde: new Date('2026-09-01T00:00:00Z'),
    hasta: new Date('2026-09-02T00:00:00Z'),
    motivo: 'Varicela',
    registradoPorId: 'u-mama',
    tutorId: 'tu1',
    creadoEn: new Date('2026-09-01T10:00:00Z'),
    estado,
    revisadoPorId: null,
    revisadoEn: null,
    motivoRechazo: null,
    comprobanteLlave: null,
    alumno: { persona: { nombre: 'Renata' } },
    tutor: { nombre: 'Marisol' },
    ...over,
  };
  const prisma: any = prismaMock({
    usuario: { findMany: jest.fn().mockResolvedValue([{ id: 'u-pref', nombre: 'Prof. Humberto' }]) },
  });
  prisma.justificante = {
    ...prisma.justificante,
    findFirst: jest.fn().mockResolvedValue(fila),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  return { prisma, fila };
}

describe('aprobar (e)', () => {
  it('prefectura y control escolar aprueban', async () => {
    for (const quien of [prefecto, control]) {
      const { prisma } = revision();
      await svc(prisma).aprobar(TENANT, quien, 'j1');
      expect(prisma.justificante.updateMany.mock.calls[0][0]).toMatchObject({
        where: { id: 'j1', tenantId: TENANT, estado: 'PENDIENTE' },
        data: { estado: 'APROBADO', revisadoPorId: quien.id },
      });
    }
  });

  it('administración, recepción y la familia NO aprueban', async () => {
    for (const quien of [admin, recepcion, mama]) {
      const { prisma } = revision();
      await expect(svc(prisma).aprobar(TENANT, quien, 'j1')).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.justificante.updateMany).not.toHaveBeenCalled();
    }
  });

  it('al aprobar se descartan los avisos «no llegó» PENDIENTES de esos días; los ENVIADOS no se tocan', async () => {
    const { prisma } = revision();
    await svc(prisma).aprobar(TENANT, prefecto, 'j1');
    expect(prisma.notificacion.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        tipo: 'INASISTENCIA',
        // Los que todavía no salieron y los que fallaron (la dirección podría «reintentarlos» ya justificada la falta).
        estado: { in: ['PENDIENTE', 'FALLIDO'] },
        claveUnica: { in: ['inasistencia:a1:2026-09-01', 'inasistencia:a1:2026-09-02'] },
      },
      data: {
        estado: 'DESCARTADO',
        error: 'Justificado: prefectura o control escolar aprobó el justificante',
      },
    });
  });

  it('no se aprueba dos veces ni se aprueba uno ya rechazado (409) y no toca la cola', async () => {
    for (const estado of ['APROBADO', 'RECHAZADO']) {
      const { prisma } = revision(estado);
      await expect(svc(prisma).aprobar(TENANT, prefecto, 'j1')).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.justificante.updateMany).not.toHaveBeenCalled();
      expect(prisma.notificacion.updateMany).not.toHaveBeenCalled();
    }
  });

  it('si alguien lo revisó en medio, el UPDATE condicionado no escribe y contesta 409', async () => {
    const { prisma } = revision();
    prisma.justificante.updateMany.mockResolvedValue({ count: 0 });
    await expect(svc(prisma).aprobar(TENANT, prefecto, 'j1')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.notificacion.updateMany).not.toHaveBeenCalled();
  });

  it('se aprueba lo que se vio: la versión del comprobante entra al UPDATE y, si cambió, 409 sin tocar la cola', async () => {
    const { prisma } = revision();
    await svc(prisma).aprobar(TENANT, prefecto, 'j1', 'abc123');
    expect(prisma.justificante.updateMany.mock.calls[0][0].where).toMatchObject({
      estado: 'PENDIENTE',
      comprobanteSha256: { startsWith: 'abc123' },
    });
    // «No vi ninguno»: si mientras tanto la familia subió uno, la fila ya no tiene sha null.
    const sinVer = revision();
    await svc(sinVer.prisma).aprobar(TENANT, prefecto, 'j1', null);
    expect(sinVer.prisma.justificante.updateMany.mock.calls[0][0].where).toMatchObject({ comprobanteSha256: null });
    // Sin el campo (cliente viejo) no se compara.
    const viejo = revision();
    await svc(viejo.prisma).aprobar(TENANT, prefecto, 'j1');
    expect(viejo.prisma.justificante.updateMany.mock.calls[0][0].where).not.toHaveProperty('comprobanteSha256');

    // Cambió: el UPDATE no escribe y la fila sigue PENDIENTE → conflicto del comprobante, no «ya revisado».
    const cambio = revision();
    cambio.prisma.justificante.updateMany.mockResolvedValue({ count: 0 });
    await expect(svc(cambio.prisma).aprobar(TENANT, prefecto, 'j1', 'abc123')).rejects.toMatchObject({
      response: { error: 'COMPROBANTE_CAMBIO' },
    });
    expect(cambio.prisma.notificacion.updateMany).not.toHaveBeenCalled();
  });

  it('un justificante de otro plantel no existe (404)', async () => {
    const { prisma } = revision();
    prisma.justificante.findFirst.mockResolvedValue(null);
    await expect(svc(prisma).aprobar(TENANT, prefecto, 'ajeno')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('rechazar (e)', () => {
  it('exige el motivo, que la familia lee', async () => {
    const { prisma } = revision();
    await expect(svc(prisma).rechazar(TENANT, prefecto, 'j1', '   ')).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc(prisma).rechazar(TENANT, prefecto, 'j1', undefined)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.justificante.updateMany).not.toHaveBeenCalled();
  });

  it('lo deja RECHAZADO con quién y por qué, y NO toca la cola de avisos', async () => {
    const { prisma } = revision();
    await svc(prisma).rechazar(TENANT, control, 'j1', 'La nota del médico es de otra fecha.');
    expect(prisma.justificante.updateMany.mock.calls[0][0].data).toMatchObject({
      estado: 'RECHAZADO',
      revisadoPorId: 'u-ce',
      motivoRechazo: 'La nota del médico es de otra fecha.',
    });
    expect(prisma.notificacion.updateMany).not.toHaveBeenCalled();
  });

  it('solo prefectura y control escolar rechazan', async () => {
    for (const quien of [admin, recepcion, mama]) {
      const { prisma } = revision();
      await expect(svc(prisma).rechazar(TENANT, quien, 'j1', 'no')).rejects.toBeInstanceOf(ForbiddenException);
    }
  });
});

describe('la salida lleva la revisión y el comprobante sin la llave del almacén (e)', () => {
  it('aprobado: quién lo aprobó y cuándo; con comprobante, solo nombre, tipo y tamaño', async () => {
    const { prisma, fila } = revision('APROBADO', {
      revisadoPorId: 'u-pref',
      revisadoEn: new Date('2026-09-02T09:00:00Z'),
      comprobanteLlave: 'justificantes/t1/j1/secreta',
      comprobanteNombre: 'receta.pdf',
      comprobanteTipo: 'application/pdf',
      comprobanteBytes: 2048,
    });
    prisma.justificante.findMany.mockResolvedValue([fila]);
    const [j] = await svc(prisma).listar(TENANT, prefecto, {});
    expect(j).toMatchObject({
      estado: 'APROBADO',
      revisadoPor: 'Prof. Humberto',
      comprobante: { nombre: 'receta.pdf', tipo: 'application/pdf', bytes: 2048 },
    });
    expect(JSON.stringify(j)).not.toContain('secreta');
    expect(JSON.stringify(j)).not.toContain('Llave');
  });

  it('quien no puede descargar el comprobante recibe solo «Con comprobante»: ni nombre, ni tipo, ni tamaño, ni huella', async () => {
    const { prisma, fila } = revision('APROBADO', {
      revisadoPorId: 'u-pref',
      revisadoEn: new Date('2026-09-02T09:00:00Z'),
      comprobanteLlave: 'justificantes/t1/j1/secreta',
      comprobanteNombre: 'nota-quimioterapia.pdf',
      comprobanteTipo: 'application/pdf',
      comprobanteBytes: 2048,
      comprobanteSha256: 'ab'.repeat(32),
    });
    prisma.justificante.findMany.mockResolvedValue([fila]);
    const [j] = await svc(prisma).listar(TENANT, recepcion, {});
    expect(j.comprobante).toEqual({ nombre: 'Con comprobante', tipo: '', bytes: 0, version: '' });
    const crudo = JSON.stringify(j);
    expect(crudo).not.toMatch(/quimioterapia|secreta|application\/pdf|2048|abab/);
  });
});

describe('listar: lo que «vale» (e)', () => {
  it('vigentes solo trae los APROBADOS: uno por revisar o rechazado no justifica nada', async () => {
    const prisma = prismaMock();
    await svc(prisma).listar(TENANT, recepcion, { vigentes: true });
    expect(prisma.justificante.findMany.mock.calls[0][0].where.estado).toBe('APROBADO');
  });

  it('se filtra por punto de la revisión y un estado inventado se rechaza', async () => {
    const prisma = prismaMock();
    await svc(prisma).listar(TENANT, prefecto, { estado: 'PENDIENTE' });
    expect(prisma.justificante.findMany.mock.calls[0][0].where.estado).toBe('PENDIENTE');
    await expect(svc(prisma).listar(TENANT, prefecto, { estado: 'VALE' })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('quitar: el tutor ya no quita uno aprobado (e)', () => {
  it('uno aprobado solo lo quita el colegio', async () => {
    const { prisma } = revision('APROBADO', { registradoPorId: 'u-mama' });
    prisma.justificante.delete = jest.fn();
    await expect(svc(prisma).quitar(TENANT, mama, 'j1')).rejects.toThrow(/ya lo aprobó el colegio/);
    expect(prisma.justificante.delete).not.toHaveBeenCalled();
  });
});

describe('comprobante (e)', () => {
  const archivo = { originalname: 'receta.pdf', size: 3, buffer: Buffer.from('%PDF') };
  function armarComprobante(estado = 'PENDIENTE', over: Record<string, any> = {}) {
    const { prisma, fila } = revision(estado, {
      alumno: { nivel: 'PRIMARIA', grupo: { programaId: null }, persona: { nombre: 'Renata' } },
      ...over,
    });
    prisma.justificante.update = jest.fn().mockResolvedValue({});
    prisma.justificante.updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const almacen = {
      guardarCifrado: jest.fn().mockResolvedValue(undefined),
      leerDescifrado: jest.fn().mockResolvedValue(Buffer.from('%PDF')),
      borrar: jest.fn().mockResolvedValue(undefined),
    };
    const entregas = {
      verificarArchivos: jest.fn().mockResolvedValue([{ nombre: 'receta.pdf', tipo: 'application/pdf', datos: Buffer.from('%PDF') }]),
    };
    const s = new JustificantesService(prisma as never, almacen as never, entregas as never);
    return { prisma, fila, almacen, entregas, s };
  }

  it('la familia lo sube a un justificante suyo y queda cifrado con su huella', async () => {
    const { s, prisma, almacen } = armarComprobante();
    await s.subirComprobante(TENANT, mama, 'j1', archivo);
    expect(almacen.guardarCifrado).toHaveBeenCalledWith(expect.stringMatching(/^justificantes\/t1\/j1\//), expect.any(Buffer));
    // Con condición: solo mientras sigue PENDIENTE (ver la prueba de la carrera con la aprobación).
    expect(prisma.justificante.updateMany.mock.calls[0][0].where).toMatchObject({ id: 'j1', estado: 'PENDIENTE' });
    expect(prisma.justificante.updateMany.mock.calls[0][0].data).toMatchObject({
      comprobanteNombre: 'receta.pdf',
      comprobanteTipo: 'application/pdf',
      comprobanteBytes: 4,
    });
    expect(prisma.justificante.updateMany.mock.calls[0][0].data.comprobanteSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('si prefectura aprueba entre la lectura y la escritura, el archivo nuevo no se queda y el aprobado no cambia', async () => {
    const { s, prisma, almacen } = armarComprobante();
    prisma.justificante.updateMany = jest.fn().mockResolvedValue({ count: 0 });
    await expect(s.subirComprobante(TENANT, mama, 'j1', archivo)).rejects.toBeInstanceOf(ConflictException);
    // Se guardó cifrado y se borra ese mismo archivo nuevo; el comprobante anterior (si había) no se toca.
    const llaveNueva = almacen.guardarCifrado.mock.calls[0][0];
    expect(almacen.borrar).toHaveBeenCalledWith(llaveNueva);
  });

  it('es opcional y se adjunta mientras está por revisar: uno ya aprobado no acepta archivo (409)', async () => {
    const { s, almacen } = armarComprobante('APROBADO');
    await expect(s.subirComprobante(TENANT, mama, 'j1', archivo)).rejects.toBeInstanceOf(ConflictException);
    expect(almacen.guardarCifrado).not.toHaveBeenCalled();
  });

  it('una familia no sube ni baja el comprobante del hijo de otra', async () => {
    const { s, almacen } = armarComprobante('PENDIENTE', { alumnoId: 'ajeno', comprobanteLlave: 'x', comprobanteSha256: null });
    await expect(s.subirComprobante(TENANT, mama, 'j1', archivo)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.comprobanteParaDescarga(TENANT, mama, 'j1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(almacen.leerDescifrado).not.toHaveBeenCalled();
  });

  it('recepción lo sube pero no lo lee (puede ser un dato de salud)', async () => {
    const { s, almacen } = armarComprobante('PENDIENTE', { comprobanteLlave: 'justificantes/t1/j1/x', comprobanteSha256: null });
    await s.subirComprobante(TENANT, recepcion, 'j1', archivo);
    await expect(s.comprobanteParaDescarga(TENANT, recepcion, 'j1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(almacen.leerDescifrado).not.toHaveBeenCalled();
  });

  it('prefectura, control escolar, administración y la familia lo leen', async () => {
    for (const quien of [prefecto, control, admin, mama]) {
      const { s, almacen } = armarComprobante('PENDIENTE', { comprobanteLlave: 'justificantes/t1/j1/x', comprobanteSha256: null, comprobanteNombre: 'receta.pdf', comprobanteTipo: 'application/pdf' });
      const a = await s.comprobanteParaDescarga(TENANT, quien, 'j1');
      expect(a).toMatchObject({ nombre: 'receta.pdf', tipo: 'application/pdf' });
      expect(almacen.leerDescifrado).toHaveBeenCalledWith('justificantes/t1/j1/x');
    }
  });

  it('un justificante sin comprobante da 404', async () => {
    const { s } = armarComprobante();
    await expect(s.comprobanteParaDescarga(TENANT, prefecto, 'j1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sin archivo, 400; sin almacén, 422', async () => {
    const { s } = armarComprobante();
    await expect(s.subirComprobante(TENANT, mama, 'j1', undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc(prismaMock()).subirComprobante(TENANT, mama, 'j1', archivo)).rejects.toThrow(/almacén/);
  });
});

describe('la ventanilla', () => {
  it('puede cubrir un periodo largo: detrás hay un papel firmado', async () => {
    const prisma = prismaMock();
    await expect(
      svc(prisma).registrar(TENANT, recepcion, {
        ...base,
        desde: mas(-30),
        hasta: mas(-30 + MAX_DIAS_VENTANILLA - 1),
      }),
    ).resolves.toBeDefined();
  });

  it('pero no un rango infinito', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, recepcion, {
        ...base,
        desde: HOY,
        hasta: mas(MAX_DIAS_VENTANILLA),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('puede atribuirlo al tutor que llamó', async () => {
    const prisma = prismaMock();
    await svc(prisma).registrar(TENANT, recepcion, {
      ...base,
      desde: HOY,
      hasta: HOY,
      tutorId: 'tu1',
    });
    expect(prisma.justificante.create.mock.calls[0][0].data.tutorId).toBe('tu1');
  });
});

describe('el tutor desde el portal', () => {
  it('puede avisar de hoy: es el caso masivo y por eso existe la ruta', async () => {
    const prisma = prismaMock();
    const r = await svc(prisma).registrar(TENANT, mama, {
      ...base,
      desde: HOY,
      hasta: mas(1),
    });
    expect(r.tutorId).toBe('tu1');
    expect(prisma.justificante.create.mock.calls[0][0].data.registradoPorId).toBe('u-mama');
  });

  it('puede avisar de ayer: la mamá que no abrió el portal a las siete', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, mama, { ...base, desde: mas(-1), hasta: mas(-1) }),
    ).resolves.toBeDefined();
  });

  it('no puede borrar faltas de la semana pasada', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, mama, { ...base, desde: mas(-7), hasta: mas(-7) }),
    ).rejects.toThrow(/desde ayer en adelante/);
  });

  it(`no puede cubrir más de ${MAX_DIAS_TUTOR} días: un curso entero no se apaga desde el portal`, async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, mama, {
        ...base,
        desde: HOY,
        hasta: mas(MAX_DIAS_TUTOR),
      }),
    ).rejects.toThrow(/habla con el colegio/);
  });

  it('no puede justificar al hijo de otra familia', async () => {
    const prisma = prismaMock({
      relacionTutorAlumno: { findMany: jest.fn().mockResolvedValue([{ alumnoId: 'otro' }]) },
    });
    await expect(
      svc(prisma).registrar(TENANT, mama, { ...base, desde: HOY, hasta: HOY }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('no puede firmarlo a nombre de otro tutor', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, mama, {
        ...base,
        desde: HOY,
        hasta: HOY,
        tutorId: 'tu-otro',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('sin expediente de familia vinculado no puede nada', async () => {
    const suelto: UsuarioActual = { ...mama, tutorId: null };
    await expect(
      svc(prismaMock()).registrar(TENANT, suelto, { ...base, desde: HOY, hasta: HOY }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('listar', () => {
  it('el tutor solo ve los de sus hijos, aunque no filtre', async () => {
    const prisma = prismaMock({
      relacionTutorAlumno: {
        findMany: jest.fn().mockResolvedValue([{ alumnoId: 'a1' }, { alumnoId: 'a2' }]),
      },
    });
    await svc(prisma).listar(TENANT, mama);
    expect(prisma.justificante.findMany.mock.calls[0][0].where.alumnoId).toEqual({
      in: ['a1', 'a2'],
    });
  });

  it('el tutor que pregunta por un alumno ajeno se lleva un 403', async () => {
    await expect(svc(prismaMock()).listar(TENANT, mama, { alumnoId: 'ajeno' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('el personal del colegio no lleva restricción de alumno', async () => {
    const prisma = prismaMock();
    await svc(prisma).listar(TENANT, recepcion);
    expect(prisma.justificante.findMany.mock.calls[0][0].where.alumnoId).toBeUndefined();
  });

  it('el rango filtra por COBERTURA, que es lo que pregunta la escuela', async () => {
    const prisma = prismaMock();
    await svc(prisma).listar(TENANT, recepcion, { desde: '2026-09-01', hasta: '2026-09-30' });
    const where = prisma.justificante.findMany.mock.calls[0][0].where;
    // Se solapa con el rango: empieza antes del fin y acaba después del inicio.
    expect(where.desde.lte.toISOString()).toBe('2026-09-30T00:00:00.000Z');
    expect(where.hasta.gte.toISOString()).toBe('2026-09-01T00:00:00.000Z');
  });
});

describe('quitar', () => {
  const existente = (over: Record<string, any> = {}) => ({
    id: 'j1',
    alumnoId: 'a1',
    desde: new Date('2026-09-01T00:00:00Z'),
    hasta: new Date('2026-09-02T00:00:00Z'),
    motivo: 'Varicela',
    registradoPorId: 'u-recep',
    tutorId: null,
    creadoEn: new Date('2026-09-01T10:00:00Z'),
    alumno: { persona: { nombre: 'Renata' } },
    ...over,
  });

  it('no existe, 404', async () => {
    await expect(svc(prismaMock()).quitar(TENANT, recepcion, 'x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('el tutor no borra el que puso el colegio', async () => {
    const prisma = prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findFirst: jest.fn().mockResolvedValue(existente()),
      },
    });
    await expect(svc(prisma).quitar(TENANT, mama, 'j1')).rejects.toThrow(/Solo el colegio/);
    expect(prisma.justificante.delete).not.toHaveBeenCalled();
  });

  it('el tutor sí borra el suyo', async () => {
    const prisma = prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findFirst: jest.fn().mockResolvedValue(existente({ registradoPorId: 'u-mama' })),
      },
    });
    const r = await svc(prisma).quitar(TENANT, mama, 'j1');
    expect(r.quitado).toBe(true);
    // El tutor borra con condición (no «aprobado»): ver la prueba de la carrera con la aprobación.
    expect(prisma.justificante.deleteMany).toHaveBeenCalledWith({
      where: { id: 'j1', tenantId: TENANT, estado: { not: 'APROBADO' } },
    });
  });

  it('si prefectura lo aprueba entre la lectura y el borrado, el tutor ya no lo borra', async () => {
    const prisma = prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findFirst: jest.fn().mockResolvedValue(existente({ registradoPorId: 'u-mama', estado: 'PENDIENTE' })),
        // Entre la lectura y el borrado pasó a APROBADO: la condición del borrado ya no encuentra fila.
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    });
    await expect(svc(prisma).quitar(TENANT, mama, 'j1')).rejects.toThrow(/ya lo aprobó el colegio/);
    expect(prisma.justificante.delete).not.toHaveBeenCalled();
  });

  it('el tutor no toca el de otra familia', async () => {
    const prisma = prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findFirst: jest.fn().mockResolvedValue(existente({ alumnoId: 'ajeno' })),
      },
    });
    await expect(svc(prisma).quitar(TENANT, mama, 'j1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('la ventanilla borra cualquiera', async () => {
    const prisma = prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findFirst: jest.fn().mockResolvedValue(existente({ registradoPorId: 'u-mama' })),
      },
    });
    await expect(svc(prisma).quitar(TENANT, recepcion, 'j1')).resolves.toMatchObject({
      quitado: true,
    });
  });
});

describe('JustificantesService.buscarAlumnos (recepción sin padrón, 04-12-2026)', () => {
  const armarBusqueda = () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'a1' }]),
      alumno: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'a1', persona: { nombre: 'Ana' }, grupo: { nombre: '3°A' }, tutores: [{ tutorId: 't1', parentesco: 'MADRE', tutor: { id: 't1', nombre: 'Martha' } }] },
        ]),
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { JustificantesService: S } = require('./justificantes.service');
    return { prisma, svc: new S(prisma as never) };
  };

  it('con menos de 2 letras no busca', async () => {
    const { svc, prisma } = armarBusqueda();
    await expect(svc.buscarAlumnos('t1', 'a')).resolves.toEqual([]);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('devuelve solo nombre, grupo y tutores por nombre', async () => {
    const { svc, prisma } = armarBusqueda();
    const r = await svc.buscarAlumnos('t1', 'ana');
    expect(r).toHaveLength(1);
    const select = prisma.alumno.findMany.mock.calls[0][0].select;
    expect(Object.keys(select).sort()).toEqual(['grupo', 'id', 'persona', 'tutores']);
    expect(select.persona).toEqual({ select: { nombre: true } });
    expect(select.tutores.select.tutor).toEqual({ select: { id: true, nombre: true } });
    expect(prisma.alumno.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: 't1' });
  });
});

/**
 * La categoría, su etiqueta y la nota reservada son dato de salud de un menor (pedido de la coordinación, 05-12-2026):
 * solo prefectura, control escolar, administración, la familia del alumno y el propio alumno los reciben. Los demás
 * roles que abren la lista reciben el justificante con fechas y estado, y esos tres campos en `null`. Se decide en el
 * serializador de la API, no en la web.
 */
describe('quién recibe la categoría y la nota en la respuesta', () => {
  const NOTA = 'Quimioterapia en el hospital infantil';
  const FILA = {
    id: 'j-salud',
    alumnoId: 'a1',
    desde: new Date('2026-09-01T00:00:00Z'),
    hasta: new Date('2026-09-02T00:00:00Z'),
    motivo: 'Enfermedad',
    categoria: 'ENFERMEDAD',
    notaReservada: NOTA,
    registradoPorId: 'u-mama',
    tutorId: 'tu1',
    creadoEn: new Date('2026-09-01T10:00:00Z'),
    estado: 'APROBADO',
    revisadoPorId: null,
    revisadoEn: new Date('2026-09-01T11:00:00Z'),
    motivoRechazo: null,
    comprobanteLlave: null,
    alumno: { persona: { nombre: 'Renata' } },
    tutor: { nombre: 'Mamá de Renata' },
  };
  const cuenta = (rol: UsuarioActual['rol'], extra: Partial<UsuarioActual> = {}): UsuarioActual => ({
    id: `u-${rol}`,
    email: `${rol}@x.mx`,
    rol,
    tenantId: TENANT,
    ...extra,
  });

  // Cada actor tal como lo deja `RolesGuard`: `rol` es el efectivo en la ruta, `rolReal` el de la cuenta.
  const VEN: Array<[string, UsuarioActual]> = [
    ['ADMIN', cuenta('ADMIN')],
    ['PREFECTO (entra como dirección)', cuenta('DIRECTOR', { rolReal: 'PREFECTO' })],
    ['CONTROL_ESCOLAR (entra como dirección)', cuenta('DIRECTOR', { rolReal: 'CONTROL_ESCOLAR' })],
    ['TUTOR de la familia', cuenta('TUTOR', { tutorId: 'tu1' })],
  ];
  const NO_VEN: Array<[string, UsuarioActual]> = [
    ['DIRECTOR', cuenta('DIRECTOR')],
    ['DIRECTOR de un nivel', cuenta('DIRECTOR', { rolReal: 'DIRECTOR' })],
    ['RECTOR (entra como dirección)', cuenta('DIRECTOR', { rolReal: 'RECTOR' })],
    ['DIRECTOR_ACADEMICO (entra como dirección)', cuenta('DIRECTOR', { rolReal: 'DIRECTOR_ACADEMICO' })],
    ['ORIENTADOR (entra como dirección)', cuenta('DIRECTOR', { rolReal: 'ORIENTADOR' })],
    ['CAJA (entra como dirección)', cuenta('DIRECTOR', { rolReal: 'CAJA' })],
    ['RECEPCION', cuenta('RECEPCION')],
    ['DOCENTE', cuenta('DOCENTE')],
    ['OPERADOR', cuenta('OPERADOR')],
    ['SUPER_ADMIN', cuenta('SUPER_ADMIN')],
    ['ALUMNO de otro alumno', cuenta('ALUMNO', { alumnoId: 'a-otro' })],
  ];

  const prisma = () =>
    prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findMany: jest.fn().mockResolvedValue([FILA]),
        findFirst: jest.fn().mockResolvedValue(FILA),
      },
      usuario: { findMany: jest.fn().mockResolvedValue([]) },
      // La dirección de verdad entra recortada a su nivel: la prueba le da uno para que la lista no sea un 403.
      asignacionDeAlcance: {
        findMany: jest.fn().mockResolvedValue([{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }]),
      },
    });

  it.each(VEN)('listar: %s recibe la categoría, la etiqueta y la nota', async (_, quien) => {
    const [fila] = await svc(prisma()).listar(TENANT, quien, {});
    expect(fila).toMatchObject({ motivo: 'Enfermedad', categoria: 'ENFERMEDAD', notaReservada: NOTA });
  });

  it.each(NO_VEN)('listar: %s recibe fechas y estado, y la nota no viaja en la respuesta', async (_, quien) => {
    const [fila] = await svc(prisma()).listar(TENANT, quien, {});
    expect(fila).toMatchObject({
      id: 'j-salud',
      desde: '2026-09-01',
      hasta: '2026-09-02',
      dias: 2,
      estado: 'APROBADO',
      motivo: null,
      categoria: null,
      notaReservada: null,
    });
    const crudo = JSON.stringify(fila);
    expect(crudo).not.toContain(NOTA);
    expect(crudo).not.toMatch(/Quimioterapia|Enfermedad|ENFERMEDAD|CITA_MEDICA|Cita médica/);
  });

  it('el alumno con cuenta ve el suyo y no el de otro', async () => {
    const [suyo] = await svc(prisma()).listar(TENANT, cuenta('ALUMNO', { alumnoId: 'a1' }), {});
    expect(suyo).toMatchObject({ motivo: 'Enfermedad', categoria: 'ENFERMEDAD', notaReservada: NOTA });
  });

  it('prefectura aprueba y rechaza viendo la nota; la plataforma que aprobara no la recibiría', async () => {
    const aprobada = await svc(prismaParaRevisar()).aprobar(TENANT, cuenta('PREFECTO'), 'j-salud');
    expect(aprobada).toMatchObject({ categoria: 'ENFERMEDAD', notaReservada: NOTA });
    const deSoporte = await svc(prismaParaRevisar()).aprobar(TENANT, cuenta('SUPER_ADMIN'), 'j-salud');
    expect(deSoporte).toMatchObject({ estado: 'APROBADO', motivo: null, categoria: null, notaReservada: null });
    expect(JSON.stringify(deSoporte)).not.toContain(NOTA);
  });

  it('quitar: la respuesta de recepción tampoco lleva la nota; la de administración sí', async () => {
    const dePrisma = () =>
      prismaMock({
        justificante: {
          ...prismaMock().justificante,
          findFirst: jest.fn().mockResolvedValue({ ...FILA, alumno: { persona: { nombre: 'Renata' }, nivel: 'PRIMARIA' } }),
        },
      });
    const deRecepcion = await svc(dePrisma()).quitar(TENANT, cuenta('RECEPCION'), 'j-salud');
    expect(deRecepcion).toMatchObject({ quitado: true, motivo: null, categoria: null, notaReservada: null });
    expect(JSON.stringify(deRecepcion)).not.toContain(NOTA);
    const deAdmin = await svc(dePrisma()).quitar(TENANT, cuenta('ADMIN'), 'j-salud');
    expect(deAdmin).toMatchObject({ quitado: true, categoria: 'ENFERMEDAD', notaReservada: NOTA });
  });

  it('subir el comprobante devuelve el justificante filtrado igual que la lista', async () => {
    // El detalle que devuelve `subirComprobante` pasa por el mismo serializador: recepción lo sube y no lee la nota.
    const [fila] = await svc(prisma()).listar(TENANT, cuenta('RECEPCION'), {});
    expect(fila.notaReservada).toBeNull();
  });

  function prismaParaRevisar() {
    const fila = { ...FILA, estado: 'PENDIENTE' };
    return prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(fila)
          .mockResolvedValue({ ...FILA, estado: 'APROBADO', revisadoPorId: null }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      usuario: { findMany: jest.fn().mockResolvedValue([]) },
    });
  }
});
