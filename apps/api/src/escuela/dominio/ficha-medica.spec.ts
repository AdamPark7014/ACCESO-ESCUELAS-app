import {
  hayAlerta,
  normalizarFicha,
  normalizarTelefono,
  puedeEditarFicha,
  recortarFicha,
  TOPES,
  type DatosFicha,
} from './ficha-medica';

const valida = {
  tipoSangre: 'o +',
  alergias: [{ sustancia: ' Penicilina ', reaccion: 'Ronchas y falta de aire', gravedad: 'grave' }],
  padecimientos: 'Asma leve',
  medicamentos: [{ nombre: 'Salbutamol', dosis: '2 disparos', horario: 'Si hay crisis' }],
  indicaciones: 'Darle su inhalador y llamar a la mamá.',
  contactos: [
    { nombre: 'Ana López', parentesco: 'Mamá', telefono: '(222) 123-4567', puedeRecoger: true },
    { nombre: 'Luis López', parentesco: 'Tío', telefono: '+52 222 765 4321' },
  ],
  seguroAseguradora: 'GNP',
  seguroPoliza: 'POL-123',
  medicoNombre: 'Dra. Pérez',
  medicoTelefono: '2221112233',
  campoDeMas: 'se ignora',
};

describe('normalizarFicha', () => {
  it('limpia, normaliza y descarta lo que no es de la ficha', () => {
    const r = normalizarFicha(valida);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.datos.tipoSangre).toBe('O+');
    expect(r.datos.alergias).toEqual([
      { sustancia: 'Penicilina', reaccion: 'Ronchas y falta de aire', gravedad: 'GRAVE' },
    ]);
    expect(r.datos.contactos.map((c) => c.telefono)).toEqual(['2221234567', '522227654321']);
    expect(r.datos.contactos[1].puedeRecoger).toBe(false);
    expect(r.datos).not.toHaveProperty('campoDeMas');
  });

  it('una ficha vacía es válida (la familia aún no la llena)', () => {
    const r = normalizarFicha({});
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.datos.alergias).toEqual([]);
  });

  it('junta todos los errores en una sola respuesta', () => {
    const r = normalizarFicha({
      tipoSangre: 'Z+',
      alergias: [{ sustancia: '', gravedad: 'LEVE' }, { sustancia: 'Nuez', gravedad: 'mucho' }],
      contactos: [{ nombre: 'Ana', telefono: '123' }],
      medicoTelefono: 'abc',
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errores).toHaveLength(5);
  });

  it('rechaza listas de más y textos larguísimos', () => {
    const r = normalizarFicha({
      alergias: Array.from({ length: TOPES.alergias + 1 }, (_, i) => ({ sustancia: `a${i}`, gravedad: 'LEVE' })),
      padecimientos: 'x'.repeat(TOPES.textoLargo + 1),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.join(' ')).toMatch(/máximo 30.*máximo 1000/);
  });

  it('no acepta un teléfono repetido entre contactos', () => {
    const r = normalizarFicha({
      contactos: [
        { nombre: 'Ana', telefono: '2221234567' },
        { nombre: 'Luis', telefono: '222 123 4567' },
      ],
    });
    expect(r.ok).toBe(false);
  });

  it('quita caracteres de control pero respeta los saltos de línea', () => {
    const r = normalizarFicha({ indicaciones: 'Uno\u0007\nDos\u0000' });
    expect(r.ok && r.datos.indicaciones).toBe('Uno\nDos');
  });

  it('rechaza lo que no es un objeto', () => {
    expect(normalizarFicha(null).ok).toBe(false);
    expect(normalizarFicha([]).ok).toBe(false);
    expect(normalizarFicha({ alergias: 'penicilina' }).ok).toBe(false);
  });
});

describe('normalizarTelefono', () => {
  it('10 a 13 dígitos', () => {
    expect(normalizarTelefono('222-123-4567')).toBe('2221234567');
    expect(normalizarTelefono('123456789')).toBeNull();
    expect(normalizarTelefono('12345678901234')).toBeNull();
    expect(normalizarTelefono(2221234567)).toBeNull();
  });
});

describe('recortarFicha y permisos', () => {
  const r = normalizarFicha(valida);
  const ficha = (r.ok ? r.datos : null) as DatosFicha;

  it('el maestro ve lo que sirve en el salón, no la póliza ni el médico', () => {
    const v = recortarFicha(ficha, 'DOCENTE');
    expect(v.alergias).toHaveLength(1);
    expect(v.contactos).toHaveLength(2);
    expect(v.seguroPoliza).toBeNull();
    expect(v.seguroAseguradora).toBeNull();
    expect(v.medicoNombre).toBeNull();
    expect(v.medicoTelefono).toBeNull();
    expect(ficha.seguroPoliza).toBe('POL-123'); // no muta el original
  });

  it('familia y dirección la ven completa', () => {
    expect(recortarFicha(ficha, 'TUTOR')).toBe(ficha);
    expect(recortarFicha(ficha, 'PLANTEL').medicoNombre).toBe('Dra. Pérez');
  });

  it('alerta con alergia grave o padecimiento', () => {
    expect(hayAlerta(ficha)).toBe(true);
    expect(hayAlerta({ alergias: [{ sustancia: 'Polvo', reaccion: '', gravedad: 'LEVE' }], padecimientos: ' ' })).toBe(false);
    expect(hayAlerta(null)).toBe(false);
  });

  it('el tutor edita siempre; la escuela solo con DATOS_SALUD; el maestro nunca', () => {
    expect(puedeEditarFicha('TUTOR', false)).toEqual({ permitido: true });
    expect(puedeEditarFicha('PLANTEL', true)).toEqual({ permitido: true });
    expect(puedeEditarFicha('PLANTEL', false)).toEqual({ permitido: false, motivo: 'SIN_CONSENTIMIENTO_SALUD' });
    expect(puedeEditarFicha('DOCENTE', true)).toEqual({ permitido: false, motivo: 'ES_DOCENTE' });
  });
});
