import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MENSAJE_DIRECCION_SIN_ALCANCE, MENSAJE_FUERA_DE_ALCANCE, ROLES_USUARIO } from '@escuela/dominio';
import { llamadasSinTenant } from './pruebas/prisma-en-memoria';
import { CUENTAS, T1, T2, armar, usuario } from './pruebas/escenario';

/* ══════════════════════════════════════════════════════════════════════════
   La dirección revisa una conversación solo ante un reporte o una alerta, dentro de su recorte, y cada lectura deja
   huella (decisión de Adam por tarjeta, 05-12-2026 19:59 UTC). Los datos son los de `pruebas/escenario.ts`.
   ══════════════════════════════════════════════════════════════════════════ */

const SECRETO = 'Texto privado del maestro con la familia';

/** Una conversación ya empezada y reportada por la familia. Devuelve los ids para encadenar. */
async function conversacionReportada(
  a: ReturnType<typeof armar>,
  maestro: Parameters<typeof a.conversaciones.iniciar>[1],
  tutorId: string,
  familia: Parameters<typeof a.conversaciones.iniciar>[1],
) {
  const r = await a.conversaciones.iniciar(T1, maestro, { contraparteId: tutorId, cuerpo: SECRETO });
  const rep = await a.conversaciones.reportar(T1, familia, r.conversacionId, { descripcion: 'Me incomodó' });
  return { conversacionId: r.conversacionId, reporteId: rep.id };
}

/** Un maestro de la carrera (isc): el escenario base no trae ninguno. */
function conMaestroDeCarrera(a: ReturnType<typeof armar>) {
  a.prisma.tablas.usuario!.push({ id: 'u-doc-isc', tenantId: T1, rol: 'DOCENTE', activo: true, nombre: 'Maestro de ISC' });
  a.prisma.tablas.docenteCurso!.push({ id: 'dc-isc', tenantId: T1, usuarioId: 'u-doc-isc', cursoId: 'c4', desde: new Date('2026-08-01T00:00:00Z'), hasta: null });
  return usuario('u-doc-isc', 'DOCENTE');
}

describe('sin reporte no hay lectura', () => {
  it('una conversación que nadie reportó no tiene por dónde abrirse, ni con el id de la conversación', async () => {
    const a = armar();
    const r = await a.conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: SECRETO });
    expect((await a.revision.lista(T1, CUENTAS.rector)).items).toEqual([]);
    for (const id of [r.conversacionId, 'no-existe']) {
      await expect(a.revision.revisar(T1, CUENTAS.rector, id)).rejects.toBeInstanceOf(NotFoundException);
      await expect(a.revision.cerrar(T1, CUENTAS.rector, id, {})).rejects.toBeInstanceOf(NotFoundException);
    }
    expect(a.prisma.fila('revisionConversacion')).toHaveLength(0);
    expect(a.bitacora.registrar).not.toHaveBeenCalled();
  });

  it('un reporte de cualquiera de los dos lados abre la conversación a la dirección; la lista dice quién y por qué', async () => {
    const a = armar();
    const { conversacionId } = await conversacionReportada(a, CUENTAS.doc1, 'tu1', CUENTAS.ut1);
    await a.conversaciones.reportar(T1, CUENTAS.doc1, conversacionId, { descripcion: 'Insultos' });
    const lista = await a.revision.lista(T1, CUENTAS.rector);
    expect(lista.total).toBe(2);
    expect(lista.items.map((i) => [i.reportadoPor.lado, i.descripcion]).sort()).toEqual([
      ['DOCENTE', 'Insultos'],
      ['TUTOR', 'Me incomodó'],
    ]);
    expect(lista.items[0]).toMatchObject({
      conversacionId,
      origen: 'REPORTE',
      estado: 'ABIERTO',
      docente: { nombre: 'Nombre u-doc1' },
      familia: { nombre: 'Marta López' },
      revisiones: 0,
    });
    // La lista no trae ni una palabra de la conversación.
    expect(JSON.stringify(lista)).not.toContain(SECRETO);
  });

  it('una alerta automática (sin persona que reporte) también abre la conversación', async () => {
    const a = armar();
    const r = await a.conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: SECRETO });
    a.prisma.tablas.reporteConversacion!.push({
      id: 'alerta1',
      tenantId: T1,
      conversacionId: r.conversacionId,
      origen: 'ALERTA',
      lado: null,
      reportadoPorId: null,
      descripcion: 'Posible acoso',
      estado: 'ABIERTO',
      creadoEn: new Date(),
    });
    const lista = await a.revision.lista(T1, CUENTAS.rector);
    expect(lista.items[0]).toMatchObject({ origen: 'ALERTA', reportadoPor: { nombre: 'Alerta automática', lado: null } });
    const abierta = await a.revision.revisar(T1, CUENTAS.rector, 'alerta1');
    expect(abierta.mensajes.map((m) => m.cuerpo)).toEqual([SECRETO]);
  });
});

describe('quién revisa', () => {
  it('solo administración, dirección y rectoría: maestros, familias, alumnos y soporte reciben 403 en todo', async () => {
    const a = armar();
    const { reporteId } = await conversacionReportada(a, CUENTAS.doc1, 'tu1', CUENTAS.ut1);
    // ADMIN desde el 06-12-2026 (decisión de Adam).
    const permitidos = ['ADMIN', 'DIRECTOR', 'RECTOR'];
    for (const rol of ROLES_USUARIO.filter((r) => !permitidos.includes(r))) {
      const quien = usuario(`u-${rol}`, rol);
      await expect(a.revision.lista(T1, quien)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(a.revision.revisar(T1, quien, reporteId)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(a.revision.cerrar(T1, quien, reporteId, {})).rejects.toBeInstanceOf(ForbiddenException);
    }
    for (const quien of [CUENTAS.doc1, CUENTAS.ut1, CUENTAS.ua1, CUENTAS.soporte]) {
      await expect(a.revision.revisar(T1, quien, reporteId)).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(a.prisma.fila('revisionConversacion')).toHaveLength(0);
    expect(a.bitacora.registrar).not.toHaveBeenCalled();
  });
});

describe('el recorte de la dirección', () => {
  async function tres() {
    const a = armar();
    const primaria = await conversacionReportada(a, CUENTAS.doc1, 'tu1', CUENTAS.ut1); // 3.º A, primaria
    const secundaria = await conversacionReportada(a, CUENTAS.doc3, 'tu3', CUENTAS.ut3); // 1.º A, secundaria
    const carrera = await conversacionReportada(a, conMaestroDeCarrera(a), 'tu4', CUENTAS.ut4); // ISC, universidad
    return { a, primaria, secundaria, carrera };
  }

  it('administración ve todas y deja la misma huella que la dirección (decisión de Adam, 06-12-2026)', async () => {
    const { a, primaria, secundaria, carrera } = await tres();
    const lista = await a.revision.lista(T1, CUENTAS.adm);
    expect(lista.items.map((i) => i.id).sort()).toEqual([primaria.reporteId, secundaria.reporteId, carrera.reporteId].sort());
    await expect(a.revision.revisar(T1, CUENTAS.adm, primaria.reporteId)).resolves.toBeTruthy();
    expect(a.prisma.fila('revisionConversacion')).toEqual([
      expect.objectContaining({ reporteId: primaria.reporteId, revisorRol: 'ADMIN' }),
    ]);
    expect(a.bitacora.registrar).toHaveBeenCalledWith(expect.objectContaining({ accion: 'conversaciones.revision', exito: true }));
  });

  it('rectoría ve todas', async () => {
    const { a, primaria, secundaria, carrera } = await tres();
    const lista = await a.revision.lista(T1, CUENTAS.rector);
    expect(lista.items.map((i) => i.id).sort()).toEqual([primaria.reporteId, secundaria.reporteId, carrera.reporteId].sort());
    for (const r of [primaria, secundaria, carrera]) {
      await expect(a.revision.revisar(T1, CUENTAS.rector, r.reporteId)).resolves.toBeTruthy();
    }
  });

  it('la dirección de primaria solo ve la primaria; las demás son 403 con el motivo, no «no existe»', async () => {
    const { a, primaria, secundaria, carrera } = await tres();
    expect((await a.revision.lista(T1, CUENTAS.dirPrim)).items.map((i) => i.id)).toEqual([primaria.reporteId]);
    await expect(a.revision.revisar(T1, CUENTAS.dirPrim, primaria.reporteId)).resolves.toBeTruthy();
    for (const r of [secundaria, carrera]) {
      await expect(a.revision.revisar(T1, CUENTAS.dirPrim, r.reporteId)).rejects.toThrow(MENSAJE_FUERA_DE_ALCANCE);
      await expect(a.revision.cerrar(T1, CUENTAS.dirPrim, r.reporteId, {})).rejects.toBeInstanceOf(ForbiddenException);
    }
    // Lo que no pudo abrir no dejó huella ni tocó el reporte.
    expect(a.prisma.fila('revisionConversacion')).toHaveLength(1);
    expect(a.prisma.fila('reporteConversacion').filter((r) => r.estado === 'ATENDIDO')).toHaveLength(0);
  });

  it('la dirección de la carrera solo ve la carrera', async () => {
    const { a, primaria, carrera } = await tres();
    expect((await a.revision.lista(T1, CUENTAS.dirIsc)).items.map((i) => i.id)).toEqual([carrera.reporteId]);
    await expect(a.revision.revisar(T1, CUENTAS.dirIsc, primaria.reporteId)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('una dirección sin nivel ni carrera no ve nada y se le dice qué hacer', async () => {
    const { a, primaria } = await tres();
    await expect(a.revision.lista(T1, CUENTAS.dirSin)).rejects.toThrow(MENSAJE_DIRECCION_SIN_ALCANCE);
    await expect(a.revision.revisar(T1, CUENTAS.dirSin, primaria.reporteId)).rejects.toThrow(MENSAJE_DIRECCION_SIN_ALCANCE);
    await expect(a.revision.cerrar(T1, CUENTAS.dirSin, primaria.reporteId, {})).rejects.toThrow(MENSAJE_DIRECCION_SIN_ALCANCE);
  });

  it('una asignación vencida deja a la dirección sin recorte', async () => {
    const { a, primaria } = await tres();
    a.prisma.tablas.asignacionDeAlcance!.find((x) => x.id === 'al1')!.hasta = new Date(Date.now() - 1000);
    await expect(a.revision.revisar(T1, CUENTAS.dirPrim, primaria.reporteId)).rejects.toThrow(MENSAJE_DIRECCION_SIN_ALCANCE);
  });
});

describe('abrir una conversación', () => {
  it('entrega todos los mensajes, también los que cada lado ocultó, y deja la huella antes de entregar', async () => {
    const a = armar();
    const { conversacionId, reporteId } = await conversacionReportada(a, CUENTAS.doc1, 'tu1', CUENTAS.ut1);
    const respuesta = await a.conversaciones.enviar(T1, CUENTAS.ut1, conversacionId, { cuerpo: 'Se lo borro a la maestra' });
    const dos = await a.conversaciones.enviar(T1, CUENTAS.doc1, conversacionId, { cuerpo: 'Se lo borro a la familia' });
    await a.conversaciones.ocultarMensaje(T1, CUENTAS.doc1, conversacionId, respuesta.id);
    await a.conversaciones.ocultarMensaje(T1, CUENTAS.ut1, conversacionId, dos.id);

    const r = await a.revision.revisar(T1, CUENTAS.rector, reporteId);
    expect(r.mensajes.map((m) => [m.cuerpo, m.ocultoPorDocente, m.ocultoPorFamilia])).toEqual([
      [SECRETO, false, false],
      ['Se lo borro a la maestra', true, false],
      ['Se lo borro a la familia', false, true],
    ]);
    expect(r).toMatchObject({
      truncado: false,
      reporte: { id: reporteId, conversacionId, estado: 'ABIERTO', descripcion: 'Me incomodó' },
      conversacion: { docente: { nombre: 'Nombre u-doc1' }, familia: { nombre: 'Marta López' } },
    });

    // La huella: una fila con quién y cuántos mensajes, y una entrada de bitácora con la conversación pero sin texto.
    expect(a.prisma.fila('revisionConversacion')).toEqual([
      expect.objectContaining({
        tenantId: T1,
        reporteId,
        conversacionId,
        revisorId: 'u-rector',
        revisorNombre: 'Nombre u-rector',
        revisorRol: 'RECTOR',
        mensajesVistos: 3,
      }),
    ]);
    expect(a.bitacora.registrar).toHaveBeenCalledTimes(1);
    const entrada = (a.bitacora.registrar as jest.Mock).mock.calls[0]![0];
    expect(entrada).toMatchObject({
      tenantId: T1,
      accion: 'conversaciones.revision',
      exito: true,
      detalle: { reporteId, conversacionId, docenteId: 'u-doc1', tutorId: 'tu1', mensajesVistos: 3 },
    });
    expect(entrada.usuario.id).toBe('u-rector');
    expect(JSON.stringify(entrada)).not.toContain('borro');
    expect(JSON.stringify(entrada)).not.toContain(SECRETO);
  });

  it('cada vez que se abre deja su propia huella y la lista cuenta cuántas veces se abrió', async () => {
    const a = armar();
    const { reporteId } = await conversacionReportada(a, CUENTAS.doc1, 'tu1', CUENTAS.ut1);
    await a.revision.revisar(T1, CUENTAS.rector, reporteId);
    await a.revision.revisar(T1, CUENTAS.dirPrim, reporteId);
    expect(a.prisma.fila('revisionConversacion').map((x) => x.revisorId)).toEqual(['u-rector', 'u-dir-prim']);
    expect(a.bitacora.registrar).toHaveBeenCalledTimes(2);
    expect((await a.revision.lista(T1, CUENTAS.rector)).items[0]!.revisiones).toBe(2);
  });

  it('abrirla no marca nada como leído ni cambia lo que ven el maestro y la familia', async () => {
    const a = armar();
    const { conversacionId, reporteId } = await conversacionReportada(a, CUENTAS.doc1, 'tu1', CUENTAS.ut1);
    const antes = JSON.stringify(a.prisma.fila('mensaje'));
    await a.revision.revisar(T1, CUENTAS.rector, reporteId);
    expect(JSON.stringify(a.prisma.fila('mensaje'))).toBe(antes);
    expect(await a.conversaciones.resumen(T1, CUENTAS.ut1)).toEqual({ noLeidos: 1 });
    expect((await a.conversaciones.abrir(T1, CUENTAS.doc1, conversacionId)).mensajes).toHaveLength(1);
  });
});

describe('atender un reporte', () => {
  it('al cerrarlo la conversación ya no se abre; cerrarlo otra vez no cambia nada', async () => {
    const a = armar();
    const { reporteId } = await conversacionReportada(a, CUENTAS.doc1, 'tu1', CUENTAS.ut1);
    await expect(a.revision.cerrar(T1, CUENTAS.rector, reporteId, { descripcion: '  Se habló con ambas partes  ' })).resolves.toEqual({
      id: reporteId,
      estado: 'ATENDIDO',
    });
    expect(a.prisma.fila('reporteConversacion')[0]).toMatchObject({
      estado: 'ATENDIDO',
      atendidoPorId: 'u-rector',
      resolucion: 'Se habló con ambas partes',
    });
    await expect(a.revision.revisar(T1, CUENTAS.rector, reporteId)).rejects.toThrow(/ya se atendió/);
    expect(a.prisma.fila('revisionConversacion')).toHaveLength(0);

    // Otra dirección que lo cierre de nuevo no pisa quién lo atendió.
    await expect(a.revision.cerrar(T1, CUENTAS.dirPrim, reporteId, { descripcion: 'otra cosa' })).resolves.toEqual({
      id: reporteId,
      estado: 'ATENDIDO',
    });
    expect(a.prisma.fila('reporteConversacion')[0]).toMatchObject({ atendidoPorId: 'u-rector', resolucion: 'Se habló con ambas partes' });

    // Sale de «abiertos» y aparece en «atendidos».
    expect((await a.revision.lista(T1, CUENTAS.rector)).items).toEqual([]);
    expect((await a.revision.lista(T1, CUENTAS.rector, { estado: 'ATENDIDO' })).items.map((i) => i.id)).toEqual([reporteId]);
  });

  it('una nota larguísima se recorta al límite en vez de rechazar el cierre', async () => {
    const a = armar();
    const { reporteId } = await conversacionReportada(a, CUENTAS.doc1, 'tu1', CUENTAS.ut1);
    await a.revision.cerrar(T1, CUENTAS.rector, reporteId, { descripcion: 'x'.repeat(5000) });
    expect((a.prisma.fila('reporteConversacion')[0]!.resolucion as string).length).toBe(1000);
  });
});

describe('otro colegio', () => {
  it('los reportes de un colegio no existen para la dirección del otro', async () => {
    const a = armar();
    const propio = await conversacionReportada(a, CUENTAS.doc1, 'tu1', CUENTAS.ut1);
    const ajena = await a.conversaciones.iniciar(T2, CUENTAS.doc2x, { contraparteId: 'tux', cuerpo: 'Del otro colegio' });
    const repAjeno = await a.conversaciones.reportar(T2, CUENTAS.utx, ajena.conversacionId, { descripcion: 'Del otro colegio' });

    expect((await a.revision.lista(T1, CUENTAS.rector)).items.map((i) => i.id)).toEqual([propio.reporteId]);
    await expect(a.revision.revisar(T1, CUENTAS.rector, repAjeno.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(a.revision.cerrar(T1, CUENTAS.rector, repAjeno.id, {})).rejects.toBeInstanceOf(NotFoundException);
    // Y al revés: pedir el reporte propio con el colegio ajeno tampoco lo encuentra.
    await expect(a.revision.revisar(T2, { ...CUENTAS.rector, tenantId: T2 }, propio.reporteId)).rejects.toBeInstanceOf(NotFoundException);
    expect(a.prisma.fila('revisionConversacion')).toHaveLength(0);
  });

  it('ninguna consulta ni escritura sale sin tenantId', async () => {
    const a = armar();
    const p = await conversacionReportada(a, CUENTAS.doc1, 'tu1', CUENTAS.ut1);
    await conversacionReportada(a, CUENTAS.doc3, 'tu3', CUENTAS.ut3);
    await a.revision.lista(T1, CUENTAS.rector);
    await a.revision.lista(T1, CUENTAS.dirPrim);
    await a.revision.lista(T1, CUENTAS.rector, { estado: 'ATENDIDO' });
    await a.revision.revisar(T1, CUENTAS.dirPrim, p.reporteId);
    await a.revision.cerrar(T1, CUENTAS.dirPrim, p.reporteId, { descripcion: 'ok' });
    expect(llamadasSinTenant(a.prisma)).toEqual([]);
  });
});
