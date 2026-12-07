import { Test } from '@nestjs/testing';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { PrismaService } from '../../prisma/prisma.service';
import { ClaseService } from '../clase.service';
import { EntregasService } from '../entregas.service';
import { EscuelaModule } from '../escuela.module';
import { LmsService } from '../lms.service';
import { NotificacionesService } from '../notificaciones.service';
import { AvisosAcademicosService } from './avisos-academicos.service';
import { canalesEfectivos } from './politica-canal';

/**
 * A-01 — nadie recibía avisos académicos. Estas pruebas fijan, con una base
 * simulada que respeta el índice único `(tenantId, claveUnica)` de verdad, que:
 *
 *  · cada productor escribe en la cola un aviso por tutor VINCULADO al alumno;
 *  · publicar dos veces no duplica; recalificar sí avisa de nuevo;
 *  · un tutor sin vínculo, un alumno de baja o una tarea que aún no abre no
 *    generan nada;
 *  · un fallo de la cola no tumba la acción del maestro;
 *  · y que cada punto donde el maestro actúa (crear tarea, calificar, publicar
 *    notas, publicar boleta, escribir al alumno) de verdad llama al productor.
 */

type Fila = Record<string, any>;

const D = (iso: string) => new Date(iso);

/**
 * Un colegio chico:
 *  · grupo g1 (Matemáticas, curso c-1): Ana y Luis López (gemelos), Beto (de baja);
 *  · grupo g2: Omar.
 *  · tu-madre: madre de Ana y de Luis. tu-padre: padre de Ana. tu-tia: tía de Beto (baja).
 *  · tu-otro: padre de Omar (otro grupo). tu-suelto: tutor sin ningún hijo vinculado.
 */
function mundo() {
  const notificaciones: Fila[] = [];
  let seq = 0;

  const cursos: Record<string, Fila> = {
    'c-1': { id: 'c-1', tenantId: 't1', grupoId: 'g1', nombre: 'Mate 3A', materia: { nombre: 'Matemáticas' } },
  };
  const tareas: Fila[] = [
    { id: 'ta-1', titulo: 'Fracciones', venceEn: D('2026-12-13T05:59:00Z'), abreEn: null, notasEnBorrador: false, cursoId: 'c-1', cuentaIntento: 'ULTIMO' },
  ];
  const alumnos: Fila[] = [
    { id: 'al-ana', tenantId: 't1', activo: true, grupoId: 'g1', nombre: 'Ana López' },
    { id: 'al-luis', tenantId: 't1', activo: true, grupoId: 'g1', nombre: 'Luis López' },
    { id: 'al-beto', tenantId: 't1', activo: false, grupoId: 'g1', nombre: 'Beto Ruiz' },
    { id: 'al-omar', tenantId: 't1', activo: true, grupoId: 'g2', nombre: 'Omar Sosa' },
  ];
  const relaciones: Fila[] = [
    { tutorId: 'tu-madre', tutorTenant: 't1', alumnoId: 'al-ana' },
    { tutorId: 'tu-madre', tutorTenant: 't1', alumnoId: 'al-luis' },
    { tutorId: 'tu-padre', tutorTenant: 't1', alumnoId: 'al-ana' },
    { tutorId: 'tu-tia', tutorTenant: 't1', alumnoId: 'al-beto' },
    { tutorId: 'tu-otro', tutorTenant: 't1', alumnoId: 'al-omar' },
  ];
  const entregas: Fila[] = [];
  const intentos: Fila[] = [];
  const privados: Fila[] = [];

  const conTarea = (e: Fila) => {
    const t = tareas.find((x) => x.id === e.tareaId)!;
    return { ...e, tarea: { ...t, curso: cursos[t.cursoId] } };
  };
  const conBorrador = (e: Fila) => e.calificacionBorrador != null || e.observacionBorrador != null;

  const db: Record<string, any> = {
    _notificaciones: notificaciones,
    _entregas: entregas,
    _tareas: tareas,
    _intentos: intentos,
    _privados: privados,

    notificacion: {
      create: jest.fn(async ({ data }: { data: Fila }) => {
        if (data.claveUnica && notificaciones.some((n) => n.tenantId === data.tenantId && n.claveUnica === data.claveUnica)) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        const fila = { id: `n${++seq}`, ...data };
        notificaciones.push(fila);
        return fila;
      }),
      findFirst: jest.fn(async ({ where }: { where: Fila }) =>
        notificaciones.find((n) => n.tenantId === where.tenantId && n.claveUnica === where.claveUnica) ?? null,
      ),
    },

    relacionTutorAlumno: {
      findMany: jest.fn(async ({ where }: { where: Fila }) => {
        const a = where.alumno as Fila;
        return relaciones
          .filter((r) => r.tutorTenant === where.tutor.tenantId)
          .map((r) => ({ r, al: alumnos.find((x) => x.id === r.alumnoId)! }))
          .filter(({ al }) => al.tenantId === a.tenantId && al.activo === a.activo)
          .filter(({ al }) => (a.id ? a.id.in.includes(al.id) : true))
          .filter(({ al }) => (a.grupoId ? al.grupoId === a.grupoId : true))
          // Bloque 3: inscrito en el curso = en el grupo del curso (regla de grupo fijo).
          .filter(({ al }) => {
            const cursoId = (a.inscripcionesSeccion as Fila | undefined)?.some?.cursoId;
            return cursoId ? al.grupoId === cursos[cursoId as string]?.grupoId : true;
          })
          .map(({ r, al }) => ({ tutorId: r.tutorId, alumnoId: r.alumnoId, alumno: { persona: { nombre: al.nombre } } }));
      }),
    },

    tarea: {
      findUnique: jest.fn(async ({ where }: { where: Fila }) => {
        const t = tareas.find((x) => x.id === where.id);
        return t ? { ...t, curso: cursos[t.cursoId] } : null;
      }),
      findFirst: jest.fn(async ({ where }: { where: Fila }) => {
        const t = tareas.find((x) => x.id === where.id);
        if (!t || cursos[t.cursoId].tenantId !== where.curso.tenantId) return null;
        return { ...t, curso: cursos[t.cursoId] };
      }),
      create: jest.fn(async ({ data }: { data: Fila }) => {
        const t = { id: `ta-${tareas.length + 1}`, abreEn: null, notasEnBorrador: false, cuentaIntento: 'ULTIMO', ...data };
        tareas.push(t);
        return t;
      }),
    },
    categoriaEvaluacion: { findFirst: jest.fn(async () => null) },

    entrega: {
      findUnique: jest.fn(async ({ where }: { where: Fila }) => {
        const k = where.tareaId_alumnoId;
        return entregas.find((e) => e.tareaId === k.tareaId && e.alumnoId === k.alumnoId) ?? null;
      }),
      findMany: jest.fn(async ({ where }: { where: Fila }) => {
        if (where.OR) return entregas.filter((e) => e.tareaId === where.tareaId && conBorrador(e));
        return entregas
          .filter((e) => e.tareaId === where.tareaId && where.alumnoId.in.includes(e.alumnoId))
          .filter((e) => cursos[tareas.find((t) => t.id === e.tareaId)!.cursoId].tenantId === where.tarea.curso.tenantId)
          .map(conTarea);
      }),
      findFirst: jest.fn(async ({ where }: { where: Fila }) => {
        const e = entregas.find((x) => x.id === where.id && x.tareaId === where.tareaId);
        return e ? conTarea(e) : null;
      }),
      update: jest.fn(async ({ where, data }: { where: Fila; data: Fila }) => {
        const e = entregas.find((x) => x.id === where.id)!;
        Object.assign(e, data);
        return { ...e };
      }),
      upsert: jest.fn(async ({ where, update, create }: { where: Fila; update: Fila; create: Fila }) => {
        const k = where.tareaId_alumnoId;
        const e = entregas.find((x) => x.tareaId === k.tareaId && x.alumnoId === k.alumnoId);
        if (e) return Object.assign(e, update);
        const nueva = { id: `e-${entregas.length + 1}`, exenta: false, creadaPorExencion: false, ...create };
        entregas.push(nueva);
        return nueva;
      }),
    },

    intentoEntrega: {
      count: jest.fn(async () => 0),
      findFirst: jest.fn(async ({ where }: { where: Fila }) => {
        const i = intentos.find((x) => x.id === where.id);
        if (!i) return null;
        const t = tareas.find((x) => x.id === i.tareaId)!;
        return { ...i, tarea: { ...t, curso: { id: 'c-1', grupoId: 'g1' } } };
      }),
      findMany: jest.fn(async ({ where }: { where: Fila }) => {
        if (where.OR) return intentos.filter((i) => i.tareaId === where.tareaId && conBorrador(i));
        return intentos.filter((i) => i.tareaId === where.tareaId && i.alumnoId === where.alumnoId);
      }),
      update: jest.fn(async ({ where, data }: { where: Fila; data: Fila }) => {
        const i = intentos.find((x) => x.id === where.id)!;
        Object.assign(i, data);
        return { ...i };
      }),
    },

    comentarioPrivado: {
      create: jest.fn(async ({ data }: { data: Fila }) => {
        const c = { id: `cp-${privados.length + 1}`, creadoEn: new Date(), ...data };
        privados.push(c);
        return c;
      }),
      findMany: jest.fn(async () => []),
    },

    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(db)),
  };

  return db;
}

type Mundo = ReturnType<typeof mundo>;

function armar() {
  const db = mundo();
  const notif = new NotificacionesService(db as never);
  const avisos = new AvisosAcademicosService(db as never, notif);
  return { db, notif, avisos };
}

const filas = (db: Mundo) => db._notificaciones as Fila[];
const de = (db: Mundo, tutorId: string) => filas(db).filter((n) => n.tutorId === tutorId);

/** Una entrega calificada (lo que deja el maestro), con su versión. */
function entregaCalificada(db: Mundo, p: Partial<Fila> = {}) {
  const e = {
    id: 'e-1',
    tareaId: 'ta-1',
    alumnoId: 'al-ana',
    calificacion: 85,
    observacion: null,
    calificadaEn: D('2026-12-04T18:00:00Z'),
    exenta: false,
    creadaPorExencion: false,
    calificacionBorrador: null,
    observacionBorrador: null,
    ...p,
  };
  (db._entregas as Fila[]).push(e);
  return e;
}

describe('AvisosAcademicosService.tareaNueva', () => {
  it('un aviso TAREA por tutor del grupo, con el alumno ligado', async () => {
    const { db, avisos } = armar();

    const r = await avisos.tareaNueva('ta-1', D('2026-12-04T16:00:00Z'));

    expect(r).toEqual({ encolados: 2, duplicados: 0 });
    // Solo los dos tutores con hijos en g1 activos: ni el de otro grupo, ni el
    // de un alumno de baja, ni el que no tiene hijos vinculados.
    expect(new Set(filas(db).map((n) => n.tutorId))).toEqual(new Set(['tu-madre', 'tu-padre']));
    for (const n of filas(db)) {
      expect(n).toMatchObject({ tenantId: 't1', tipo: 'TAREA', estado: 'PENDIENTE', canal: 'INAPP' });
      expect(n.claveUnica).toBe(`tarea:ta-1:${n.tutorId}`);
      expect(n.alumnoId).toBeTruthy();
    }
  });

  it('la madre de los gemelos recibe UN aviso que nombra a los dos; el padre, el suyo', async () => {
    const { db, avisos } = armar();
    await avisos.tareaNueva('ta-1', D('2026-12-04T16:00:00Z'));

    expect(de(db, 'tu-madre')).toHaveLength(1);
    expect(de(db, 'tu-madre')[0].cuerpo).toContain('Ana y Luis tienen una tarea nueva: «Fracciones»');
    expect(de(db, 'tu-padre')[0].cuerpo).toContain('Ana tiene una tarea nueva');
    expect(de(db, 'tu-padre')[0].alumnoId).toBe('al-ana');
  });

  it('publicar dos veces deja una sola notificación por tutor', async () => {
    const { db, avisos } = armar();

    await avisos.tareaNueva('ta-1', D('2026-12-04T16:00:00Z'));
    const segunda = await avisos.tareaNueva('ta-1', D('2026-12-04T16:00:05Z'));

    expect(segunda).toEqual({ encolados: 0, duplicados: 2 });
    expect(filas(db)).toHaveLength(2);
  });

  it('una tarea que todavía no abre no se avisa; una inexistente tampoco falla', async () => {
    const { db, avisos } = armar();
    (db._tareas as Fila[])[0].abreEn = D('2026-12-20T06:00:00Z');

    expect(await avisos.tareaNueva('ta-1', D('2026-12-04T16:00:00Z'))).toEqual({ encolados: 0, duplicados: 0 });
    expect(await avisos.tareaNueva('no-existe')).toEqual({ encolados: 0, duplicados: 0 });
    expect(filas(db)).toHaveLength(0);
  });

  it('un tutor que desactivó TAREA queda descartado por el despachador, no por el productor', () => {
    // El productor escribe la fila siempre; la baja voluntaria la respeta el
    // despachador (`despachador.service.ts`) con este mismo cálculo.
    for (const tipo of ['TAREA', 'CALIFICACION', 'BOLETA'] as const) {
      expect(canalesEfectivos({ tipo, preferencia: { canales: [] } }).bajaVoluntaria).toBe(true);
      expect(canalesEfectivos({ tipo, preferencia: null }).bajaVoluntaria).toBe(false);
    }
    // Y por omisión TAREA y CALIFICACION se quedan en el portal: no gastan WhatsApp.
    expect(canalesEfectivos({ tipo: 'TAREA', preferencia: null }).canales).toEqual(['INAPP']);
    expect(canalesEfectivos({ tipo: 'CALIFICACION', preferencia: null }).canales).toEqual(['INAPP']);
  });
});

describe('AvisosAcademicosService.calificaciones', () => {
  it('la primera nota avisa a cada tutor de ese alumno, sin llevar la nota', async () => {
    const { db, avisos } = armar();
    entregaCalificada(db);

    const r = await avisos.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-ana', antes: { calificacion: null, observacion: null } }]);

    expect(r).toEqual({ encolados: 2, duplicados: 0 });
    expect(new Set(filas(db).map((n) => n.tutorId))).toEqual(new Set(['tu-madre', 'tu-padre']));
    for (const n of filas(db)) {
      expect(n).toMatchObject({ tipo: 'CALIFICACION', alumnoId: 'al-ana', estado: 'PENDIENTE' });
      expect(n.titulo).toBe('Calificación nueva en Matemáticas');
      expect(`${n.titulo} ${n.cuerpo}`).not.toContain('85');
    }
  });

  it('un reintento del mismo productor no duplica', async () => {
    const { db, avisos } = armar();
    entregaCalificada(db);
    const cambio = [{ alumnoId: 'al-ana', antes: { calificacion: null, observacion: null } }];

    await avisos.calificaciones('t1', 'ta-1', cambio);
    const reintento = await avisos.calificaciones('t1', 'ta-1', cambio);

    expect(reintento).toEqual({ encolados: 0, duplicados: 2 });
    expect(filas(db)).toHaveLength(2);
  });

  it('recalificar (85 → 95, nueva calificadaEn) avisa una vez más', async () => {
    const { db, avisos } = armar();
    const e = entregaCalificada(db);
    await avisos.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-ana', antes: { calificacion: null, observacion: null } }]);

    Object.assign(e, { calificacion: 95, calificadaEn: D('2026-12-05T10:00:00Z') });
    const r = await avisos.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-ana', antes: { calificacion: 85, observacion: null } }]);

    expect(r.encolados).toBe(2);
    expect(filas(db)).toHaveLength(4);
    expect(new Set(filas(db).map((n) => n.claveUnica)).size).toBe(4);
  });

  it('guardar la misma nota otra vez no avisa de nuevo', async () => {
    const { db, avisos } = armar();
    const e = entregaCalificada(db);
    await avisos.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-ana', antes: { calificacion: null, observacion: null } }]);

    // El maestro vuelve a pulsar «Guardar» con el mismo 85: cambia calificadaEn, no la nota.
    e.calificadaEn = D('2026-12-04T18:05:00Z');
    const r = await avisos.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-ana', antes: { calificacion: 85, observacion: null } }]);

    expect(r).toEqual({ encolados: 0, duplicados: 0 });
    expect(filas(db)).toHaveLength(2);
  });

  it('una tarea devuelta con comentario y sin nota avisa como COMENTARIO', async () => {
    const { db, avisos } = armar();
    entregaCalificada(db, { calificacion: null, observacion: 'Falta la conclusión.' });

    await avisos.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-ana', antes: { calificacion: null, observacion: null } }]);

    expect(filas(db)[0].titulo).toBe('Comentario del maestro en Matemáticas');
    expect(filas(db)[0].cuerpo).not.toContain('conclusión');
  });

  it('una entrega exenta o sin revisar no avisa', async () => {
    const { db, avisos } = armar();
    entregaCalificada(db, { exenta: true });
    entregaCalificada(db, { id: 'e-2', alumnoId: 'al-luis', calificacion: null, calificadaEn: null });

    const r = await avisos.calificaciones('t1', 'ta-1', [
      { alumnoId: 'al-ana', antes: { calificacion: null, observacion: null } },
      { alumnoId: 'al-luis', antes: { calificacion: null, observacion: null } },
    ]);

    expect(r).toEqual({ encolados: 0, duplicados: 0 });
    expect(filas(db)).toHaveLength(0);
  });

  it('un alumno sin tutores vinculados (o de baja) no genera nada', async () => {
    const { db, avisos } = armar();
    entregaCalificada(db, { id: 'e-3', alumnoId: 'al-beto' });

    const r = await avisos.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-beto', antes: { calificacion: null, observacion: null } }]);

    expect(r).toEqual({ encolados: 0, duplicados: 0 });
  });

  it('no avisa con una tarea de otro plantel', async () => {
    const { db, avisos } = armar();
    entregaCalificada(db);

    const r = await avisos.calificaciones('otro-plantel', 'ta-1', [{ alumnoId: 'al-ana', antes: { calificacion: null, observacion: null } }]);

    expect(r).toEqual({ encolados: 0, duplicados: 0 });
    expect(filas(db)).toHaveLength(0);
  });

  it('«Publicar notas»: toda la clase en una pasada, una notificación por tutor y alumno calificado', async () => {
    const { db, avisos } = armar();
    entregaCalificada(db);
    entregaCalificada(db, { id: 'e-2', alumnoId: 'al-luis', calificacion: 70 });

    const r = await avisos.calificacionesPublicadas('t1', 'ta-1', ['al-ana', 'al-luis']);

    // Ana → madre y padre; Luis → solo la madre. Son dos avisos de la madre
    // (uno por alumno): cada uno habla de un hijo distinto.
    expect(r.encolados).toBe(3);
    expect(de(db, 'tu-madre').map((n) => n.alumnoId).sort()).toEqual(['al-ana', 'al-luis']);
    expect(de(db, 'tu-padre')).toHaveLength(1);
  });
});

describe('AvisosAcademicosService.boletasPublicadas', () => {
  const boletas = [
    { id: 'b-ana', alumnoId: 'al-ana', periodo: 'Bimestre 1' },
    { id: 'b-luis', alumnoId: 'al-luis', periodo: 'Bimestre 1' },
    { id: 'b-beto', alumnoId: 'al-beto', periodo: 'Bimestre 1' },
  ];

  it('un aviso BOLETA por tutor y alumno; el de baja no genera nada', async () => {
    const { db, avisos } = armar();

    const r = await avisos.boletasPublicadas('t1', boletas);

    expect(r.encolados).toBe(3); // Ana: madre y padre; Luis: madre; Beto: de baja.
    for (const n of filas(db)) {
      expect(n).toMatchObject({ tipo: 'BOLETA', estado: 'PENDIENTE' });
      expect(n.cuerpo).toContain('Bimestre 1');
    }
    expect(filas(db).map((n) => n.claveUnica).sort()).toEqual([
      'boleta:b-ana:tu-madre',
      'boleta:b-ana:tu-padre',
      'boleta:b-luis:tu-madre',
    ]);
  });

  it('publicar dos veces el mismo periodo no duplica', async () => {
    const { db, avisos } = armar();

    await avisos.boletasPublicadas('t1', boletas);
    const otra = await avisos.boletasPublicadas('t1', boletas);

    expect(otra).toEqual({ encolados: 0, duplicados: 3 });
    expect(filas(db)).toHaveLength(3);
  });

  it('sin boletas no consulta nada', async () => {
    const { db, avisos } = armar();
    await avisos.boletasPublicadas('t1', []);
    expect(db.relacionTutorAlumno.findMany).not.toHaveBeenCalled();
  });
});

describe('AvisosAcademicosService.mensajeDelMaestro', () => {
  it('avisa a los tutores de ese alumno sin llevar el texto del mensaje', async () => {
    const { db, avisos } = armar();

    const r = await avisos.mensajeDelMaestro('t1', { comentarioId: 'cp-1', tareaId: 'ta-1', alumnoId: 'al-ana', autor: 'Laura Ruiz' });

    expect(r).toEqual({ encolados: 2, duplicados: 0 });
    for (const n of filas(db)) {
      // TAREA: el mensaje cuelga de una tarea; REUNION es una cita y un tipo nuevo pediría migración.
      expect(n).toMatchObject({ tipo: 'TAREA', alumnoId: 'al-ana' });
      expect(n.cuerpo).toContain('Laura Ruiz escribió sobre la tarea «Fracciones» de Ana');
    }
  });

  it('un mensaje es un aviso; dos mensajes, dos; el reintento del mismo, ninguno', async () => {
    const { db, avisos } = armar();
    const m = (id: string) => avisos.mensajeDelMaestro('t1', { comentarioId: id, tareaId: 'ta-1', alumnoId: 'al-luis' });

    await m('cp-1');
    await m('cp-1');
    await m('cp-2');

    expect(filas(db)).toHaveLength(2); // solo la madre es tutora de Luis
    expect(filas(db).map((n) => n.claveUnica)).toEqual(['mensaje-privado:cp-1:tu-madre', 'mensaje-privado:cp-2:tu-madre']);
  });

  it('un alumno sin tutor vinculado no genera nada', async () => {
    const { db, avisos } = armar();
    const r = await avisos.mensajeDelMaestro('t1', { comentarioId: 'cp-1', tareaId: 'ta-1', alumnoId: 'al-beto' });
    expect(r).toEqual({ encolados: 0, duplicados: 0 });
    expect(filas(db)).toHaveLength(0);
  });
});

describe('AvisosAcademicosService: nunca tumba la acción del maestro', () => {
  it('si la cola falla para un tutor, los demás siguen y no se lanza nada', async () => {
    const { db, notif, avisos } = armar();
    const real = notif.encolar.bind(notif);
    jest.spyOn(notif, 'encolar').mockImplementation(async (p) => {
      if (p.tutorId === 'tu-madre') throw new Error('cola caída');
      return real(p);
    });

    const r = await avisos.tareaNueva('ta-1', D('2026-12-04T16:00:00Z'));

    expect(r).toEqual({ encolados: 1, duplicados: 0 });
    expect(filas(db).map((n) => n.tutorId)).toEqual(['tu-padre']);
  });

  it('si la base falla al leer, devuelve cero y no lanza', async () => {
    const { db, avisos } = armar();
    db.tarea.findUnique.mockRejectedValue(new Error('base caída'));
    db.entrega.findMany.mockRejectedValue(new Error('base caída'));
    db.relacionTutorAlumno.findMany.mockRejectedValue(new Error('base caída'));

    await expect(avisos.tareaNueva('ta-1')).resolves.toEqual({ encolados: 0, duplicados: 0 });
    await expect(avisos.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-ana', antes: { calificacion: null, observacion: null } }])).resolves.toEqual({
      encolados: 0,
      duplicados: 0,
    });
    await expect(avisos.boletasPublicadas('t1', [{ id: 'b', alumnoId: 'al-ana', periodo: 'P' }])).resolves.toEqual({
      encolados: 0,
      duplicados: 0,
    });
  });

  it('leer lo que la familia ve, si falla, no impide calificar: devuelve la vista vacía', async () => {
    const { db, avisos } = armar();
    db.entrega.findUnique.mockRejectedValue(new Error('base caída'));
    await expect(avisos.vistaDeLaFamilia('ta-1', 'al-ana')).resolves.toEqual({ calificacion: null, observacion: null });
  });
});

// ── Los puntos donde el maestro actúa llaman de verdad al productor ──────────

const docente = { id: 'u-doc', rol: 'DOCENTE', email: 'd@x.mx', tenantId: 't1', nombre: 'Laura Ruiz' } as never;

describe('A-01 en el flujo: crear tarea', () => {
  it('crearTarea deja un aviso por tutor del grupo', async () => {
    const { db, avisos } = armar();
    const lms = new LmsService(db as never, avisos);

    const tarea = await lms.crearTarea('c-1', 'Decimales', '', D('2026-12-18T05:59:00Z'));

    expect(tarea.titulo).toBe('Decimales');
    expect(filas(db).map((n) => n.claveUnica).sort()).toEqual([`tarea:${tarea.id}:tu-madre`, `tarea:${tarea.id}:tu-padre`]);
    expect(de(db, 'tu-madre')[0].cuerpo).toContain('Vence el 17 de diciembre');
  });

  it('sin el servicio de avisos (pruebas viejas) la tarea se crea igual', async () => {
    const { db } = armar();
    const lms = new LmsService(db as never);
    await expect(lms.crearTarea('c-1', 'Decimales', '')).resolves.toMatchObject({ titulo: 'Decimales' });
    expect(filas(db)).toHaveLength(0);
  });
});

describe('A-01 en el flujo: calificar una entrega en papel (LmsService)', () => {
  it('nota nueva avisa; la misma nota otra vez no; la corregida sí', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'clearImmediate', 'queueMicrotask', 'performance', 'hrtime'] });
    try {
      const { db, avisos } = armar();
      const lms = new LmsService(db as never, avisos);
      entregaCalificada(db, { calificacion: null, calificadaEn: null });
      const calificar = (calificacion: number) => lms.calificarEntrega('t1', 'ta-1', 'e-1', { id: 'u-doc' }, { calificacion });

      jest.setSystemTime(D('2026-12-04T18:00:00Z'));
      await calificar(85);
      expect(filas(db)).toHaveLength(2);

      jest.setSystemTime(D('2026-12-04T18:05:00Z'));
      await calificar(85);
      expect(filas(db)).toHaveLength(2);

      jest.setSystemTime(D('2026-12-05T09:00:00Z'));
      await calificar(95);
      expect(filas(db)).toHaveLength(4);
    } finally {
      jest.useRealTimers();
    }
  });

  it('con notas en borrador no avisa: la familia todavía no ve nada', async () => {
    const { db, avisos } = armar();
    const lms = new LmsService(db as never, avisos);
    (db._tareas as Fila[])[0].notasEnBorrador = true;
    entregaCalificada(db, { calificacion: null, calificadaEn: null });

    await lms.calificarEntrega('t1', 'ta-1', 'e-1', { id: 'u-doc' }, { calificacion: 85 });

    expect(filas(db)).toHaveLength(0);
  });
});

describe('A-01 en el flujo: calificar un intento y publicar notas (EntregasService)', () => {
  function entregas() {
    const w = armar();
    const docentes = { puedeConCurso: jest.fn().mockResolvedValue(true) };
    const svc = new EntregasService(w.db as never, {} as never, {} as never, docentes as never, w.avisos);
    (w.db._intentos as Fila[]).push({
      id: 'i-1',
      tareaId: 'ta-1',
      alumnoId: 'al-ana',
      numero: 1,
      calificacion: null,
      observacion: null,
      estado: 'ENVIADO',
      enviadoEn: D('2026-12-03T15:00:00Z'),
    });
    return { ...w, svc };
  }
  const fakeTimers = () =>
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'clearImmediate', 'queueMicrotask', 'performance', 'hrtime'] });

  it('calificar avisa; repetir la misma nota no; recalificar sí', async () => {
    fakeTimers();
    try {
      const { db, svc } = entregas();

      jest.setSystemTime(D('2026-12-04T18:00:00Z'));
      await svc.calificar('t1', docente, 'i-1', { calificacion: 8 });
      expect(filas(db)).toHaveLength(2);
      expect(filas(db).every((n) => n.tipo === 'CALIFICACION' && n.alumnoId === 'al-ana')).toBe(true);

      jest.setSystemTime(D('2026-12-04T18:10:00Z'));
      await svc.calificar('t1', docente, 'i-1', { calificacion: 8 });
      expect(filas(db)).toHaveLength(2);

      jest.setSystemTime(D('2026-12-05T08:00:00Z'));
      await svc.calificar('t1', docente, 'i-1', { calificacion: 10 });
      expect(filas(db)).toHaveLength(4);
    } finally {
      jest.useRealTimers();
    }
  });

  it('con notas en borrador, calificar no avisa y «Publicar notas» avisa una sola vez', async () => {
    fakeTimers();
    try {
      const { db, svc } = entregas();
      (db._tareas as Fila[])[0].notasEnBorrador = true;

      jest.setSystemTime(D('2026-12-04T18:00:00Z'));
      await svc.calificar('t1', docente, 'i-1', { calificacion: 8 });
      expect(filas(db)).toHaveLength(0);

      // La nota quedó en borrador (el intento no cambió su nota visible).
      const intento = (db._intentos as Fila[])[0];
      expect(intento.calificacionBorrador).toBe(8);
      expect(intento.calificacion).toBeNull();

      jest.setSystemTime(D('2026-12-04T19:00:00Z'));
      const r = await svc.publicarNotas('t1', docente, 'ta-1');
      expect(r).toEqual({ publicadas: 1 });
      expect(filas(db)).toHaveLength(2);

      // Publicar sin nada pendiente no cambia nada ni vuelve a avisar.
      jest.setSystemTime(D('2026-12-04T19:05:00Z'));
      expect(await svc.publicarNotas('t1', docente, 'ta-1')).toEqual({ publicadas: 0 });
      expect(filas(db)).toHaveLength(2);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('A-01 en el flujo: mensaje privado (ClaseService)', () => {
  function clase() {
    const w = armar();
    return { ...w, svc: new ClaseService(w.db as never, {} as never, {} as never, w.avisos) };
  }

  it('si escribe el maestro, los tutores del alumno reciben el aviso', async () => {
    const { db, svc } = clase();

    await svc.comentarPrivado('t1', 'ta-1', 'al-ana', docente, 'Ana, pasa por mí al recreo para revisar tu trabajo.');

    expect(filas(db).map((n) => n.tutorId).sort()).toEqual(['tu-madre', 'tu-padre']);
    for (const n of filas(db)) {
      expect(n).toMatchObject({ tipo: 'TAREA', alumnoId: 'al-ana' });
      expect(n.cuerpo).not.toContain('recreo');
    }
  });

  it('si escribe la familia o el propio alumno, la familia no se avisa a sí misma', async () => {
    const { db, svc } = clase();

    await svc.comentarPrivado('t1', 'ta-1', 'al-ana', { id: 'u-tut', rol: 'TUTOR', email: 't@x.mx', tenantId: 't1' } as never, 'Gracias maestra.');
    await svc.comentarPrivado('t1', 'ta-1', 'al-ana', { id: 'u-al', rol: 'ALUMNO', email: 'a@x.mx', tenantId: 't1', alumnoId: 'al-ana' } as never, 'No entendí.');

    expect(filas(db)).toHaveLength(0);
    expect(db._privados).toHaveLength(2);
  });
});

describe('A-01: el cableado de Nest', () => {
  it('EscuelaModule provee AvisosAcademicosService', () => {
    const providers: unknown[] = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, EscuelaModule);
    expect(providers).toContain(AvisosAcademicosService);
  });

  it('los servicios que producen avisos reciben el productor (el @Optional no lo deja en undefined)', async () => {
    const db = mundo();
    const modulo = await Test.createTestingModule({
      providers: [
        LmsService,
        EntregasService,
        ClaseService,
        AvisosAcademicosService,
        NotificacionesService,
        { provide: PrismaService, useValue: db },
        // Lo que esos servicios piden y esta prueba no usa.
        { provide: 'noop', useValue: {} },
      ],
    })
      .useMocker((token) => (typeof token === 'function' ? {} : undefined))
      .compile();

    for (const svc of [LmsService, EntregasService, ClaseService]) {
      expect((modulo.get(svc) as unknown as { avisosAcademicos: unknown }).avisosAcademicos).toBeInstanceOf(
        AvisosAcademicosService,
      );
    }
  });
});
