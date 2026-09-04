import { MAX_BYTES_LOGO, MAX_NOMBRE_CORTO, normalizarColor, normalizarMarca } from './marca';

describe('color de marca', () => {
  it('acepta 6 dígitos y baja a minúsculas', () => {
    expect(normalizarColor('#1B4D3E')).toBe('#1b4d3e');
  });

  it('expande la forma corta', () => {
    expect(normalizarColor('#1b4')).toBe('#11bb44');
  });

  it('rechaza nombres de color y funciones CSS', () => {
    expect(normalizarColor('rebeccapurple')).toBeNull();
    expect(normalizarColor('rgb(0,0,0)')).toBeNull();
    expect(normalizarColor('#12345')).toBeNull();
  });
});

describe('logo de marca', () => {
  it('acepta https', () => {
    expect(normalizarMarca({ marcaLogoUrl: 'https://colegio.mx/logo.png' })).toEqual({
      ok: true,
      valor: { marcaLogoUrl: 'https://colegio.mx/logo.png' },
    });
  });

  it('acepta un data URI de imagen', () => {
    expect(normalizarMarca({ marcaLogoUrl: 'data:image/png;base64,iVBORw0KGgo=' }).ok).toBe(
      true,
    );
  });

  it('rechaza javascript: aunque venga con mayúsculas', () => {
    expect(normalizarMarca({ marcaLogoUrl: 'JavaScript:alert(1)' })).toMatchObject({
      ok: false,
      codigo: 'LOGO_ESQUEMA_NO_PERMITIDO',
    });
  });

  it('rechaza http:// (contenido mixto en un panel con datos de menores)', () => {
    expect(normalizarMarca({ marcaLogoUrl: 'http://colegio.mx/logo.png' })).toMatchObject({
      ok: false,
      codigo: 'LOGO_ESQUEMA_NO_PERMITIDO',
    });
  });

  it('rechaza un data URI que no es imagen', () => {
    expect(
      normalizarMarca({ marcaLogoUrl: 'data:text/html;base64,PHNjcmlwdD4=' }),
    ).toMatchObject({ ok: false, codigo: 'LOGO_TIPO_NO_PERMITIDO' });
  });

  it('rechaza un logo embebido gigantesco', () => {
    const gordo = 'data:image/png;base64,' + 'A'.repeat(MAX_BYTES_LOGO);
    expect(normalizarMarca({ marcaLogoUrl: gordo })).toMatchObject({
      ok: false,
      codigo: 'LOGO_DEMASIADO_GRANDE',
    });
  });

  it('cadena vacía o null limpia el logo en vez de fallar', () => {
    expect(normalizarMarca({ marcaLogoUrl: '' })).toEqual({
      ok: true,
      valor: { marcaLogoUrl: null },
    });
    expect(normalizarMarca({ marcaLogoUrl: null })).toEqual({
      ok: true,
      valor: { marcaLogoUrl: null },
    });
  });
});

describe('nombre corto', () => {
  it('recorta espacios', () => {
    expect(normalizarMarca({ marcaNombreCorto: '  Xicoténcatl  ' })).toEqual({
      ok: true,
      valor: { marcaNombreCorto: 'Xicoténcatl' },
    });
  });

  it('rechaza el que no cabe en una barra', () => {
    expect(
      normalizarMarca({ marcaNombreCorto: 'x'.repeat(MAX_NOMBRE_CORTO + 1) }),
    ).toMatchObject({ ok: false, codigo: 'NOMBRE_CORTO_LARGO' });
  });
});

describe('campos ausentes', () => {
  it('lo que no viene no se toca', () => {
    expect(normalizarMarca({ marcaNombreCorto: 'Aztlán' })).toEqual({
      ok: true,
      valor: { marcaNombreCorto: 'Aztlán' },
    });
  });

  it('una petición vacía no cambia nada', () => {
    expect(normalizarMarca({})).toEqual({ ok: true, valor: {} });
  });
});
