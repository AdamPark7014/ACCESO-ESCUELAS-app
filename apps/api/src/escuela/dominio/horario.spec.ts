import { choques, diaDeLaSemana, normalizarBloque, puedePasarLista, resumenPorMateria, seEnciman } from './horario';

describe('horario', () => {
  it('valida el bloque y junta los errores', () => {
    expect(normalizarBloque({ cursoId: 'c', dia: 1, inicio: '08:00', fin: '08:50' }).ok).toBe(true);
    const r = normalizarBloque({ cursoId: '', dia: 8, inicio: '8:00', fin: '25:00' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.length).toBe(4);
    expect(normalizarBloque({ cursoId: 'c', dia: 1, inicio: '09:00', fin: '08:00' }).ok).toBe(false);
    expect(normalizarBloque({ cursoId: 'c', dia: 1, inicio: '09:00', fin: '09:05' }).ok).toBe(false);
  });

  it('terminar y empezar a la misma hora no es choque', () => {
    expect(seEnciman({ inicio: '08:00', fin: '08:50' }, { inicio: '08:50', fin: '09:40' })).toBe(false);
    expect(seEnciman({ inicio: '08:00', fin: '08:50' }, { inicio: '08:49', fin: '09:40' })).toBe(true);
  });

  it('choca el mismo grupo o el mismo maestro, no otro grupo con otro maestro', () => {
    const existentes = [
      { id: 'b1', dia: 1, inicio: '08:00', fin: '08:50', grupoId: 'g1', docenteIds: ['d1'], materia: 'Español' },
      { id: 'b2', dia: 1, inicio: '08:00', fin: '08:50', grupoId: 'g2', docenteIds: ['d2'], materia: 'Historia' },
    ];
    expect(choques({ dia: 1, inicio: '08:30', fin: '09:20', grupoId: 'g1', docenteIds: ['d3'] }, existentes)).toEqual([
      'El grupo ya tiene Español de 08:00 a 08:50.',
    ]);
    expect(choques({ dia: 1, inicio: '08:30', fin: '09:20', grupoId: 'g3', docenteIds: ['d2'] }, existentes)).toEqual([
      'El maestro ya da Historia en otro grupo de 08:00 a 08:50.',
    ]);
    expect(choques({ dia: 1, inicio: '08:30', fin: '09:20', grupoId: 'g3', docenteIds: ['d3'] }, existentes)).toEqual([]);
    expect(choques({ dia: 2, inicio: '08:00', fin: '08:50', grupoId: 'g1', docenteIds: ['d1'] }, existentes)).toEqual([]);
  });

  it('pase: nunca futuro; el maestro hasta 7 días atrás; dirección cuando sea', () => {
    expect(puedePasarLista('2026-12-03', '2026-12-02', false).ok).toBe(false);
    expect(puedePasarLista('2026-11-25', '2026-12-02', true).ok).toBe(true);
    expect(puedePasarLista('2026-11-24', '2026-12-02', true).ok).toBe(false);
    expect(puedePasarLista('2026-10-01', '2026-12-02', false).ok).toBe(true);
    expect(puedePasarLista('2-12-2026', '2026-12-02', false).ok).toBe(false);
  });

  it('día ISO y resumen por materia', () => {
    expect(diaDeLaSemana('2026-12-07')).toBe(1);
    expect(diaDeLaSemana('2026-12-06')).toBe(7);
    const r = resumenPorMateria([
      { cursoId: 'a', materia: 'Español', estado: 'FALTA' },
      { cursoId: 'a', materia: 'Español', estado: 'PRESENTE' },
      { cursoId: 'b', materia: 'Historia', estado: 'RETARDO' },
    ]);
    expect(r[0]).toEqual({ cursoId: 'a', materia: 'Español', clases: 2, faltas: 1, retardos: 0, justificadas: 0 });
  });
});
