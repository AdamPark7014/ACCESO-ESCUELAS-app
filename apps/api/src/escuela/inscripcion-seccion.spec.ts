import { PrismaEnMemoria, type Fila } from './comunicacion/pruebas/prisma-en-memoria';
import { aplicarGrupoFijo, inscribirGrupoEnCurso } from './inscripcion-seccion';

/** Bloque 3 (07-12-2026): la regla de grupo fijo mantiene `InscripcionSeccion` igual a «las clases de su grupo». */
function base() {
  const tablas: Record<string, Fila[]> = {
    alumno: [
      { id: 'a1', tenantId: 't1', grupoId: 'gA', activo: true },
      { id: 'a2', tenantId: 't1', grupoId: 'gA', activo: true },
      { id: 'a3', tenantId: 't1', grupoId: 'gB', activo: true },
    ],
    curso: [
      { id: 'mateA', tenantId: 't1', grupoId: 'gA', estado: 'PUBLICADA' },
      { id: 'espA', tenantId: 't1', grupoId: 'gA', estado: 'PUBLICADA' },
      { id: 'mateB', tenantId: 't1', grupoId: 'gB', estado: 'PUBLICADA' },
      { id: 'cancelada', tenantId: 't1', grupoId: 'gA', estado: 'CANCELADA' },
      { id: 'abierta', tenantId: 't1', grupoId: null, estado: 'PUBLICADA' },
    ],
    inscripcionSeccion: [],
  };
  return new PrismaEnMemoria(tablas);
}

const vigentes = (db: PrismaEnMemoria, alumnoId: string) =>
  db
    .fila('inscripcionSeccion')
    .filter((i) => i.alumnoId === alumnoId && i.estado === 'INSCRITO')
    .map((i) => i.cursoId)
    .sort();

describe('aplicarGrupoFijo', () => {
  it('inscribe a cada alumno en las clases no canceladas de su grupo', async () => {
    const db = base();
    await expect(aplicarGrupoFijo(db as never, 't1', ['a1', 'a2', 'a3'])).resolves.toEqual({ altas: 5, bajas: 0 });
    expect(vigentes(db, 'a1')).toEqual(['espA', 'mateA']);
    expect(vigentes(db, 'a3')).toEqual(['mateB']);
  });

  it('es idempotente: correrla dos veces no duplica ni cambia nada', async () => {
    const db = base();
    await aplicarGrupoFijo(db as never, 't1', ['a1', 'a2', 'a3']);
    await expect(aplicarGrupoFijo(db as never, 't1', ['a1', 'a2', 'a3'])).resolves.toEqual({ altas: 0, bajas: 0 });
    expect(db.fila('inscripcionSeccion')).toHaveLength(5);
  });

  it('cambiar de grupo cambia las clases y deja la historia en BAJA', async () => {
    const db = base();
    await aplicarGrupoFijo(db as never, 't1', ['a1']);
    db.fila('alumno').find((a) => a.id === 'a1')!.grupoId = 'gB';
    await expect(aplicarGrupoFijo(db as never, 't1', ['a1'])).resolves.toEqual({ altas: 1, bajas: 2 });
    expect(vigentes(db, 'a1')).toEqual(['mateB']);
    const bajas = db.fila('inscripcionSeccion').filter((i) => i.alumnoId === 'a1' && i.estado === 'BAJA');
    expect(bajas.map((i) => i.cursoId).sort()).toEqual(['espA', 'mateA']);
    expect(bajas.every((i) => i.bajaEn instanceof Date)).toBe(true);
    // Si regresa a su grupo, se reactivan las mismas filas: no nacen otras.
    db.fila('alumno').find((a) => a.id === 'a1')!.grupoId = 'gA';
    await aplicarGrupoFijo(db as never, 't1', ['a1']);
    expect(vigentes(db, 'a1')).toEqual(['espA', 'mateA']);
    expect(db.fila('inscripcionSeccion').filter((i) => i.alumnoId === 'a1')).toHaveLength(3);
  });

  it('la baja del alumno da de baja todas sus clases, también las que no son de grupo', async () => {
    const db = base();
    await aplicarGrupoFijo(db as never, 't1', ['a1']);
    db.fila('inscripcionSeccion').push({ id: 'x', tenantId: 't1', alumnoId: 'a1', cursoId: 'abierta', origen: 'CONTROL_ESCOLAR', estado: 'INSCRITO' });
    db.fila('alumno').find((a) => a.id === 'a1')!.activo = false;
    await expect(aplicarGrupoFijo(db as never, 't1', ['a1'])).resolves.toEqual({ altas: 0, bajas: 3 });
    expect(vigentes(db, 'a1')).toEqual([]);
  });

  it('lo que inscribió control escolar se respeta mientras el alumno siga activo', async () => {
    const db = base();
    db.fila('inscripcionSeccion').push({ id: 'x', tenantId: 't1', alumnoId: 'a1', cursoId: 'abierta', origen: 'CONTROL_ESCOLAR', estado: 'INSCRITO' });
    await aplicarGrupoFijo(db as never, 't1', ['a1']);
    expect(vigentes(db, 'a1')).toEqual(['abierta', 'espA', 'mateA']);
  });

  it('no toca a alumnos de otro colegio', async () => {
    const db = base();
    db.fila('alumno').push({ id: 'ax', tenantId: 't2', grupoId: 'gA', activo: true });
    await aplicarGrupoFijo(db as never, 't1', ['ax']);
    expect(db.fila('inscripcionSeccion')).toHaveLength(0);
  });
});

describe('inscribirGrupoEnCurso', () => {
  it('un curso nuevo inscribe a todo su grupo activo, y a nadie más', async () => {
    const db = base();
    db.fila('alumno').push({ id: 'a4', tenantId: 't1', grupoId: 'gA', activo: false });
    db.fila('curso').push({ id: 'histA', tenantId: 't1', grupoId: 'gA', estado: 'PUBLICADA' });
    await inscribirGrupoEnCurso(db as never, 't1', 'histA');
    const enHist = db.fila('inscripcionSeccion').filter((i) => i.cursoId === 'histA' && i.estado === 'INSCRITO');
    expect(enHist.map((i) => i.alumnoId).sort()).toEqual(['a1', 'a2']);
  });

  it('una sección abierta (sin grupo) no inscribe a nadie por sí sola', async () => {
    const db = base();
    await expect(inscribirGrupoEnCurso(db as never, 't1', 'abierta')).resolves.toEqual({ altas: 0, bajas: 0 });
    expect(db.fila('inscripcionSeccion')).toHaveLength(0);
  });
});
