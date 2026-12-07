import {
  BadRequestException,
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { UsuarioActual } from '../auth/tipos';
import {
  AlmacenDisco,
  AlmacenS3,
  cifrarArchivo,
  descifrarArchivo,
  llaveDeCifrado,
} from './archivos/almacen';
import { EntregasService, nombreEnUtf8, type ArchivoSubido } from './entregas.service';

/** `count` de intentos que distingue los devueltos (estado DEVUELTO): ninguno en estas pruebas. */
const contarIntentos = (n: number) =>
  jest.fn((a?: { where?: { estado?: string } }) => Promise.resolve(a?.where?.estado ? 0 : n));

/** ENTREGAS-F2 — entregas reales con archivo, con los arreglos de su auditoría. */

const PDF = Buffer.from('%PDF-1.7\n...contenido de la tarea...');
const SHA_PDF = createHash('sha256').update(PDF).digest('hex');
const alumno = { id: 'u-al', rol: 'ALUMNO', email: 'sofia@colegio.mx', tenantId: 't1', alumnoId: 'al-1' } as UsuarioActual;
const otroAlumno = { ...alumno, id: 'u-al2', alumnoId: 'al-2' } as UsuarioActual;
const docente = { id: 'u-doc', rol: 'DOCENTE', email: 'doc@colegio.mx', tenantId: 't1' } as UsuarioActual;
const archivo = (buffer = PDF, nombre = 'ecuaciones.pdf'): ArchivoSubido => ({
  originalname: nombre,
  size: buffer.length,
  buffer,
});

function armar(
  over: {
    tarea?: Record<string, unknown>;
    previos?: number;
    alumnoEnGrupo?: boolean;
    falloDb?: boolean;
    intentosResumen?: Array<{ calificacion: number | null; observacion: string | null; estado: string }>;
  } = {},
) {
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
  const resumen = (over.intentosResumen ?? []).map((i) => ({ ...i, enviadoEn: new Date() }));
  const tx = {
    intentoEntrega: {
      create: jest.fn().mockImplementation(({ data }) =>
        over.falloDb
          ? Promise.reject(Object.assign(new Error('dup'), { code: 'P2002' }))
          : Promise.resolve({ id: 'i-1', ...data, archivos: [] }),
      ),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'i-2', ...data })),
      findMany: jest.fn().mockResolvedValue(resumen),
    },
    entrega: { upsert: jest.fn() },
    tarea: { update: jest.fn().mockResolvedValue(tarea) },
  };
  const prisma = {
    tarea: { findFirst: jest.fn().mockResolvedValue(tarea) },
    alumno: {
      findFirst: jest.fn().mockImplementation(({ where }) =>
        // Bloque 3: «del grupo de la tarea» = inscrito hoy en el curso de la tarea.
        Promise.resolve(
          over.alumnoEnGrupo === false || where.inscripcionesSeccion?.some?.cursoId !== 'c-1' ? null : { id: where.id },
        ),
      ),
    },
    usuario: { findUnique: jest.fn().mockResolvedValue({ tutorId: 'tut-1' }) },
    relacionTutorAlumno: { findUnique: jest.fn().mockResolvedValue(null) },
    intentoEntrega: {
      count: contarIntentos(over.previos ?? 0),
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    excepcionTarea: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockImplementation(({ create, update }) => Promise.resolve({ create, update })),
    },
    archivoEntrega: { findFirst: jest.fn() },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const almacen = {
    guardarCifrado: jest.fn().mockResolvedValue(undefined),
    borrar: jest.fn().mockResolvedValue(undefined),
    leerDescifrado: jest.fn().mockResolvedValue(PDF),
  };
  const antivirus = { revisar: jest.fn().mockResolvedValue({ estado: 'LIMPIO' }) };
  const docentes = { puedeConCurso: jest.fn().mockResolvedValue(false) };
  const svc = new EntregasService(prisma as never, almacen as never, antivirus as never, docentes as never);
  return { prisma, tx, almacen, antivirus, docentes, svc };
}

describe('enviar un intento', () => {
  it('guarda cifrado, crea el intento con recibo de 64 bits y actualiza el resumen', async () => {
    const { tx, almacen, svc } = armar();
    const r = await svc.enviar('t1', alumno, 'ta-1', {}, [archivo()]);
    expect(almacen.guardarCifrado).toHaveBeenCalledWith(expect.stringMatching(/^entregas\/t1\/ta-1\/al-1\//), PDF);
    const data = tx.intentoEntrega.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ tareaId: 'ta-1', alumnoId: 'al-1', numero: 1, tarde: false, enviadoPorId: 'u-al' });
    expect(data.recibo).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(data.archivos.create[0]).toMatchObject({ tipo: 'application/pdf', revision: 'LIMPIO', sha256: SHA_PDF });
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
    await expect(svc.enviar('t1', alumno, 'ta-1', {}, [archivo()])).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(almacen.guardarCifrado).not.toHaveBeenCalled();
  });

  it('busca al alumno inscrito en el curso de la tarea y en el plantel', async () => {
    const { prisma, svc } = armar();
    await svc.enviar('t1', alumno, 'ta-1', {}, [archivo()]);
    expect(prisma.alumno.findFirst.mock.calls[0][0].where).toEqual({
      id: 'al-1',
      tenantId: 't1',
      activo: true,
      inscripcionesSeccion: { some: { cursoId: 'c-1', estado: 'INSCRITO' } },
    });
  });

  it('un alumno no entrega por un compañero', async () => {
    const { svc } = armar();
    await expect(svc.enviar('t1', alumno, 'ta-1', { alumnoId: 'al-2' }, [archivo()])).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('un tutor sin vínculo con el alumno no entrega por él', async () => {
    const { svc } = armar();
    const tutor = { id: 'u-tut', rol: 'TUTOR', email: 't@x.mx', tenantId: 't1' } as UsuarioActual;
    await expect(svc.enviar('t1', tutor, 'ta-1', { alumnoId: 'al-1' }, [archivo()])).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('una entrega vacía se rechaza', async () => {
    const { svc } = armar();
    await expect(svc.enviar('t1', alumno, 'ta-1', { texto: '   ' }, [])).rejects.toBeInstanceOf(BadRequestException);
  });

  it('si falla el segundo archivo al subir, el primero no queda huérfano', async () => {
    const { almacen, svc } = armar();
    almacen.guardarCifrado.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('MinIO caído'));
    await expect(svc.enviar('t1', alumno, 'ta-1', {}, [archivo(), archivo()])).rejects.toThrow('MinIO caído');
    expect(almacen.borrar).toHaveBeenCalledTimes(2);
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

  it('prevalidar rechaza una tarea cerrada sin haber leído archivos', async () => {
    const { svc } = armar({ tarea: { venceEn: new Date(Date.now() - 1000), aceptaTarde: false } });
    await expect(svc.prevalidar('t1', alumno, 'ta-1')).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('leer y descargar', () => {
  const fila = {
    id: 'ar-1',
    llave: 'entregas/t1/ta-1/al-1/x',
    nombre: 'ecuaciones.pdf',
    tipo: 'application/pdf',
    sha256: SHA_PDF,
    intento: { alumnoId: 'al-1', tarea: { curso: { id: 'c-1', grupoId: 'g-1' } } },
  };

  it('el dueño descarga su archivo y la huella coincide', async () => {
    const { prisma, svc } = armar();
    prisma.archivoEntrega.findFirst.mockResolvedValue(fila);
    const r = await svc.descargar('t1', alumno, 'ar-1');
    expect(r.datos).toEqual(PDF);
    expect(prisma.archivoEntrega.findFirst.mock.calls[0][0].where).toEqual({
      id: 'ar-1',
      intento: { tarea: { curso: { tenantId: 't1' } } },
    });
  });

  it('un compañero no descarga el archivo de otro', async () => {
    const { prisma, svc } = armar();
    prisma.archivoEntrega.findFirst.mockResolvedValue(fila);
    await expect(svc.descargar('t1', otroAlumno, 'ar-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('un docente de otro curso no descarga', async () => {
    const { prisma, svc } = armar();
    prisma.archivoEntrega.findFirst.mockResolvedValue(fila);
    await expect(svc.descargar('t1', docente, 'ar-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('si lo que sale del almacén no es lo que se entregó, no se sirve', async () => {
    const { prisma, almacen, svc } = armar();
    prisma.archivoEntrega.findFirst.mockResolvedValue(fila);
    almacen.leerDescifrado.mockResolvedValue(Buffer.from('%PDF otro archivo'));
    await expect(svc.descargar('t1', alumno, 'ar-1')).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('un alumno solo lista sus propios intentos, diga lo que diga la consulta', async () => {
    const { prisma, svc } = armar();
    await svc.listar('t1', alumno, 'ta-1', 'al-2');
    expect(prisma.intentoEntrega.findMany.mock.calls[0][0].where).toEqual({ tareaId: 'ta-1', alumnoId: 'al-1' });
  });

  describe('lo que el alumno ve de su calificación (A-03)', () => {
    const evaluacion = {
      criterioId: 'cr-1',
      nivelId: 'ni-1',
      puntos: 4,
      comentario: 'Falta la fuente',
      criterio: { nombre: 'Fuentes', maxPuntos: 5 },
      nivel: { nombre: 'Bueno' },
    };
    const intento = (parcial: Record<string, unknown>) => ({
      id: 'i-1',
      numero: 1,
      estado: 'ENVIADO',
      calificacion: null,
      observacion: null,
      calificacionBorrador: null,
      observacionBorrador: null,
      evaluaciones: [evaluacion],
      archivos: [],
      ...parcial,
    });

    it('nunca le llega la nota ni el comentario en borrador', async () => {
      const { prisma, svc } = armar();
      prisma.intentoEntrega.findMany.mockResolvedValue([
        intento({ calificacionBorrador: 90, observacionBorrador: 'Excelente (sin publicar)' }),
      ]);
      const r = await svc.listar('t1', alumno, 'ta-1');
      expect(JSON.stringify(r)).not.toMatch(/Borrador|sin publicar/);
      expect(r.intentos[0].evaluaciones).toEqual([]);
    });

    it('con las notas en borrador, una rúbrica a medias tampoco sale hasta publicar', async () => {
      const { prisma, svc } = armar({ tarea: { notasEnBorrador: true } });
      prisma.intentoEntrega.findMany.mockResolvedValue([intento({})]);
      const r = await svc.listar('t1', alumno, 'ta-1');
      expect(r.intentos[0].evaluaciones).toEqual([]);
    });

    it('publicada la nota, sí ve los criterios, el nivel y el comentario de cada uno', async () => {
      const { prisma, svc } = armar({ tarea: { notasEnBorrador: true } });
      prisma.intentoEntrega.findMany.mockResolvedValue([
        intento({ estado: 'CALIFICADO', calificacion: 80, observacion: 'Buen trabajo' }),
      ]);
      const r = await svc.listar('t1', alumno, 'ta-1');
      expect(r.intentos[0]).toMatchObject({ calificacion: 80, observacion: 'Buen trabajo' });
      expect(r.intentos[0].evaluaciones).toEqual([evaluacion]);
    });

    it('un intento devuelto enseña la corrección aunque la tarea tenga notas en borrador', async () => {
      const { prisma, svc } = armar({ tarea: { notasEnBorrador: true } });
      prisma.intentoEntrega.findMany.mockResolvedValue([intento({ estado: 'DEVUELTO', observacion: 'Corrige la fuente' })]);
      const r = await svc.listar('t1', alumno, 'ta-1');
      expect(r.intentos[0].evaluaciones).toEqual([evaluacion]);
    });

    it('el maestro sí ve todo, incluida la nota en borrador', async () => {
      const { prisma, svc, docentes } = armar({ tarea: { notasEnBorrador: true } });
      docentes.puedeConCurso.mockResolvedValue(true);
      prisma.intentoEntrega.findMany.mockResolvedValue([intento({ calificacionBorrador: 90 })]);
      const r = await svc.listar('t1', docente, 'ta-1', 'al-1');
      expect(r.intentos[0]).toMatchObject({ calificacionBorrador: 90 });
    });
  });
});

describe('calificar un intento', () => {
  const intento = {
    id: 'i-2',
    tareaId: 'ta-1',
    alumnoId: 'al-1',
    calificacion: null,
    observacion: null,
    estado: 'ENVIADO',
    tarea: { cuentaIntento: 'MEJOR', curso: { id: 'c-1', grupoId: 'g-1' } },
  };

  it('solo quien da el curso', async () => {
    const { prisma, svc } = armar();
    prisma.intentoEntrega.findFirst.mockResolvedValue(intento);
    await expect(svc.calificar('t1', docente, 'i-2', { calificacion: 7 })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('la nota que cuenta sale de los intentos (mejor) y los devueltos no cuentan', async () => {
    const { prisma, tx, docentes, svc } = armar({
      intentosResumen: [
        { calificacion: 10, observacion: null, estado: 'DEVUELTO' },
        { calificacion: 7, observacion: 'Bien', estado: 'CALIFICADO' },
        { calificacion: 8, observacion: null, estado: 'CALIFICADO' },
      ],
    });
    docentes.puedeConCurso.mockResolvedValue(true);
    prisma.intentoEntrega.findFirst.mockResolvedValue(intento);
    await svc.calificar('t1', docente, 'i-2', { calificacion: 8 });
    expect(tx.intentoEntrega.update.mock.calls[0][0].data).toMatchObject({ calificacion: 8, estado: 'CALIFICADO' });
    expect(tx.entrega.upsert.mock.calls[0][0].update).toMatchObject({ calificacion: 8, observacion: 'Bien' });
  });

  it('borrar la nota deja el intento como enviado y sin fecha de revisión', async () => {
    const { prisma, tx, docentes, svc } = armar({ intentosResumen: [{ calificacion: null, observacion: null, estado: 'ENVIADO' }] });
    docentes.puedeConCurso.mockResolvedValue(true);
    prisma.intentoEntrega.findFirst.mockResolvedValue({ ...intento, calificacion: 9, estado: 'CALIFICADO' });
    await svc.calificar('t1', docente, 'i-2', { calificacion: null });
    expect(tx.intentoEntrega.update.mock.calls[0][0].data).toMatchObject({
      calificacion: null,
      estado: 'ENVIADO',
      calificadoEn: null,
    });
  });

  it('guardar sobre un intento devuelto lo deja devuelto (el alumno no pierde la corrección)', async () => {
    const { prisma, tx, docentes, svc } = armar({ intentosResumen: [{ calificacion: 6, observacion: 'Falta la conclusión', estado: 'DEVUELTO' }] });
    docentes.puedeConCurso.mockResolvedValue(true);
    prisma.intentoEntrega.findFirst.mockResolvedValue({ ...intento, estado: 'DEVUELTO', observacion: 'Falta la conclusión' });
    await svc.calificar('t1', docente, 'i-2', { calificacion: 6, observacion: 'Falta la conclusión.' });
    expect(tx.intentoEntrega.update.mock.calls[0][0].data).toMatchObject({ estado: 'DEVUELTO' });
  });

  it('solo `devolver: false` le quita la devolución', async () => {
    const { prisma, tx, docentes, svc } = armar({ intentosResumen: [{ calificacion: 6, observacion: null, estado: 'CALIFICADO' }] });
    docentes.puedeConCurso.mockResolvedValue(true);
    prisma.intentoEntrega.findFirst.mockResolvedValue({ ...intento, estado: 'DEVUELTO' });
    await svc.calificar('t1', docente, 'i-2', { calificacion: 6, devolver: false });
    expect(tx.intentoEntrega.update.mock.calls[0][0].data).toMatchObject({ estado: 'CALIFICADO' });
  });

  it('devolver sin decir qué corregir se rechaza', async () => {
    const { prisma, docentes, svc } = armar();
    docentes.puedeConCurso.mockResolvedValue(true);
    prisma.intentoEntrega.findFirst.mockResolvedValue(intento);
    await expect(svc.calificar('t1', docente, 'i-2', { devolver: true })).rejects.toThrow(
      'escribe qué tiene que corregir',
    );
  });
});

describe('prórrogas y reglas', () => {
  it('dar una fecha nueva conserva los intentos extra que ya tenía', async () => {
    const { prisma, docentes, svc } = armar();
    docentes.puedeConCurso.mockResolvedValue(true);
    prisma.excepcionTarea.findUnique.mockResolvedValue({ venceEn: null, intentosExtra: 2 });
    await svc.fijarExcepcion('t1', docente, 'ta-1', 'al-1', { venceEn: '2026-12-10T05:59:00Z', motivo: 'Enfermedad' });
    expect(prisma.excepcionTarea.upsert.mock.calls[0][0].update).toMatchObject({ intentosExtra: 2 });
  });

  it('cambiar qué intento cuenta recalcula los resúmenes', async () => {
    const { tx, docentes, svc } = armar({
      intentosResumen: [
        { calificacion: 6, observacion: null, estado: 'CALIFICADO' },
        { calificacion: 9, observacion: null, estado: 'CALIFICADO' },
      ],
    });
    docentes.puedeConCurso.mockResolvedValue(true);
    tx.intentoEntrega.findMany
      .mockResolvedValueOnce([{ alumnoId: 'al-1' }])
      .mockResolvedValueOnce([
        { calificacion: 6, observacion: null, estado: 'CALIFICADO', enviadoEn: new Date() },
        { calificacion: 9, observacion: null, estado: 'CALIFICADO', enviadoEn: new Date() },
      ]);
    await svc.fijarReglas('t1', docente, 'ta-1', { cuentaIntento: 'PROMEDIO' });
    expect(tx.entrega.upsert.mock.calls[0][0].update).toMatchObject({ calificacion: 7.5 });
  });

  it('borrar el vencimiento se valida con el valor que queda, no con el viejo', async () => {
    const { docentes, svc } = armar({ tarea: { abreEn: new Date('2026-12-01'), venceEn: new Date('2026-12-02') } });
    docentes.puedeConCurso.mockResolvedValue(true);
    await expect(svc.fijarReglas('t1', docente, 'ta-1', { venceEn: null, abreEn: '2026-12-05' })).resolves.toBeDefined();
  });
});

describe('almacén y nombres', () => {
  it('cifra con la llave del almacén como dato autenticado: copiado a otra llave no abre', () => {
    const k = llaveDeCifrado('clave-de-prueba-de-32-caracteres!!');
    const guardado = cifrarArchivo(PDF, k, 'entregas/t1/a');
    expect(guardado.includes(Buffer.from('contenido de la tarea'))).toBe(false);
    expect(descifrarArchivo(guardado, k, 'entregas/t1/a')).toEqual(PDF);
    expect(() => descifrarArchivo(guardado, k, 'entregas/t1/b')).toThrow();
  });

  it('tras rotar la llave, lo viejo se lee con la anterior', () => {
    const vieja = llaveDeCifrado('llave-vieja-de-al-menos-32-caracteres');
    const nueva = llaveDeCifrado('llave-nueva-de-al-menos-32-caracteres');
    const guardado = cifrarArchivo(PDF, vieja, 'x');
    expect(descifrarArchivo(guardado, [nueva, vieja], 'x')).toEqual(PDF);
    expect(() => descifrarArchivo(guardado, [nueva], 'x')).toThrow('ya no está configurada');
  });

  it('el disco no deja escapar del directorio, ni a un hermano con el mismo prefijo', async () => {
    const raiz = await mkdtemp(join(tmpdir(), 'almacen-'));
    const disco = new AlmacenDisco(raiz);
    await expect(disco.guardar('../../fuera.txt', PDF)).rejects.toThrow('fuera del almacén');
    await expect(disco.guardar(`../${raiz.split(/[\\/]/).pop()}-otro/x`, PDF)).rejects.toThrow('fuera del almacén');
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

  it('un nombre que llegó como latin1 se recupera en UTF-8', () => {
    const mojibake = Buffer.from('Ñandú.pdf', 'utf8').toString('latin1');
    expect(nombreEnUtf8(mojibake)).toBe('Ñandú.pdf');
    expect(nombreEnUtf8('tarea.pdf')).toBe('tarea.pdf');
  });
});

describe('rúbrica por niveles', () => {
  const intentoConRubrica = {
    id: 'i-3',
    tareaId: 'ta-1',
    alumnoId: 'al-1',
    tarea: { rubricaId: 'rb-1', cuentaIntento: 'ULTIMO', curso: { id: 'c-1', grupoId: 'g-1' } },
  };
  const criterios = [
    { id: 'cr-1', nombre: 'Tesis', maxPuntos: 4, niveles: [{ id: 'n-4', puntos: 4 }, { id: 'n-2', puntos: 2 }] },
    { id: 'cr-2', nombre: 'Argumentos', maxPuntos: 6, niveles: [{ id: 'n-6', puntos: 6 }, { id: 'n-3', puntos: 3 }] },
  ];

  function conRubrica() {
    const base = armar({ intentosResumen: [{ calificacion: 70, observacion: null, estado: 'CALIFICADO' }] });
    const prisma = base.prisma as typeof base.prisma & Record<string, unknown>;
    base.prisma.intentoEntrega.findFirst.mockResolvedValue(intentoConRubrica);
    prisma.criterioRubrica = { findMany: jest.fn().mockResolvedValue(criterios), findFirst: jest.fn() };
    prisma.rubrica = { findFirst: jest.fn().mockResolvedValue({ id: 'rb-1', cursoId: 'c-1' }) };
    prisma.nivelRubrica = { create: jest.fn() };
    prisma.evaluacionCriterio = { findMany: jest.fn().mockResolvedValue([]) };
    (base.tx as Record<string, unknown>).evaluacionCriterio = { upsert: jest.fn(), deleteMany: jest.fn() };
    return base;
  }

  it('completa: guarda cada criterio y la calificación sale de los niveles', async () => {
    const { tx, docentes, svc } = conRubrica();
    docentes.puedeConCurso.mockResolvedValue(true);
    const r = await svc.calificarIntentoConRubrica('t1', docente, 'i-3', {
      criterios: [
        { criterioId: 'cr-1', nivelId: 'n-4' },
        { criterioId: 'cr-2', nivelId: 'n-3', comentario: 'Falta evidencia' },
      ],
    });
    expect(r).toMatchObject({ completa: true, calificacion: 70 });
    expect((tx as any).evaluacionCriterio.upsert).toHaveBeenCalledTimes(2);
    expect(tx.intentoEntrega.update.mock.calls[0][0].data).toMatchObject({ calificacion: 70, estado: 'CALIFICADO' });
  });

  it('incompleta: guarda lo evaluado y no toca la calificación', async () => {
    const { tx, docentes, svc } = conRubrica();
    docentes.puedeConCurso.mockResolvedValue(true);
    const r = await svc.calificarIntentoConRubrica('t1', docente, 'i-3', {
      criterios: [{ criterioId: 'cr-1', nivelId: 'n-2' }],
    });
    expect(r).toMatchObject({ completa: false, calificacion: null });
    expect(tx.intentoEntrega.update.mock.calls[0][0].data).toEqual({});
  });

  it('corregir un solo criterio recalcula con lo ya evaluado (no se queda la nota vieja)', async () => {
    const { prisma, tx, docentes, svc } = conRubrica();
    docentes.puedeConCurso.mockResolvedValue(true);
    (prisma as any).evaluacionCriterio.findMany.mockResolvedValue([
      { criterioId: 'cr-1', nivelId: 'n-4', comentario: null },
      { criterioId: 'cr-2', nivelId: 'n-6', comentario: null },
    ]);
    const r = await svc.calificarIntentoConRubrica('t1', docente, 'i-3', {
      criterios: [{ criterioId: 'cr-2', nivelId: 'n-3' }],
    });
    expect(r).toMatchObject({ completa: true, calificacion: 70 });
    expect((tx as any).evaluacionCriterio.deleteMany.mock.calls[0][0].where).toEqual({
      intentoId: 'i-3',
      criterioId: { notIn: ['cr-1', 'cr-2'] },
    });
  });

  it('un docente de otro curso no califica con rúbrica', async () => {
    const { svc } = conRubrica();
    await expect(
      svc.calificarIntentoConRubrica('t1', docente, 'i-3', { criterios: [] }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('un nivel no puede valer más que su criterio', async () => {
    const { prisma, docentes, svc } = conRubrica();
    docentes.puedeConCurso.mockResolvedValue(true);
    (prisma as any).criterioRubrica.findFirst.mockResolvedValue({ id: 'cr-1', maxPuntos: 4 });
    await expect(
      svc.agregarNivel('t1', docente, 'rb-1', 'cr-1', { nombre: 'Destacado', puntos: 5 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
