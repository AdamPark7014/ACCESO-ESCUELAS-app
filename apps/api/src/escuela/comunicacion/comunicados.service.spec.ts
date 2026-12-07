import { ForbiddenException, NotFoundException, UnprocessableEntityException, BadRequestException } from '@nestjs/common';
import { MENSAJE_DIRECCION_SIN_ALCANCE, MENSAJE_NO_MANDA_COMUNICADOS, ROLES_USUARIO } from '@escuela/dominio';
import type { UsuarioActual } from '../../auth/tipos';
import type { CrearComunicadoDto } from './dto';
import { llamadasSinTenant } from './pruebas/prisma-en-memoria';
import {
  CON_VIRUS,
  CUENTAS,
  DOCX,
  EXE_DISFRAZADO,
  PDF,
  PNG,
  T1,
  T2,
  aCurso,
  aGrupo,
  aNivel,
  aPlantel,
  aPrograma,
  armar,
  usuario,
} from './pruebas/escenario';

/* ══════════════════════════════════════════════════════════════════════════
   Comunicados (decisión de Adam por tarjeta, 05-12-2026 19:59 UTC): quién manda a qué, a quién llega,
   adjuntos con el filtro de las entregas, acuses «Enterado» y que nadie lea lo que no es suyo.
   Los datos son los de `pruebas/escenario.ts`: dos colegios, varias direcciones, maestras y familias.
   ══════════════════════════════════════════════════════════════════════════ */

const dto = (parcial: Partial<CrearComunicadoDto> & { destinos: string }): CrearComunicadoDto => ({
  titulo: 'Junta de padres',
  cuerpo: 'El viernes a las 8:00 en el patio.',
  pideConfirmacion: false,
  ...parcial,
});

describe('quién manda a qué destino', () => {
  type Caso = [string, UsuarioActual, string, 'si' | 'no'];
  const CASOS: Caso[] = [
    // Administración y rectoría: todo el plantel.
    ['ADMIN → plantel', CUENTAS.adm, aPlantel(), 'si'],
    ['ADMIN → nivel', CUENTAS.adm, aNivel('SECUNDARIA'), 'si'],
    ['ADMIN → carrera', CUENTAS.adm, aPrograma('isc'), 'si'],
    ['RECTOR (entra como dirección) → plantel', CUENTAS.rector, aPlantel(), 'si'],
    // Dirección con nivel (Primaria): el plantel entero (decisión de Adam, 06-12-2026) y, de lo demás, solo lo suyo.
    ['dirección de Primaria → su nivel', CUENTAS.dirPrim, aNivel('PRIMARIA'), 'si'],
    ['dirección de Primaria → un grupo de su nivel', CUENTAS.dirPrim, aGrupo('g3a'), 'si'],
    ['dirección de Primaria → un curso de su nivel', CUENTAS.dirPrim, aCurso('c2'), 'si'],
    ['dirección de Primaria → el plantel', CUENTAS.dirPrim, aPlantel(), 'si'],
    ['dirección de ISC → el plantel', CUENTAS.dirIsc, aPlantel(), 'si'],
    ['dirección sin asignación → el plantel', CUENTAS.dirSin, aPlantel(), 'no'],
    ['dirección de Primaria → otro nivel', CUENTAS.dirPrim, aNivel('SECUNDARIA'), 'no'],
    ['dirección de Primaria → un grupo de otro nivel', CUENTAS.dirPrim, aGrupo('g1s'), 'no'],
    ['dirección de Primaria → una carrera', CUENTAS.dirPrim, aPrograma('isc'), 'no'],
    // Dirección con carrera (ISC).
    ['dirección de ISC → su carrera', CUENTAS.dirIsc, aPrograma('isc'), 'si'],
    ['dirección de ISC → un grupo de su carrera', CUENTAS.dirIsc, aGrupo('gisc'), 'si'],
    ['dirección de ISC → un grupo de Primaria', CUENTAS.dirIsc, aGrupo('g3a'), 'no'],
    ['dirección de ISC → un nivel que no es suyo', CUENTAS.dirIsc, aNivel('PRIMARIA'), 'no'],
    // Dirección sin asignación: falla cerrado.
    ['dirección sin asignación → su "nivel"', CUENTAS.dirSin, aNivel('PRIMARIA'), 'no'],
    ['dirección sin asignación → un grupo', CUENTAS.dirSin, aGrupo('g3a'), 'no'],
    // Maestras: solo lo que atienden hoy.
    ['maestra → el grupo de su curso', CUENTAS.doc1, aGrupo('g3a'), 'si'],
    ['maestra → su curso', CUENTAS.doc1, aCurso('c1'), 'si'],
    ['maestra → un grupo que no atiende', CUENTAS.doc1, aGrupo('g4b'), 'no'],
    ['maestra → un curso de otra', CUENTAS.doc1, aCurso('c2'), 'no'],
    ['maestra → un nivel', CUENTAS.doc1, aNivel('PRIMARIA'), 'no'],
    ['maestra → el plantel', CUENTAS.doc1, aPlantel(), 'no'],
    ['maestra → el curso que ya dejó de dar (vencido ayer)', CUENTAS.doc2, aCurso('c1'), 'no'],
    ['maestra → el grupo del curso que ya dejó de dar', CUENTAS.doc2, aGrupo('g3a'), 'no'],
    ['maestra titular de grupo → su grupo', CUENTAS.doc3, aGrupo('g1s'), 'si'],
    ['maestra sin cursos ni grupo → cualquiera', CUENTAS.docSin, aGrupo('g3a'), 'no'],
  ];

  it.each(CASOS)('%s: %s', async (_, quien, destinos, esperado) => {
    const { comunicados, prisma } = armar();
    const intento = comunicados.crear(T1, quien, dto({ destinos }), []);
    if (esperado === 'si') {
      await expect(intento).resolves.toMatchObject({ destinatarios: { total: expect.any(Number) } });
      expect(prisma.fila('comunicado')).toHaveLength(1);
    } else {
      await expect(intento).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.fila('comunicado')).toHaveLength(0);
      expect(prisma.fila('notificacion')).toHaveLength(0);
    }
  });

  it('la dirección sin asignación recibe el motivo que dice qué hacer, no un 403 mudo', async () => {
    const { comunicados } = armar();
    await expect(comunicados.crear(T1, CUENTAS.dirSin, dto({ destinos: aGrupo('g3a') }), [])).rejects.toThrow(
      MENSAJE_DIRECCION_SIN_ALCANCE,
    );
  });

  it('los 14 roles: solo administración, dirección, rectoría y maestra mandan; el resto recibe 403 sin escribir nada', async () => {
    const mandan: string[] = [];
    for (const rol of ROLES_USUARIO) {
      const { comunicados, prisma } = armar();
      const quien = usuario(`u-${rol}`, rol, { tutorId: 'tu1', alumnoId: 'a1' });
      try {
        await comunicados.crear(T1, quien, dto({ destinos: aPlantel() }), []);
        mandan.push(rol);
        expect(prisma.fila('comunicado')).toHaveLength(1);
      } catch (e) {
        expect(e).toBeInstanceOf(ForbiddenException);
        expect(prisma.fila('comunicado')).toHaveLength(0);
      }
    }
    // El plantel entero solo lo alcanzan ADMIN y RECTOR; DIRECTOR y DOCENTE llegan hasta su recorte.
    expect(mandan).toEqual(['ADMIN', 'RECTOR']);
    for (const rol of ['CAJA', 'PREFECTO', 'RECEPCION', 'OPERADOR', 'ORIENTADOR', 'CONTROL_ESCOLAR', 'DIRECTOR_ACADEMICO', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN'] as const) {
      const { comunicados } = armar();
      await expect(
        comunicados.crear(T1, usuario(`u-${rol}`, rol), dto({ destinos: aGrupo('g3a') }), []),
      ).rejects.toThrow(MENSAJE_NO_MANDA_COMUNICADOS);
    }
  });

  it('un destino que es de otro colegio no existe para este: nada se escribe', async () => {
    const { comunicados, prisma } = armar();
    await expect(comunicados.crear(T1, CUENTAS.adm, dto({ destinos: aGrupo('gx') }), [])).rejects.toThrow(
      'Ese grupo no existe en este colegio.',
    );
    await expect(comunicados.crear(T1, CUENTAS.adm, dto({ destinos: aCurso('cx') }), [])).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    // Y al revés: la administración del otro colegio no alcanza los grupos de este.
    await expect(comunicados.crear(T2, CUENTAS.adm2, dto({ destinos: aGrupo('g3a') }), [])).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(prisma.fila('comunicado')).toHaveLength(0);
  });
});

describe('a quién llega', () => {
  it('a los tutores de los alumnos ACTIVOS del grupo (uno por familia) y a los alumnos con cuenta', async () => {
    const { comunicados, prisma } = armar();
    const r = await comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a'), pideConfirmacion: true }), []);
    // g3a: Ana y Luis (Marta es mamá de los dos y cuenta una vez), el papá de Ana sin cuenta, y la cuenta de Ana.
    // La baja (a6) y su tutora no reciben nada.
    expect(r.destinatarios).toEqual({ familias: 2, alumnos: 1, total: 3 });
    const filas = prisma.fila('destinatarioComunicado');
    expect(filas.map((f) => f.tutorId ?? f.alumnoId).sort()).toEqual(['a1', 'tu1', 'tu6']);
    expect(filas.some((f) => f.tutorId === 'tu5')).toBe(false);
    expect(prisma.fila('destinoComunicado')).toMatchObject([{ tipo: 'GRUPO', etiqueta: 'Grupo 3.º A', grupoId: 'g3a' }]);
  });

  it('un nivel llega a todos sus grupos y una carrera, a los de la carrera', async () => {
    const a = armar();
    const primaria = await a.comunicados.crear(T1, CUENTAS.adm, dto({ destinos: aNivel('PRIMARIA') }), []);
    expect(primaria.destinatarios.familias).toBe(3); // tu1, tu6 (g3a) y tu2 (g4b)
    const b = armar();
    const isc = await b.comunicados.crear(T1, CUENTAS.dirIsc, dto({ destinos: aPrograma('isc') }), []);
    expect(isc.destinatarios).toEqual({ familias: 1, alumnos: 1, total: 2 });
  });

  it('el plantel completo llega a todas las familias del colegio y a ninguna del otro', async () => {
    const { comunicados, prisma } = armar();
    const r = await comunicados.crear(T1, CUENTAS.adm, dto({ destinos: aPlantel() }), []);
    expect(r.destinatarios).toEqual({ familias: 5, alumnos: 2, total: 7 });
    expect(prisma.fila('destinatarioComunicado').some((f) => f.tutorId === 'tux')).toBe(false);
  });

  it('varios destinos que se traslapan no repiten a nadie', async () => {
    const { comunicados } = armar();
    const destinos = JSON.stringify([{ tipo: 'NIVEL', nivel: 'PRIMARIA' }, { tipo: 'GRUPO', grupoId: 'g3a' }, { tipo: 'CURSO', cursoId: 'c1' }]);
    const r = await comunicados.crear(T1, CUENTAS.adm, dto({ destinos }), []);
    expect(r.destinatarios.familias).toBe(3);
  });

  it('un destino sin familias se rechaza en vez de mandar a nadie', async () => {
    const { comunicados, prisma } = armar();
    prisma.tablas.alumno = prisma.fila('alumno').map((a) => (a.grupoId === 'g1s' ? { ...a, activo: false } : a));
    await expect(comunicados.crear(T1, CUENTAS.doc3, dto({ destinos: aGrupo('g1s') }), [])).rejects.toThrow('No se mandó nada');
    expect(prisma.fila('comunicado')).toHaveLength(0);
  });

  it('encola un aviso por tutor y por alumno con cuenta, una sola vez cada uno, que lleva al comunicado exacto', async () => {
    const { comunicados, prisma, avisos } = armar();
    const r = await comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a'), pideConfirmacion: true }), []);
    const filas = prisma.fila('notificacion');
    expect(filas).toHaveLength(3);
    expect(filas.every((n) => n.tipo === 'COMUNICADO' && n.comunicadoId === r.id && n.tenantId === T1)).toBe(true);
    expect(filas.filter((n) => n.tutorId).length).toBe(2);
    expect(filas.filter((n) => n.alumnoDestinoId).length).toBe(1);
    expect(filas.every((n) => !(n.tutorId && n.alumnoDestinoId))).toBe(true);
    expect(new Set(filas.map((n) => n.claveUnica)).size).toBe(3);
    expect(String(filas[0]!.cuerpo)).toContain('Enterado');
    // La lista de avisos de la familia trae el destino exacto, para que el aviso abra el comunicado.
    const deMarta = await avisos.listarDeTutor(T1, 'tu1');
    expect(deMarta[0]).toMatchObject({ tipo: 'COMUNICADO', destino: { tipo: 'COMUNICADO', comunicadoId: r.id } });
  });

  it('un fallo al encolar los avisos no tumba el comunicado, que ya se ve en la bandeja', async () => {
    const { comunicados, prisma } = armar();
    prisma.fallos.set('notificacion.createMany', new Error('cola caída'));
    const r = await comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a') }), []);
    expect(r.avisos.fallo).toBe(true);
    expect((await comunicados.bandeja(T1, CUENTAS.ut1)).total).toBe(1);
  });
});

describe('qué se puede escribir y adjuntar', () => {
  it('el título y el comunicado son obligatorios, con tope de tamaño', async () => {
    const { comunicados, prisma } = armar();
    await expect(comunicados.crear(T1, CUENTAS.adm, dto({ titulo: '   ', destinos: aPlantel() }), [])).rejects.toThrow('título');
    await expect(comunicados.crear(T1, CUENTAS.adm, dto({ cuerpo: '', destinos: aPlantel() }), [])).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(prisma.fila('comunicado')).toHaveLength(0);
  });

  it('los destinos mal formados o vacíos se rechazan con un mensaje, no con un 500', async () => {
    const { comunicados } = armar();
    await expect(comunicados.crear(T1, CUENTAS.adm, dto({ destinos: 'no es json' }), [])).rejects.toBeInstanceOf(BadRequestException);
    await expect(comunicados.crear(T1, CUENTAS.adm, dto({ destinos: '[]' }), [])).rejects.toThrow('Elige a quién');
    await expect(comunicados.crear(T1, CUENTAS.adm, dto({ destinos: '[{"tipo":"MARTE"}]' }), [])).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(comunicados.crear(T1, CUENTAS.adm, dto({ destinos: '[{"tipo":"GRUPO"}]' }), [])).rejects.toThrow('incompleto');
    const muchos = JSON.stringify(Array.from({ length: 21 }, (_, i) => ({ tipo: 'GRUPO', grupoId: `g${i}` })));
    await expect(comunicados.crear(T1, CUENTAS.adm, dto({ destinos: muchos }), [])).rejects.toThrow('hasta 20');
  });

  it('un PDF y una imagen entran, cifrados, con su ficha, y se pueden descargar', async () => {
    const { comunicados, prisma, almacen } = armar();
    const r = await comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a') }), [PDF(), PNG()]);
    expect(r.adjuntos).toBe(2);
    const adj = prisma.fila('adjuntoComunicado');
    expect(adj).toHaveLength(2);
    expect(adj.map((a) => a.tipo).sort()).toEqual(['application/pdf', 'image/png']);
    expect(adj.every((a) => String(a.llave).startsWith(`comunicados/${T1}/`) && String(a.sha256).length === 64)).toBe(true);
    expect(almacen.guardados.size).toBe(2);
    const d = await comunicados.descargarAdjunto(T1, CUENTAS.ut1, r.id, String(adj[0]!.id));
    expect(d.datos.length).toBeGreaterThan(0);
  });

  it('un Word, un ejecutable con nombre de PDF o más de cinco archivos se rechazan antes de guardar nada', async () => {
    for (const [archivos, mensaje] of [
      [[DOCX()], 'no es un PDF ni una imagen'],
      [[EXE_DISFRAZADO()], 'no es un tipo aceptado|no es un PDF'],
      [[PDF('1.pdf'), PDF('2.pdf'), PDF('3.pdf'), PDF('4.pdf'), PDF('5.pdf'), PDF('6.pdf')], 'hasta 5 adjuntos'],
    ] as const) {
      const { comunicados, prisma, almacen } = armar();
      await expect(comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a') }), [...archivos])).rejects.toThrow(new RegExp(mensaje));
      expect(prisma.fila('comunicado')).toHaveLength(0);
      expect(almacen.guardados.size).toBe(0);
    }
  });

  it('un archivo con virus lo detiene el mismo filtro que las entregas y no se manda nada', async () => {
    const { comunicados, prisma, almacen, entregas } = armar();
    await expect(comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a') }), [PDF(), CON_VIRUS()])).rejects.toThrow('virus');
    expect(entregas.verificarArchivos).toHaveBeenCalled();
    expect(prisma.fila('comunicado')).toHaveLength(0);
    expect(almacen.guardados.size).toBe(0);
  });

  it('si la base no acepta el comunicado, los archivos ya subidos se borran del almacén', async () => {
    const { comunicados, prisma, almacen } = armar();
    prisma.fallos.set('$transaction', new Error('base caída'));
    await expect(comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a') }), [PDF(), PNG()])).rejects.toThrow('base caída');
    expect(almacen.borrar).toHaveBeenCalledTimes(2);
    expect(almacen.guardados.size).toBe(0);
  });
});

describe('lo que ve quien manda: enviados y acuses', () => {
  async function conUnComunicado() {
    const a = armar();
    const r = await a.comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a'), pideConfirmacion: true }), []);
    return { ...a, r };
  }

  it('«Enterado» solo si el comunicado lo pidió; leer no es confirmar', async () => {
    const { comunicados, r } = await conUnComunicado();
    await comunicados.marcarLeido(T1, CUENTAS.ut1, r.id);
    await comunicados.enterado(T1, CUENTAS.ua1, r.id);
    const sin = await comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a'), pideConfirmacion: false }), []);
    await expect(comunicados.enterado(T1, CUENTAS.ut1, sin.id)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('la lista de acuses cuenta leídos, enterados y sin leer, y se filtra por estado', async () => {
    const { comunicados, r } = await conUnComunicado();
    await comunicados.marcarLeido(T1, CUENTAS.ut1, r.id); // Marta lee
    await comunicados.enterado(T1, CUENTAS.ua1, r.id); // Ana confirma sin haber abierto antes
    const todos = await comunicados.acuses(T1, CUENTAS.doc1, r.id);
    expect(todos.conteos).toEqual({ total: 3, sinLeer: 1, leidos: 2, enterados: 1, pendientesDeConfirmar: 2 });
    expect(todos.destinatarios.items).toHaveLength(3);
    const sinLeer = await comunicados.acuses(T1, CUENTAS.doc1, r.id, { estado: 'SIN_LEER' });
    expect(sinLeer.destinatarios.items.map((i) => i.nombre)).toEqual(['Papá sin cuenta']);
    const leidos = await comunicados.acuses(T1, CUENTAS.doc1, r.id, { estado: 'LEIDO' });
    expect(leidos.destinatarios.items.map((i) => i.nombre)).toEqual(['Marta López']);
    expect(leidos.destinatarios.items[0]!.detalle).toBe('Madre de Ana López, Luis López');
    const enterados = await comunicados.acuses(T1, CUENTAS.doc1, r.id, { estado: 'ENTERADO' });
    expect(enterados.destinatarios.items).toMatchObject([{ nombre: 'Ana López', tipo: 'ALUMNO', estado: 'ENTERADO' }]);
    // Confirmar es leer: el alumno que confirmó sin abrir queda también como leído.
    expect(enterados.destinatarios.items[0]!.leidoEn).not.toBeNull();
  });

  it('la dirección recortada avisa a todo el plantel, pero en sus acuses no ve quién es quién fuera de su nivel', async () => {
    const { comunicados } = armar();
    const r = await comunicados.crear(T1, CUENTAS.dirPrim, dto({ destinos: aPlantel() }), []);
    const acuses = await comunicados.acuses(T1, CUENTAS.dirPrim, r.id);
    const nombres = acuses.destinatarios.items.map((i) => i.nombre);
    // De Primaria: con nombre y de quién es mamá o papá.
    expect(nombres).toEqual(expect.arrayContaining(['Marta López', 'Pedro Pérez', 'Ana López']));
    // Secundaria y universidad: solo la fila y su estado.
    for (const ajeno of ['Rosa Ruiz', 'Sara Soto', 'Eva Soto']) expect(nombres).not.toContain(ajeno);
    expect(nombres).toEqual(expect.arrayContaining(['Familia de otro nivel', 'Alumno de otro nivel']));
    const enmascarados = acuses.destinatarios.items.filter((i) => i.nombre.endsWith('de otro nivel'));
    expect(enmascarados.every((i) => i.detalle === '')).toBe(true);
    // Los conteos cuentan a todo el plantel.
    expect(acuses.conteos.total).toBe(acuses.destinatarios.total);
    // La dirección de una carrera ve a los de su carrera (por el grupo), y a los demás no.
    const deIsc = await comunicados.crear(T1, CUENTAS.dirIsc, dto({ destinos: aPlantel() }), []);
    const deCarrera = (await comunicados.acuses(T1, CUENTAS.dirIsc, deIsc.id)).destinatarios.items.map((i) => i.nombre);
    expect(deCarrera).toEqual(expect.arrayContaining(['Sara Soto', 'Eva Soto']));
    for (const ajeno of ['Marta López', 'Rosa Ruiz', 'Ana López']) expect(deCarrera).not.toContain(ajeno);
    // Administración, sin recorte, ve a todos con nombre.
    const deAdmin = await comunicados.crear(T1, CUENTAS.adm, dto({ destinos: aPlantel() }), []);
    const vistos = (await comunicados.acuses(T1, CUENTAS.adm, deAdmin.id)).destinatarios.items.map((i) => i.nombre);
    expect(vistos).toEqual(expect.arrayContaining(['Rosa Ruiz', 'Sara Soto', 'Eva Soto']));
    expect(vistos.some((n) => n.endsWith('de otro nivel'))).toBe(false);
  });

  it('leído y enterado son idempotentes: la segunda vez no mueve la hora', async () => {
    const { comunicados, r } = await conUnComunicado();
    const a = await comunicados.marcarLeido(T1, CUENTAS.ut1, r.id, new Date('2026-12-05T10:00:00Z'));
    const b = await comunicados.marcarLeido(T1, CUENTAS.ut1, r.id, new Date('2026-12-05T11:00:00Z'));
    expect(b.leidoEn).toEqual(a.leidoEn);
    const c = await comunicados.enterado(T1, CUENTAS.ut1, r.id, new Date('2026-12-05T12:00:00Z'));
    const d = await comunicados.enterado(T1, CUENTAS.ut1, r.id, new Date('2026-12-05T13:00:00Z'));
    expect(d.enteradoEn).toEqual(c.enteradoEn);
    expect(c.leidoEn).toEqual(a.leidoEn);
  });

  it('abrir el comunicado apaga su aviso en la campana', async () => {
    const { comunicados, prisma, r } = await conUnComunicado();
    await comunicados.marcarLeido(T1, CUENTAS.ut1, r.id);
    const deMarta = prisma.fila('notificacion').find((n) => n.tutorId === 'tu1')!;
    const deTu6 = prisma.fila('notificacion').find((n) => n.tutorId === 'tu6')!;
    expect(deMarta.leidaEn).toBeTruthy();
    expect(deTu6.leidaEn ?? null).toBeNull();
  });

  it('«enviados» lista solo los míos, con conteos y los destinos como se mandaron', async () => {
    const { comunicados, r } = await conUnComunicado();
    await comunicados.crear(T1, CUENTAS.doc2, dto({ titulo: 'De la otra maestra', destinos: aGrupo('g4b') }), []);
    const mios = await comunicados.enviados(T1, CUENTAS.doc1);
    expect(mios.total).toBe(1);
    expect(mios.items[0]).toMatchObject({
      id: r.id,
      destinos: ['Grupo 3.º A'],
      conteos: { total: 3, sinLeer: 3, leidos: 0, enterados: 0, pendientesDeConfirmar: 3 },
    });
    expect((await comunicados.enviados(T1, CUENTAS.adm)).total).toBe(0);
  });

  it('el comunicado de otra persona no se abre: ni sus acuses ni su contenido (404)', async () => {
    const { comunicados, r } = await conUnComunicado();
    for (const otra of [CUENTAS.doc2, CUENTAS.adm, CUENTAS.rector]) {
      await expect(comunicados.acuses(T1, otra, r.id)).rejects.toBeInstanceOf(NotFoundException);
      await expect(comunicados.ver(T1, otra, r.id)).rejects.toBeInstanceOf(NotFoundException);
    }
    // Ni siquiera la administración de otro colegio, con el id en la mano.
    await expect(comunicados.acuses(T2, CUENTAS.adm2, r.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(comunicados.ver(T2, CUENTAS.adm2, r.id)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('lo que ve cada familia', () => {
  it('la bandeja cuenta los que piden «Enterado» y aún no lo tienen; leer no basta, confirmar sí', async () => {
    const { comunicados } = armar();
    const permiso = await comunicados.crear(T1, CUENTAS.doc1, dto({ titulo: 'Permiso de la excursión', destinos: aGrupo('g3a'), pideConfirmacion: true }), []);
    await comunicados.crear(T1, CUENTAS.doc1, dto({ titulo: 'Solo para leer', destinos: aGrupo('g3a') }), []);
    expect(await comunicados.bandeja(T1, CUENTAS.ut1)).toMatchObject({ total: 2, sinLeer: 2, porConfirmar: 1 });
    await comunicados.marcarLeido(T1, CUENTAS.ut1, permiso.id);
    expect(await comunicados.bandeja(T1, CUENTAS.ut1)).toMatchObject({ sinLeer: 1, porConfirmar: 1 });
    await comunicados.enterado(T1, CUENTAS.ut1, permiso.id);
    expect(await comunicados.bandeja(T1, CUENTAS.ut1)).toMatchObject({ porConfirmar: 0 });
    // El «Enterado» de un tutor no le quita el pendiente a otra familia del mismo grupo ni al alumno.
    expect((await comunicados.bandeja(T1, CUENTAS.ua1)).porConfirmar).toBe(1);
  });

  it('cada tutor y cada alumno ve solo los suyos; el resto no existe', async () => {
    const { comunicados } = armar();
    const g3a = await comunicados.crear(T1, CUENTAS.doc1, dto({ titulo: 'Para 3.º A', destinos: aGrupo('g3a') }), []);
    await comunicados.crear(T1, CUENTAS.doc2, dto({ titulo: 'Para 4.º B', destinos: aGrupo('g4b') }), []);
    const deMarta = await comunicados.bandeja(T1, CUENTAS.ut1);
    expect(deMarta).toMatchObject({ total: 1, sinLeer: 1, items: [{ id: g3a.id, titulo: 'Para 3.º A', autor: { etiquetaRol: 'Docente' } }] });
    expect((await comunicados.bandeja(T1, CUENTAS.ut2)).items.map((i) => i.titulo)).toEqual(['Para 4.º B']);
    expect((await comunicados.bandeja(T1, CUENTAS.ua1)).items.map((i) => i.titulo)).toEqual(['Para 3.º A']);
    expect((await comunicados.bandeja(T1, CUENTAS.ut3)).total).toBe(0);
    // El de 3.º A no lo abre la familia de 4.º B ni el alumno de otro grupo, ni lo marca como leído.
    await expect(comunicados.ver(T1, CUENTAS.ut2, g3a.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(comunicados.marcarLeido(T1, CUENTAS.ut2, g3a.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(comunicados.enterado(T1, CUENTAS.ua5, g3a.id)).rejects.toBeInstanceOf(NotFoundException);
    // Y la familia de otro colegio, mucho menos.
    await expect(comunicados.ver(T2, CUENTAS.utx, g3a.id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('el adjunto lo descargan el autor y los destinatarios; cualquier otro recibe 404', async () => {
    const { comunicados, prisma } = armar();
    const r = await comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a') }), [PDF()]);
    const adjuntoId = String(prisma.fila('adjuntoComunicado')[0]!.id);
    for (const quien of [CUENTAS.doc1, CUENTAS.ut1, CUENTAS.ua1]) {
      await expect(comunicados.descargarAdjunto(T1, quien, r.id, adjuntoId)).resolves.toMatchObject({ tipo: 'application/pdf' });
    }
    for (const quien of [CUENTAS.ut2, CUENTAS.doc2, CUENTAS.adm]) {
      await expect(comunicados.descargarAdjunto(T1, quien, r.id, adjuntoId)).rejects.toBeInstanceOf(NotFoundException);
    }
    await expect(comunicados.descargarAdjunto(T1, CUENTAS.ut1, r.id, 'no-existe')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('un adjunto que ya no coincide con su huella no se entrega', async () => {
    const { comunicados, prisma, almacen } = armar();
    const r = await comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a') }), [PDF()]);
    const a = prisma.fila('adjuntoComunicado')[0]!;
    almacen.guardados.set(String(a.llave), Buffer.from('otro contenido'));
    await expect(comunicados.descargarAdjunto(T1, CUENTAS.ut1, r.id, String(a.id))).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('una cuenta de familia sin tutor ni alumno ligado no recibe nada (403)', async () => {
    const { comunicados } = armar();
    await expect(comunicados.bandeja(T1, usuario('u-huerfana', 'TUTOR'))).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('aislamiento', () => {
  it('ninguna consulta ni escritura sale sin tenantId (los dos colegios, todos los caminos)', async () => {
    const { comunicados, prisma, avisos } = armar();
    const r = await comunicados.crear(T1, CUENTAS.doc1, dto({ destinos: aGrupo('g3a'), pideConfirmacion: true }), [PDF()]);
    await comunicados.crear(T1, CUENTAS.adm, dto({ destinos: aPlantel() }), []);
    await comunicados.destinosDisponibles(T1, CUENTAS.doc1);
    await comunicados.destinosDisponibles(T1, CUENTAS.dirPrim);
    await comunicados.destinosDisponibles(T1, CUENTAS.adm);
    await comunicados.enviados(T1, CUENTAS.doc1);
    await comunicados.acuses(T1, CUENTAS.doc1, r.id);
    await comunicados.bandeja(T1, CUENTAS.ut1);
    await comunicados.ver(T1, CUENTAS.ut1, r.id);
    await comunicados.marcarLeido(T1, CUENTAS.ut1, r.id);
    await comunicados.enterado(T1, CUENTAS.ua1, r.id);
    await comunicados.descargarAdjunto(T1, CUENTAS.ut1, r.id, String(prisma.fila('adjuntoComunicado')[0]!.id));
    await avisos.listarDeTutor(T1, 'tu1');
    expect(llamadasSinTenant(prisma)).toEqual([]);
  });

  it('la prueba sabe fallar: una consulta sin tenantId la atrapa', () => {
    const { prisma } = armar();
    // Los modelos los atiende el Proxy: se llaman como los llamaría un servicio, con `PrismaService`.
    const modelos = prisma as unknown as Record<string, { findMany(a: unknown): unknown; create(a: unknown): unknown }>;
    void modelos.comunicado!.findMany({ where: { id: 'x' } });
    void modelos.mensaje!.create({ data: { cuerpo: 'sin colegio' } });
    expect(llamadasSinTenant(prisma)).toHaveLength(2);
  });

  it('cada colegio ve solo sus destinos disponibles', async () => {
    const { comunicados } = armar();
    const t1 = await comunicados.destinosDisponibles(T1, CUENTAS.adm);
    expect(t1.grupos.map((g) => g.id).sort()).toEqual(['g1s', 'g3a', 'g4b', 'gisc']);
    const t2 = await comunicados.destinosDisponibles(T2, CUENTAS.adm2);
    expect(t2.grupos.map((g) => g.id)).toEqual(['gx']);
    expect(t2.cursos.map((c) => c.id)).toEqual(['cx']);
  });
});

describe('el selector de destinos ofrece solo lo que el cargo puede elegir', () => {
  it('administración y rectoría: todo; dirección: el plantel y su recorte; maestra: sus grupos y cursos', async () => {
    const { comunicados } = armar();
    const adm = await comunicados.destinosDisponibles(T1, CUENTAS.adm);
    expect(adm.puedePlantel).toBe(true);
    expect(adm.niveles.map((n) => n.nivel)).toEqual(['PRIMARIA', 'SECUNDARIA', 'UNIVERSIDAD']);
    expect(adm.programas).toEqual([{ id: 'isc', nombre: 'Sistemas' }]);

    const prim = await comunicados.destinosDisponibles(T1, CUENTAS.dirPrim);
    expect(prim.puedePlantel).toBe(true);
    expect(prim.niveles).toEqual([{ nivel: 'PRIMARIA', etiqueta: 'Primaria' }]);
    expect(prim.grupos.map((g) => g.id).sort()).toEqual(['g3a', 'g4b']);
    expect(prim.programas).toEqual([]);

    const isc = await comunicados.destinosDisponibles(T1, CUENTAS.dirIsc);
    expect(isc.niveles).toEqual([]);
    expect(isc.programas.map((p) => p.id)).toEqual(['isc']);
    expect(isc.grupos.map((g) => g.id)).toEqual(['gisc']);

    const sin = await comunicados.destinosDisponibles(T1, CUENTAS.dirSin);
    expect(sin).toMatchObject({ puedePlantel: false, tipos: [], grupos: [], cursos: [], niveles: [], programas: [] });

    const doc = await comunicados.destinosDisponibles(T1, CUENTAS.doc1);
    expect(doc.tipos).toEqual(['GRUPO', 'CURSO']);
    expect(doc.grupos.map((g) => g.id)).toEqual(['g3a']);
    expect(doc.cursos).toEqual([{ id: 'c1', nombre: 'Matemáticas', grupoId: 'g3a', grupoNombre: '3.º A' }]);
    // La que ya dejó de dar c1 solo ve su curso vigente.
    expect((await comunicados.destinosDisponibles(T1, CUENTAS.doc2)).cursos.map((c) => c.id)).toEqual(['c2']);
    expect((await comunicados.destinosDisponibles(T1, CUENTAS.doc3)).grupos.map((g) => g.id)).toEqual(['g1s']);
  });

  it('quien no manda comunicados no recibe ni el selector', async () => {
    const { comunicados } = armar();
    for (const quien of [CUENTAS.ut1, CUENTAS.ua1, usuario('u-caja', 'CAJA'), CUENTAS.soporte]) {
      await expect(comunicados.destinosDisponibles(T1, quien)).rejects.toBeInstanceOf(ForbiddenException);
    }
  });
});
