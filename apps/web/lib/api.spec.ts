/**
 * T0-DOCENTE-ALCANCE — el recorte de «mis cursos», probado.
 *
 * Por qué existe este archivo: el defecto que arregla no lo ve el typecheck.
 * El filtro viejo (`c.docenteUsuarioId === usuarioId`) y el nuevo (cruzar por
 * id contra lo que dice `DocenteCurso`) tienen exactamente el mismo tipo —
 * `T[] -> T[]`— y devuelven listas del mismo tamaño en el único caso que
 * alguien probó a mano: el del titular único. Divergen justo donde duele, con
 * el auxiliar, el suplente y el co-titular, y ahí no había nada que avisara.
 *
 * Las cuatro que pide el encargo están abajo con su nombre: TITULAR ve el
 * suyo, AUXILIAR ve el suyo, SUPLENTE vencido NO lo ve, y quien no da nada ve
 * una lista vacía y no una lista con el plantel entero.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  asignacionVigente,
  idsDeMisCursos,
  miPapelEnCurso,
  misCursos,
  papelEnCurso,
  type AlcanceDocente,
  type AsignacionDocente,
  type CursoQueDoy,
} from './api';

/** Un martes cualquiera a media mañana, en el plantel. */
const AHORA = new Date('2026-03-10T16:00:00.000Z');
const ANTES = new Date('2026-01-15T00:00:00.000Z');
const DESPUES = new Date('2026-05-30T00:00:00.000Z');

const YO = 'usr-elena';
const OTRO = 'usr-ramon';

function asignacion(p: Partial<AsignacionDocente> = {}): AsignacionDocente {
  return {
    id: `dc-${Math.random().toString(36).slice(2, 8)}`,
    usuarioId: YO,
    papel: 'TITULAR',
    desde: ANTES.toISOString(),
    hasta: null,
    ...p,
  };
}

function curso(id: string, p: Partial<CursoQueDoy> = {}): CursoQueDoy {
  return {
    id,
    tenantId: 'tn-1',
    grupoId: 'gr-3a',
    nombre: id,
    // Titular congelado del campo legado: en todos los casos de abajo es OTRO,
    // porque es justamente el escenario donde el filtro viejo se equivocaba.
    docenteUsuarioId: OTRO,
    materiaId: null,
    grupo: { id: 'gr-3a', nombre: '3° A', nivel: 'PRIMARIA' },
    materia: null,
    docentes: [],
    ...p,
  };
}

function alcance(cursos: CursoQueDoy[], usuarioId = YO): AlcanceDocente {
  return {
    usuarioId,
    vigenteAl: AHORA.toISOString(),
    cursos,
    total: cursos.length,
  };
}

/** Lo que hacía el cliente antes. Está aquí para poder afirmar que difiere. */
function filtroViejo<T extends { docenteUsuarioId: string | null }>(
  cursos: readonly T[],
  usuarioId: string | undefined,
): T[] {
  if (!usuarioId) return [];
  return cursos.filter((c) => c.docenteUsuarioId === usuarioId);
}

describe('asignacionVigente', () => {
  it('sin `hasta` sigue vigente', () => {
    assert.equal(asignacionVigente({ desde: ANTES.toISOString(), hasta: null }, AHORA), true);
  });

  it('con `hasta` en el futuro sigue vigente', () => {
    assert.equal(
      asignacionVigente({ desde: ANTES.toISOString(), hasta: DESPUES.toISOString() }, AHORA),
      true,
    );
  });

  it('con `hasta` vencido ya no', () => {
    assert.equal(
      asignacionVigente(
        { desde: ANTES.toISOString(), hasta: '2026-02-28T00:00:00.000Z' },
        AHORA,
      ),
      false,
    );
  });

  it('`hasta` exactamente ahora cuenta como vencida — el servidor pide `hasta > ahora`', () => {
    assert.equal(
      asignacionVigente({ desde: ANTES.toISOString(), hasta: AHORA.toISOString() }, AHORA),
      false,
    );
  });

  it('una suplencia que empieza en mayo no vale en marzo', () => {
    assert.equal(
      asignacionVigente({ desde: DESPUES.toISOString(), hasta: null }, AHORA),
      false,
    );
  });

  it('una fecha ilegible se trata como no vigente, no como permiso', () => {
    assert.equal(asignacionVigente({ desde: 'ayer por la tarde', hasta: null }, AHORA), false);
    assert.equal(
      asignacionVigente({ desde: ANTES.toISOString(), hasta: 'cuando acabe' }, AHORA),
      false,
    );
  });

  it('acepta `Date` igual que ISO', () => {
    assert.equal(asignacionVigente({ desde: ANTES, hasta: DESPUES }, AHORA), true);
  });
});

describe('papelEnCurso', () => {
  it('el titular es TITULAR', () => {
    const c = curso('c1', { docentes: [asignacion({ papel: 'TITULAR' })] });
    assert.equal(papelEnCurso(c, YO, AHORA), 'TITULAR');
  });

  it('el auxiliar es AUXILIAR, aunque el campo legado diga otro nombre', () => {
    const c = curso('c1', { docentes: [asignacion({ papel: 'AUXILIAR' })] });
    assert.equal(c.docenteUsuarioId, OTRO);
    assert.equal(papelEnCurso(c, YO, AHORA), 'AUXILIAR');
  });

  it('la suplencia vencida no da papel', () => {
    const c = curso('c1', {
      docentes: [asignacion({ papel: 'SUPLENTE', hasta: '2026-02-28T00:00:00.000Z' })],
    });
    assert.equal(papelEnCurso(c, YO, AHORA), null);
  });

  it('quien figura dos veces se etiqueta con el papel de más mando', () => {
    const c = curso('c1', {
      docentes: [asignacion({ papel: 'SUPLENTE' }), asignacion({ papel: 'TITULAR' })],
    });
    assert.equal(papelEnCurso(c, YO, AHORA), 'TITULAR');
  });

  it('las asignaciones de los colegas no cuentan', () => {
    const c = curso('c1', { docentes: [asignacion({ usuarioId: OTRO, papel: 'TITULAR' })] });
    assert.equal(papelEnCurso(c, YO, AHORA), null);
  });

  it('sin sesión no hay papel', () => {
    const c = curso('c1', { docentes: [asignacion()] });
    assert.equal(papelEnCurso(c, undefined, AHORA), null);
  });
});

describe('idsDeMisCursos', () => {
  it('sin alcance devuelve vacío — «no sé», no «ninguno»', () => {
    assert.equal(idsDeMisCursos(null).size, 0);
    assert.equal(idsDeMisCursos(undefined).size, 0);
  });

  it('devuelve los ids que mandó el servidor, sin volver a filtrarlos', () => {
    const ids = idsDeMisCursos(alcance([curso('c1'), curso('c2')]));
    assert.deepEqual([...ids].sort(), ['c1', 'c2']);
  });
});

describe('miPapelEnCurso', () => {
  it('lee el papel del curso que está en el alcance', () => {
    const a = alcance([curso('c1', { docentes: [asignacion({ papel: 'AUXILIAR' })] })]);
    assert.equal(miPapelEnCurso(a, 'c1', AHORA), 'AUXILIAR');
  });

  it('un curso que el servidor no mandó no es mío', () => {
    const a = alcance([curso('c1')]);
    assert.equal(miPapelEnCurso(a, 'c9', AHORA), null);
  });

  it('si el curso es mío pero no se puede leer el papel, se asume TITULAR', () => {
    // `papel` tiene `@default(TITULAR)` en el esquema, y la pertenencia ya la
    // afirmó el servidor al incluir el curso: no se degrada a «de otro».
    const a = alcance([curso('c1', { docentes: [] })]);
    assert.equal(miPapelEnCurso(a, 'c1', AHORA), 'TITULAR');
  });

  it('sin alcance todavía no se sabe', () => {
    assert.equal(miPapelEnCurso(null, 'c1', AHORA), null);
  });
});

describe('misCursos — los cuatro casos del encargo', () => {
  /** Lo que ve la pantalla: el plantel entero, como se lo mandan a dirección. */
  const plantel = [
    { id: 'c1', nombre: 'Matemáticas 3A', docenteUsuarioId: OTRO },
    { id: 'c2', nombre: 'Español 3A', docenteUsuarioId: YO },
    { id: 'c3', nombre: 'Historia 3A', docenteUsuarioId: OTRO },
    { id: 'c4', nombre: 'Física 6B', docenteUsuarioId: null },
  ];

  it('un TITULAR ve su curso', () => {
    const a = alcance([curso('c2', { docenteUsuarioId: YO, docentes: [asignacion()] })]);
    assert.deepEqual(
      misCursos(plantel, idsDeMisCursos(a)).map((c) => c.id),
      ['c2'],
    );
  });

  it('un AUXILIAR ve el suyo — el filtro viejo se lo borraba', () => {
    const a = alcance([curso('c1', { docentes: [asignacion({ papel: 'AUXILIAR' })] })]);
    const nuevo = misCursos(plantel, idsDeMisCursos(a));

    assert.deepEqual(nuevo.map((c) => c.id), ['c1']);
    // La regresión, escrita como tal: el criterio viejo devolvía otra cosa.
    assert.deepEqual(filtroViejo(plantel, YO).map((c) => c.id), ['c2']);
    assert.notDeepEqual(nuevo, filtroViejo(plantel, YO));
  });

  it('un SUPLENTE con `hasta` vencido NO ve el curso', () => {
    // El servidor ya no lo manda: `cursoIdsVigentes()` lo descarta en SQL. El
    // cliente no puede «recuperarlo» por su cuenta, y esa es la garantía.
    const a = alcance([]);
    assert.deepEqual(misCursos(plantel, idsDeMisCursos(a)), []);

    // Y si por lo que sea llega la fila vencida en `docentes`, tampoco etiqueta.
    const vencida = curso('c3', {
      docentes: [asignacion({ papel: 'SUPLENTE', hasta: '2026-02-28T00:00:00.000Z' })],
    });
    assert.equal(papelEnCurso(vencida, YO, AHORA), null);
  });

  it('un docente sin asignaciones ve una lista vacía, no el plantel entero', () => {
    assert.deepEqual(misCursos(plantel, idsDeMisCursos(alcance([]))), []);
    assert.deepEqual(misCursos(plantel, new Set<string>()), []);
  });

  it('un co-titular ve el curso aunque el campo legado nombre al otro', () => {
    const a = alcance([
      curso('c1', { docentes: [asignacion({ papel: 'TITULAR' })] }),
      curso('c3', { docentes: [asignacion({ papel: 'TITULAR' })] }),
    ]);
    assert.deepEqual(
      misCursos(plantel, idsDeMisCursos(a)).map((c) => c.id),
      ['c1', 'c3'],
    );
    assert.deepEqual(filtroViejo(plantel, YO).map((c) => c.id), ['c2']);
  });

  it('nunca cuela un curso que no está en el alcance', () => {
    const a = alcance([curso('c9')]);
    assert.deepEqual(misCursos(plantel, idsDeMisCursos(a)), []);
  });

  it('conserva el orden de la lista de la pantalla, no el del alcance', () => {
    const a = alcance([curso('c4'), curso('c1')]);
    assert.deepEqual(
      misCursos(plantel, idsDeMisCursos(a)).map((c) => c.id),
      ['c1', 'c4'],
    );
  });
});
