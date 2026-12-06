import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  ESCALA_DE_BOLETA,
  NIVELES_ESCOLARES,
  alumnoVeSuBoleta,
  gradoDeGrupo,
  presentacionDeBoleta,
} from '@escuela/dominio';
import {
  CALIFICACION_APROBATORIA,
  CALIFICACION_MAXIMA,
  CALIFICACION_MINIMA,
} from './dominio/boleta';
import { CalificacionesService } from './calificaciones.service';
import { DocentesService } from './docentes.service';
import { PeriodosService } from './periodos.service';

/**
 * A-17: el alumno con cuenta propia abre SU boleta publicada, **en todos los niveles**.
 *
 * Decisión de Adam (tarjeta del 05-12-2026, 19:59 UTC): «Todos los niveles». Antes la ven solo preparatoria y
 * universidad y los menores recibían un 403 `BOLETA_DE_LA_FAMILIA`; ese 403 ya no existe. Lo que no cambia: solo
 * lo suyo y solo lo publicado. La consulta lleva `alumnoId` y `publicada: true` en el `where`, no se filtra
 * después en la pantalla, y aquí se prueba **con datos de varios alumnos y varios niveles**, no con un mock que
 * devuelve lo que se le antoja.
 */

const alumno = (parcial: Record<string, unknown> = {}): any => ({
  id: 'u-alumno',
  email: 'alumno@x.com',
  rol: 'ALUMNO',
  tenantId: 't1',
  alumnoId: 'al-PRIMARIA',
  ...parcial,
});

/** Un alumno por nivel, con su grupo, más un compañero del mismo nivel y uno de otro plantel. */
const GRUPO_DE: Record<string, { id: string; nombre: string; grado: number | null }> = {
  PREESCOLAR: { id: 'g-pre', nombre: 'Kínder 2 A', grado: 2 },
  PRIMARIA: { id: 'g-pri', nombre: '2o Primaria A', grado: null },
  SECUNDARIA: { id: 'g-sec', nombre: '1o Secundaria A', grado: 1 },
  PREPARATORIA: { id: 'g-prep', nombre: '1er Semestre A', grado: 1 },
  UNIVERSIDAD: { id: 'g-uni', nombre: 'Derecho 3er cuatrimestre', grado: 3 },
};

interface FilaBoleta {
  id: string;
  tenantId: string;
  alumnoId: string;
  publicada: boolean;
  periodo: string;
  publicadaEn: Date | null;
  cicloId: string;
  snapshot: unknown;
}

function datos() {
  const alumnos: Array<{ id: string; tenantId: string; nivel: string; activo: boolean; nombre: string }> = [];
  const boletas: FilaBoleta[] = [];
  for (const nivel of NIVELES_ESCOLARES) {
    alumnos.push({ id: `al-${nivel}`, tenantId: 't1', nivel, activo: true, nombre: `Alumno ${nivel}` });
    alumnos.push({ id: `compa-${nivel}`, tenantId: 't1', nivel, activo: true, nombre: `Compañero ${nivel}` });
    boletas.push(
      // Lo suyo: una publicada y un borrador.
      fila(`bo-${nivel}-pub`, `al-${nivel}`, true, 'Parcial 1'),
      fila(`bo-${nivel}-borrador`, `al-${nivel}`, false, 'Parcial 2'),
      // Lo del compañero de grupo: publicada, pero no es suya.
      fila(`bo-${nivel}-compa`, `compa-${nivel}`, true, 'Parcial 1'),
      // Lo de un alumno de otro plantel con el mismo id: tampoco.
      { ...fila(`bo-${nivel}-ajena`, `al-${nivel}`, true, 'Parcial 1'), tenantId: 't-otro' },
    );
  }
  // Uno cuya boleta todavía es un borrador: no tiene nada que ver.
  alumnos.push({ id: 'al-sin-publicar', tenantId: 't1', nivel: 'PRIMARIA', activo: true, nombre: 'Alumno sin publicar' });
  boletas.push(fila('bo-sin-publicar', 'al-sin-publicar', false, 'Parcial 1'));
  // Uno dado de baja (con su boleta publicada y una sesión que todavía vive) y uno que es de OTRO plantel.
  alumnos.push({ id: 'al-baja', tenantId: 't1', nivel: 'SECUNDARIA', activo: false, nombre: 'Alumno de baja' });
  boletas.push(fila('bo-baja', 'al-baja', true, 'Parcial 1'));
  alumnos.push({ id: 'al-de-otro', tenantId: 't-otro', nivel: 'PRIMARIA', activo: true, nombre: 'Alumno de otro plantel' });
  boletas.push({ ...fila('bo-de-otro', 'al-de-otro', true, 'Parcial 1'), tenantId: 't-otro' });
  return { alumnos, boletas };
}

function fila(id: string, alumnoId: string, publicada: boolean, periodo: string): FilaBoleta {
  return {
    id,
    tenantId: 't1',
    alumnoId,
    publicada,
    periodo,
    publicadaEn: publicada ? new Date('2026-12-01T00:00:00Z') : null,
    cicloId: 'ci-1',
    snapshot: [
      { cursoId: 'c1', cursoNombre: 'Matemáticas', valor: 92, comentario: '' },
      { cursoId: 'c2', cursoNombre: 'Español', valor: 78, comentario: '' },
    ],
  };
}

function armar() {
  const { alumnos, boletas } = datos();
  const findMany = jest.fn(async (args: any) => {
    const donde = args.where as Record<string, unknown>;
    const desconocidas = Object.keys(donde).filter((k) => !['tenantId', 'publicada', 'alumnoId'].includes(k));
    // Si alguien agrega otro filtro a la consulta, esta prueba tiene que aprender a leerlo.
    if (desconocidas.length > 0) throw new Error(`Filtro que la prueba no entiende: ${desconocidas.join(', ')}`);
    return boletas
      .filter((b) => b.tenantId === donde.tenantId)
      .filter((b) => (donde.publicada === undefined ? true : b.publicada === donde.publicada))
      .filter((b) => (typeof donde.alumnoId === 'string' ? b.alumnoId === donde.alumnoId : true))
      .map((b) => {
        const a = alumnos.find((x) => x.id === b.alumnoId && x.tenantId === b.tenantId)!;
        // Solo lo que la consulta pide con `include`/`select`: si el servicio deja de traer el grupo o su `grado`, la
        // prueba de abajo lo ve (un fake que devuelve todo siempre dejaría pasar ese error).
        const incluye = (args.include?.alumno?.include ?? args.include?.alumno?.select ?? {}) as Record<string, any>;
        const grupoPedido = incluye.grupo?.select as Record<string, boolean> | undefined;
        const grupo = GRUPO_DE[a.nivel] as Record<string, unknown>;
        return {
          ...b,
          alumno: {
            id: a.id,
            nivel: a.nivel,
            ...(incluye.persona ? { persona: { nombre: a.nombre } } : {}),
            ...(incluye.grupo
              ? { grupo: Object.fromEntries(Object.entries(grupo).filter(([k]) => (grupoPedido ? grupoPedido[k] === true : true))) }
              : {}),
          },
          ciclo: args.include?.ciclo ? { id: 'ci-1', nombre: '2026-2027' } : undefined,
          periodoEval: args.include?.periodoEval ? null : undefined,
        };
      });
  });
  const alumnoFindFirst = jest.fn(async (args: any) => {
    // Lee los tres filtros de verdad: si el servicio quita `tenantId` o `activo: true`, las pruebas de abajo caen.
    const { id, tenantId, activo } = args.where as { id: string; tenantId?: string; activo?: boolean };
    const a = alumnos.find(
      (x) => x.id === id && (tenantId === undefined || x.tenantId === tenantId) && (activo === undefined || x.activo === activo),
    );
    return a ? { id: a.id, nivel: a.nivel } : null;
  });
  const prisma: Record<string, any> = {
    alumno: { findFirst: alumnoFindFirst },
    boleta: { findMany },
  };
  const svc = new CalificacionesService(
    prisma as never,
    new DocentesService(prisma as never),
    new PeriodosService(prisma as never),
  );
  return { svc, findMany, alumnoFindFirst };
}

describe('alumnoVeSuBoleta — la decisión por nivel, en un solo lugar', () => {
  it.each([
    ['PREESCOLAR', true],
    ['PRIMARIA', true],
    ['SECUNDARIA', true],
    ['PREPARATORIA', true],
    ['UNIVERSIDAD', true],
    [null, false],
    [undefined, false],
    ['', false],
  ])('%s → %s', (nivel, esperado) => {
    expect(alumnoVeSuBoleta(nivel as string | null | undefined)).toBe(esperado);
  });

  it('la escala del dominio es la que valida este servidor: no se separan', () => {
    expect({
      minima: CALIFICACION_MINIMA,
      maxima: CALIFICACION_MAXIMA,
      aprobatoria: CALIFICACION_APROBATORIA,
    }).toEqual({ ...ESCALA_DE_BOLETA });
  });
});

describe('CalificacionesService.listarBoletas — el alumno de cada nivel ve solo la suya y solo la publicada', () => {
  it.each([...NIVELES_ESCOLARES])('en %s: su boleta publicada, sin el borrador, sin la del compañero y sin la de otro plantel', async (nivel) => {
    const { svc, findMany } = armar();

    const lista = await svc.listarBoletas('t1', alumno({ alumnoId: `al-${nivel}` }));

    expect(lista.map((b) => b.id)).toEqual([`bo-${nivel}-pub`]);
    expect(lista[0]).toMatchObject({ publicada: true, promedio: 85, materias: 2, aprobado: true });
    // La restricción va en la consulta: su alumno, publicada y de su plantel. Nunca «todas y se filtra».
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1', publicada: true, alumnoId: `al-${nivel}` } }),
    );
  });

  it.each([...NIVELES_ESCOLARES])('en %s ya no hay un 403 por nivel (`BOLETA_DE_LA_FAMILIA` dejó de existir)', async (nivel) => {
    const { svc } = armar();
    const resultado = await svc.listarBoletas('t1', alumno({ alumnoId: `al-${nivel}` })).catch((e) => e);
    expect(resultado).not.toBeInstanceOf(ForbiddenException);
    expect(JSON.stringify(resultado)).not.toContain('BOLETA_DE_LA_FAMILIA');
  });

  it.each([...NIVELES_ESCOLARES])('en %s trae el nivel y el grupo con su grado: con eso la pantalla elige qué versión pintar', async (nivel) => {
    const { svc } = armar();

    const [boleta] = (await svc.listarBoletas('t1', alumno({ alumnoId: `al-${nivel}` }))) as any[];

    expect(boleta.alumno.nivel).toBe(nivel);
    expect(boleta.alumno.grupo).toEqual(GRUPO_DE[nivel]);
    // Y la versión sale de esos dos datos, igual en la API y en la web (misma función del dominio).
    const version = presentacionDeBoleta(boleta.alumno.nivel, gradoDeGrupo(boleta.alumno.grupo));
    // Preescolar y la primaria de 2.º (grado leído del nombre del grupo) son visuales; de secundaria en adelante, completa.
    const esperada = { PREESCOLAR: 'VISUAL', PRIMARIA: 'VISUAL', SECUNDARIA: 'COMPLETA', PREPARATORIA: 'COMPLETA', UNIVERSIDAD: 'COMPLETA' } as const;
    expect(version).toBe(esperada[nivel]);
  });

  it('pedir la boleta de un compañero del mismo nivel (el `alumnoId` de la consulta) es un 403 y no consulta nada', async () => {
    for (const nivel of NIVELES_ESCOLARES) {
      const { svc, findMany } = armar();
      await expect(svc.listarBoletas('t1', alumno({ alumnoId: `al-${nivel}` }), `compa-${nivel}`)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(findMany).not.toHaveBeenCalled();
    }
  });

  it('del alumno solo pide nombre, nivel y grupo: ni CURP, ni familia, ni correo, ni teléfono', async () => {
    const { svc, findMany } = armar();
    await svc.listarBoletas('t1', alumno({ alumnoId: 'al-PRIMARIA' }));

    const pedido = findMany.mock.calls[0][0].include.alumno;
    // Un `select`, no un `include`: con `include` viaja la fila entera aunque se nombre algo dentro.
    expect(pedido.include).toBeUndefined();
    expect(Object.keys(pedido.select).sort()).toEqual(['grupo', 'grupoId', 'id', 'nivel', 'persona']);
    expect(pedido.select.persona).toEqual({ select: { nombre: true } });
  });

  it('pedir la suya por id funciona, también en primaria', async () => {
    const { svc } = armar();
    await expect(svc.listarBoletas('t1', alumno(), 'al-PRIMARIA')).resolves.toHaveLength(1);
  });

  it('una cuenta sin ficha de alumno ligada no ve nada', async () => {
    const { svc, findMany } = armar();
    await expect(svc.listarBoletas('t1', alumno({ alumnoId: undefined }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('la ficha se busca con su plantel y solo si está activa (`tenantId` y `activo: true` en la consulta)', async () => {
    const { svc, alumnoFindFirst } = armar();
    await svc.listarBoletas('t1', alumno({ alumnoId: 'al-PRIMARIA' }));
    expect(alumnoFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'al-PRIMARIA', tenantId: 't1', activo: true } }),
    );
  });

  it('un alumno dado de baja, con la sesión todavía viva, es un 404 y no consulta boletas (aunque tenga una publicada)', async () => {
    const { svc, findMany } = armar();
    await expect(svc.listarBoletas('t1', alumno({ alumnoId: 'al-baja' }))).rejects.toBeInstanceOf(NotFoundException);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('una cuenta cuya ficha es de OTRO plantel es un 404, entrando por la ruta de cualquiera de los dos', async () => {
    // La ficha es de t-otro y la cuenta llega por la ruta de t1: no se encuentra en t1.
    const porT1 = armar();
    await expect(porT1.svc.listarBoletas('t1', alumno({ alumnoId: 'al-de-otro' }))).rejects.toBeInstanceOf(NotFoundException);
    expect(porT1.findMany).not.toHaveBeenCalled();
    // Y una ficha de t1 por la ruta de t-otro tampoco aparece.
    const porOtro = armar();
    await expect(porOtro.svc.listarBoletas('t-otro', alumno({ tenantId: 't-otro', alumnoId: 'al-PRIMARIA' }))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(porOtro.findMany).not.toHaveBeenCalled();
  });

  it('un alumno con la boleta todavía en borrador recibe una lista vacía, no un error', async () => {
    const { svc, findMany } = armar();
    await expect(svc.listarBoletas('t1', alumno({ alumnoId: 'al-sin-publicar' }))).resolves.toEqual([]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1', publicada: true, alumnoId: 'al-sin-publicar' } }),
    );
  });
});
