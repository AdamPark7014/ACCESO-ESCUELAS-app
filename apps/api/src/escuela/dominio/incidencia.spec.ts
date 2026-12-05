import {
  avisoParaFamilia,
  esIncidenciaDisciplinaria,
  normalizarIncidencia,
  permisosSobreIncidencia,
  puedeVerIncidencia,
  siguienteEstado,
} from './incidencia';

const ahora = new Date('2026-12-02T18:00:00Z');
const base = {
  alumnoId: 'a1',
  tipo: 'conducta',
  gravedad: 'moderada',
  ocurrioEn: '2026-12-02T15:30:00Z',
  lugar: 'Patio',
  descripcion: 'Empujó a un compañero en la fila del recreo.',
  medidas: 'Se habló con él.',
};

describe('normalizarIncidencia', () => {
  it('acepta un reporte completo y normaliza tipo y gravedad', () => {
    const r = normalizarIncidencia(base, ahora);
    expect(r.ok && r.datos.tipo).toBe('CONDUCTA');
    expect(r.ok && r.datos.gravedad).toBe('MODERADA');
  });

  it('no acepta fechas futuras ni de hace más de 30 días', () => {
    expect(normalizarIncidencia({ ...base, ocurrioEn: '2026-12-03T10:00:00Z' }, ahora).ok).toBe(false);
    expect(normalizarIncidencia({ ...base, ocurrioEn: '2026-10-01T10:00:00Z' }, ahora).ok).toBe(false);
  });

  it('exige una descripción de verdad y junta los errores', () => {
    const r = normalizarIncidencia({ alumnoId: '', tipo: 'pelea', gravedad: 'x', descripcion: 'mal' }, ahora);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.length).toBe(5);
  });
});

describe('puedeVerIncidencia', () => {
  const i = { alumnoId: 'a1', reportadaPorId: 'doc1', avisadaEn: null as Date | null };
  it('disciplina ve todas; el maestro solo las suyas', () => {
    expect(puedeVerIncidencia({ tipo: 'DISCIPLINA' }, i)).toBe(true);
    expect(puedeVerIncidencia({ tipo: 'DOCENTE', usuarioId: 'doc1' }, i)).toBe(true);
    expect(puedeVerIncidencia({ tipo: 'DOCENTE', usuarioId: 'doc2' }, i)).toBe(false);
  });
  it('la familia solo ve las de sus hijos y solo cuando se le avisó', () => {
    expect(puedeVerIncidencia({ tipo: 'TUTOR', alumnoIds: ['a1'] }, i)).toBe(false);
    const avisada = { ...i, avisadaEn: ahora };
    expect(puedeVerIncidencia({ tipo: 'TUTOR', alumnoIds: ['a1'] }, avisada)).toBe(true);
    expect(puedeVerIncidencia({ tipo: 'TUTOR', alumnoIds: ['a2'] }, avisada)).toBe(false);
  });
});

describe('siguienteEstado', () => {
  it('seguimiento con nota; cierre con explicación; cerrada no se mueve', () => {
    expect(siguienteEstado('ABIERTA', 'SEGUIMIENTO', 'Se citó a los papás.')).toEqual({ ok: true, estado: 'EN_SEGUIMIENTO' });
    expect(siguienteEstado('ABIERTA', 'SEGUIMIENTO', '  ').ok).toBe(false);
    expect(siguienteEstado('EN_SEGUIMIENTO', 'CERRAR', 'corto').ok).toBe(false);
    expect(siguienteEstado('EN_SEGUIMIENTO', 'CERRAR', 'Se acordó con la familia y se disculpó.')).toEqual({ ok: true, estado: 'CERRADA' });
    expect(siguienteEstado('CERRADA', 'SEGUIMIENTO', 'otra nota').ok).toBe(false);
  });
});

describe('avisoParaFamilia', () => {
  it('no lleva la descripción, solo el nombre de pila y la fecha', () => {
    const a = avisoParaFamilia('Ana Ruiz López', '2 de diciembre');
    expect(a.titulo).toBe('Reporte de la escuela sobre Ana');
    expect(a.cuerpo).toContain('2 de diciembre');
    expect(a.cuerpo).not.toMatch(/Ruiz|empuj/i);
  });
});

/* Decisión de Adam, 05-12-2026 (c): orientación abre y sigue sus propios casos y no cierra los de disciplina. */
describe('orientación: qué puede hacer con una incidencia (c)', () => {
  const ORI = { tipo: 'ORIENTACION' as const, usuarioId: 'ori1' };
  const caso = (over: Partial<{ tipo: string; reportadaPorId: string | null; estado: string }> = {}) => ({
    alumnoId: 'a1',
    reportadaPorId: 'ori1' as string | null,
    avisadaEn: null as Date | null,
    enteradoEn: null as Date | null,
    estado: 'ABIERTA',
    tipo: 'ACADEMICA',
    ...over,
  });

  it('conducta, acoso y daño material son de disciplina; académica, salud y otra, de orientación', () => {
    for (const t of ['CONDUCTA', 'ACOSO', 'DANO_MATERIAL']) expect(esIncidenciaDisciplinaria(t)).toBe(true);
    for (const t of ['ACADEMICA', 'SALUD', 'OTRA']) expect(esIncidenciaDisciplinaria(t)).toBe(false);
  });

  it('ve todas, igual que antes', () => {
    expect(puedeVerIncidencia(ORI, caso({ reportadaPorId: 'otro' }))).toBe(true);
  });

  it('da seguimiento a las suyas, no a las de otro', () => {
    expect(permisosSobreIncidencia(ORI, caso()).seguimiento).toBe(true);
    expect(permisosSobreIncidencia(ORI, caso({ reportadaPorId: 'prefecto' })).seguimiento).toBe(false);
    expect(permisosSobreIncidencia(ORI, caso({ estado: 'CERRADA' })).seguimiento).toBe(false);
  });

  it('cierra las suyas de orientación, nunca una de disciplina aunque la haya abierto ella', () => {
    expect(permisosSobreIncidencia(ORI, caso({ tipo: 'SALUD' })).cerrar).toBe(true);
    for (const tipo of ['CONDUCTA', 'ACOSO', 'DANO_MATERIAL']) {
      expect(permisosSobreIncidencia(ORI, caso({ tipo })).cerrar).toBe(false);
    }
    expect(permisosSobreIncidencia(ORI, caso({ tipo: 'SALUD', reportadaPorId: 'prefecto' })).cerrar).toBe(false);
  });

  it('no avisa a la familia: eso sigue siendo de prefectura y dirección', () => {
    expect(permisosSobreIncidencia(ORI, caso()).avisar).toBe(false);
    expect(permisosSobreIncidencia({ tipo: 'DISCIPLINA' }, caso()).avisar).toBe(true);
  });

  it('prefectura y dirección siguen igual: cierran, siguen y avisan todo', () => {
    const p = permisosSobreIncidencia({ tipo: 'DISCIPLINA' }, caso({ tipo: 'CONDUCTA', reportadaPorId: 'doc1' }));
    expect(p).toEqual({ seguimiento: true, cerrar: true, avisar: true, enterado: false });
  });

  it('el maestro sigue solo lo suyo y no cierra; la familia solo marca enterado', () => {
    expect(permisosSobreIncidencia({ tipo: 'DOCENTE', usuarioId: 'doc1' }, caso({ reportadaPorId: 'doc1' }))).toEqual({
      seguimiento: true,
      cerrar: false,
      avisar: false,
      enterado: false,
    });
    expect(permisosSobreIncidencia({ tipo: 'TUTOR', alumnoIds: ['a1'] }, caso()).enterado).toBe(true);
  });
});
