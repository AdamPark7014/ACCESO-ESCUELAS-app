import { loQueSigue, type TareaParaSeguir } from './lo-que-sigue';

const ZONA = 'America/Mexico_City';
// Martes 2 de diciembre de 2026, 10:00 en Puebla (16:00 UTC).
const AHORA = new Date('2026-12-02T16:00:00Z');

const tarea = (over: Partial<TareaParaSeguir>): TareaParaSeguir => ({
  id: 'ta',
  titulo: 'Tarea',
  curso: 'Matemáticas',
  venceEn: null,
  abreEn: null,
  cierraEn: null,
  aceptaTarde: true,
  tipoEntrega: 'AMBOS',
  entregada: false,
  calificacion: null,
  calificadaEn: null,
  ...over,
});

describe('loQueSigue', () => {
  it('reparte en vencida, hoy y pronto con el día del colegio', () => {
    const r = loQueSigue(
      [
        // 23:59 de hoy en Puebla = 05:59 UTC de mañana: sigue siendo «hoy».
        tarea({ id: 'hoy', venceEn: new Date('2026-12-03T05:59:00Z') }),
        tarea({ id: 'pronto', venceEn: new Date('2026-12-05T05:59:00Z') }),
        tarea({ id: 'vencida', venceEn: new Date('2026-12-01T05:59:00Z') }),
        tarea({ id: 'lejana', venceEn: new Date('2026-12-30T05:59:00Z') }),
      ],
      AHORA,
      ZONA,
    );
    expect(r.hoy.map((t) => t.tareaId)).toEqual(['hoy']);
    expect(r.pronto.map((t) => t.tareaId)).toEqual(['pronto']);
    expect(r.vencidas.map((t) => t.tareaId)).toEqual(['vencida']);
    expect([...r.hoy, ...r.pronto, ...r.vencidas].some((t) => t.tareaId === 'lejana')).toBe(false);
  });

  it('lo entregado no aparece como pendiente', () => {
    const r = loQueSigue(
      [tarea({ venceEn: new Date('2026-12-03T05:59:00Z'), entregada: true })],
      AHORA,
      ZONA,
    );
    expect(r.hoy).toEqual([]);
  });

  it('lo que todavía no abre no aparece', () => {
    const r = loQueSigue(
      [
        tarea({
          abreEn: new Date('2026-12-04T14:00:00Z'),
          venceEn: new Date('2026-12-05T05:59:00Z'),
        }),
      ],
      AHORA,
      ZONA,
    );
    expect(r.pronto).toEqual([]);
  });

  it('una vencida dice hasta cuándo se acepta tarde, o que ya no', () => {
    const r = loQueSigue(
      [
        tarea({
          id: 'abierta',
          venceEn: new Date('2026-12-01T05:59:00Z'),
          cierraEn: new Date('2026-12-04T05:59:00Z'),
        }),
        tarea({ id: 'cerrada', venceEn: new Date('2026-12-01T05:59:00Z'), aceptaTarde: false }),
      ],
      AHORA,
      ZONA,
    );
    expect(r.vencidas.find((t) => t.tareaId === 'abierta')?.aceptaHasta).toBe(
      '2026-12-04T05:59:00.000Z',
    );
    expect(r.vencidas.find((t) => t.tareaId === 'cerrada')).toMatchObject({ seAcepta: false, aceptaHasta: null });
  });

  it('la prórroga del alumno cuenta', () => {
    const r = loQueSigue(
      [
        tarea({
          venceEn: new Date('2026-12-01T05:59:00Z'),
          venceEnPropio: new Date('2026-12-03T05:59:00Z'),
        }),
      ],
      AHORA,
      ZONA,
    );
    expect(r.hoy).toHaveLength(1);
    expect(r.vencidas).toHaveLength(0);
  });

  it('calificaciones de las últimas dos semanas, la más nueva primero', () => {
    const r = loQueSigue(
      [
        tarea({
          id: 'a',
          entregada: true,
          calificacion: 9,
          calificadaEn: new Date('2026-11-30T12:00:00Z'),
        }),
        tarea({
          id: 'b',
          entregada: true,
          calificacion: 8,
          calificadaEn: new Date('2026-12-01T12:00:00Z'),
        }),
        tarea({
          id: 'vieja',
          entregada: true,
          calificacion: 7,
          calificadaEn: new Date('2026-11-01T12:00:00Z'),
        }),
      ],
      AHORA,
      ZONA,
    );
    expect(r.recientes.map((t) => t.tareaId)).toEqual(['b', 'a']);
  });

  it('la prórroga también corre el cierre de la entrega tarde', () => {
    // Vence el 1, cierra el 4, prórroga al 8: el 9 todavía se acepta hasta el 11.
    const r = loQueSigue(
      [
        tarea({
          venceEn: new Date('2026-12-01T05:59:00Z'),
          cierraEn: new Date('2026-12-04T05:59:00Z'),
          venceEnPropio: new Date('2026-12-08T05:59:00Z'),
        }),
      ],
      new Date('2026-12-09T16:00:00Z'),
      ZONA,
    );
    expect(r.vencidas[0]).toMatchObject({ seAcepta: true, aceptaHasta: '2026-12-11T05:59:00.000Z' });
  });

  it('una devuelta vuelve a ser pendiente y una exenta no lo es', () => {
    const r = loQueSigue(
      [
        tarea({ id: 'dev', venceEn: new Date('2026-12-05T05:59:00Z'), entregada: true, devuelta: true }),
        tarea({ id: 'exe', venceEn: new Date('2026-12-05T05:59:00Z'), exenta: true }),
      ],
      AHORA,
      ZONA,
    );
    expect(r.pronto.map((t) => t.tareaId)).toEqual(['dev']);
    expect(r.pronto[0].devuelta).toBe(true);
  });

  it('ofrece el envío solo si la API lo va a aceptar: intentos, devueltos y prórroga', () => {
    const vence = new Date('2026-12-05T05:59:00Z');
    const r = loQueSigue(
      [
        // Devuelta con intentosMax 1: el devuelto no cuenta, se puede corregir.
        tarea({ id: 'dev', venceEn: vence, entregada: true, devuelta: true, intentosUsados: 1, intentosDevueltos: 1, intentosMax: 1, observacionDevuelta: 'Falta la portada' }),
        // Devuelta pero ya sin intentos (2 usados, 1 devuelto, máximo 1): no se ofrece.
        tarea({ id: 'sin', venceEn: vence, entregada: true, devuelta: true, intentosUsados: 2, intentosDevueltos: 1, intentosMax: 1 }),
        // Lo mismo con un intento extra de prórroga: sí se ofrece.
        tarea({ id: 'extra', venceEn: vence, entregada: true, devuelta: true, intentosUsados: 2, intentosDevueltos: 1, intentosMax: 1, intentosExtra: 1 }),
      ],
      AHORA,
      ZONA,
    );
    const por = Object.fromEntries(r.pronto.map((t) => [t.tareaId, t]));
    expect(por.dev.seAcepta).toBe(true);
    expect(por.dev.restantes).toBe(0);
    expect(por.dev.observacion).toBe('Falta la portada');
    expect(por.sin.seAcepta).toBe(false);
    expect(por.extra.seAcepta).toBe(true);
  });
});

describe('loQueSigue — el curso de cada tarea', () => {
  it('lo que sigue y lo calificado llevan el cursoId para abrir la tarea exacta', () => {
    const r = loQueSigue(
      [
        tarea({ id: 'pend', cursoId: 'c-1', venceEn: new Date('2026-12-03T05:59:00Z') }),
        tarea({
          id: 'cal',
          cursoId: 'c-2',
          entregada: true,
          calificacion: 90,
          calificadaEn: new Date('2026-12-01T16:00:00Z'),
        }),
      ],
      AHORA,
      ZONA,
    );
    expect(r.hoy[0].cursoId).toBe('c-1');
    expect(r.recientes[0].cursoId).toBe('c-2');
  });

  it('sin cursoId (otro productor) la forma no cambia', () => {
    const r = loQueSigue([tarea({ venceEn: new Date('2026-12-03T05:59:00Z') })], AHORA, ZONA);
    expect('cursoId' in r.hoy[0]).toBe(false);
  });
});
