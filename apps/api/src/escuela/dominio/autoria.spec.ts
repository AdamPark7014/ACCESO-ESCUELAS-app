import {
  fragmentosPegados,
  idsParaAdelgazar,
  limpiarPreguntas,
  preguntasDesdeTexto,
  resumirRedaccion,
  tutorDisponible,
  type Instantanea,
} from './autoria';

const t = (iso: string) => new Date(iso);
const foto = (en: string, over: Partial<Instantanea> = {}): Instantanea => ({
  en: t(en),
  texto: '',
  tecleados: 50,
  pegados: 0,
  pegado: null,
  ...over,
});

const PEGADO =
  'El Porfiriato, que abarcó de 1876 a 1911, se caracterizó por un notable crecimiento económico impulsado por la inversión extranjera.';

describe('resumirRedaccion', () => {
  it('cuenta sesiones, minutos activos, borradores y bloques pegados', () => {
    const r = resumirRedaccion([
      foto('2026-12-12T18:00:00Z'),
      foto('2026-12-12T18:02:00Z'),
      foto('2026-12-12T18:04:00Z', { pegados: PEGADO.length, tecleados: 0, pegado: PEGADO }),
      foto('2026-12-12T18:06:00Z'),
      // Pausa de 3 horas: otra sesión.
      foto('2026-12-12T21:06:00Z'),
      foto('2026-12-12T21:10:00Z'),
      // Un pegado chico (una palabra) no cuenta como bloque.
      foto('2026-12-12T21:11:00Z', { pegados: 9, pegado: 'Porfirio ' }),
    ]);
    expect(r.sesiones).toBe(2);
    expect(r.minutosEscribiendo).toBe(2 + 2 + 2 + 4 + 1);
    expect(r.borradores).toBe(7);
    expect(r.bloquesPegados).toBe(1);
    expect(r.palabrasPegadas).toBe(20);
    expect(r.caracteresPegados).toBe(PEGADO.length + 9);
    expect(r.linea.map((l) => l.tipo)).toEqual(['escritura', 'pegado', 'escritura', 'escritura']);
  });

  it('sin fotos devuelve ceros', () => {
    const r = resumirRedaccion([]);
    expect(r).toMatchObject({ sesiones: 0, minutosEscribiendo: 0, borradores: 0, primeraEn: null, linea: [] });
  });
});

describe('fragmentosPegados', () => {
  it('resalta el bloque pegado que sigue en la entrega, aun con saltos de línea distintos', () => {
    const final = `Para entender la Revolución hay que mirar el campo.\n\n${PEGADO.replace('extranjera.', '\nextranjera.')} Por otro lado…`;
    const r = fragmentosPegados(final, [foto('2026-12-12T18:04:00Z', { pegado: PEGADO })]);
    expect(r).toHaveLength(1);
    expect(final.slice(r[0].inicio, r[0].fin).replace(/\s+/g, ' ')).toBe(PEGADO);
  });

  it('si el alumno reescribió el bloque, ya no se resalta', () => {
    expect(fragmentosPegados('Todo lo escribí yo de nuevo.', [foto('2026-12-12T18:04:00Z', { pegado: PEGADO })])).toEqual([]);
  });
});

describe('idsParaAdelgazar', () => {
  it('bajo el tope no borra; sobre el tope borra viejas alternas y nunca las de pegado', () => {
    const fotos = Array.from({ length: 10 }, (_, k) => ({
      ...foto(`2026-12-12T18:${String(k).padStart(2, '0')}:00Z`),
      id: `f${k}`,
      pegado: k === 1 ? PEGADO : null,
    }));
    expect(idsParaAdelgazar(fotos, 10)).toEqual([]);
    const borrar = idsParaAdelgazar(fotos, 7);
    expect(borrar).toHaveLength(3);
    expect(borrar).not.toContain('f1');
    expect(borrar).not.toContain('f0');
    expect(borrar).not.toContain('f9');
  });
});

describe('preguntas de la defensa oral sin IA', () => {
  it('saca tres preguntas del propio texto', () => {
    const texto =
      'Para entender por qué estalló la Revolución hay que mirar primero el campo. ' +
      'A principios del siglo XX la mayoría de las tierras estaba en manos de muy pocas familias. ' +
      'Los peones vivían endeudados en las tiendas de raya y nadie podía irse de la hacienda. ' +
      'Díaz se reelegía una y otra vez y cuando Madero quiso competir lo metieron a la cárcel.';
    const p = preguntasDesdeTexto(texto);
    expect(p).toHaveLength(3);
    expect(p.every((x) => x.includes('«'))).toBe(true);
    expect(p.join(' ')).toMatch(/tiendas de raya|Madero/);
  });

  it('con un texto vacío o muy corto da preguntas generales', () => {
    expect(preguntasDesdeTexto('')).toHaveLength(3);
    expect(preguntasDesdeTexto('Hola.')).toHaveLength(3);
  });

  it('limpia lo que llega de la IA o del maestro', () => {
    expect(limpiarPreguntas(['  ¿Qué era una tienda de raya?  ', '', 'corta', 7])).toEqual(['¿Qué era una tienda de raya?']);
    expect(limpiarPreguntas('no')).toEqual([]);
  });
});

describe('tutor', () => {
  it('solo cuando la regla permite algo de IA', () => {
    expect(tutorDisponible(null)).toBe(false);
    expect(tutorDisponible('SIN_IA')).toBe(false);
    expect(tutorDisponible('IDEAS')).toBe(true);
    expect(tutorDisponible('LIBRE')).toBe(true);
  });
});
