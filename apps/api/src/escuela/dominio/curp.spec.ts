import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ActualizarAlumnoDto } from '../dto/alumnos.dto';
import { curpValida, digitoVerificadorCurp, normalizarCurp } from './curp';

describe('CURP (B-17)', () => {
  it.each(['HEGG560427MVZRRL04', 'GOMC120229HPLMRRA2', 'ROPM000229MDFDRR04'])(
    '%s es una CURP bien formada',
    (curp) => {
      expect(curpValida(curp)).toBe(true);
    },
  );

  it('la que se coló en la simulación (XXXX010101HDFXXX00) no pasa: su verificador no cuadra', () => {
    expect(curpValida('XXXX010101HDFXXX00')).toBe(false);
    // Con el verificador que le toca, el resto sí tiene formato.
    expect(digitoVerificadorCurp('XXXX010101HDFXXX0')).toBe(8);
    expect(curpValida('XXXX010101HDFXXX08')).toBe(true);
  });

  it('un solo carácter cambiado rompe el dígito verificador', () => {
    expect(curpValida('HEGG560427MVZRRL05')).toBe(false);
    expect(curpValida('HEGG560428MVZRRL04')).toBe(false);
  });

  it.each([
    ['vacía', ''],
    ['corta', 'HEGG560427MVZRRL0'],
    ['larga', 'HEGG560427MVZRRL044'],
    ['texto cualquiera', 'no tiene curp'],
    ['mes 13', 'HEGG561327MVZRRL0X'],
    ['entidad inexistente', 'HEGG560427MXXRRL04'],
    ['sexo inválido', 'HEGG560427ZVZRRL04'],
    ['30 de febrero', 'HEGG560230MVZRRL00'],
    ['29 de febrero de un año no bisiesto', 'HEGG570229MVZRRL00'],
    ['vocal donde van consonantes internas', 'HEGG560427MVZRAL04'],
  ])('%s no es CURP', (_motivo, curp) => {
    expect(curpValida(curp)).toBe(false);
  });

  it('acepta minúsculas y espacios: se normaliza antes de comparar', () => {
    expect(normalizarCurp(' hegg560427 mvzrrl04 ')).toBe('HEGG560427MVZRRL04');
    expect(curpValida(' hegg560427mvzrrl04 ')).toBe(true);
  });
});

describe('ActualizarAlumnoDto.curp', () => {
  const errores = async (cuerpo: object) =>
    (await validate(plainToInstance(ActualizarAlumnoDto, cuerpo))).flatMap((e) =>
      Object.values(e.constraints ?? {}),
    );

  it('rechaza una CURP inventada con un mensaje que se entiende', async () => {
    const e = await errores({ curp: 'XXXX010101HDFXXX00' });
    expect(e).toHaveLength(1);
    expect(e[0]).toMatch(/CURP no es válida/);
  });

  it('acepta una CURP buena y la deja en mayúsculas', async () => {
    const dto = plainToInstance(ActualizarAlumnoDto, { curp: ' hegg560427mvzrrl04 ' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.curp).toBe('HEGG560427MVZRRL04');
  });

  it('vacía o nula limpia el campo: no es un error', async () => {
    expect(await errores({ curp: '' })).toEqual([]);
    expect(await errores({ curp: null })).toEqual([]);
    expect(await errores({ nombre: 'Ana' })).toEqual([]);
  });
});
