import {
  armarResumenDiario,
  claveResumenDiario,
  cuandoEs,
  renglonDelHijo,
  siguienteDiaDeClases,
  type HijoParaResumen,
} from './resumen-diario';

const hijo = (x: Partial<HijoParaResumen> = {}): HijoParaResumen => ({
  nombre: 'Sofía',
  entrada: '07:21',
  salida: '14:05',
  clasesConLista: 6,
  clasesAsistidas: 6,
  faltasEn: [],
  tareasParaManana: [{ materia: 'Matemáticas' }, { materia: 'Ciencias' }, { materia: 'Inglés' }],
  calificacionesNuevas: [{ materia: 'Historia', valor: 9, puntos: null }],
  ...x,
});

describe('siguienteDiaDeClases', () => {
  it('de lunes a martes', () => {
    expect(siguienteDiaDeClases('2026-12-07')).toBe('2026-12-08');
  });

  it('de viernes a lunes', () => {
    expect(siguienteDiaDeClases('2026-12-11')).toBe('2026-12-14');
  });

  it('salta un festivo', () => {
    expect(siguienteDiaDeClases('2026-12-11', (f) => f === '2026-12-14')).toBe('2026-12-15');
  });
});

describe('cuandoEs', () => {
  it('mañana, o el día por su nombre', () => {
    expect(cuandoEs('2026-12-07', '2026-12-08')).toBe('mañana');
    expect(cuandoEs('2026-12-11', '2026-12-14')).toBe('el lunes');
  });
});

describe('renglonDelHijo', () => {
  it('el día completo en una línea', () => {
    expect(renglonDelHijo(hijo(), 'mañana')).toBe(
      'Sofía: entró 07:21, salió 14:05; asistió a 6 de 6 clases; mañana entrega 3 tareas (Matemáticas, Ciencias, Inglés); nueva calificación: Historia 9.',
    );
  });

  it('dice en qué materias tiene falta', () => {
    const r = renglonDelHijo(hijo({ clasesAsistidas: 5, faltasEn: ['Matemáticas'] }), 'mañana');
    expect(r).toContain('asistió a 5 de 6 clases (falta en Matemáticas)');
  });

  it('sin entrada lo dice con las mismas palabras que el resto de la plataforma', () => {
    expect(renglonDelHijo(hijo({ entrada: null, salida: null }), 'mañana')).toContain('sin registro de entrada');
  });

  it('sin tareas lo dice en vez de callarlo', () => {
    expect(renglonDelHijo(hijo({ tareasParaManana: [] }), 'el lunes')).toContain('nada por entregar el lunes');
  });

  it('puntos de la tarea y tope de tres calificaciones', () => {
    const r = renglonDelHijo(
      hijo({
        calificacionesNuevas: [
          { materia: 'Historia', valor: 18, puntos: 20 },
          { materia: 'Física', valor: 8.5, puntos: null },
          { materia: 'Inglés', valor: 10, puntos: null },
          { materia: 'Arte', valor: 9, puntos: null },
        ],
      }),
      'mañana',
    );
    expect(r).toContain('calificaciones nuevas: Historia 18 de 20, Física 8.5, Inglés 10 y 1 más');
  });

  it('sin lista de clases no inventa «0 de 0»', () => {
    expect(renglonDelHijo(hijo({ clasesConLista: 0, clasesAsistidas: 0 }), 'mañana')).not.toContain('clases');
  });
});

describe('armarResumenDiario', () => {
  it('un hijo: el título lo nombra', () => {
    const r = armarResumenDiario([hijo()], '2026-12-07', '2026-12-08');
    expect(r?.titulo).toBe('El día de Sofía');
    expect(r?.cuerpo).not.toMatch(/\n/);
  });

  it('varios hijos, separados por « · »', () => {
    const r = armarResumenDiario([hijo(), hijo({ nombre: 'Mateo' })], '2026-12-07', '2026-12-08');
    expect(r?.titulo).toBe('El día de tus hijos');
    expect(r?.cuerpo.split(' · ')).toHaveLength(2);
  });

  it('nada que contar de ningún hijo: no se manda', () => {
    const vacio = hijo({ entrada: null, salida: null, clasesConLista: 0, clasesAsistidas: 0, tareasParaManana: [], calificacionesNuevas: [] });
    expect(armarResumenDiario([vacio], '2026-12-07', '2026-12-08')).toBeNull();
  });

  it('clave estable por tutor y día', () => {
    expect(claveResumenDiario('t1', '2026-12-07')).toBe('resumen:t1:2026-12-07');
  });
});
