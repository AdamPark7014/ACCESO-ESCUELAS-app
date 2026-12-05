import {
  avisoBoleta,
  avisoCalificacion,
  avisoMensajeDelMaestro,
  avisoTareaNueva,
  claveAvisoBoleta,
  claveAvisoCalificacion,
  claveAvisoMensaje,
  claveAvisoTarea,
  listaDeNombres,
  nombreDePila,
  novedadDeCalificacion,
  recortar,
  VISTA_VACIA,
} from './avisos-academicos';

const ZONA = 'America/Mexico_City';

describe('texto de los avisos académicos', () => {
  it('nombra al menor por su nombre de pila', () => {
    expect(nombreDePila('Ana María López')).toBe('Ana');
    expect(nombreDePila('  ')).toBe('tu hijo');
    expect(nombreDePila(null)).toBe('tu hijo');
  });

  it('lista nombres sin repetir: Ana, Ana y Luis, Ana, Luis y Mía', () => {
    expect(listaDeNombres(['Ana López'])).toBe('Ana');
    expect(listaDeNombres(['Ana López', 'Ana Pérez'])).toBe('Ana');
    expect(listaDeNombres(['Ana López', 'Luis Pérez'])).toBe('Ana y Luis');
    expect(listaDeNombres(['Ana López', 'Luis Pérez', 'Mía Soto'])).toBe('Ana, Luis y Mía');
  });

  it('recorta a una línea y con «…» cuando se pasa', () => {
    expect(recortar('hola\n  mundo', 50)).toBe('hola mundo');
    const r = recortar('x'.repeat(200), 30);
    expect(r).toHaveLength(30);
    expect(r.endsWith('…')).toBe(true);
  });

  it('tarea nueva: un hijo, con la fecha en el día de México', () => {
    // 13-dic 05:59 UTC es el 12-dic 23:59 en México: el aviso dice 12, no 13.
    const a = avisoTareaNueva({
      alumnos: ['Ana López'],
      curso: 'Matemáticas',
      tarea: 'Fracciones',
      venceEn: new Date('2026-12-13T05:59:00Z'),
      zona: ZONA,
    });
    expect(a.titulo).toBe('Tarea nueva en Matemáticas');
    expect(a.cuerpo).toBe('Ana tiene una tarea nueva: «Fracciones». Vence el 12 de diciembre. Revísala en el portal.');
  });

  it('tarea nueva: dos hijos en el mismo grupo son un solo aviso que los nombra a los dos', () => {
    const a = avisoTareaNueva({
      alumnos: ['Ana López', 'Luis López'],
      curso: 'Español',
      tarea: 'Ensayo',
      venceEn: null,
      zona: ZONA,
    });
    expect(a.cuerpo).toBe('Ana y Luis tienen una tarea nueva: «Ensayo». Revísala en el portal.');
  });

  it('calificación: avisa que hay nota pero no lleva la nota ni el comentario', () => {
    const nota = avisoCalificacion({ novedad: 'NOTA', alumno: 'Ana López', curso: 'Matemáticas', tarea: 'Fracciones' });
    expect(nota.titulo).toBe('Calificación nueva en Matemáticas');
    expect(nota.cuerpo).toBe('Ana tiene una calificación nueva en «Fracciones». Entra al portal para verla.');
    expect(`${nota.titulo} ${nota.cuerpo}`).not.toMatch(/\d/);

    const com = avisoCalificacion({ novedad: 'COMENTARIO', alumno: 'Ana López', curso: 'Matemáticas', tarea: 'Fracciones' });
    expect(com.titulo).toBe('Comentario del maestro en Matemáticas');
    expect(com.cuerpo).toContain('Entra al portal para leerlo');
  });

  it('boleta y mensaje privado: dicen que hay algo, no qué dice', () => {
    expect(avisoBoleta({ alumno: 'Ana López', periodo: 'Bimestre 2' })).toEqual({
      titulo: 'Boleta de Ana disponible',
      cuerpo: 'Ya está publicada la boleta de Ana del periodo «Bimestre 2». Entra al portal para consultarla.',
    });
    expect(avisoMensajeDelMaestro({ alumno: 'Ana López', tarea: 'Fracciones', autor: 'Laura Ruiz' })).toEqual({
      titulo: 'Mensaje del maestro sobre Ana',
      cuerpo: 'Laura Ruiz escribió sobre la tarea «Fracciones» de Ana. Léelo y responde en el portal.',
    });
    expect(avisoMensajeDelMaestro({ alumno: 'Ana', tarea: 'X', autor: null }).cuerpo).toMatch(/^El maestro escribió/);
  });

  it('un título de tarea enorme no revienta el aviso', () => {
    const a = avisoTareaNueva({
      alumnos: ['Ana'],
      curso: 'C'.repeat(300),
      tarea: 'T'.repeat(900),
      venceEn: null,
      zona: ZONA,
    });
    expect(a.titulo.length).toBeLessThanOrEqual(90);
    expect(a.cuerpo.length).toBeLessThanOrEqual(280);
    expect(a.cuerpo).not.toContain('\n');
  });
});

describe('cuándo un cambio de calificación es una novedad', () => {
  it('la primera nota avisa', () => {
    expect(novedadDeCalificacion(VISTA_VACIA, { calificacion: 80, observacion: null })).toBe('NOTA');
  });

  it('corregir la nota (80 → 90) avisa; dejarla igual (90 → 90) no', () => {
    expect(novedadDeCalificacion({ calificacion: 80, observacion: null }, { calificacion: 90, observacion: null })).toBe('NOTA');
    expect(novedadDeCalificacion({ calificacion: 90, observacion: null }, { calificacion: 90, observacion: null })).toBeNull();
  });

  it('el mismo comentario con espacios de más no es novedad; un comentario nuevo sí', () => {
    expect(
      novedadDeCalificacion({ calificacion: 90, observacion: 'Bien' }, { calificacion: 90, observacion: ' Bien ' }),
    ).toBeNull();
    expect(
      novedadDeCalificacion({ calificacion: 90, observacion: 'Bien' }, { calificacion: 90, observacion: 'Bien, pero cuida la ortografía' }),
    ).toBe('COMENTARIO');
  });

  it('una tarea devuelta con comentario y sin nota es un COMENTARIO', () => {
    expect(novedadDeCalificacion(VISTA_VACIA, { calificacion: null, observacion: 'Falta la conclusión' })).toBe('COMENTARIO');
  });

  it('borrar la nota o no tener nada no avisa a nadie', () => {
    expect(novedadDeCalificacion({ calificacion: 80, observacion: null }, { calificacion: null, observacion: null })).toBeNull();
    expect(novedadDeCalificacion(VISTA_VACIA, VISTA_VACIA)).toBeNull();
    expect(novedadDeCalificacion(VISTA_VACIA, { calificacion: null, observacion: '   ' })).toBeNull();
  });

  it('un 0 es una nota: avisa', () => {
    expect(novedadDeCalificacion(VISTA_VACIA, { calificacion: 0, observacion: null })).toBe('NOTA');
  });
});

describe('llaves de idempotencia', () => {
  it('una por tutor y tarea, por tutor y boleta, por tutor y mensaje', () => {
    expect(claveAvisoTarea('ta1', 'tu1')).toBe('tarea:ta1:tu1');
    expect(claveAvisoTarea('ta1', 'tu2')).not.toBe(claveAvisoTarea('ta1', 'tu1'));
    expect(claveAvisoBoleta('b1', 'tu1')).toBe('boleta:b1:tu1');
    expect(claveAvisoMensaje('m1', 'tu1')).toBe('mensaje-privado:m1:tu1');
  });

  it('la de calificación cambia con la versión (calificadaEn) y no con el reintento', () => {
    const v1 = new Date('2026-12-04T18:00:00.000Z');
    const v2 = new Date('2026-12-04T19:30:00.000Z');
    expect(claveAvisoCalificacion('e1', v1, 'tu1')).toBe(claveAvisoCalificacion('e1', new Date(v1), 'tu1'));
    expect(claveAvisoCalificacion('e1', v2, 'tu1')).not.toBe(claveAvisoCalificacion('e1', v1, 'tu1'));
    expect(claveAvisoCalificacion('e2', v1, 'tu1')).not.toBe(claveAvisoCalificacion('e1', v1, 'tu1'));
  });
});
