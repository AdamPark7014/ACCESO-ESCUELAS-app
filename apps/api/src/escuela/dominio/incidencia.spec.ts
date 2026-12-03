import { avisoParaFamilia, normalizarIncidencia, puedeVerIncidencia, siguienteEstado } from './incidencia';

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
