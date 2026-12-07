import {
  claveAlertaFaltaAClase,
  claveAvisoFaltaAClase,
  entradaYSalida,
  estadoEnPuerta,
  horaEnZona,
  redactarFaltaConEntrada,
  sugerenciaDePase,
  type PasoDelDia,
} from './puerta-y-clase';

const h = (iso: string) => new Date(iso);
const paso = (iso: string, sentido: PasoDelDia['sentido'], exitoso = true): PasoDelDia => ({
  ocurrioEn: h(iso),
  sentido,
  exitoso,
});

describe('estadoEnPuerta', () => {
  it('sin pasos: SIN_ENTRADA', () => {
    expect(estadoEnPuerta([], h('2026-12-07T16:00:00Z'))).toBe('SIN_ENTRADA');
  });

  it('una entrada antes del momento: DENTRO', () => {
    expect(estadoEnPuerta([paso('2026-12-07T13:20:00Z', 'ENTRADA')], h('2026-12-07T16:00:00Z'))).toBe('DENTRO');
  });

  it('entrada y luego salida antes de la clase: SALIO (no es una pinta)', () => {
    const pasos = [paso('2026-12-07T13:20:00Z', 'ENTRADA'), paso('2026-12-07T15:00:00Z', 'SALIDA')];
    expect(estadoEnPuerta(pasos, h('2026-12-07T16:00:00Z'))).toBe('SALIO');
  });

  it('ignora los pasos posteriores al momento del pase', () => {
    const pasos = [paso('2026-12-07T13:20:00Z', 'ENTRADA'), paso('2026-12-07T19:00:00Z', 'SALIDA')];
    expect(estadoEnPuerta(pasos, h('2026-12-07T16:00:00Z'))).toBe('DENTRO');
  });

  it('ignora los pasos fallidos (rostro rechazado)', () => {
    expect(estadoEnPuerta([paso('2026-12-07T13:20:00Z', 'ENTRADA', false)], h('2026-12-07T16:00:00Z'))).toBe('SIN_ENTRADA');
  });

  it('un solo paso sin sentido cuenta como entrada', () => {
    expect(estadoEnPuerta([paso('2026-12-07T13:20:00Z', 'DESCONOCIDO')], h('2026-12-07T16:00:00Z'))).toBe('DENTRO');
  });

  it('un paso sin sentido después de otro es INCIERTO: ante la duda no se avisa', () => {
    const pasos = [paso('2026-12-07T13:20:00Z', 'DESCONOCIDO'), paso('2026-12-07T15:00:00Z', 'DESCONOCIDO')];
    expect(estadoEnPuerta(pasos, h('2026-12-07T16:00:00Z'))).toBe('INCIERTO');
  });

  it('no depende del orden en que llegan los pasos', () => {
    const pasos = [paso('2026-12-07T15:00:00Z', 'SALIDA'), paso('2026-12-07T13:20:00Z', 'ENTRADA')];
    expect(estadoEnPuerta(pasos, h('2026-12-07T16:00:00Z'))).toBe('SALIO');
  });
});

describe('entradaYSalida', () => {
  it('primera entrada y última salida', () => {
    const r = entradaYSalida([
      paso('2026-12-07T20:05:00Z', 'SALIDA'),
      paso('2026-12-07T13:21:00Z', 'ENTRADA'),
      paso('2026-12-07T17:00:00Z', 'SALIDA'),
      paso('2026-12-07T17:30:00Z', 'ENTRADA'),
    ]);
    expect(r.entrada?.toISOString()).toBe('2026-12-07T13:21:00.000Z');
    expect(r.salida?.toISOString()).toBe('2026-12-07T20:05:00.000Z');
  });

  it('sin sentido en el lector: el último de dos o más pasos es la salida', () => {
    const r = entradaYSalida([paso('2026-12-07T13:21:00Z', 'DESCONOCIDO'), paso('2026-12-07T20:05:00Z', 'DESCONOCIDO')]);
    expect(r.entrada?.toISOString()).toBe('2026-12-07T13:21:00.000Z');
    expect(r.salida?.toISOString()).toBe('2026-12-07T20:05:00.000Z');
  });

  it('sin pasos: nada', () => {
    expect(entradaYSalida([])).toEqual({ entrada: null, salida: null });
  });
});

describe('sugerenciaDePase', () => {
  it('dentro → presente, sin entrada → falta', () => {
    expect(sugerenciaDePase('DENTRO')).toBe('PRESENTE');
    expect(sugerenciaDePase('SIN_ENTRADA')).toBe('FALTA');
  });

  it('salió o incierto: no sugiere, decide el maestro', () => {
    expect(sugerenciaDePase('SALIO')).toBeNull();
    expect(sugerenciaDePase('INCIERTO')).toBeNull();
  });
});

describe('claves y texto', () => {
  it('la alerta es una por alumno, materia y día; el aviso además por tutor', () => {
    expect(claveAlertaFaltaAClase('a1', 'c1', '2026-12-07')).toBe('falta-clase:a1:c1:2026-12-07');
    expect(claveAvisoFaltaAClase('t1', 'a1', 'c1', '2026-12-07')).toBe('falta-clase:t1:a1:c1:2026-12-07');
  });

  it('hora local de la CDMX', () => {
    expect(horaEnZona(h('2026-12-07T13:21:00Z'), 'America/Mexico_City')).toBe('07:21');
  });

  it('el aviso dice a qué hora entró y en qué clase tiene falta, en una línea', () => {
    const t = redactarFaltaConEntrada({ nombre: 'Sofía', materia: 'Matemáticas', horaEntrada: '07:21' });
    expect(t.titulo).toBe('Sofía no está en su clase de Matemáticas');
    expect(t.cuerpo).toContain('entró a la escuela a las 07:21');
    expect(t.cuerpo).toContain('Matemáticas');
    expect(t.cuerpo).not.toMatch(/\n/);
    expect(t.alerta).toContain('no ha salido');
  });
});
