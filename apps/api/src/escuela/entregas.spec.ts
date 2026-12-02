import { BadRequestException, ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { UsuarioActual } from '../auth/tipos';
import { AlmacenDisco, AlmacenS3, cifrarArchivo, descifrarArchivo, llaveDeCifrado } from './archivos/almacen';
import { EntregasService, type ArchivoSubido } from './entregas.service';

/** ENTREGAS-F2 — entregas reales con archivo. */

const PDF = Buffer.from('%PDF-1.7\n...contenido de la tarea...');
const alumno = { id: 'u-al', rol: 'ALUMNO', email: 'sofia@colegio.mx', tenantId: 't1', alumnoId: 'al-1' } as UsuarioActual;
const docente = { id: 'u-doc', rol: 'DOCENTE', email: 'doc@colegio.mx', tenantId: 't1' } as UsuarioActual;
const archivo = (buffer = PDF, nombre = 'ecuaciones.pdf'): ArchivoSubido => ({ originalname: nombre, size: buffer.length, buffer });

function armar(over: { tarea?: Record<string, unknown>; previos?: number; alumnoEnGrupo?: boolean; falloDb?: boolean } = {}) {
  const tarea = {
    id: 'ta-1',
    tipoEntrega: 'AMBOS',
    abreEn: null,
    venceEn: new Date(Date.now() + 86_400_000),
    cierraEn: null,
    intentosMax: 2,
    aceptaTarde: true,
    cuentaIntento: 'MEJOR',
    curso: { id: 'c-1', grupoId: 'g-1' },
    ...over.tarea,
  };
  const tx = {
    intentoEntrega: {
      create: jest.fn().mockImplementation(({ data }) =>
        over.falloDb ? Promise.reject(Object.assign(new Error('dup'), { code: 'P2002' })) : Promise.resolve({ id: 'i-1', ...data, archivos: [] }),
      ),
    },
    entrega: { upsert: jest.fn() },
  };
  const prisma = {
    tarea: { findFirst: jest.fn().mockResolvedValue(tarea), update: jest.fn() },
    alumno: { findFirst: jest.fn().mockResolvedValue(over.alumnoEnGrupo === false ? null : { id: 'al-1' }) },
    intentoEntrega: {
      count: jest.fn().mockResolvedValue(over.previos ?? 0),
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'i-1', ...data })),
    },
    excepcionTarea: { findUnique: jest.fn().mockResolvedValue(null) },
    entrega: { update: jest.fn() },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const almacen = {
    guardarCifrado: jest.fn().mockResolvedValue(undefined),
    borrar: jest.fn().mockResolvedValue(undefined),
    leerDescifrado: jest.fn(),
  };
  const antivirus = { revisar: jest.fn().mockResolvedValue({ estado: 'LIMPIO' }) };
  const docentes = { puedeConCurso: jest.fn().mockResolvedValue(false) };
  const svc = new EntregasService(prisma as never, almacen as never, antivirus as never, docentes as never);
  return { prisma, tx, almacen, antivirus, docentes, svc };
}

describe('enviar un intento', () => {
  it('guarda el archivo cifrado, crea el intento con recibo y actualiza el resumen', async () => {
    const { tx, almacen, svc } = armar();
    const r = await svc.enviar('t1', alumno, 'ta-1', {}, [archivo()]);
    expect(almacen.guardarCifrado).toHaveBeenCalledWith(expect.stringMatching(/^entregas\/t1\/ta-1\/al-1\//), PDF);
    const data = tx.intentoEntrega.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ tareaId: 'ta-1', alumnoId: 'al-1', numero: 1, tarde: false, enviadoPorId: 'u-al' });
    expect(data.recibo).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(data.archivos.create[0]).toMatchObject({ tipo: 'application/pdf', revision: 'LIMPIO', bytes: PDF.length });
    expect(tx.entrega.upsert).toHaveBeenCalled();
    expect(r.restantes).toBe(1);
  });

  it('no deja mandar más intentos de los permitidos', async () => {
    const { almacen, svc } = armar({ previos: 2 });
    await expect(svc.enviar('t1', alumno, 'ta-1', {}, [archivo()])).rejects.toBeInstanceOf(ForbiddenException);
    expect(almacen.guardarCifrado).not.toHaveBeenCalled();
  });

  it('un archivo disfrazado se rechaza antes de guardar nada', async () => {
    const { almacen, svc } = armar();
    await expect(
      svc.enviar('t1', alumno, 'ta-1', {}, [archivo(Buffer.from('MZ\x90\x00'), 'tarea.pdf')]),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(almacen.guardarCifrado).not.toHaveBeenCalled();
  });

  it('un archivo con virus no se recibe', async () => {
    const { antivirus, almacen, svc } = armar();
    antivirus.revisar.mockResolvedValue({ estado: 'INFECTADO', firma: 'Eicar-Test-Signature' });
    await expect(svc.enviar('t1', alumno, 'ta-1', {}, [archivo()])).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(almacen.guardarCifrado).not.toHaveBeenCalled();
  });

  it('un alumno no entrega en una tarea de otro grupo', async () => {
    const { svc } = armar({ alumnoEnGrupo: false });
    await expect(svc.enviar('t1', alumno, 'ta-1', {}, [archivo()])).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('un alumno no entrega por un compañero', async () => {
    const { svc } = armar();
    await expect(svc.enviar('t1', alumno, 'ta-1', { alumnoId: 'al-2' }, [archivo()])).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('una entrega vacía se rechaza', async () => {
    const { svc } = armar();
    await expect(svc.enviar('t1', alumno, 'ta-1', { texto: '   ' }, [])).rejects.toBeInstanceOf(BadRequestException);
  });

  it('si la base rechaza el intento, los archivos subidos se borran del almacén', async () => {
    const { almacen, svc } = armar({ falloDb: true });
    await expect(svc.enviar('t1', alumno, 'ta-1', {}, [archivo()])).rejects.toBeInstanceOf(ForbiddenException);
    expect(almacen.borrar).toHaveBeenCalledTimes(1);
  });

  it('el docente no manda intentos: eso es del alumno o su familia', async () => {
    const { svc } = armar();
    await expect(svc.enviar('t1', docente, 'ta-1', { alumnoId: 'al-1' }, [archivo()])).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});

describe('calificar un intento', () => {
  it('solo quien da el curso; la nota que cuenta sigue la regla de la tarea', async () => {
    const { prisma, docentes, svc } = armar();
    prisma.intentoEntrega.findFirst.mockResolvedValue({
      id: 'i-2',
      tareaId: 'ta-1',
      alumnoId: 'al-1',
      calificacion: null,
      observacion: null,
      estado: 'ENVIADO',
      tarea: { cuentaIntento: 'MEJOR', curso: { id: 'c-1', grupoId: 'g-1' } },
    });
    await expect(svc.calificar('t1', docente, 'i-2', { calificacion: 7 })).rejects.toBeInstanceOf(ForbiddenException);

    docentes.puedeConCurso.mockResolvedValue(true);
    prisma.intentoEntrega.findMany.mockResolvedValue([{ calificacion: 9 }, { calificacion: 7 }]);
    await svc.calificar('t1', docente, 'i-2', { calificacion: 7, observacion: 'Faltó el paso 3' });
    expect(prisma.entrega.update.mock.calls[0][0].data).toMatchObject({ calificacion: 9 });
  });
});

describe('almacén', () => {
  it('cifra y descifra; con otra llave no abre', () => {
    const llave = llaveDeCifrado('clave-de-prueba');
    const guardado = cifrarArchivo(PDF, llave);
    expect(guardado.includes(Buffer.from('contenido de la tarea'))).toBe(false);
    expect(descifrarArchivo(guardado, llave)).toEqual(PDF);
    expect(() => descifrarArchivo(guardado, llaveDeCifrado('otra'))).toThrow();
  });

  it('el disco no deja escapar del directorio con la llave', async () => {
    const raiz = await mkdtemp(join(tmpdir(), 'almacen-'));
    const disco = new AlmacenDisco(raiz);
    await expect(disco.guardar('../../fuera.txt', PDF)).rejects.toThrow('fuera del almacén');
    await disco.guardar('entregas/t1/a.bin', PDF);
    expect(await disco.leer('entregas/t1/a.bin')).toEqual(PDF);
  });

  it('S3 firma con SigV4 y apunta a endpoint/bucket/llave', () => {
    const s3 = new AlmacenS3({
      endpoint: 'http://minio:9000/',
      bucket: 'entregas',
      region: 'us-east-1',
      accessKey: 'AKIDEXAMPLE',
      secretKey: 'secreto',
    });
    const f = s3.firmar('PUT', 'entregas/t1/x', PDF, new Date('2026-12-02T15:00:00Z'));
    expect(f.url).toBe('http://minio:9000/entregas/entregas/t1/x');
    expect(f.cabeceras['x-amz-date']).toBe('20261202T150000Z');
    expect(f.cabeceras.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20261202\/us-east-1\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
  });
});
