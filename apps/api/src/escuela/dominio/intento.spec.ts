import { calificacionQueCuenta, puedeEnviarIntento, tipoAceptado, type ReglasTarea } from './intento';

const d = (s: string) => new Date(s);
const base: ReglasTarea = {
  abreEn: d('2026-12-01T14:00:00Z'),
  venceEn: d('2026-12-03T05:59:00Z'),
  cierraEn: null,
  intentosMax: 2,
  aceptaTarde: false,
};

describe('puedeEnviarIntento', () => {
  it('antes de abrir no se acepta', () => {
    expect(puedeEnviarIntento(base, 0, d('2026-12-01T13:00:00Z'))).toEqual({ permitido: false, motivo: 'AUN_NO_ABRE' });
  });

  it('a tiempo: primer intento, queda uno', () => {
    expect(puedeEnviarIntento(base, 0, d('2026-12-02T20:00:00Z'))).toEqual({
      permitido: true,
      tarde: false,
      numero: 1,
      restantes: 1,
    });
  });

  it('sin intentos restantes se rechaza', () => {
    expect(puedeEnviarIntento(base, 2, d('2026-12-02T20:00:00Z'))).toEqual({ permitido: false, motivo: 'SIN_INTENTOS' });
  });

  it('un intento devuelto no gasta el límite, pero sí el número', () => {
    // intentosMax 1 (lo de siempre) y el único intento devuelto: puede mandar el 2.
    expect(puedeEnviarIntento({ ...base, intentosMax: 1 }, 1, d('2026-12-02T20:00:00Z'), null, 1)).toEqual({
      permitido: true,
      tarde: false,
      numero: 2,
      restantes: 0,
    });
    // Sin devolver, el mismo caso se rechaza.
    expect(puedeEnviarIntento({ ...base, intentosMax: 1 }, 1, d('2026-12-02T20:00:00Z'))).toEqual({
      permitido: false,
      motivo: 'SIN_INTENTOS',
    });
  });

  it('si no acepta tarde, cierra al vencer', () => {
    expect(puedeEnviarIntento(base, 0, d('2026-12-03T06:00:00Z'))).toEqual({ permitido: false, motivo: 'CERRADA' });
  });

  it('si acepta tarde y no tiene cierre, entra marcada como tarde', () => {
    const v = puedeEnviarIntento({ ...base, aceptaTarde: true }, 0, d('2026-12-05T00:00:00Z'));
    expect(v).toMatchObject({ permitido: true, tarde: true });
  });

  it('con cierre, después del cierre ya no entra ni tarde', () => {
    const t = { ...base, aceptaTarde: true, cierraEn: d('2026-12-04T05:59:00Z') };
    expect(puedeEnviarIntento(t, 0, d('2026-12-04T06:00:00Z'))).toEqual({ permitido: false, motivo: 'CERRADA' });
  });

  it('una prórroga corre el vencimiento y el cierre, y suma intentos', () => {
    const t = { ...base, aceptaTarde: true, cierraEn: d('2026-12-04T05:59:00Z') };
    const prorroga = { venceEn: d('2026-12-06T05:59:00Z'), intentosExtra: 1 };
    expect(puedeEnviarIntento(t, 2, d('2026-12-05T20:00:00Z'), prorroga)).toMatchObject({
      permitido: true,
      tarde: false,
      numero: 3,
      restantes: 0,
    });
  });

  it('sin límite de intentos, restantes es null', () => {
    expect(puedeEnviarIntento({ ...base, intentosMax: null }, 7, d('2026-12-02T20:00:00Z'))).toMatchObject({
      permitido: true,
      restantes: null,
    });
  });
});

describe('calificacionQueCuenta', () => {
  it('último, mejor y promedio, ignorando intentos sin calificar', () => {
    expect(calificacionQueCuenta([7, null, 9, 8], 'ULTIMO')).toBe(8);
    expect(calificacionQueCuenta([7, null, 9, 8], 'MEJOR')).toBe(9);
    expect(calificacionQueCuenta([7, 9, 8], 'PROMEDIO')).toBe(8);
    expect(calificacionQueCuenta([null], 'MEJOR')).toBeNull();
  });
});

describe('tipoAceptado', () => {
  const bytes = (...xs: (number | string)[]) =>
    Uint8Array.from(xs.flatMap((x) => (typeof x === 'string' ? [...x].map((c) => c.charCodeAt(0)) : [x])));

  it('reconoce PDF, JPG y PNG por sus primeros bytes', () => {
    expect(tipoAceptado(bytes('%PDF-1.7'), 'tarea.pdf')).toBe('application/pdf');
    expect(tipoAceptado(bytes(0xff, 0xd8, 0xff, 0xe0), 'foto.jpg')).toBe('image/jpeg');
    expect(tipoAceptado(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), 'x.png')).toBe('image/png');
  });

  it('un ejecutable renombrado a .pdf se rechaza', () => {
    expect(tipoAceptado(bytes('MZ', 0x90, 0x00), 'tarea.pdf')).toBeNull();
  });

  it('un zip solo pasa si es Word, Excel o PowerPoint', () => {
    const docx = bytes(0x50, 0x4b, 0x03, 0x04, '[Content_Types].xml', 'word/document.xml');
    expect(tipoAceptado(docx, 'ensayo.docx')).toContain('wordprocessingml');
    expect(tipoAceptado(docx, 'juego.zip')).toBeNull();
    // Un zip cualquiera renombrado a .docx ya no pasa.
    expect(tipoAceptado(bytes(0x50, 0x4b, 0x03, 0x04, 'juego.exe'), 'tarea.docx')).toBeNull();
  });
});
