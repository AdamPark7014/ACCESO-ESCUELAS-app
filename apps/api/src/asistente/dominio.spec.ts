import { digitoVerificadorCurp } from '../escuela/dominio/curp';
import {
  ENCABEZADO_ALUMNOS,
  ENCABEZADO_PERSONAL,
  claveDePlan,
  horasPorDocente,
  leerAlumnos,
  leerPersonal,
  nivelDeTexto,
  rolDePuesto,
} from './dominio';

// CURP de ejemplo con el dígito verificador que calcula el validador de la escuela.
const BASE = 'GODE561231HDFRRN0';
const CURP_OK = `${BASE}${digitoVerificadorCurp(BASE)}`;

describe('asistente: personal desde Excel', () => {
  it('reconoce puestos con o sin acentos y sinónimos', () => {
    expect(rolDePuesto('Docente')).toBe('DOCENTE');
    expect(rolDePuesto('maestra')).toBe('DOCENTE');
    expect(rolDePuesto('CONTROL ESCOLAR')).toBe('CONTROL_ESCOLAR');
    expect(rolDePuesto('Dirección académica')).toBe('DIRECTOR_ACADEMICO');
    expect(rolDePuesto('direccion')).toBe('DIRECTOR');
    expect(rolDePuesto('Conserje')).toBeNull();
  });

  it('marca cada error en su renglón y deja pasar los buenos', () => {
    const r = leerPersonal([
      ENCABEZADO_PERSONAL,
      ['Ana Ruiz', 'ANA@colegio.mx', 'Docente', '25'],
      ['Luis Pérez', 'ana@colegio.mx', 'Maestro', ''],
      ['', 'no-es-correo', 'Conserje', '99'],
      ['', '', '', ''],
      ['Rosa Díaz', 'rosa@colegio.mx', 'Caja', ''],
    ]);
    expect(r.error).toBeNull();
    expect(r.renglones).toHaveLength(4);
    const [ana, luis, malo, rosa] = r.renglones;
    expect(ana).toMatchObject({ fila: 2, email: 'ana@colegio.mx', rol: 'DOCENTE', topeHorasSemana: 25, errores: [] });
    expect(luis!.errores).toEqual(['El correo se repite en el renglón 2.']);
    expect(malo!.fila).toBe(4);
    expect(malo!.errores.join(' ')).toMatch(/Falta el nombre/);
    expect(malo!.errores.join(' ')).toMatch(/no es válido/);
    expect(malo!.errores.join(' ')).toMatch(/No se reconoce el puesto «Conserje»/);
    expect(malo!.errores.join(' ')).toMatch(/tope de horas/);
    expect(rosa).toMatchObject({ fila: 6, rol: 'CAJA', errores: [] });
  });

  it('acepta columnas en otro orden y avisa si faltan las obligatorias', () => {
    const r = leerPersonal([
      ['correo electrónico', 'PUESTO', 'nombre completo'],
      ['a@b.mx', 'Docente', 'Ana Ruiz'],
    ]);
    expect(r.renglones[0]).toMatchObject({ nombre: 'Ana Ruiz', email: 'a@b.mx', topeHorasSemana: null });
    expect(leerPersonal([['Nombre', 'Correo']]).error).toMatch(/faltan columnas: Puesto/);
    expect(leerPersonal([]).error).toMatch(/vacío/);
    expect(leerPersonal([ENCABEZADO_PERSONAL]).error).toMatch(/ningún renglón/);
  });
});

describe('asistente: alumnos y familias desde Excel', () => {
  it('lee nivel, grado y letra en varias formas', () => {
    expect(nivelDeTexto('Kínder')).toBe('PREESCOLAR');
    expect(nivelDeTexto('Bachillerato')).toBe('PREPARATORIA');
    const r = leerAlumnos([
      ENCABEZADO_ALUMNOS,
      [
        'Ana',
        'Ruiz López',
        CURP_OK.toLowerCase(),
        'Primaria',
        '1°',
        '1o Primaria a',
        'Rosa López',
        '',
        'ROSA@x.mx',
        '222 123 4567',
      ],
    ]);
    expect(r.error).toBeNull();
    expect(r.renglones[0]).toMatchObject({
      curp: CURP_OK,
      nivel: 'PRIMARIA',
      grado: 1,
      letra: 'A',
      parentesco: 'Tutor',
      correoTutor: 'rosa@x.mx',
      telefonoTutor: '2221234567',
      errores: [],
    });
  });

  it('marca CURP inválida o repetida, nivel desconocido, falta de grupo y de tutor', () => {
    const r = leerAlumnos([
      ENCABEZADO_ALUMNOS,
      ['Ana', 'Ruiz', CURP_OK, 'Primaria', '2', 'B', 'Rosa', 'Madre', 'rosa@x.mx', ''],
      ['Leo', 'Ruiz', CURP_OK, 'Primaria', '2', 'B', 'Rosa', 'Madre', 'rosa@x.mx', ''],
      ['Eva', 'Sol', 'XXXX000000XXXXXX00', 'Guardería', '', '', '', '', '', '12'],
    ]);
    expect(r.renglones[0]!.errores).toEqual([]);
    expect(r.renglones[1]!.errores).toEqual(['La CURP se repite en el renglón 2.']);
    const e = r.renglones[2]!.errores.join(' ');
    expect(e).toMatch(/CURP «XXXX000000XXXXXX00» no es válida/);
    expect(e).toMatch(/No se reconoce el nivel «Guardería»/);
    expect(e).toMatch(/Falta el grado/);
    expect(e).toMatch(/Falta el nombre del tutor/);
    expect(e).toMatch(/Falta el correo del tutor/);
    expect(e).toMatch(/teléfono del tutor/);
  });

  it('en universidad el tutor es opcional y no pide letra', () => {
    const r = leerAlumnos([ENCABEZADO_ALUMNOS, ['Ana', 'Ruiz', CURP_OK, 'Universidad', '3', '', '', '', '', '']]);
    expect(r.renglones[0]!.errores).toEqual([]);
  });

  it('avisa si faltan columnas obligatorias', () => {
    expect(leerAlumnos([['Nombre', 'Apellidos', 'Nivel']]).error).toMatch(/CURP, Grado, Grupo/);
  });
});

describe('asistente: horas por docente', () => {
  it('suma las horas del plan de cada materia asignada', () => {
    const plan = new Map<string, number | null>([
      [claveDePlan('mat', 'PRIMARIA', 1), 5],
      [claveDePlan('esp', 'PRIMARIA', 1), 6],
      [claveDePlan('art', 'PRIMARIA', 1), null],
    ]);
    const horas = horasPorDocente(
      [
        { usuarioId: 'u1', nivel: 'PRIMARIA', grado: 1, materiaId: 'mat' },
        { usuarioId: 'u1', nivel: 'PRIMARIA', grado: 1, materiaId: 'esp' },
        { usuarioId: 'u1', nivel: 'PRIMARIA', grado: 1, materiaId: 'art' },
        { usuarioId: 'u2', nivel: 'PRIMARIA', grado: 1, materiaId: 'mat' },
      ],
      plan,
    );
    expect(horas.get('u1')).toBe(11);
    expect(horas.get('u2')).toBe(5);
  });
});
