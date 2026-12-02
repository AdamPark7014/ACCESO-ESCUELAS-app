import { promedioDeAlumno, revisarPesos, type NotaLibro, type TareaLibro } from './libro';

const AHORA = new Date('2026-12-02T16:00:00Z');
const antes = new Date('2026-11-20T05:59:00Z');
const despues = new Date('2026-12-20T05:59:00Z');
const cats = [
  { id: 'tar', nombre: 'Tareas', peso: 40 },
  { id: 'exa', nombre: 'Exámenes', peso: 60 },
];
const t = (
  id: string,
  categoriaId: string | null,
  venceEn: Date | null = antes,
  puntos: number | null = null,
): TareaLibro => ({
  id,
  categoriaId,
  puntos,
  venceEn,
});
const n = (calificacion: number | null, extra: Partial<NotaLibro> = {}): NotaLibro => ({
  calificacion,
  exenta: false,
  entregada: calificacion !== null,
  ...extra,
});

describe('promedioDeAlumno', () => {
  it('pondera por categoría', () => {
    const r = promedioDeAlumno(
      cats,
      [t('t1', 'tar'), t('t2', 'tar'), t('e1', 'exa')],
      new Map([
        ['t1', n(100)],
        ['t2', n(80)],
        ['e1', n(70)],
      ]),
      AHORA,
    );
    expect(r.porCategoria.find((c) => c.categoriaId === 'tar')?.promedio).toBe(90);
    expect(r.total).toBe(78); // 90 * 0.4 + 70 * 0.6
  });

  it('una vencida sin entrega cuenta 0; una que aún no vence no cuenta', () => {
    const r = promedioDeAlumno(
      cats,
      [t('t1', 'tar'), t('t2', 'tar'), t('t3', 'tar', despues)],
      new Map([['t1', n(100)]]),
      AHORA,
    );
    expect(r.porCategoria.find((c) => c.categoriaId === 'tar')?.promedio).toBe(50);
  });

  it('una exenta no cuenta, aunque esté vencida', () => {
    const r = promedioDeAlumno(
      cats,
      [t('t1', 'tar'), t('t2', 'tar')],
      new Map([
        ['t1', n(80)],
        ['t2', n(null, { exenta: true })],
      ]),
      AHORA,
    );
    expect(r.porCategoria.find((c) => c.categoriaId === 'tar')?.promedio).toBe(80);
  });

  it('sin exámenes todavía, el total sale solo de tareas (no reprueba por omisión)', () => {
    const r = promedioDeAlumno(
      cats,
      [t('t1', 'tar'), t('e1', 'exa', despues)],
      new Map([['t1', n(85)]]),
      AHORA,
    );
    expect(r.total).toBe(85);
  });

  it('los puntos pesan dentro de la categoría', () => {
    const r = promedioDeAlumno(
      [],
      [t('chica', null, antes, 10), t('grande', null, antes, 30)],
      new Map([
        ['chica', n(100)],
        ['grande', n(60)],
      ]),
      AHORA,
    );
    expect(r.total).toBe(70);
  });

  it('la prórroga evita que una tarea cuente 0 antes de tiempo', () => {
    const r = promedioDeAlumno(
      [],
      [t('t1', null)],
      new Map([['t1', n(null, { entregada: false, venceEnPropio: despues })]]),
      AHORA,
    );
    expect(r.total).toBeNull();
  });
});

describe('revisarPesos', () => {
  it('acepta hasta 100 y rechaza lo que se pasa o es cero', () => {
    expect(revisarPesos([40, 60])).toBeNull();
    expect(revisarPesos([40, 30])).toBeNull();
    expect(revisarPesos([60, 60])).toContain('120');
    expect(revisarPesos([0, 50])).not.toBeNull();
  });
});
