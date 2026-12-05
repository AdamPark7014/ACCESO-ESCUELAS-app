import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { alumnoVeSuBoleta } from '@escuela/dominio';
import { CalificacionesService } from './calificaciones.service';
import { DocentesService } from './docentes.service';
import { PeriodosService } from './periodos.service';

/**
 * A-17: el alumno con cuenta propia abre SU boleta publicada.
 *
 * Decisión por nivel (a confirmar por Adam): preparatoria y universidad sí; preescolar, primaria y
 * secundaria no (ahí la boleta es de la familia). Solo lo suyo y solo lo publicado: la consulta lleva
 * `alumnoId` y `publicada: true` en el `where`, no se filtra después en la pantalla.
 */

const alumno = (parcial: Record<string, unknown> = {}): any => ({
  id: 'u-alumno',
  email: 'iker@x.com',
  rol: 'ALUMNO',
  tenantId: 't1',
  alumnoId: 'al-1',
  ...parcial,
});

function armar(opciones: { nivel?: string; activo?: boolean; boletas?: unknown[] } = {}) {
  const findMany = jest.fn().mockResolvedValue(
    opciones.boletas ?? [
      {
        id: 'bo-1',
        publicada: true,
        periodo: 'Parcial 1',
        alumno: { id: 'al-1', persona: { nombre: 'Iker Ruiz' }, grupo: { id: 'g1', nombre: '1er Semestre A' } },
        snapshot: [{ valor: 90 }, { valor: 80 }],
      },
    ],
  );
  const alumnoFindFirst = jest.fn().mockResolvedValue(
    opciones.activo === false ? null : { id: 'al-1', nivel: opciones.nivel ?? 'PREPARATORIA' },
  );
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
    ['PREPARATORIA', true],
    ['UNIVERSIDAD', true],
    ['SECUNDARIA', false],
    ['PRIMARIA', false],
    ['PREESCOLAR', false],
    [null, false],
    [undefined, false],
  ])('%s → %s', (nivel, esperado) => {
    expect(alumnoVeSuBoleta(nivel as string | null | undefined)).toBe(esperado);
  });
});

describe('CalificacionesService.listarBoletas — el alumno', () => {
  it.each(['PREPARATORIA', 'UNIVERSIDAD'])('en %s ve sus boletas publicadas, con promedio y con su grupo', async (nivel) => {
    const { svc, findMany } = armar({ nivel });

    const lista = await svc.listarBoletas('t1', alumno());

    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id: 'bo-1', promedio: 85, materias: 2 });
    expect((lista[0] as any).alumno.grupo).toEqual({ id: 'g1', nombre: '1er Semestre A' });
    // La restricción va en la consulta: su alumno, publicada y de su plantel. Nunca «todas y se filtra».
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1', publicada: true, alumnoId: 'al-1' } }),
    );
  });

  it.each(['PRIMARIA', 'SECUNDARIA', 'PREESCOLAR'])('en %s es un 403 que dice que la ve su familia', async (nivel) => {
    const { svc, findMany } = armar({ nivel });

    const err: ForbiddenException = await svc.listarBoletas('t1', alumno()).catch((e) => e);

    expect(err).toBeInstanceOf(ForbiddenException);
    expect(JSON.stringify(err.getResponse())).toContain('BOLETA_DE_LA_FAMILIA');
    expect(findMany).not.toHaveBeenCalled();
  });

  it('pedir la boleta de otro alumno (el `alumnoId` de la consulta) es un 403', async () => {
    const { svc, findMany } = armar();
    await expect(svc.listarBoletas('t1', alumno(), 'al-compañero')).rejects.toBeInstanceOf(ForbiddenException);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('pedir la suya por id funciona', async () => {
    const { svc } = armar();
    await expect(svc.listarBoletas('t1', alumno(), 'al-1')).resolves.toHaveLength(1);
  });

  it('una cuenta sin ficha de alumno ligada no ve nada', async () => {
    const { svc } = armar();
    await expect(svc.listarBoletas('t1', alumno({ alumnoId: undefined }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('un alumno dado de baja o de otro plantel es un 404', async () => {
    const { svc } = armar({ activo: false });
    await expect(svc.listarBoletas('t1', alumno())).rejects.toBeInstanceOf(NotFoundException);
  });
});
