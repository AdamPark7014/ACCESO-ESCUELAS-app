import { ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  AVISO_ESCUELA_CONSERVA_LA_CONVERSACION,
  CUERPO_AVISO_MENSAJE,
  MENSAJE_FAMILIA_NO_ES_DE_TUS_ALUMNOS,
  ROLES_USUARIO,
  TITULO_AVISO_MENSAJE,
} from '@escuela/dominio';
import { llamadasSinTenant } from './pruebas/prisma-en-memoria';
import { CUENTAS, T1, T2, armar, usuario } from './pruebas/escenario';

/* ══════════════════════════════════════════════════════════════════════════
   Mensajes directos maestro-familia (decisión de Adam por tarjeta, 05-12-2026 19:59 UTC): uno a uno, solo entre un
   maestro y las familias de sus alumnos, sin borrar nada, con el contenido fuera de los avisos y de la bitácora.
   Los datos son los de `pruebas/escenario.ts`.
   ══════════════════════════════════════════════════════════════════════════ */

const SECRETO = 'La beca de Ana se retira el lunes, no se lo digas a nadie';

describe('a quién se le puede escribir', () => {
  it('la maestra ve a las familias de sus alumnos con cuenta; las que no tienen cuenta se cuentan aparte', async () => {
    const { conversaciones } = armar();
    const r = await conversaciones.contactos(T1, CUENTAS.doc1);
    expect(r.contactos).toEqual([{ id: 'tu1', nombre: 'Marta López', detalle: 'Madre de Ana López, Luis López', conversacionId: null }]);
    expect(r.sinCuenta).toBe(1); // el papá de Ana (tu6) todavía no tiene cuenta en el portal
    // La otra maestra no ve a la familia de 3.º A, ni la de otro colegio ve nada de este.
    expect((await conversaciones.contactos(T1, CUENTAS.doc2)).contactos.map((c) => c.id)).toEqual(['tu2']);
    // Cada colegio ve solo a sus familias: la maestra del otro colegio ve la suya y ninguna de este.
    expect((await conversaciones.contactos(T2, CUENTAS.doc2x)).contactos.map((c) => c.id)).toEqual(['tux']);
    expect((await conversaciones.contactos(T1, CUENTAS.doc1)).contactos.map((c) => c.id)).not.toContain('tux');
    expect((await conversaciones.contactos(T1, CUENTAS.docSin)).contactos).toEqual([]);
  });

  it('la familia ve a los maestros de sus hijos, no a los demás', async () => {
    const { conversaciones } = armar();
    expect((await conversaciones.contactos(T1, CUENTAS.ut1)).contactos).toEqual([
      { id: 'u-doc1', nombre: 'Nombre u-doc1', detalle: 'Maestro de Ana López, Luis López', conversacionId: null },
    ]);
    expect((await conversaciones.contactos(T1, CUENTAS.ut2)).contactos.map((c) => c.id)).toEqual(['u-doc2']);
    expect((await conversaciones.contactos(T1, CUENTAS.ut4)).contactos).toEqual([]);
  });

  it('un maestro que ya no da el curso deja de ser contacto (la vigencia manda)', async () => {
    const { conversaciones } = armar();
    // doc2 dio c1 hasta ayer: la familia de 3.º A ya no la ve, la de 4.º B sí.
    expect((await conversaciones.contactos(T1, CUENTAS.ut1)).contactos.map((c) => c.id)).not.toContain('u-doc2');
  });
});

describe('empezar una conversación', () => {
  it('la maestra le escribe a la familia de su alumno y la familia le contesta', async () => {
    const { conversaciones, prisma } = armar();
    const a = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Buenas tardes, Ana se portó muy bien.' });
    expect(a.mensaje).toMatchObject({ mio: true, cuerpo: 'Buenas tardes, Ana se portó muy bien.', leidoEn: null });
    const respuesta = await conversaciones.enviar(T1, CUENTAS.ut1, a.conversacionId, { cuerpo: 'Gracias, maestra.' });
    expect(respuesta.mio).toBe(true);
    const vista = await conversaciones.abrir(T1, CUENTAS.doc1, a.conversacionId);
    expect(vista.mensajes.map((m) => [m.mio, m.cuerpo])).toEqual([
      [true, 'Buenas tardes, Ana se portó muy bien.'],
      [false, 'Gracias, maestra.'],
    ]);
    expect(vista.conversacion).toMatchObject({
      puedeEscribir: true,
      motivoBloqueo: null,
      avisoEscuela: AVISO_ESCUELA_CONSERVA_LA_CONVERSACION,
      contraparte: { id: 'tu1', nombre: 'Marta López' },
    });
    expect(prisma.fila('conversacion')).toHaveLength(1);
  });

  it('la familia también puede empezar, y las dos formas de empezar caen en la misma conversación', async () => {
    const { conversaciones, prisma } = armar();
    const desdeLaFamilia = await conversaciones.iniciar(T1, CUENTAS.ut1, { contraparteId: 'u-doc1', cuerpo: 'Maestra, ¿tiene un momento?' });
    const desdeLaMaestra = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Claro, dígame.' });
    expect(desdeLaMaestra.conversacionId).toBe(desdeLaFamilia.conversacionId);
    expect(prisma.fila('conversacion')).toHaveLength(1);
    expect(prisma.fila('mensaje')).toHaveLength(2);
  });

  it('a una familia que no es de sus alumnos, o que no existe, o que es de otro colegio: el mismo 403', async () => {
    const { conversaciones, prisma } = armar();
    for (const tutorId of ['tu2', 'tu5', 'tux', 'no-existe']) {
      await expect(conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: tutorId, cuerpo: 'Hola' })).rejects.toThrow(
        MENSAJE_FAMILIA_NO_ES_DE_TUS_ALUMNOS,
      );
    }
    // Una maestra que ya no atiende ese grupo, y una que no atiende ninguno.
    await expect(conversaciones.iniciar(T1, CUENTAS.doc2, { contraparteId: 'tu1', cuerpo: 'Hola' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(conversaciones.iniciar(T1, CUENTAS.docSin, { contraparteId: 'tu1', cuerpo: 'Hola' })).rejects.toBeInstanceOf(ForbiddenException);
    // La maestra de otro colegio no alcanza a esta familia aunque tenga el id.
    await expect(conversaciones.iniciar(T2, CUENTAS.doc2x, { contraparteId: 'tu1', cuerpo: 'Hola' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.fila('conversacion')).toHaveLength(0);
    expect(prisma.fila('mensaje')).toHaveLength(0);
  });

  it('una familia solo le escribe a los maestros de sus hijos', async () => {
    const { conversaciones, prisma } = armar();
    for (const maestro of ['u-doc2', 'u-doc3', 'u-doc-x', 'u-adm', 'u-t2', 'no-existe']) {
      await expect(conversaciones.iniciar(T1, CUENTAS.ut1, { contraparteId: maestro, cuerpo: 'Hola' })).rejects.toBeInstanceOf(ForbiddenException);
    }
    // El otro tutor (tu2) no puede colarse en la conversación de tu1 escribiéndole a la misma maestra.
    await expect(conversaciones.iniciar(T1, CUENTAS.ut2, { contraparteId: 'u-doc1', cuerpo: 'Hola' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.fila('conversacion')).toHaveLength(0);
  });

  it('quien no es maestro ni familia no tiene mensajes: dirección, administración, alumno, soporte… 403', async () => {
    const { conversaciones } = armar();
    const pueden: string[] = [];
    for (const rol of ROLES_USUARIO) {
      try {
        await conversaciones.lista(T1, usuario(`u-${rol}`, rol));
        pueden.push(rol);
      } catch (e) {
        expect(e).toBeInstanceOf(ForbiddenException);
      }
    }
    // TUTOR sin tutorId ligado no entra; DOCENTE sí (aunque no tenga conversaciones).
    expect(pueden).toEqual(['DOCENTE']);
    await expect(conversaciones.lista(T1, CUENTAS.ua1)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(conversaciones.lista(T1, CUENTAS.soporte)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('escribir, reintentar y los topes', () => {
  async function conversacion() {
    const a = armar();
    const r = await a.conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Hola' });
    return { ...a, id: r.conversacionId };
  }

  it('un reintento con el mismo clienteId no duplica el mensaje ni vuelve a avisar', async () => {
    const { conversaciones, prisma, id } = await conversacion();
    const a = await conversaciones.enviar(T1, CUENTAS.doc1, id, { cuerpo: 'Segundo', clienteId: 'cli-1' });
    const b = await conversaciones.enviar(T1, CUENTAS.doc1, id, { cuerpo: 'Segundo', clienteId: 'cli-1' });
    expect(b.id).toBe(a.id);
    expect(prisma.fila('mensaje')).toHaveLength(2);
    // Dos toques a la vez: el choque del único de la base devuelve el mensaje que ganó.
    const [c, d] = await Promise.all([
      conversaciones.enviar(T1, CUENTAS.doc1, id, { cuerpo: 'Tercero', clienteId: 'cli-2' }),
      conversaciones.enviar(T1, CUENTAS.doc1, id, { cuerpo: 'Tercero', clienteId: 'cli-2' }),
    ]);
    expect(c.id).toBe(d.id);
    expect(prisma.fila('mensaje')).toHaveLength(3);
  });

  it('un mensaje vacío, de puros espacios o de más de 2,000 caracteres se rechaza', async () => {
    const { conversaciones, prisma, id } = await conversacion();
    for (const cuerpo of ['', '   \n  ', 'x'.repeat(2001)]) {
      await expect(conversaciones.enviar(T1, CUENTAS.doc1, id, { cuerpo })).rejects.toBeInstanceOf(UnprocessableEntityException);
    }
    await expect(conversaciones.enviar(T1, CUENTAS.doc1, id, { cuerpo: 'x'.repeat(2000) })).resolves.toMatchObject({ mio: true });
    expect(prisma.fila('mensaje')).toHaveLength(2);
  });

  it('un texto larguísimo sin espacios se guarda entero (la pantalla lo parte, no el servidor)', async () => {
    const { conversaciones, id } = await conversacion();
    const largo = 'a'.repeat(1900);
    const m = await conversaciones.enviar(T1, CUENTAS.doc1, id, { cuerpo: largo });
    expect(m.cuerpo).toHaveLength(1900);
  });

  it('el mensaje se guarda tal cual lo escribió quien lo mandó, recortado solo de los lados', async () => {
    const { conversaciones, id } = await conversacion();
    const m = await conversaciones.enviar(T1, CUENTAS.doc1, id, { cuerpo: '  Línea uno\n\nLínea tres  ' });
    expect(m.cuerpo).toBe('Línea uno\n\nLínea tres');
  });
});

describe('el aviso a la familia nunca lleva el contenido', () => {
  it('«Tienes un mensaje nuevo», una sola vez mientras no abra lo anterior, y abre esa conversación', async () => {
    const { conversaciones, prisma, avisos } = armar();
    const r = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: SECRETO });
    await conversaciones.enviar(T1, CUENTAS.doc1, r.conversacionId, { cuerpo: `${SECRETO} (dos)` });
    const filas = prisma.fila('notificacion');
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      tenantId: T1,
      tutorId: 'tu1',
      tipo: 'MENSAJE',
      titulo: TITULO_AVISO_MENSAJE,
      cuerpo: CUERPO_AVISO_MENSAJE,
      conversacionId: r.conversacionId,
    });
    expect(JSON.stringify(filas)).not.toContain('beca');
    const deMarta = await avisos.listarDeTutor(T1, 'tu1');
    expect(deMarta[0]).toMatchObject({ destino: { tipo: 'CONVERSACION', conversacionId: r.conversacionId } });

    // Cuando la familia abre la conversación el aviso se apaga y el siguiente mensaje avisa otra vez.
    await conversaciones.marcarLeido(T1, CUENTAS.ut1, r.conversacionId);
    expect(prisma.fila('notificacion')[0]!.leidaEn).toBeTruthy();
    await conversaciones.enviar(T1, CUENTAS.doc1, r.conversacionId, { cuerpo: 'Otro' });
    expect(prisma.fila('notificacion')).toHaveLength(2);
  });

  it('si la familia oculta la conversación sin leerla, el siguiente mensaje sí le avisa (no se queda sin avisos)', async () => {
    const { conversaciones, prisma } = armar();
    const r = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Primero' });
    expect(prisma.fila('notificacion')).toHaveLength(1);
    await conversaciones.ocultar(T1, CUENTAS.ut1, r.conversacionId);
    expect(prisma.fila('notificacion')[0]!.leidaEn).toBeTruthy();
    // El primer mensaje sigue sin leer, pero el aviso viejo ya no frena el nuevo.
    await conversaciones.enviar(T1, CUENTAS.doc1, r.conversacionId, { cuerpo: 'Segundo' });
    expect(prisma.fila('notificacion')).toHaveLength(2);
  });

  it('cuando la familia contesta no hay aviso (el personal no tiene campana): la maestra ve su contador', async () => {
    const { conversaciones, prisma } = armar();
    const r = await conversaciones.iniciar(T1, CUENTAS.ut1, { contraparteId: 'u-doc1', cuerpo: 'Maestra, una duda' });
    expect(prisma.fila('notificacion')).toHaveLength(0);
    expect(await conversaciones.resumen(T1, CUENTAS.doc1)).toEqual({ noLeidos: 1 });
    await conversaciones.marcarLeido(T1, CUENTAS.doc1, r.conversacionId);
    expect(await conversaciones.resumen(T1, CUENTAS.doc1)).toEqual({ noLeidos: 0 });
  });
});

describe('nadie lee conversaciones ajenas', () => {
  async function dos() {
    const a = armar();
    const uno = await a.conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: SECRETO });
    const otro = await a.conversaciones.iniciar(T1, CUENTAS.doc2, { contraparteId: 'tu2', cuerpo: 'Para 4.º B' });
    return { ...a, uno: uno.conversacionId, otro: otro.conversacionId };
  }

  it('cada quien solo abre las suyas: otra maestra, otra familia, otro colegio… todo es 404', async () => {
    const { conversaciones, uno } = await dos();
    for (const [t, quien] of [
      [T1, CUENTAS.doc2],
      [T1, CUENTAS.docSin],
      [T1, CUENTAS.ut2],
      [T1, CUENTAS.ut3],
      [T2, CUENTAS.doc2x],
      [T2, CUENTAS.utx],
    ] as const) {
      await expect(conversaciones.abrir(t, quien, uno)).rejects.toBeInstanceOf(NotFoundException);
      await expect(conversaciones.enviar(t, quien, uno, { cuerpo: 'intruso' })).rejects.toBeInstanceOf(NotFoundException);
      await expect(conversaciones.marcarLeido(t, quien, uno)).rejects.toBeInstanceOf(NotFoundException);
      await expect(conversaciones.ocultar(t, quien, uno)).rejects.toBeInstanceOf(NotFoundException);
      await expect(conversaciones.reportar(t, quien, uno, { descripcion: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    }
    // La administración y la dirección ni siquiera entran a este servicio.
    for (const quien of [CUENTAS.adm, CUENTAS.rector, CUENTAS.dirPrim, CUENTAS.soporte]) {
      await expect(conversaciones.abrir(T1, quien, uno)).rejects.toBeInstanceOf(ForbiddenException);
    }
  });

  it('las listas solo traen las propias', async () => {
    const { conversaciones, uno, otro } = await dos();
    expect((await conversaciones.lista(T1, CUENTAS.doc1)).items.map((i) => i.id)).toEqual([uno]);
    expect((await conversaciones.lista(T1, CUENTAS.doc2)).items.map((i) => i.id)).toEqual([otro]);
    expect((await conversaciones.lista(T1, CUENTAS.ut1)).items.map((i) => i.id)).toEqual([uno]);
    expect((await conversaciones.lista(T1, CUENTAS.ut3)).items).toEqual([]);
    expect((await conversaciones.lista(T2, CUENTAS.doc2x)).items).toEqual([]);
  });

  it('la lista dice quién es, el último mensaje, si es mío, si ya lo vieron y cuántos faltan por leer', async () => {
    const { conversaciones, uno } = await dos();
    const maestra = (await conversaciones.lista(T1, CUENTAS.doc1)).items[0]!;
    expect(maestra).toMatchObject({
      contraparte: { nombre: 'Marta López', detalle: 'Madre de Ana López, Luis López' },
      ultimo: { extracto: expect.stringContaining('beca'), mio: true, visto: false },
      noLeidos: 0,
    });
    const familia = (await conversaciones.lista(T1, CUENTAS.ut1)).items[0]!;
    expect(familia).toMatchObject({ contraparte: { nombre: 'Nombre u-doc1' }, ultimo: { mio: false }, noLeidos: 1 });
    expect((await conversaciones.lista(T1, CUENTAS.ut1)).totalNoLeidos).toBe(1);
    // Cuando la familia la abre, la maestra ve «visto» y los no leídos de la familia se apagan.
    await conversaciones.marcarLeido(T1, CUENTAS.ut1, uno);
    expect((await conversaciones.lista(T1, CUENTAS.doc1)).items[0]!.ultimo).toMatchObject({ mio: true, visto: true });
    expect((await conversaciones.lista(T1, CUENTAS.ut1)).totalNoLeidos).toBe(0);
  });

  it('marcar leído solo toca los mensajes de la otra persona', async () => {
    const { conversaciones, prisma, uno } = await dos();
    await conversaciones.enviar(T1, CUENTAS.ut1, uno, { cuerpo: 'Gracias' });
    await conversaciones.marcarLeido(T1, CUENTAS.doc1, uno);
    const filas = prisma.fila('mensaje').filter((m) => m.conversacionId === uno);
    expect(filas.find((m) => m.lado === 'TUTOR')!.leidoEn).toBeTruthy();
    expect(filas.find((m) => m.lado === 'DOCENTE')!.leidoEn ?? null).toBeNull();
    // Y la conversación de la otra maestra quedó intacta.
    expect(prisma.fila('mensaje').filter((m) => m.conversacionId !== uno).every((m) => !m.leidoEn)).toBe(true);
  });
});

describe('ocultar no borra', () => {
  it('ocultar la conversación la quita de mi lista; la otra persona la sigue viendo; un mensaje nuevo la trae de vuelta con solo lo nuevo', async () => {
    const { conversaciones, prisma } = armar();
    const r = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Viejo' });
    await conversaciones.ocultar(T1, CUENTAS.doc1, r.conversacionId, new Date(Date.now() + 1000));
    expect((await conversaciones.lista(T1, CUENTAS.doc1)).items).toEqual([]);
    expect((await conversaciones.lista(T1, CUENTAS.ut1)).items).toHaveLength(1);
    expect(prisma.fila('mensaje')).toHaveLength(1); // nada se borró

    // La familia contesta DESPUÉS de lo que la maestra ocultó: reaparece, y solo con lo nuevo.
    prisma.tablas.conversacion![0]!.docenteOcultaHasta = new Date(Date.now() - 60_000);
    prisma.tablas.mensaje![0]!.creadoEn = new Date(Date.now() - 120_000);
    await conversaciones.enviar(T1, CUENTAS.ut1, r.conversacionId, { cuerpo: 'Nuevo' });
    const lista = await conversaciones.lista(T1, CUENTAS.doc1);
    expect(lista.items).toHaveLength(1);
    expect(lista.items[0]!.noLeidos).toBe(1);
    const vista = await conversaciones.abrir(T1, CUENTAS.doc1, r.conversacionId);
    expect(vista.mensajes.map((m) => m.cuerpo)).toEqual(['Nuevo']);
  });

  it('ocultar un mensaje lo quita solo para mí; el otro lado lo sigue viendo', async () => {
    const { conversaciones, prisma } = armar();
    const r = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Uno' });
    const dos = await conversaciones.enviar(T1, CUENTAS.doc1, r.conversacionId, { cuerpo: 'Dos' });
    await conversaciones.ocultarMensaje(T1, CUENTAS.doc1, r.conversacionId, dos.id);
    expect((await conversaciones.abrir(T1, CUENTAS.doc1, r.conversacionId)).mensajes.map((m) => m.cuerpo)).toEqual(['Uno']);
    expect((await conversaciones.abrir(T1, CUENTAS.ut1, r.conversacionId)).mensajes.map((m) => m.cuerpo)).toEqual(['Uno', 'Dos']);
    expect(prisma.fila('mensaje')).toHaveLength(2);
    // Un mensaje de otra conversación o que no existe es 404, no un 200 que no hizo nada.
    await expect(conversaciones.ocultarMensaje(T1, CUENTAS.doc1, r.conversacionId, 'no-existe')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('cuando deja de haber vínculo', () => {
  it('el historial se queda, pero ninguno de los dos lados puede seguir escribiendo', async () => {
    const { conversaciones, prisma } = armar();
    const r = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Hola' });
    // doc1 deja de dar Matemáticas de 3.º A.
    prisma.tablas.docenteCurso!.find((d) => d.id === 'dc1')!.hasta = new Date(Date.now() - 1000);

    const maestra = await conversaciones.abrir(T1, CUENTAS.doc1, r.conversacionId);
    expect(maestra.mensajes).toHaveLength(1);
    expect(maestra.conversacion).toMatchObject({ puedeEscribir: false, motivoBloqueo: expect.stringContaining('Ya no atiendes') });
    const familia = await conversaciones.abrir(T1, CUENTAS.ut1, r.conversacionId);
    expect(familia.conversacion).toMatchObject({ puedeEscribir: false, motivoBloqueo: expect.stringContaining('ya no atiende') });
    await expect(conversaciones.enviar(T1, CUENTAS.doc1, r.conversacionId, { cuerpo: 'Sigo' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(conversaciones.enviar(T1, CUENTAS.ut1, r.conversacionId, { cuerpo: 'Sigo' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.fila('mensaje')).toHaveLength(1);
  });

  it('el reintento del primer mensaje devuelve el que ya quedó aunque el vínculo haya terminado entretanto', async () => {
    const { conversaciones, prisma } = armar();
    const r = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Hola', clienteId: 'cli-p' });
    prisma.tablas.docenteCurso!.find((d) => d.id === 'dc1')!.hasta = new Date(Date.now() - 1000);
    const reintento = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Hola', clienteId: 'cli-p' });
    expect(reintento).toEqual(r);
    expect(prisma.fila('mensaje')).toHaveLength(1);
    // Un mensaje nuevo (otro clienteId) sí se niega.
    await expect(
      conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Otro', clienteId: 'cli-q' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('una cuenta desactivada tampoco escribe', async () => {
    const { conversaciones, prisma } = armar();
    const r = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Hola' });
    prisma.tablas.usuario!.find((u) => u.id === 'u-t1')!.activo = false;
    await expect(conversaciones.enviar(T1, CUENTAS.doc1, r.conversacionId, { cuerpo: 'Hola otra vez' })).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('reportar', () => {
  it('cualquiera de los dos lados reporta; dos toques no abren dos reportes; vacío no se acepta', async () => {
    const { conversaciones, prisma } = armar();
    const r = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Hola' });
    const a = await conversaciones.reportar(T1, CUENTAS.ut1, r.conversacionId, { descripcion: 'Me escribió fuera de horario' });
    const b = await conversaciones.reportar(T1, CUENTAS.ut1, r.conversacionId, { descripcion: 'Me escribió fuera de horario' });
    expect(b).toMatchObject({ id: a.id, yaReportada: true });
    expect(prisma.fila('reporteConversacion')).toHaveLength(1);
    expect(prisma.fila('reporteConversacion')[0]).toMatchObject({
      tenantId: T1,
      conversacionId: r.conversacionId,
      origen: 'REPORTE',
      lado: 'TUTOR',
      reportadoPorId: 'u-t1',
      estado: 'ABIERTO',
    });
    // La maestra también puede reportar, aparte.
    await conversaciones.reportar(T1, CUENTAS.doc1, r.conversacionId, { descripcion: 'Insultos' });
    expect(prisma.fila('reporteConversacion')).toHaveLength(2);
    await expect(conversaciones.reportar(T1, CUENTAS.doc1, r.conversacionId, { descripcion: '   ' })).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(conversaciones.reportar(T1, CUENTAS.doc1, r.conversacionId, { descripcion: 'x'.repeat(1001) })).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('conversaciones largas', () => {
  it('trae los últimos 50 en orden y se pide lo anterior con «antes»', async () => {
    const { conversaciones, prisma } = armar();
    const r = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'm000' });
    for (let i = 1; i < 120; i++) {
      await conversaciones.enviar(T1, i % 2 ? CUENTAS.ut1 : CUENTAS.doc1, r.conversacionId, { cuerpo: `m${String(i).padStart(3, '0')}` });
      // Cada uno un milisegundo después del anterior, como en la vida real.
      prisma.tablas.mensaje![i]!.creadoEn = new Date(Date.UTC(2026, 11, 5, 12, 0, 0, i));
    }
    prisma.tablas.mensaje![0]!.creadoEn = new Date(Date.UTC(2026, 11, 5, 12, 0, 0, 0));
    const primera = await conversaciones.abrir(T1, CUENTAS.doc1, r.conversacionId);
    expect(primera.mensajes).toHaveLength(50);
    expect(primera.hayMas).toBe(true);
    expect(primera.mensajes[0]!.cuerpo).toBe('m070');
    expect(primera.mensajes[49]!.cuerpo).toBe('m119');
    const segunda = await conversaciones.abrir(T1, CUENTAS.doc1, r.conversacionId, { antes: primera.mensajes[0]!.id });
    expect(segunda.mensajes[0]!.cuerpo).toBe('m020');
    expect(segunda.mensajes[49]!.cuerpo).toBe('m069');
    expect(segunda.hayMas).toBe(true);
    const tercera = await conversaciones.abrir(T1, CUENTAS.doc1, r.conversacionId, { antes: segunda.mensajes[0]!.id });
    expect(tercera.mensajes).toHaveLength(20);
    expect(tercera.hayMas).toBe(false);
    await expect(conversaciones.abrir(T1, CUENTAS.doc1, r.conversacionId, { antes: 'ajeno' })).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('aislamiento', () => {
  it('ninguna consulta ni escritura sale sin tenantId', async () => {
    const { conversaciones, prisma } = armar();
    const r = await conversaciones.iniciar(T1, CUENTAS.doc1, { contraparteId: 'tu1', cuerpo: 'Hola' });
    const m = await conversaciones.enviar(T1, CUENTAS.ut1, r.conversacionId, { cuerpo: 'Respuesta' });
    await conversaciones.contactos(T1, CUENTAS.doc1);
    await conversaciones.contactos(T1, CUENTAS.ut1);
    await conversaciones.lista(T1, CUENTAS.doc1);
    await conversaciones.lista(T1, CUENTAS.ut1);
    await conversaciones.resumen(T1, CUENTAS.ut1);
    await conversaciones.abrir(T1, CUENTAS.doc1, r.conversacionId);
    await conversaciones.marcarLeido(T1, CUENTAS.doc1, r.conversacionId);
    await conversaciones.marcarLeido(T1, CUENTAS.ut1, r.conversacionId);
    await conversaciones.ocultarMensaje(T1, CUENTAS.doc1, r.conversacionId, m.id);
    await conversaciones.ocultar(T1, CUENTAS.doc1, r.conversacionId);
    await conversaciones.reportar(T1, CUENTAS.ut1, r.conversacionId, { descripcion: 'x' });
    await conversaciones.iniciar(T1, CUENTAS.ut2, { contraparteId: 'u-doc2', cuerpo: 'Hola' });
    expect(llamadasSinTenant(prisma)).toEqual([]);
  });
});
