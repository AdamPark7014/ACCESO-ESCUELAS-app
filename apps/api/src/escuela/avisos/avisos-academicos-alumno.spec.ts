import { refDeAviso } from '../dominio/avisos-academicos';
import { NotificacionesService } from '../notificaciones.service';
import { AvisosAcademicosService } from './avisos-academicos.service';

/**
 * A-01, mitad del alumno: el alumno con cuenta propia recibe los mismos hechos que su familia (tarea
 * nueva, calificación, boleta, mensaje del maestro), en segunda persona, en su propio «Mis avisos».
 *
 *  · solo si la cuenta existe Y está activa: sin cuenta no hay dónde leerlo;
 *  · la fila lleva `alumnoDestinoId` y NO `tutorId` (la base exige uno solo);
 *  · la boleta a todo alumno con cuenta, de cualquier nivel (decisión del 05-12-2026 19:59 UTC: la abre en todos);
 *  · la llave de idempotencia del alumno no choca con la de su familia y un reintento no duplica;
 *  · un fallo al leer las cuentas no tumba el aviso a la familia.
 */

type Fila = Record<string, any>;
const D = (iso: string) => new Date(iso);

function mundo() {
  const notificaciones: Fila[] = [];
  let seq = 0;
  const curso = { id: 'c-1', tenantId: 't1', grupoId: 'g1', nombre: 'Mate 3A', materia: { nombre: 'Matemáticas' } };
  const tareas: Fila[] = [{ id: 'ta-1', titulo: 'Fracciones', venceEn: D('2026-12-13T05:59:00Z'), abreEn: null, cursoId: curso.id, curso }];
  const alumnos: Fila[] = [
    { id: 'al-prepa', tenantId: 't1', activo: true, grupoId: 'g1', nivel: 'PREPARATORIA', cuenta: { rol: 'ALUMNO', activo: true }, nombre: 'Iker Ruiz' },
    { id: 'al-sin', tenantId: 't1', activo: true, grupoId: 'g1', nivel: 'PREPARATORIA', cuenta: null, nombre: 'Sin Cuenta' },
    { id: 'al-apagada', tenantId: 't1', activo: true, grupoId: 'g1', nivel: 'PREPARATORIA', cuenta: { rol: 'ALUMNO', activo: false }, nombre: 'Cuenta Apagada' },
    { id: 'al-prim', tenantId: 't1', activo: true, grupoId: 'g1', nivel: 'PRIMARIA', cuenta: { rol: 'ALUMNO', activo: true }, nombre: 'Peque Primaria' },
    { id: 'al-baja', tenantId: 't1', activo: false, grupoId: 'g1', nivel: 'PREPARATORIA', cuenta: { rol: 'ALUMNO', activo: true }, nombre: 'Dado de Baja' },
    { id: 'al-otro', tenantId: 't1', activo: true, grupoId: 'g2', nivel: 'PREPARATORIA', cuenta: { rol: 'ALUMNO', activo: true }, nombre: 'Otro Grupo' },
  ];
  const relaciones: Fila[] = [
    { tutorId: 'tu-madre', alumnoId: 'al-prepa' },
    { tutorId: 'tu-madre', alumnoId: 'al-prim' },
  ];
  const entregas: Fila[] = [];
  const privados: Fila[] = [];

  const db: Record<string, any> = {
    _n: notificaciones,
    _entregas: entregas,
    notificacion: {
      create: jest.fn(async ({ data }: { data: Fila }) => {
        if (data.claveUnica && notificaciones.some((n) => n.tenantId === data.tenantId && n.claveUnica === data.claveUnica)) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        // El CHECK de la base: uno y solo uno de los dos destinatarios.
        if ((data.tutorId ? 1 : 0) + (data.alumnoDestinoId ? 1 : 0) !== 1) throw new Error('Notificacion_un_destinatario');
        const fila = { id: `n${++seq}`, ...data };
        notificaciones.push(fila);
        return fila;
      }),
      findFirst: jest.fn(async ({ where }: { where: Fila }) =>
        notificaciones.find((n) => n.tenantId === where.tenantId && n.claveUnica === where.claveUnica) ?? null,
      ),
    },
    alumno: {
      findMany: jest.fn(async ({ where }: { where: Fila }) =>
        alumnos
          .filter((a) => a.tenantId === where.tenantId && a.activo === where.activo)
          .filter((a) => (where.usuario?.is ? a.cuenta && a.cuenta.rol === where.usuario.is.rol && a.cuenta.activo === where.usuario.is.activo : true))
          .filter((a) => (where.id ? where.id.in.includes(a.id) : true))
          .filter((a) => (where.grupoId ? a.grupoId === where.grupoId : true))
          // Bloque 3: inscrito en el curso = en el grupo del curso (regla de grupo fijo).
          .filter((a) => (where.inscripcionesSeccion?.some?.cursoId === curso.id ? a.grupoId === curso.grupoId : !where.inscripcionesSeccion))
          .map((a) => ({ id: a.id, nivel: a.nivel })),
      ),
    },
    relacionTutorAlumno: {
      findMany: jest.fn(async ({ where }: { where: Fila }) => {
        const a = where.alumno as Fila;
        return relaciones
          .map((r) => ({ r, al: alumnos.find((x) => x.id === r.alumnoId)! }))
          .filter(({ al }) => al.tenantId === a.tenantId && al.activo === a.activo)
          .filter(({ al }) => (a.id ? a.id.in.includes(al.id) : true))
          .filter(({ al }) => (a.grupoId ? al.grupoId === a.grupoId : true))
          .filter(({ al }) => {
            const ins = a.inscripcionesSeccion as Fila | undefined;
            return ins ? ins.some?.cursoId === curso.id && al.grupoId === curso.grupoId : true;
          })
          .map(({ r, al }) => ({ tutorId: r.tutorId, alumnoId: r.alumnoId, alumno: { persona: { nombre: al.nombre } } }));
      }),
    },
    tarea: {
      findUnique: jest.fn(async ({ where }: { where: Fila }) => tareas.find((x) => x.id === where.id) ?? null),
      findFirst: jest.fn(async ({ where }: { where: Fila }) => tareas.find((x) => x.id === where.id) ?? null),
    },
    entrega: {
      findMany: jest.fn(async ({ where }: { where: Fila }) =>
        entregas
          .filter((e) => e.tareaId === where.tareaId && where.alumnoId.in.includes(e.alumnoId))
          .map((e) => ({ ...e, tarea: { titulo: tareas[0].titulo, curso: { nombre: curso.nombre, materia: curso.materia } } })),
      ),
    },
    comentarioPrivado: { _lista: privados },
  };
  const avisos = new NotificacionesService(db as never);
  const svc = new AvisosAcademicosService(db as never, avisos);
  return { db, svc, notificaciones, entregas };
}

const paraAlumno = (ns: Fila[], alumnoId: string) => ns.filter((n) => n.alumnoDestinoId === alumnoId);

describe('A-01 alumno — tarea nueva', () => {
  it('avisa solo a los alumnos activos del grupo con cuenta activa, y a la familia como siempre', async () => {
    const { svc, notificaciones } = mundo();

    const r = await svc.tareaNueva('ta-1', D('2026-12-05T18:00:00Z'));

    const alumnos = notificaciones.filter((n) => n.alumnoDestinoId);
    expect(alumnos.map((n) => n.alumnoDestinoId).sort()).toEqual(['al-prepa', 'al-prim']);
    // Sin cuenta, con la cuenta apagada, dado de baja o de otro grupo: nada.
    for (const id of ['al-sin', 'al-apagada', 'al-baja', 'al-otro']) {
      expect(paraAlumno(notificaciones, id)).toHaveLength(0);
    }
    // Una fila de alumno nunca lleva tutor; la de la familia, nunca alumnoDestinoId.
    for (const n of alumnos) {
      expect(n.tutorId).toBeNull();
      expect(n).toMatchObject({ tipo: 'TAREA', tenantId: 't1', alumnoId: n.alumnoDestinoId });
    }
    const familia = notificaciones.filter((n) => n.tutorId);
    expect(familia).toHaveLength(1);
    expect(familia[0].alumnoDestinoId).toBeNull();
    expect(r).toEqual({ encolados: 3, duplicados: 0 });
  });

  it('habla en segunda persona y no lleva datos del menor', async () => {
    const { svc, notificaciones } = mundo();
    await svc.tareaNueva('ta-1', D('2026-12-05T18:00:00Z'));
    const mio = paraAlumno(notificaciones, 'al-prepa')[0];
    expect(mio.titulo).toBe('Tarea nueva en Matemáticas');
    expect(mio.cuerpo).toContain('Tienes una tarea nueva: «Fracciones»');
    expect(mio.cuerpo).toContain('Vence el 12 de diciembre');
    expect(mio.cuerpo).not.toMatch(/Iker|tu hijo/i);
  });

  it('la llave del alumno no choca con la del tutor y un reintento no duplica', async () => {
    const { svc, notificaciones } = mundo();
    await svc.tareaNueva('ta-1', D('2026-12-05T18:00:00Z'));
    const claves = notificaciones.map((n) => n.claveUnica);
    expect(claves).toContain('tarea:ta-1:alumno-al-prepa');
    expect(claves).toContain('tarea:ta-1:tu-madre');
    expect(new Set(claves).size).toBe(claves.length);

    const otra = await svc.tareaNueva('ta-1', D('2026-12-05T18:05:00Z'));
    expect(otra).toEqual({ encolados: 0, duplicados: 3 });
    expect(notificaciones).toHaveLength(3);
  });

  it('una tarea que todavía no abre no avisa a nadie, tampoco al alumno', async () => {
    const { svc, notificaciones, db } = mundo();
    db.tarea.findUnique = jest.fn(async () => ({
      id: 'ta-9',
      titulo: 'Examen',
      venceEn: null,
      abreEn: D('2026-12-20T12:00:00Z'),
      curso: { tenantId: 't1', grupoId: 'g1', nombre: 'Mate 3A', materia: { nombre: 'Matemáticas' } },
    }));
    expect(await svc.tareaNueva('ta-9', D('2026-12-05T18:00:00Z'))).toEqual({ encolados: 0, duplicados: 0 });
    expect(notificaciones).toHaveLength(0);
  });

  it('si no se pueden leer las cuentas, la familia igual recibe su aviso', async () => {
    const { svc, notificaciones, db } = mundo();
    db.alumno.findMany = jest.fn(async () => {
      throw new Error('la base no contesta');
    });
    const r = await svc.tareaNueva('ta-1', D('2026-12-05T18:00:00Z'));
    expect(r).toEqual({ encolados: 1, duplicados: 0 });
    expect(notificaciones.filter((n) => n.tutorId)).toHaveLength(1);
    expect(notificaciones.filter((n) => n.alumnoDestinoId)).toHaveLength(0);
  });
});

describe('A-01 alumno — calificación', () => {
  const calificada = (e: Fila = {}) => ({
    id: 'en-1',
    tareaId: 'ta-1',
    alumnoId: 'al-prepa',
    calificacion: 88,
    observacion: 'Buen trabajo',
    calificadaEn: D('2026-12-05T17:00:00Z'),
    exenta: false,
    ...e,
  });

  it('una nota publicada avisa al alumno con cuenta; sin cuenta no', async () => {
    const { svc, notificaciones, entregas } = mundo();
    entregas.push(calificada(), calificada({ id: 'en-2', alumnoId: 'al-sin' }));

    const r = await svc.calificaciones('t1', 'ta-1', [
      { alumnoId: 'al-prepa', antes: { calificacion: null, observacion: null } },
      { alumnoId: 'al-sin', antes: { calificacion: null, observacion: null } },
    ]);

    expect(paraAlumno(notificaciones, 'al-prepa')).toHaveLength(1);
    expect(paraAlumno(notificaciones, 'al-sin')).toHaveLength(0);
    const a = paraAlumno(notificaciones, 'al-prepa')[0];
    expect(a).toMatchObject({ tipo: 'CALIFICACION', tutorId: null });
    expect(a.titulo).toBe('Calificación nueva en Matemáticas');
    // Ni la nota ni el comentario viajan en el aviso. Se mira lo que lee la persona (título y cuerpo): el aviso
    // entero trae `proximoIntentoEn`, la hora de ahora, y sus milésimas («…54.882Z») a veces contienen «88».
    expect(JSON.stringify({ titulo: a.titulo, cuerpo: a.cuerpo })).not.toMatch(/88|Buen trabajo/);
    expect(a.claveUnica).toBe(`calificacion:en-1:${D('2026-12-05T17:00:00Z').getTime()}:alumno-al-prepa`);
    // Al tutor de al-prepa le toca el suyo; al-sin no tiene tutor ni cuenta: nada.
    expect(r.encolados).toBe(2);
  });

  it('la misma nota no avisa otra vez; una corregida sí, con llave nueva', async () => {
    const { svc, notificaciones, entregas } = mundo();
    entregas.push(calificada());
    await svc.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-prepa', antes: { calificacion: null, observacion: null } }]);
    const antes = paraAlumno(notificaciones, 'al-prepa').length;

    // Guardar lo mismo: lo que el alumno veía ya es esto.
    await svc.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-prepa', antes: { calificacion: 88, observacion: 'Buen trabajo' } }]);
    expect(paraAlumno(notificaciones, 'al-prepa')).toHaveLength(antes);

    // Corregirla de 88 a 95: otra versión, otro aviso.
    entregas[0] = calificada({ calificacion: 95, calificadaEn: D('2026-12-06T10:00:00Z') });
    await svc.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-prepa', antes: { calificacion: 88, observacion: 'Buen trabajo' } }]);
    expect(paraAlumno(notificaciones, 'al-prepa')).toHaveLength(antes + 1);
  });

  it('una entrega exenta no avisa a nadie', async () => {
    const { svc, notificaciones, entregas } = mundo();
    entregas.push(calificada({ exenta: true }));
    await svc.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-prepa', antes: { calificacion: null, observacion: null } }]);
    expect(notificaciones).toHaveLength(0);
  });

  it('solo un comentario (sin nota) avisa como comentario', async () => {
    const { svc, notificaciones, entregas } = mundo();
    entregas.push(calificada({ calificacion: null }));
    await svc.calificaciones('t1', 'ta-1', [{ alumnoId: 'al-prepa', antes: { calificacion: null, observacion: null } }]);
    expect(paraAlumno(notificaciones, 'al-prepa')[0].titulo).toBe('Comentario del maestro en Matemáticas');
  });
});

describe('A-01 alumno — boleta', () => {
  it('recibe aviso de boleta todo alumno con cuenta, de cualquier nivel: primaria también (la abre, decisión del 05-12-2026 19:59 UTC)', async () => {
    const { svc, notificaciones } = mundo();

    await svc.boletasPublicadas('t1', [
      { id: 'bo-1', alumnoId: 'al-prepa', periodo: 'Parcial 1' },
      { id: 'bo-2', alumnoId: 'al-prim', periodo: 'Parcial 1' },
    ]);

    const prepa = paraAlumno(notificaciones, 'al-prepa');
    expect(prepa).toHaveLength(1);
    expect(prepa[0]).toMatchObject({ tipo: 'BOLETA', titulo: 'Tu boleta ya está disponible', tutorId: null });
    expect(prepa[0].claveUnica).toBe('boleta:bo-1:alumno-al-prepa');
    // Primaria con cuenta: antes la boleta era solo de la familia; ahora el alumno la abre y por eso se le avisa.
    const prim = paraAlumno(notificaciones, 'al-prim');
    expect(prim).toHaveLength(1);
    expect(prim[0]).toMatchObject({ tipo: 'BOLETA', titulo: 'Tu boleta ya está disponible', tutorId: null });
    expect(prim[0].claveUnica).toBe('boleta:bo-2:alumno-al-prim');
    // A la madre le llegan las dos (una por hijo).
    expect(notificaciones.filter((n) => n.tutorId === 'tu-madre')).toHaveLength(2);
  });

  it('un alumno sin cuenta no recibe aviso de boleta, sea cual sea su nivel: no hay dónde leerlo', async () => {
    const { svc, notificaciones } = mundo();
    await svc.boletasPublicadas('t1', [{ id: 'bo-3', alumnoId: 'al-sin', periodo: 'Parcial 1' }]);
    expect(paraAlumno(notificaciones, 'al-sin')).toHaveLength(0);
  });

  it('republicar el periodo no vuelve a avisar', async () => {
    const { svc, notificaciones } = mundo();
    const boletas = [{ id: 'bo-1', alumnoId: 'al-prepa', periodo: 'Parcial 1' }];
    await svc.boletasPublicadas('t1', boletas);
    const r = await svc.boletasPublicadas('t1', boletas);
    expect(r).toEqual({ encolados: 0, duplicados: 2 });
    expect(notificaciones).toHaveLength(2);
  });
});

describe('A-01 alumno — mensaje privado del maestro', () => {
  it('el alumno con cuenta recibe el aviso del mensaje, con tipo TAREA y su propia llave', async () => {
    const { svc, notificaciones } = mundo();

    await svc.mensajeDelMaestro('t1', { comentarioId: 'co-1', tareaId: 'ta-1', alumnoId: 'al-prepa', autor: 'Alfonso Estrada' });

    const mio = paraAlumno(notificaciones, 'al-prepa');
    expect(mio).toHaveLength(1);
    expect(mio[0]).toMatchObject({ tipo: 'TAREA', tutorId: null, titulo: 'Mensaje del maestro' });
    expect(mio[0].cuerpo).toContain('Alfonso Estrada te escribió sobre la tarea «Fracciones»');
    expect(mio[0].claveUnica).toBe('mensaje-privado:co-1:alumno-al-prepa');
  });
});

describe('A-01 alumno — la llave se lee igual que la de la familia', () => {
  it.each([
    ['tarea:ta-1:alumno-al-prepa', { tipo: 'TAREA', id: 'ta-1' }],
    ['mensaje-privado:co-1:alumno-al-prepa', { tipo: 'MENSAJE', id: 'co-1' }],
    ['calificacion:en-1:1796490000000:alumno-al-prepa', { tipo: 'CALIFICACION', id: 'en-1' }],
    ['boleta:bo-1:alumno-al-prepa', { tipo: 'BOLETA', id: 'bo-1' }],
  ])('%s', (clave, esperado) => {
    expect(refDeAviso(clave)).toEqual(esperado);
  });
});
