import { BadRequestException } from '@nestjs/common';
import { digitoVerificadorCurp } from '../escuela/dominio/curp';
import { ENCABEZADO_ALUMNOS, ENCABEZADO_PERSONAL } from './dominio';
import { AsistenteService } from './asistente.service';
import { escribirXlsx } from './xlsx';

const curp = (base: string) => `${base}${digitoVerificadorCurp(base)}`;
const CURP_A = curp('GODE561231HDFRRN0');
const CURP_B = curp('LOPA100512MPLPRN0');
const CURP_C = curp('RUSA120304HPLZLN0');
const actor = { id: 'adm', tenantId: 't1', rol: 'ADMIN' } as never;
const excel = (filas: string[][]) => ({ buffer: escribirXlsx({ nombre: 'x', filas }) });

/** Un Prisma de mentira: cada tabla con sus jest.fn y la transacción que corre sobre el mismo objeto. */
function armar() {
  const prisma: any = {
    cicloEscolar: {
      findFirst: jest.fn().mockResolvedValue({ id: 'c26', nombre: '2026-2027', inicia: new Date('2026-08-24'), calendario: 'ESCOLAR_SEP' }),
      findMany: jest.fn().mockResolvedValue([{ id: 'c26', nombre: '2026-2027', inicia: new Date('2026-08-24'), calendario: 'ESCOLAR_SEP' }]),
    },
    nivelDeEscuela: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn(), upsert: jest.fn() },
    grupoEscolar: { findMany: jest.fn().mockResolvedValue([]), createMany: jest.fn() },
    materia: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
    materiaDeGrado: { findMany: jest.fn().mockResolvedValue([]), upsert: jest.fn(), updateMany: jest.fn() },
    usuario: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(async ({ data }: any) => ({ id: `u-${data.email}` })),
      update: jest.fn(),
    },
    curso: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 'curso-nuevo' }),
      update: jest.fn(),
    },
    docenteCurso: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    alumno: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(async () => ({ id: `al-${Math.random()}` })),
    },
    tutor: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(async ({ data }: any) => ({ id: `tu-${data.email}` })),
    },
    familia: { create: jest.fn(async ({ data }: any) => ({ id: `fa-${data.nombre}` })) },
    relacionTutorAlumno: { create: jest.fn() },
    // Bloque 3: la regla de grupo fijo inscribe a cada alumno nuevo en las clases de su grupo.
    inscripcionSeccion: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    // Cobro ligado a la inscripción (bloque 4).
    planCobro: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    beca: { findMany: jest.fn().mockResolvedValue([]) },
    cargoFamilia: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
  prisma.$transaction = jest.fn(async (fn: (t: unknown) => unknown) => fn(prisma));
  const acceso = { invitar: jest.fn().mockResolvedValue({ enviado: true, registrada: true, motivo: null }) };
  return { prisma, acceso, svc: new AsistenteService(prisma, acceso as never) };
}

describe('AsistenteService · estructura', () => {
  it('la vista previa dice cuántos grupos son nuevos y cuáles ya existían', async () => {
    const { prisma, svc } = armar();
    prisma.grupoEscolar.findMany.mockResolvedValue([{ nombre: '1o Primaria A', ciclo: { calendario: 'ESCOLAR_SEP' } }]);
    const r = await svc.vistaPreviaEstructura('t1', {
      niveles: [{ nivel: 'PRIMARIA', grados: 2, gruposPorGrado: 1, porGrado: [{ grado: 1, gruposPorGrado: 2 }] }],
    });
    expect(r.nuevos).toBe(2);
    expect(r.existentes).toBe(1);
    expect(r.niveles[0]!.grupos.map((g) => `${g.nombre}${g.existe ? '*' : ''}`)).toEqual([
      '1o Primaria A*',
      '1o Primaria B',
      '2o Primaria A',
    ]);
  });

  it('crear exige confirmar y no duplica (skipDuplicates)', async () => {
    const { prisma, svc } = armar();
    await expect(svc.crearEstructura('t1', { niveles: [{ nivel: 'PRIMARIA' }] })).rejects.toThrow(BadRequestException);
    prisma.grupoEscolar.createMany.mockResolvedValue({ count: 4 });
    const r = await svc.crearEstructura('t1', { niveles: [{ nivel: 'PRIMARIA' }], confirmar: true });
    expect(prisma.grupoEscolar.createMany.mock.calls[0][0].skipDuplicates).toBe(true);
    expect(prisma.nivelDeEscuela.upsert).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ ciclo: '2026-2027', creados: 4, yaExistian: 2 });
  });

  it('copia del ciclo anterior las letras y el cupo de cada grado', async () => {
    const { prisma, svc } = armar();
    // El vigente sale de la lista de vigentes (uno por calendario); el anterior, del mismo calendario.
    prisma.cicloEscolar.findFirst.mockResolvedValueOnce({ id: 'c25', nombre: '2025-2026' });
    prisma.grupoEscolar.findMany.mockResolvedValue([
      { nivel: 'PRIMARIA', grado: 1, letra: 'A', cupo: 30 },
      { nivel: 'PRIMARIA', grado: 1, letra: 'B', cupo: 28 },
      { nivel: 'PRIMARIA', grado: 2, letra: 'A', cupo: null },
    ]);
    const r = await svc.estructuraDelCicloAnterior('t1');
    expect(r.ciclo).toBe('2025-2026');
    expect(r.niveles[0]).toMatchObject({
      nivel: 'PRIMARIA',
      grados: 2,
      porGrado: [
        { grado: 1, gruposPorGrado: 2, cupo: 30 },
        { grado: 2, gruposPorGrado: 1, cupo: null },
      ],
    });
  });
  it('la estructura actual trae los grupos del ciclo vigente y los niveles dados de alta sin grupos', async () => {
    const { prisma, svc } = armar();
    prisma.grupoEscolar.findMany.mockResolvedValue([
      { nivel: 'PRIMARIA', grado: 1, letra: 'A', cupo: 28 },
      { nivel: 'PRIMARIA', grado: 1, letra: 'B', cupo: 30 },
      { nivel: 'PRIMARIA', grado: 2, letra: 'A', cupo: null },
    ]);
    prisma.nivelDeEscuela.findMany.mockResolvedValue([
      { nivel: 'PRIMARIA', grados: 6, turno: 'Matutino' },
      { nivel: 'PREESCOLAR', grados: 3, turno: 'Vespertino' },
    ]);
    const r = await svc.estructuraActual('t1');
    expect(r.ciclo).toBe('2026-2027');
    expect(r.niveles.map((n) => n.nivel)).toEqual(['PREESCOLAR', 'PRIMARIA']);
    expect(r.niveles[0]).toMatchObject({ grados: 3, gruposPorGrado: 1, turno: 'Vespertino', porGrado: null });
    expect(r.niveles[1]).toMatchObject({
      grados: 2,
      turno: 'Matutino',
      porGrado: [
        { grado: 1, gruposPorGrado: 2, cupo: 30 },
        { grado: 2, gruposPorGrado: 1, cupo: null },
      ],
    });
  });
});

describe('AsistenteService · materias', () => {
  it('propone el plan SEP cuando un grado no tiene plan guardado', async () => {
    const { prisma, svc } = armar();
    prisma.nivelDeEscuela.findMany.mockResolvedValue([{ nivel: 'PRIMARIA', grados: 6 }]);
    const r = await svc.materias('t1');
    expect(r.niveles[0]!.grados).toHaveLength(6);
    expect(r.niveles[0]!.grados[0]!.propuesto).toBe(true);
    expect(r.niveles[0]!.grados[0]!.materias.length).toBeGreaterThan(0);
  });

  it('guarda materias propias, horas, y apaga lo que se quitó sin borrar', async () => {
    const { prisma, svc } = armar();
    prisma.nivelDeEscuela.findFirst.mockResolvedValue({ grados: 6 });
    prisma.materia.findMany.mockResolvedValue([{ id: 'm-esp', nombre: 'Español' }]);
    prisma.materia.create.mockResolvedValue({ id: 'm-rob' });
    prisma.materiaDeGrado.findMany.mockResolvedValue([
      { id: 'mg1', materiaId: 'm-esp', grado: 1 },
      { id: 'mg-vieja', materiaId: 'm-art', grado: 1 },
    ]);
    const r = await svc.guardarMaterias('t1', {
      nivel: 'PRIMARIA',
      grados: [{ grado: 1, materias: [{ nombre: 'Español', horasSemana: 8 }, { nombre: 'Robótica', horasSemana: 2 }] }],
    });
    expect(r).toEqual({ guardadas: 2, materiasNuevas: 1, apagadas: 1 });
    expect(prisma.materiaDeGrado.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['mg-vieja'] } },
      data: { activa: false },
    });
    await expect(
      svc.guardarMaterias('t1', { nivel: 'PRIMARIA', grados: [{ grado: 9, materias: [] }] }),
    ).rejects.toThrow(/no existe/);
  });
});

describe('AsistenteService · personal desde Excel', () => {
  const archivo = excel([
    ENCABEZADO_PERSONAL,
    ['Ana Ruiz', 'ana@colegio.mx', 'Docente', '25'],
    ['Luis Pérez', 'luis@colegio.mx', 'Docente', ''],
    ['Rosa Díaz', 'rosa@otra.mx', 'Caja', ''],
    ['Leo Sol', 'leo@colegio.mx', 'Control escolar', ''],
  ]);

  it('vista previa: nuevo, existente y correo de otra escuela', async () => {
    const { prisma, svc } = armar();
    prisma.usuario.findMany.mockResolvedValue([
      { id: 'u-luis', email: 'luis@colegio.mx', tenantId: 't1', rol: 'DOCENTE', tutorId: null, alumnoId: null },
      { id: 'u-rosa', email: 'rosa@otra.mx', tenantId: 't9', rol: 'CAJA', tutorId: null, alumnoId: null },
    ]);
    const r = await svc.importarPersonal('t1', actor, archivo, false);
    expect(r.conteos).toEqual({ total: 4, nuevos: 2, existentes: 1, errores: 1 });
    expect(r.renglones.map((x) => x.estado)).toEqual(['nuevo', 'existente', 'error', 'nuevo']);
    expect(r.renglones[2]!.errores[0]).toMatch(/otra escuela/);
    expect(prisma.usuario.create).not.toHaveBeenCalled();
    await expect(svc.importarPersonal('t1', actor, archivo, true)).rejects.toThrow(/Corrige el renglón/);
  });

  it('confirmar crea las cuentas nuevas con su tope e invita a cada una (idempotente por correo)', async () => {
    const { prisma, acceso, svc } = armar();
    prisma.usuario.findMany.mockResolvedValue([
      { id: 'u-luis', email: 'luis@colegio.mx', tenantId: 't1', rol: 'DOCENTE', tutorId: null, alumnoId: null },
    ]);
    const limpio = excel([
      ENCABEZADO_PERSONAL,
      ['Ana Ruiz', 'ana@colegio.mx', 'Docente', '25'],
      ['Luis Pérez', 'luis@colegio.mx', 'Docente', '30'],
    ]);
    const r = await svc.importarPersonal('t1', actor, limpio, true);
    expect(r).toMatchObject({ confirmado: true, creados: 1, invitaciones: { enviadas: 1, sinEnviar: [] } });
    expect(prisma.usuario.create.mock.calls[0][0].data).toMatchObject({
      email: 'ana@colegio.mx',
      rol: 'DOCENTE',
      topeHorasSemana: 25,
    });
    expect(prisma.usuario.update).toHaveBeenCalledWith({ where: { id: 'u-luis' }, data: { topeHorasSemana: 30 } });
    expect(acceso.invitar).toHaveBeenCalledWith(actor, 't1', 'u-ana@colegio.mx');
  });

  it('rechaza un archivo que no es .xlsx', async () => {
    const { svc } = armar();
    await expect(svc.importarPersonal('t1', actor, { buffer: Buffer.from('a,b') }, false)).rejects.toThrow(
      BadRequestException,
    );
  });
});

describe('AsistenteService · alumnos y familias desde Excel', () => {
  const grupos = [
    { id: 'g1a', nombre: '1o Primaria A', nivel: 'PRIMARIA', grado: 1, letra: 'A', cupo: 2, archivadoEn: null, _count: { alumnos: 1 } },
    { id: 'g2a', nombre: '2o Primaria A', nivel: 'PRIMARIA', grado: 2, letra: 'A', cupo: null, archivadoEn: null, _count: { alumnos: 0 } },
  ];

  it('marca grupo inexistente, cupo excedido y CURP ya registrada', async () => {
    const { prisma, svc } = armar();
    prisma.grupoEscolar.findMany.mockResolvedValue(grupos);
    prisma.alumno.findMany.mockResolvedValue([{ curp: CURP_C }]);
    const r = await svc.importarAlumnos(
      't1',
      excel([
        ENCABEZADO_ALUMNOS,
        ['Ana', 'Ruiz', CURP_A, 'Primaria', '1', 'A', 'Rosa Ruiz', 'Madre', 'rosa@x.mx', ''],
        ['Leo', 'Ruiz', CURP_B, 'Primaria', '1', 'A', 'Rosa Ruiz', 'Madre', 'rosa@x.mx', ''],
        ['Eva', 'Sol', CURP_C, 'Primaria', '2', 'A', 'Iván Sol', 'Padre', 'ivan@x.mx', ''],
        ['Max', 'Paz', curp('PAZM110101HPLZXX0'), 'Primaria', '3', 'C', 'Ely Paz', 'Madre', 'ely@x.mx', ''],
      ]),
      false,
    );
    expect(r.renglones.map((x) => x.estado)).toEqual(['nuevo', 'error', 'existente', 'error']);
    expect(r.renglones[1]!.errores[0]).toMatch(/se pasa de su cupo de 2/);
    expect(r.renglones[3]!.errores[0]).toMatch(/No existe el grupo 3.° C/);
  });

  it('confirmar: dos hermanos con el mismo correo de tutor comparten familia y tutor', async () => {
    const { prisma, svc } = armar();
    prisma.grupoEscolar.findMany.mockResolvedValue(grupos);
    const r = await svc.importarAlumnos(
      't1',
      excel([
        ENCABEZADO_ALUMNOS,
        ['Ana', 'Ruiz López', CURP_A, 'Primaria', '1', 'A', 'Rosa López', 'Madre', 'rosa@x.mx', '2221234567'],
        ['Leo', 'Ruiz López', CURP_B, 'Primaria', '2', 'A', 'Rosa López', 'Madre', 'ROSA@x.mx', ''],
      ]),
      true,
    );
    expect(r.creado).toEqual({ alumnos: 2, familias: 1, tutores: 1, relaciones: 2, cargos: 0 });
    expect(prisma.familia.create).toHaveBeenCalledWith({
      data: { tenantId: 't1', nombre: 'Familia Ruiz' },
      select: { id: true },
    });
    const a = prisma.alumno.create.mock.calls[0][0].data;
    expect(a).toMatchObject({ curp: CURP_A, nivel: 'PRIMARIA', grupo: { connect: { id: 'g1a' } } });
    expect(a.persona.create.nombre).toBe('Ana Ruiz López');
    expect(prisma.relacionTutorAlumno.create.mock.calls[1][0].data).toMatchObject({
      tutorId: 'tu-rosa@x.mx',
      parentesco: 'Madre',
      puedeConsentir: true,
    });
  });

  it('un tutor que ya existe en la escuela reusa su familia', async () => {
    const { prisma, svc } = armar();
    prisma.grupoEscolar.findMany.mockResolvedValue(grupos);
    prisma.tutor.findMany.mockResolvedValue([{ id: 'tu-viejo', email: 'rosa@x.mx', familiaId: 'fa-vieja' }]);
    const r = await svc.importarAlumnos(
      't1',
      excel([ENCABEZADO_ALUMNOS, ['Ana', 'Ruiz', CURP_A, 'Primaria', '2', 'A', 'Rosa', 'Madre', 'rosa@x.mx', '']]),
      true,
    );
    expect(r.creado).toEqual({ alumnos: 1, familias: 0, tutores: 0, relaciones: 1, cargos: 0 });
    expect(prisma.alumno.create.mock.calls[0][0].data.familia).toEqual({ connect: { id: 'fa-vieja' } });
  });
});

describe('AsistenteService · carga académica', () => {
  function conPlan() {
    const ctx = armar();
    ctx.prisma.grupoEscolar.findMany.mockResolvedValue([{ id: 'g1a', nombre: '1o Primaria A', grado: 1 }]);
    ctx.prisma.materiaDeGrado.findMany.mockImplementation(async (q: any) =>
      q.select?.materia
        ? [
            { grado: 1, materia: { id: 'm1', nombre: 'Lenguajes' } },
            { grado: 1, materia: { id: 'm2', nombre: 'Saberes' } },
          ]
        : [
            { materiaId: 'm1', nivel: 'PRIMARIA', grado: 1, horasSemana: 10 },
            { materiaId: 'm2', nivel: 'PRIMARIA', grado: 1, horasSemana: 8 },
          ],
    );
    ctx.prisma.usuario.findMany.mockResolvedValue([
      { id: 'd1', nombre: 'Maestra Uno', rol: 'DOCENTE', topeHorasSemana: 15 },
      { id: 'd2', nombre: 'Maestro Dos', rol: 'DOCENTE', topeHorasSemana: null },
    ]);
    return ctx;
  }

  it('crea el curso que falta, reusa el que hay, cambia de titular y avisa del tope', async () => {
    const { prisma, svc } = conPlan();
    prisma.curso.findMany.mockResolvedValue([
      { id: 'curso-m2', grupoId: 'g1a', materiaId: 'm2', docentes: [{ id: 'dc-viejo', usuarioId: 'd2', hasta: null }] },
    ]);
    prisma.docenteCurso.findMany.mockResolvedValue([
      { usuarioId: 'd1', cursoId: 'curso-nuevo', curso: { materiaId: 'm1', grupo: { nivel: 'PRIMARIA', grado: 1 } } },
      { usuarioId: 'd1', cursoId: 'curso-m2', curso: { materiaId: 'm2', grupo: { nivel: 'PRIMARIA', grado: 1 } } },
    ]);
    const r = await svc.guardarCarga('t1', {
      nivel: 'PRIMARIA',
      celdas: [
        { grupoId: 'g1a', materiaId: 'm1', usuarioId: 'd1' },
        { grupoId: 'g1a', materiaId: 'm2', usuarioId: 'd1' },
      ],
    });
    expect(r).toMatchObject({ cursosCreados: 1, asignados: 2, sinCambio: 0 });
    expect(prisma.curso.create.mock.calls[0][0].data).toMatchObject({ grupoId: 'g1a', materiaId: 'm1', nombre: 'Lenguajes' });
    expect(prisma.docenteCurso.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['dc-viejo'] } },
      data: { hasta: expect.any(Date) },
    });
    expect(prisma.curso.update).toHaveBeenCalledWith({ where: { id: 'curso-m2' }, data: { docenteUsuarioId: 'd1' } });
    expect(r.avisos).toEqual([{ usuarioId: 'd1', nombre: 'Maestra Uno', horas: 18, tope: 15 }]);
  });

  it('rechaza materias fuera del plan del grado y docentes ajenos', async () => {
    const { svc } = conPlan();
    await expect(
      svc.guardarCarga('t1', { nivel: 'PRIMARIA', celdas: [{ grupoId: 'g1a', materiaId: 'mX', usuarioId: 'd1' }] }),
    ).rejects.toThrow(/no está en el plan/);
    await expect(
      svc.guardarCarga('t1', { nivel: 'PRIMARIA', celdas: [{ grupoId: 'g1a', materiaId: 'm1', usuarioId: 'intruso' }] }),
    ).rejects.toThrow(/personal activo/);
  });
});
