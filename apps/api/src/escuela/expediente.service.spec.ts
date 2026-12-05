import { ExpedienteService } from './expediente.service';
import { DocentesService } from './docentes.service';
import { PortalFamiliaService } from './portal-familia.service';
import { ConsentimientoService } from './consentimiento.service';
import { diasHabilesDe } from './dominio/acumulado';
import { hoyEnZona, inicioDelDiaEnZona, zonaEscolar } from './dominio/zona-escolar';

/* ══════════════════════════════════════════════════════════════════════════
   T1-EXPEDIENTE

   Lo que estas pruebas cuidan, por orden de gravedad:

   1. **Quién puede abrir el expediente de qué niño.** Es el dato más sensible
      del producto: un tutor que ve al hijo de otra familia es una fuga, y el
      typecheck no puede verla porque las dos ramas devuelven lo mismo.
   2. **Que un retardo no se convierta en una falta**, y que un marcaje puesto
      a mano cuente como asistencia pero no como puntualidad.
   3. **Que el promedio y las faltas hablen del mismo tramo.**
   4. **Que no haya una consulta por alumno.** El plantel entra en la consulta
      de marcajes con un `in`, no con doscientas llamadas.
   ══════════════════════════════════════════════════════════════════════════ */

const ZONA = zonaEscolar();
const HOY = hoyEnZona({ zona: ZONA });

/** El día del calendario escolar de hace `dias`. */
function fechaMenos(dias: number): string {
  // A mediodía, para que el salto de horario de la frontera norte no mueva
  // el día al restar. Es el mismo anclaje de `diasDelRango`.
  const mediodia = Date.parse(`${HOY}T12:00:00Z`) - dias * 86_400_000;
  return new Date(mediodia).toISOString().slice(0, 10);
}

const HACE_15 = fechaMenos(15);

/** Un marcaje a las 8 de la mañana LOCAL de ese día del calendario. */
function aLasOcho(dia: string): Date {
  return new Date(inicioDelDiaEnZona(dia, ZONA).getTime() + 8 * 3_600_000);
}

/** Los días que el plantel abre en el tramo de estas pruebas, para PRIMARIA. */
const HABILES = diasHabilesDe(HACE_15, HOY, 'PRIMARIA', []);

const ADMIN = { id: 'u-admin', email: 'a@x.mx', rol: 'ADMIN' as const, tenantId: 't1' };
const DOCENTE = { id: 'u-doc', email: 'd@x.mx', rol: 'DOCENTE' as const, tenantId: 't1' };
const TUTOR = {
  id: 'u-tut',
  email: 't@x.mx',
  rol: 'TUTOR' as const,
  tenantId: 't1',
  tutorId: 'tut-1',
};

const ALUMNO = {
  id: 'al-1',
  nivel: 'PRIMARIA',
  activo: true,
  credencialAlterna: false,
  grupoId: 'g-1',
  creadoEn: new Date('2026-08-01T00:00:00Z'),
  persona: { nombre: 'Ana López Ruiz', consintioBiometricos: true },
  familia: { id: 'fam-1', nombre: 'Familia López' },
  grupo: { id: 'g-1', nombre: '3o Primaria A', ciclo: { id: 'ci-1', nombre: '2026-2027' } },
  tutores: [
    {
      parentesco: 'madre',
      puedeConsentir: true,
      tutor: { id: 'tut-1', nombre: 'Rosa Ruiz', email: 'rosa@x.mx', telefono: '555' },
    },
    {
      parentesco: 'tío',
      puedeConsentir: false,
      tutor: { id: 'tut-9', nombre: 'Beto Ruiz', email: 'beto@x.mx', telefono: null },
    },
  ],
};

interface Sobrescritos {
  alumno?: Partial<typeof ALUMNO> | null;
  /** Los compañeros de salón, sin contarlo a él. */
  grupo?: Array<{ id: string; nivel: string }>;
  marcajes?: Array<{
    alumnoId: string;
    ocurrioEn: Date;
    clasificacion: string | null;
    origen: string;
  }>;
  justificantes?: Array<{
    id: string;
    alumnoId: string;
    desde: Date;
    hasta: Date;
    motivo: string;
  }>;
  calificaciones?: Array<{
    periodo: string;
    valor: number;
    comentario: string;
    cursoId: string;
    curso: { nombre: string; materia: { nombre: string } | null };
  }>;
  tareas?: Array<{
    id: string;
    titulo: string;
    venceEn: Date | null;
    curso: { nombre: string; materia: { nombre: string } | null };
  }>;
  entregas?: Array<{
    tareaId: string;
    enviadaEn: Date;
    calificacion: number | null;
    observacion: string | null;
    calificadaEn: Date | null;
  }>;
  cargos?: Array<Record<string, unknown>>;
  colegiaturas?: Array<Record<string, unknown>>;
  /** `null` = el plantel no tiene catálogo de periodos. */
  periodo?: { nombre: string; inicia: Date } | null;
  ciclo?: { nombre: string; inicia: Date } | null;
  cursosDelDocente?: Array<{ cursoId: string }>;
  gruposDelDocente?: Array<{ grupoId: string }>;
  relacionTutor?: { alumno: { tenantId: string } } | null;
}

function armar(over: Sobrescritos = {}) {
  const alumno = over.alumno === null ? null : { ...ALUMNO, ...(over.alumno ?? {}) };

  const prisma = {
    alumno: {
      findFirst: jest.fn().mockResolvedValue(alumno),
      findMany: jest.fn().mockResolvedValue(over.grupo ?? []),
    },
    diaNoLaborable: { findMany: jest.fn().mockResolvedValue([]) },
    asistenciaMarcaje: { findMany: jest.fn().mockResolvedValue(over.marcajes ?? []) },
    justificante: { findMany: jest.fn().mockResolvedValue(over.justificantes ?? []) },
    calificacion: { findMany: jest.fn().mockResolvedValue(over.calificaciones ?? []) },
    boleta: { findMany: jest.fn().mockResolvedValue([]) },
    tarea: { findMany: jest.fn().mockResolvedValue(over.tareas ?? []) },
    entrega: { findMany: jest.fn().mockResolvedValue(over.entregas ?? []) },
    cargoPlataforma: { findMany: jest.fn().mockResolvedValue(over.cargos ?? []) },
    cargoFamilia: { findMany: jest.fn().mockResolvedValue(over.colegiaturas ?? []) },
    consentimiento: { findMany: jest.fn().mockResolvedValue([]) },
    avisoPrivacidad: {
      findFirst: jest.fn().mockResolvedValue({ id: 'av-1', hash: 'h1', version: '1.0' }),
    },
    periodoEvaluacion: {
      findFirst: jest
        .fn()
        .mockResolvedValue(
          over.periodo === undefined
            ? { nombre: '2026-T1', inicia: inicioDelDiaEnZona(HACE_15, ZONA) }
            : over.periodo,
        ),
    },
    cicloEscolar: { findFirst: jest.fn().mockResolvedValue(over.ciclo ?? null) },
    asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
    docenteCurso: {
      findMany: jest.fn().mockResolvedValue(over.cursosDelDocente ?? [{ cursoId: 'c-1' }]),
    },
    curso: {
      findMany: jest.fn().mockResolvedValue(over.gruposDelDocente ?? [{ grupoId: 'g-1' }]),
    },
    relacionTutorAlumno: {
      findUnique: jest
        .fn()
        .mockResolvedValue(
          over.relacionTutor === undefined
            ? { tutorId: 'tut-1', alumnoId: 'al-1', alumno: { tenantId: 't1' } }
            : over.relacionTutor,
        ),
    },
  };

  const docentes = new DocentesService(prisma as never);
  const consentimiento = new ConsentimientoService(prisma as never);
  const familia = new PortalFamiliaService(prisma as never, consentimiento, {} as never);
  const servicio = new ExpedienteService(
    prisma as never,
    docentes,
    familia,
    consentimiento,
  );
  return { prisma, servicio };
}

describe('ExpedienteService — quién puede abrirlo', () => {
  it('un TUTOR abre el de su hijo', async () => {
    const { servicio } = armar();
    const exp = await servicio.delAlumno('t1', 'al-1', TUTOR);
    expect(exp.quienPregunta.alcance).toBe('MIS_HIJOS');
    expect(exp.alumno.nombre).toBe('Ana López Ruiz');
  });

  it('un TUTOR que pide el de otro niño recibe 403, no una ficha vacía', async () => {
    const { servicio } = armar({ relacionTutor: null });
    await expect(servicio.delAlumno('t1', 'al-9', TUTOR)).rejects.toThrow(
      /no pertenece a tu familia/i,
    );
  });

  it('un TUTOR sin familia vinculada no pasa aunque el alumno exista', async () => {
    const { servicio } = armar();
    await expect(
      servicio.delAlumno('t1', 'al-1', { ...TUTOR, tutorId: null }),
    ).rejects.toThrow(/no está vinculada a una familia/i);
  });

  it('un DOCENTE abre el de un alumno de sus grupos vigentes', async () => {
    const { servicio } = armar();
    const exp = await servicio.delAlumno('t1', 'al-1', DOCENTE);
    expect(exp.quienPregunta.alcance).toBe('MIS_GRUPOS');
  });

  it('un DOCENTE cuya suplencia venció ya no ve al alumno', async () => {
    // `cursoIdsVigentes` filtra en SQL; una suplencia vencida no devuelve filas.
    const { servicio } = armar({ cursosDelDocente: [], gruposDelDocente: [] });
    await expect(servicio.delAlumno('t1', 'al-1', DOCENTE)).rejects.toThrow(
      /no está en ninguno de los grupos que das/i,
    );
  });

  it('un DOCENTE no ve a un alumno de otro grupo', async () => {
    const { servicio } = armar({ gruposDelDocente: [{ grupoId: 'g-otro' }] });
    await expect(servicio.delAlumno('t1', 'al-1', DOCENTE)).rejects.toThrow(/403|grupos/i);
  });

  it('un alumno sin grupo no es de ningún docente', async () => {
    const { servicio } = armar({ alumno: { grupoId: null, grupo: null } as never });
    await expect(servicio.delAlumno('t1', 'al-1', DOCENTE)).rejects.toThrow(/grupos/i);
  });

  it('el alcance del DOCENTE NO se resuelve con Curso.docenteUsuarioId', async () => {
    const { prisma, servicio } = armar();
    await servicio.delAlumno('t1', 'al-1', DOCENTE);

    // La autoridad es DocenteCurso con su vigencia.
    expect(prisma.docenteCurso.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ usuarioId: 'u-doc', desde: { lte: expect.any(Date) } }),
      }),
    );
    // Y el campo legado no aparece en ningún `where` de esta petición.
    const todo = JSON.stringify(
      Object.values(prisma).flatMap((tabla) =>
        Object.values(tabla).flatMap((fn) => (fn as jest.Mock).mock.calls),
      ),
    );
    expect(todo).not.toContain('docenteUsuarioId');
  });

  it('OPERADOR y RECEPCION no entran al expediente de un menor', async () => {
    for (const rol of ['OPERADOR', 'RECEPCION'] as const) {
      const { servicio } = armar();
      await expect(
        servicio.delAlumno('t1', 'al-1', { id: 'u', email: 'o@x.mx', rol, tenantId: 't1' }),
      ).rejects.toThrow(/Tu cuenta no entra ahí/i);
    }
  });

  it('un alumno que no está en el plantel es 404, no un expediente en blanco', async () => {
    const { servicio } = armar({ alumno: null });
    await expect(servicio.delAlumno('t1', 'al-x', ADMIN)).rejects.toThrow(/no encontrado/i);
  });
});

describe('ExpedienteService — qué apartados ve cada rol', () => {
  it('al DOCENTE no se le enseña ni la colegiatura ni las firmas, y se dice por qué', async () => {
    const { servicio } = armar();
    const exp = await servicio.delAlumno('t1', 'al-1', DOCENTE);
    expect(exp.dinero).toBeNull();
    expect(exp.privacidad).toBeNull();
    expect(exp.quienPregunta.omitido.dinero).toMatch(/administración/i);
    expect(exp.quienPregunta.omitido.privacidad).toMatch(/dirección/i);
  });

  it('dirección ve el expediente completo', async () => {
    const { servicio } = armar();
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.quienPregunta.alcance).toBe('PLANTEL');
    expect(exp.dinero).not.toBeNull();
    expect(exp.privacidad).not.toBeNull();
    expect(exp.privacidad?.soloLosTuyos).toBe(false);
    expect(exp.quienPregunta.omitido).toEqual({ dinero: null, privacidad: null });
  });

  it('al TUTOR solo le constan SUS firmas, no las del otro progenitor', async () => {
    const { prisma, servicio } = armar();
    const exp = await servicio.delAlumno('t1', 'al-1', TUTOR);
    expect(exp.privacidad?.soloLosTuyos).toBe(true);
    expect(prisma.consentimiento.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tutorId: 'tut-1' }) }),
    );
  });

  it('al TUTOR solo le llegan boletas publicadas; a dirección, todas', async () => {
    const conTutor = armar();
    await conTutor.servicio.delAlumno('t1', 'al-1', TUTOR);
    expect(conTutor.prisma.boleta.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ publicada: true }) }),
    );

    const conAdmin = armar();
    await conAdmin.servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(conAdmin.prisma.boleta.findMany.mock.calls[0]?.[0].where).not.toHaveProperty(
      'publicada',
    );
  });

  it('la familia sale con quién puede autorizar y quién no', async () => {
    const { servicio } = armar();
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.familia.tutores.map((t) => t.nombre)).toEqual(['Rosa Ruiz', 'Beto Ruiz']);
    expect(exp.familia.tutores[0]?.puedeConsentir).toBe(true);
    expect(exp.familia.sinTutor).toBe(false);
    expect(exp.familia.sinQuienAutorice).toBe(false);
  });

  it('sin ningún adulto con facultad, el expediente lo dice', async () => {
    const { servicio } = armar({
      alumno: {
        tutores: [
          {
            parentesco: 'abuela',
            puedeConsentir: false,
            tutor: { id: 'tut-5', nombre: 'Luz', email: 'l@x.mx', telefono: null },
          },
        ],
      } as never,
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.familia.sinQuienAutorice).toBe(true);
    expect(exp.familia.sinTutor).toBe(false);
  });

  it('no viaja nada biométrico ni la CURP', async () => {
    const { servicio } = armar();
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    const crudo = JSON.stringify(exp);
    expect(crudo).not.toMatch(/photoData/i);
    expect(crudo).not.toMatch(/curp/i);
    expect(crudo).not.toMatch(/hctPersonId/i);
  });
});

describe('ExpedienteService — asistencia del periodo', () => {
  it('un retardo cuenta como presente y NO como falta', async () => {
    const presentes = HABILES.slice(0, 3);
    const { servicio } = armar({
      marcajes: presentes.map((d, i) => ({
        alumnoId: 'al-1',
        ocurrioEn: aLasOcho(d),
        clasificacion: i === 0 ? 'RETARDO' : 'ENTRADA',
        origen: 'TORNIQUETE',
      })),
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);

    expect(exp.asistencia.diasHabiles).toBe(HABILES.length);
    expect(exp.asistencia.presentes).toBe(presentes.length);
    expect(exp.asistencia.retardos).toBe(1);
    expect(exp.asistencia.faltas).toBe(HABILES.length - presentes.length);
  });

  it('un marcaje puesto a mano prueba que vino, pero no que llegó puntual', async () => {
    const dia = HABILES[0] as string;
    const { servicio } = armar({
      marcajes: [
        {
          alumnoId: 'al-1',
          ocurrioEn: aLasOcho(dia),
          // El maestro lo tecleó y el motor selló RETARDO por la hora
          // convenida. Esa hora es una convención, no una observación.
          clasificacion: 'RETARDO',
          origen: 'MANUAL',
        },
      ],
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);

    expect(exp.asistencia.presentes).toBe(1);
    expect(exp.asistencia.retardos).toBe(0);
    expect(exp.asistencia.diasSoloConMarcajeManual).toBe(1);
  });

  it('si además pasó por el torniquete ese día, deja de contarse como día a mano', async () => {
    const dia = HABILES[0] as string;
    const { servicio } = armar({
      marcajes: [
        { alumnoId: 'al-1', ocurrioEn: aLasOcho(dia), clasificacion: null, origen: 'MANUAL' },
        {
          alumnoId: 'al-1',
          ocurrioEn: aLasOcho(dia),
          clasificacion: 'ENTRADA',
          origen: 'TORNIQUETE',
        },
      ],
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.asistencia.presentes).toBe(1);
    expect(exp.asistencia.diasSoloConMarcajeManual).toBe(0);
  });

  it('lo justificado sale aparte y no engorda las faltas', async () => {
    const dia = HABILES[0] as string;
    const { servicio } = armar({
      justificantes: [
        {
          id: 'j-1',
          alumnoId: 'al-1',
          desde: new Date(`${dia}T00:00:00Z`),
          hasta: new Date(`${dia}T00:00:00Z`),
          motivo: 'Cita médica',
        },
      ],
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.asistencia.faltasJustificadas).toBe(1);
    expect(exp.asistencia.faltas).toBe(HABILES.length - 1);
    expect(exp.asistencia.justificantes).toEqual([
      { id: 'j-1', desde: dia, hasta: dia, motivo: 'Cita médica' },
    ]);
  });

  describe('la etiqueta del justificante es dato de salud de un menor (pedido de la coordinación, 05-12-2026)', () => {
    const dia = HABILES[0] as string;
    const justificantes = [
      {
        id: 'j-1',
        alumnoId: 'al-1',
        desde: new Date(`${dia}T00:00:00Z`),
        hasta: new Date(`${dia}T00:00:00Z`),
        motivo: 'Enfermedad',
      },
    ];
    const como = (rol: 'DIRECTOR', rolReal: string) => ({ ...ADMIN, id: `u-${rolReal}`, rol, rolReal }) as never;

    it.each([
      ['ADMIN', ADMIN as never],
      ['TUTOR de la familia', TUTOR as never],
      ['PREFECTO', como('DIRECTOR', 'PREFECTO')],
      ['CONTROL_ESCOLAR', como('DIRECTOR', 'CONTROL_ESCOLAR')],
    ])('%s recibe la etiqueta', async (_, quien) => {
      const { servicio } = armar({ justificantes });
      const exp = await servicio.delAlumno('t1', 'al-1', quien);
      expect(exp.asistencia.justificantes).toEqual([{ id: 'j-1', desde: dia, hasta: dia, motivo: 'Enfermedad' }]);
    });

    it.each([
      ['DOCENTE', DOCENTE as never],
      ['SUPER_ADMIN', { ...ADMIN, rol: 'SUPER_ADMIN' } as never],
      ['RECTOR', como('DIRECTOR', 'RECTOR')],
      ['DIRECTOR_ACADEMICO', como('DIRECTOR', 'DIRECTOR_ACADEMICO')],
      ['ORIENTADOR', como('DIRECTOR', 'ORIENTADOR')],
      ['CAJA', como('DIRECTOR', 'CAJA')],
    ])('%s recibe el justificante con fechas y la etiqueta no viaja', async (_, quien) => {
      const { servicio } = armar({ justificantes });
      const exp = await servicio.delAlumno('t1', 'al-1', quien);
      // Cuenta la falta como justificada, pero sin decir por qué.
      expect(exp.asistencia.faltasJustificadas).toBe(1);
      expect(exp.asistencia.justificantes).toEqual([{ id: 'j-1', desde: dia, hasta: dia, motivo: null }]);
      expect(JSON.stringify(exp.asistencia)).not.toMatch(/Enfermedad/);
    });
  });

  it('con un salón de menos de cinco no se publica «lo normal del grupo»', async () => {
    const { servicio } = armar({
      grupo: [
        { id: 'al-1', nivel: 'PRIMARIA' },
        { id: 'al-2', nivel: 'PRIMARIA' },
      ],
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    // `null` es «no se compara», nunca cero.
    expect(exp.asistencia.faltasTipicasDelGrupo).toBeNull();
  });

  it('un alumno sin grupo no se compara con nadie', async () => {
    const { servicio } = armar({ alumno: { grupoId: null, grupo: null } as never });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.asistencia.faltasTipicasDelGrupo).toBeNull();
    expect(exp.alumno.grupo).toBeNull();
  });

  it('el salón entero entra en UNA consulta de marcajes, no una por alumno', async () => {
    const salon = Array.from({ length: 20 }, (_, i) => ({
      id: `al-${i}`,
      nivel: 'PRIMARIA',
    }));
    const { prisma, servicio } = armar({ grupo: salon });
    await servicio.delAlumno('t1', 'al-1', ADMIN);

    expect(prisma.asistenciaMarcaje.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.justificante.findMany).toHaveBeenCalledTimes(1);
    const where = prisma.asistenciaMarcaje.findMany.mock.calls[0]?.[0].where;
    // 20 del salón + él, que ya iba dentro: el `in` no lo duplica.
    expect(where.alumnoId.in).toHaveLength(20);
    expect(where.alumnoId.in).toContain('al-1');
    expect(where.sentido).toBe('ENTRADA');
  });

  it('el expediente solo cuenta los justificantes APROBADOS (decisión e): uno por revisar no justifica la falta', async () => {
    const { prisma, servicio } = armar({});
    await servicio.delAlumno('t1', 'al-1', ADMIN);

    expect(prisma.justificante.findMany.mock.calls[0]?.[0].where).toMatchObject({
      tenantId: 't1',
      estado: 'APROBADO',
    });
  });

  it('el expediente de un alumno de baja también cuenta sus faltas', async () => {
    // `AcumuladoService` filtra `activo: true` porque el portal no enseña
    // bajas; un expediente sí tiene que abrirse para quien ya no está.
    const { servicio } = armar({
      alumno: { activo: false } as never,
      grupo: [{ id: 'al-2', nivel: 'PRIMARIA' }],
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.alumno.activo).toBe(false);
    expect(exp.asistencia.diasHabiles).toBe(HABILES.length);
    expect(exp.asistencia.faltas).toBe(HABILES.length);
  });
});

describe('ExpedienteService — el tramo', () => {
  it('manda el periodo de evaluación en curso, y nunca cuenta hacia el futuro', async () => {
    const { servicio } = armar();
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.periodo.nombre).toBe('2026-T1');
    expect(exp.periodo.clave).toBe('2026-T1');
    expect(exp.periodo.desde).toBe(HACE_15);
    expect(exp.periodo.hasta).toBe(HOY);
  });

  it('sin catálogo de periodos cae al ciclo vigente, y la clave se apaga', async () => {
    const { servicio } = armar({
      periodo: null,
      ciclo: { nombre: '2026-2027', inicia: inicioDelDiaEnZona(HACE_15, ZONA) },
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.periodo.nombre).toBe('2026-2027');
    // `null` = no preguntes por este valor en otra tabla.
    expect(exp.periodo.clave).toBeNull();
  });

  it('sin periodos y sin ciclo, los últimos 30 días', async () => {
    const { servicio } = armar({ periodo: null, ciclo: null });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.periodo.nombre).toBe('Últimos 30 días');
    expect(exp.periodo.clave).toBeNull();
    expect(exp.periodo.hasta).toBe(HOY);
  });
});

describe('ExpedienteService — calificaciones', () => {
  const calif = (periodo: string, curso: string, valor: number) => ({
    periodo,
    valor,
    comentario: '',
    cursoId: `c-${curso}`,
    curso: { nombre: curso, materia: { nombre: curso } },
  });

  it('el promedio que se enseña se acota al MISMO tramo que las faltas', async () => {
    const { servicio } = armar({
      calificaciones: [
        calif('2026-T1', 'Matemáticas', 80),
        calif('2026-T1', 'Español', 90),
        // De otro trimestre: no puede entrar en el promedio de este.
        calif('2026-T2', 'Matemáticas', 40),
      ],
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.academico.promedioDelPeriodo).toBe(85);
    expect(exp.academico.materias).toHaveLength(2);
    expect(exp.academico.porPeriodo).toEqual([
      { periodo: '2026-T1', materias: 2, promedio: 85 },
      { periodo: '2026-T2', materias: 1, promedio: 40 },
    ]);
  });

  it('sin catálogo de periodos no se inventa un promedio del tramo', async () => {
    // Con `clave: null` no hay con qué filtrar `Calificacion.periodo`, y un
    // número del ciclo entero puesto al lado de las faltas de un mes es una
    // comparación que no existe.
    const { servicio } = armar({
      periodo: null,
      ciclo: { nombre: '2026-2027', inicia: inicioDelDiaEnZona(HACE_15, ZONA) },
      calificaciones: [calif('2026-T1', 'Matemáticas', 80)],
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.academico.promedioDelPeriodo).toBeNull();
    expect(exp.academico.materias).toEqual([]);
    // Lo capturado sigue estando, por periodo: no se esconde, no se promedia.
    expect(exp.academico.porPeriodo).toHaveLength(1);
  });

  it('marca la materia que va por debajo de lo aprobatorio', async () => {
    const { servicio } = armar({
      calificaciones: [calif('2026-T1', 'Matemáticas', 55), calif('2026-T1', 'Español', 70)],
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.academico.materias.map((m) => m.aprobatoria)).toEqual([false, true]);
  });
});

describe('ExpedienteService — tareas y entregas', () => {
  const ayer = new Date(Date.now() - 86_400_000);
  const manana = new Date(Date.now() + 86_400_000);

  const tareas = [
    { id: 'ta-1', titulo: 'Fracciones', venceEn: ayer, curso: { nombre: 'Mate', materia: null } },
    { id: 'ta-2', titulo: 'Lectura', venceEn: manana, curso: { nombre: 'Español', materia: null } },
    { id: 'ta-3', titulo: 'Mapa', venceEn: ayer, curso: { nombre: 'Geo', materia: null } },
    { id: 'ta-4', titulo: 'Libre', venceEn: null, curso: { nombre: 'Arte', materia: null } },
  ];

  it('separa lo entregado, lo que falta y lo que ya venció sin entregar', async () => {
    const { servicio } = armar({
      tareas,
      entregas: [
        {
          tareaId: 'ta-1',
          enviadaEn: ayer,
          calificacion: 90,
          observacion: 'Bien',
          calificadaEn: ayer,
        },
        { tareaId: 'ta-2', enviadaEn: ayer, calificacion: null, observacion: null, calificadaEn: null },
      ],
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);

    expect(exp.tareas.total).toBe(4);
    expect(exp.tareas.entregadas).toBe(2);
    expect(exp.tareas.sinEntregar).toBe(2);
    expect(exp.tareas.vencidasSinEntregar).toBe(1); // ta-3
    expect(exp.tareas.sinCalificar).toBe(1); // ta-2, entregada y sin nota
    // Lo urgente primero: lo vencido sin entregar encabeza la lista.
    expect(exp.tareas.lista[0]?.id).toBe('ta-3');
  });

  it('las entregas se piden en UNA consulta, no una por tarea', async () => {
    const { prisma, servicio } = armar({ tareas });
    await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(prisma.entrega.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.entrega.findMany.mock.calls[0]?.[0].where.tareaId.in).toHaveLength(4);
  });

  it('un alumno sin grupo no tiene tareas que deber', async () => {
    const { prisma, servicio } = armar({ alumno: { grupoId: null, grupo: null } as never });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.tareas.total).toBe(0);
    expect(prisma.tarea.findMany).not.toHaveBeenCalled();
  });
});

describe('ExpedienteService — dinero', () => {
  it('el saldo suma lo pendiente y lo vencido, no cuenta lo pagado', async () => {
    const cargo = (estado: string, montoCentavos: number) => ({
      id: `cg-${estado}-${montoCentavos}`,
      estado,
      quienPaga: 'FAMILIA',
      montoCentavos,
      moneda: 'MXN',
      pagadoEn: null,
      condonadoEn: null,
      motivoCondonacion: null,
      pagoSimulado: false,
      ciclo: { nombre: '2026-2027' },
    });
    const { servicio } = armar({
      cargos: [
        cargo('PENDIENTE', 30_000),
        cargo('VENCIDO', 20_000),
        cargo('PAGADO', 99_000),
        cargo('CONDONADO', 99_000),
      ],
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.dinero?.saldoPendienteCentavos).toBe(50_000);
    expect(exp.dinero?.pendientes).toBe(2);
    expect(exp.dinero?.pagados).toBe(1);
    expect(exp.dinero?.moneda).toBe('MXN');
  });

  it('«Su colegiatura» suma las colegiaturas vencidas (neto de beca), no la cuota de la plataforma', async () => {
    const col = (estado: string, venceEn: string, monto: number, descuento = 0) => ({
      id: `cf-${estado}-${venceEn}`, descripcion: 'Colegiatura', periodo: venceEn.slice(0, 7), venceEn: new Date(venceEn),
      estado, montoCentavos: monto, descuentoCentavos: descuento, pagadoEn: null,
    });
    const { servicio } = armar({
      cargos: [],
      colegiaturas: [
        col('PENDIENTE', '2020-10-11', 390_000),
        col('PENDIENTE', '2020-11-11', 390_000, 90_000),
        col('PENDIENTE', '2999-12-11', 390_000),
        col('PAGADO', '2020-09-11', 390_000),
      ],
    });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.dinero?.colegiaturas.vencidos).toBe(2);
    expect(exp.dinero?.colegiaturas.vencidoCentavos).toBe(690_000);
    expect(exp.dinero?.colegiaturas.porVencerCentavos).toBe(390_000);
    expect(exp.dinero?.colegiaturas.cargos[0].estado).toBe('VENCIDO');
    expect(exp.dinero?.saldoPendienteCentavos).toBe(0);
  });

  it('sin cargos, el saldo es cero y no revienta por la moneda', async () => {
    const { servicio } = armar({ cargos: [] });
    const exp = await servicio.delAlumno('t1', 'al-1', ADMIN);
    expect(exp.dinero).toEqual({
      colegiaturas: { vencidoCentavos: 0, porVencerCentavos: 0, vencidos: 0, cargos: [] },
      saldoPendienteCentavos: 0,
      moneda: 'MXN',
      pendientes: 0,
      pagados: 0,
      cargos: [],
    });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   Decisión de Adam, 05-12-2026 (a): cada DIRECTOR ve solo su nivel o su
   carrera; rectoría y administración ven todo. Es dato de menores: la
   dirección de primaria no abre el expediente de un universitario.
   ══════════════════════════════════════════════════════════════════════════ */

describe('ExpedienteService — dirección con nivel o carrera', () => {
  const DIRECTOR = { id: 'u-dir', email: 'dir@x.mx', rol: 'DIRECTOR' as const, tenantId: 't1' };
  const RECTOR = { ...DIRECTOR, id: 'u-rec', rolReal: 'RECTOR' as const };
  const UNIVERSITARIO = {
    nivel: 'UNIVERSIDAD',
    grupo: { id: 'g-u', nombre: 'ISC 3A', programaId: 'prog-isc', ciclo: { id: 'ci-1', nombre: '2026-2027' } },
  };

  function conAlcance(filas: Array<{ papel: string; nivel: string | null; programaId: string | null }>) {
    const armado = armar({ alumno: UNIVERSITARIO as never });
    armado.prisma.asignacionDeAlcance.findMany.mockResolvedValue(filas);
    return armado;
  }

  it('la dirección de primaria NO abre el expediente de un universitario', async () => {
    const { servicio } = conAlcance([{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }]);
    await expect(servicio.delAlumno('t1', 'al-1', DIRECTOR)).rejects.toThrow(/otro nivel o carrera/i);
  });

  it('la dirección de primaria sí abre el de un alumno de primaria', async () => {
    const armado = armar();
    armado.prisma.asignacionDeAlcance.findMany.mockResolvedValue([
      { papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null },
    ]);
    const exp = await armado.servicio.delAlumno('t1', 'al-1', DIRECTOR);
    expect(exp.quienPregunta.alcance).toBe('PLANTEL');
  });

  it('la dirección de una carrera abre solo esa carrera', async () => {
    const isc = conAlcance([{ papel: 'COORDINADOR_PROGRAMA', nivel: null, programaId: 'prog-isc' }]);
    await expect(isc.servicio.delAlumno('t1', 'al-1', DIRECTOR)).resolves.toBeDefined();
    const otra = conAlcance([{ papel: 'COORDINADOR_PROGRAMA', nivel: null, programaId: 'prog-lic' }]);
    await expect(otra.servicio.delAlumno('t1', 'al-1', DIRECTOR)).rejects.toThrow(/otro nivel o carrera/i);
  });

  it('una dirección sin nivel ni carrera falla cerrado y dice qué hacer', async () => {
    const { servicio } = armar();
    await expect(servicio.delAlumno('t1', 'al-1', DIRECTOR)).rejects.toThrow(
      /pide a administración que te la asigne/i,
    );
  });

  it('rectoría y administración ven a cualquiera sin consultar asignaciones', async () => {
    for (const quien of [RECTOR, ADMIN]) {
      const { prisma, servicio } = armar({ alumno: UNIVERSITARIO as never });
      await expect(servicio.delAlumno('t1', 'al-1', quien)).resolves.toBeDefined();
      expect(prisma.asignacionDeAlcance.findMany).not.toHaveBeenCalled();
    }
  });

  it('una asignación vencida no cuenta: el alcance se pide solo de las vigentes', async () => {
    const { prisma, servicio } = armar();
    await expect(servicio.delAlumno('t1', 'al-1', DIRECTOR)).rejects.toThrow();
    const donde = prisma.asignacionDeAlcance.findMany.mock.calls[0]?.[0].where;
    expect(donde).toMatchObject({
      usuarioId: 'u-dir',
      papel: { in: ['COORDINADOR_NIVEL', 'COORDINADOR_PROGRAMA'] },
      desde: { lte: expect.any(Date) },
    });
    expect(donde.OR).toEqual([{ hasta: null }, { hasta: { gt: expect.any(Date) } }]);
  });
});

/* Decisión de Adam, 05-12-2026 (b): prefectura ve el teléfono del tutor, no su correo. */
describe('ExpedienteService — contactos de los tutores por papel (b)', () => {
  const PREFECTO = { id: 'u-pre', email: 'p@x.mx', rol: 'DIRECTOR' as const, rolReal: 'PREFECTO' as const, tenantId: 't1' };
  const CONTROL = { id: 'u-ce', email: 'c@x.mx', rol: 'DIRECTOR' as const, rolReal: 'CONTROL_ESCOLAR' as const, tenantId: 't1' };

  it('prefectura recibe el teléfono pero no el correo', async () => {
    const { servicio, prisma } = armar();
    prisma.asignacionDeAlcance.findMany.mockResolvedValue([]);
    const exp = await servicio.delAlumno('t1', 'al-1', PREFECTO);
    expect(exp.familia.tutores[0]).toMatchObject({ nombre: 'Rosa Ruiz', telefono: '555', email: null });
  });

  it('control escolar recibe los dos', async () => {
    const { servicio } = armar();
    const exp = await servicio.delAlumno('t1', 'al-1', CONTROL);
    expect(exp.familia.tutores[0]).toMatchObject({ telefono: '555', email: 'rosa@x.mx' });
  });

  it('la familia sigue viendo a sus propios adultos completos', async () => {
    const { servicio } = armar();
    const exp = await servicio.delAlumno('t1', 'al-1', TUTOR);
    expect(exp.familia.tutores[0]).toMatchObject({ telefono: '555', email: 'rosa@x.mx' });
  });
});
