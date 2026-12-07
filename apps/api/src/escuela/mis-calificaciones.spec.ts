import { LibroService } from './libro.service';

/**
 * A-03: «Mis calificaciones» del alumno. Por materia, cada tarea del periodo con lo que SÍ puede ver y el
 * promedio en vivo, calculado con la misma función que el libro del maestro y con las mismas tareas que
 * «Mis clases» (`promediosDeAlumno`): las dos pantallas del alumno no pueden contradecirse.
 */

const AHORA = new Date('2026-12-05T18:00:00Z');
const D = (iso: string) => new Date(iso);

const categorias = [
  { id: 'cat-t', nombre: 'Tareas', peso: 40 },
  { id: 'cat-e', nombre: 'Exámenes', peso: 60 },
];

function tareasDeEtica() {
  return [
    // Calificada y publicada, con comentario.
    {
      id: 'ta-1',
      titulo: 'Reflexión ética',
      venceEn: D('2026-12-03T00:00:00Z'),
      abreEn: null,
      puntos: 10,
      categoriaId: 'cat-t',
      entregas: [{ calificacion: 88, observacion: 'Buen trabajo', calificadaEn: D('2026-12-04T15:00:00Z'), exenta: false, creadaPorExencion: false }],
      excepciones: [],
      intentos: [{ estado: 'CALIFICADO' }],
    },
    // Entregada, sin calificar: no cuenta todavía.
    {
      id: 'ta-2',
      titulo: 'Quiz corto',
      venceEn: D('2026-12-04T00:00:00Z'),
      abreEn: null,
      puntos: 10,
      categoriaId: 'cat-t',
      entregas: [{ calificacion: null, observacion: null, calificadaEn: null, exenta: false, creadaPorExencion: false }],
      excepciones: [],
      intentos: [{ estado: 'ENVIADO' }],
    },
    // Venció y no entregó: cuenta 0 y la pantalla tiene que poder decirlo.
    {
      id: 'ta-3',
      titulo: 'Ensayo',
      venceEn: D('2026-12-01T00:00:00Z'),
      abreEn: null,
      puntos: 10,
      categoriaId: 'cat-e',
      entregas: [],
      excepciones: [],
      intentos: [],
    },
    // Todavía no abre: el alumno no la ve, ni en la lista.
    {
      id: 'ta-4',
      titulo: 'Examen final',
      venceEn: D('2026-12-18T00:00:00Z'),
      abreEn: D('2026-12-10T00:00:00Z'),
      puntos: 10,
      categoriaId: 'cat-e',
      entregas: [],
      excepciones: [],
      intentos: [],
    },
  ];
}

function armar(cursos: unknown[] = [
  { id: 'c-1', nombre: 'Ética 1A', materia: { nombre: 'Ética y Ciudadanía' }, categorias, tareas: tareasDeEtica() },
]) {
  const prisma = {
    alumno: { findFirst: jest.fn().mockResolvedValue({ grupoId: 'g-1', grupo: { cicloId: 'ci-1' } }) },
    periodoEvaluacion: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'p-1',
        nombre: '2.º periodo',
        inicia: D('2026-11-01T06:00:00Z'),
        termina: D('2026-12-20T06:00:00Z'),
      }),
    },
    curso: { findMany: jest.fn().mockResolvedValue(cursos) },
    cicloEscolar: { findFirst: jest.fn().mockResolvedValue({ id: 'ci-vig' }) },
  };
  return { prisma, svc: new LibroService(prisma as never, {} as never) };
}

describe('LibroService.calificacionesDeAlumno', () => {
  it('lista cada tarea con su estado y lo publicado, y el promedio en vivo de la materia', async () => {
    const { svc } = armar();

    const r = await svc.calificacionesDeAlumno('t1', 'al-1', AHORA);

    expect(r.periodo).toEqual({ id: 'p-1', nombre: '2.º periodo' });
    expect(r.cursos).toHaveLength(1);
    const etica = r.cursos[0];
    expect(etica.curso).toBe('Ética y Ciudadanía');
    const porId = Object.fromEntries(etica.tareas.map((t) => [t.tareaId, t]));
    expect(porId['ta-1']).toMatchObject({
      estado: 'CALIFICADA',
      calificacion: 88,
      observacion: 'Buen trabajo',
      categoria: 'Tareas',
      valor: 88,
    });
    expect(porId['ta-2']).toMatchObject({ estado: 'POR_CALIFICAR', calificacion: null, valor: null });
    expect(porId['ta-3']).toMatchObject({ estado: 'SIN_ENTREGAR', calificacion: null, valor: 0, categoria: 'Exámenes' });
    // La que no abre no sale: no existe todavía para el alumno.
    expect(porId['ta-4']).toBeUndefined();
    // Tareas: 88 (una sola con valor) → 88. Exámenes: ta-3 vale 0. Total = (88·40 + 0·60) / 100 = 35.2.
    expect(etica.total).toBe(35.2);
  });

  it('el promedio es el mismo que el de «Mis clases» (promediosDeAlumno)', async () => {
    const { svc } = armar();

    const calificaciones = await svc.calificacionesDeAlumno('t1', 'al-1', AHORA);
    const promedios = await svc.promediosDeAlumno('t1', 'al-1', AHORA);

    expect(calificaciones.cursos.map((c) => [c.cursoId, c.total])).toEqual(
      promedios.cursos.map((c) => [c.cursoId, c.total]),
    );
  });

  it('una tarea exenta se muestra como exenta y no pesa; una devuelta se dice devuelta', async () => {
    const tareas = tareasDeEtica();
    tareas[0].entregas = [{ calificacion: null, observacion: null, calificadaEn: null, exenta: true, creadaPorExencion: true }];
    tareas[1].intentos = [{ estado: 'DEVUELTO' }];
    const { svc } = armar([{ id: 'c-1', nombre: 'Ética 1A', materia: null, categorias, tareas }]);

    const r = await svc.calificacionesDeAlumno('t1', 'al-1', AHORA);
    const porId = Object.fromEntries(r.cursos[0].tareas.map((t) => [t.tareaId, t]));

    expect(r.cursos[0].curso).toBe('Ética 1A');
    expect(porId['ta-1']).toMatchObject({ estado: 'EXENTA', valor: null });
    expect(porId['ta-2'].estado).toBe('DEVUELTA');
  });

  it('nunca pide a la base la nota ni el comentario en borrador', async () => {
    const { svc, prisma } = armar();
    await svc.calificacionesDeAlumno('t1', 'al-1', AHORA);

    const consulta = JSON.stringify(prisma.curso.findMany.mock.calls[0][0]);
    expect(consulta).not.toMatch(/Borrador/);
    // Y la consulta es de ESE alumno: sus entregas, no las del grupo.
    expect(prisma.curso.findMany.mock.calls[0][0].select.tareas.select.entregas.where).toEqual({ alumnoId: 'al-1' });
    // Bloque 3: sus materias son las clases donde está inscrito, no «las de su grupo».
    expect(prisma.curso.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      inscripciones: { some: { alumnoId: 'al-1', estado: 'INSCRITO' } },
    });
  });

  it('un alumno sin grupo y sin ciclo vigente no tiene materias', async () => {
    const { svc, prisma } = armar();
    prisma.alumno.findFirst.mockResolvedValue({ grupoId: null, grupo: null });
    prisma.cicloEscolar.findFirst.mockResolvedValue(null);
    await expect(svc.calificacionesDeAlumno('t1', 'al-1', AHORA)).resolves.toEqual({ periodo: null, cursos: [] });
    expect(prisma.curso.findMany).not.toHaveBeenCalled();
  });

  it('bloque 5: un universitario sin grupo ve sus secciones del ciclo vigente', async () => {
    const { svc, prisma } = armar();
    prisma.alumno.findFirst.mockResolvedValue({ grupoId: null, grupo: null });
    const r = await svc.calificacionesDeAlumno('t1', 'al-1', AHORA);
    expect(r.cursos).toHaveLength(1);
    expect(prisma.cicloEscolar.findFirst.mock.calls[0][0].where).toEqual({ tenantId: 't1', vigente: true });
    expect(prisma.curso.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      inscripciones: { some: { alumnoId: 'al-1', estado: 'INSCRITO' } },
      periodoLectivo: { is: { cicloId: 'ci-vig' } },
    });
  });
});
