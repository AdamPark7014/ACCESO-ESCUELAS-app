import test from 'node:test';
import assert from 'node:assert/strict';

import type { MarcaColegio } from '@escuela/dominio';
import { cambiosDeMarca, problemaDeMarca } from './dialogo-marca';

const v = (p: Partial<{ nombreCorto: string; color: string; logo: string }> = {}) => ({
  nombreCorto: '',
  color: '',
  logo: '',
  ...p,
});

test('sin ningún dato no hay nada que guardar', () => {
  assert.match(problemaDeMarca(v()) ?? '', /al menos un dato/);
});

test('con uno basta, y el color se valida como #RGB o #RRGGBB', () => {
  assert.equal(problemaDeMarca(v({ nombreCorto: 'Xicoténcatl' })), null);
  assert.equal(problemaDeMarca(v({ color: '#1b4d3e' })), null);
  assert.equal(problemaDeMarca(v({ color: '#abc' })), null);
  assert.match(problemaDeMarca(v({ color: 'verde' })) ?? '', /#RRGGBB/);
  assert.match(problemaDeMarca(v({ color: '#12345' })) ?? '', /#RRGGBB/);
});

test('el logo solo es https o una imagen subida: nunca javascript:', () => {
  assert.equal(problemaDeMarca(v({ logo: 'https://colegio.mx/logo.png' })), null);
  assert.equal(problemaDeMarca(v({ logo: 'data:image/png;base64,AAAA' })), null);
  assert.match(problemaDeMarca(v({ logo: 'javascript:alert(1)' })) ?? '', /https/);
  assert.match(problemaDeMarca(v({ logo: 'http://colegio.mx/logo.png' })) ?? '', /https/);
  assert.match(problemaDeMarca(v({ logo: `data:image/png;base64,${'A'.repeat(300_000)}` })) ?? '', /pesa demasiado/);
});

test('un nombre corto demasiado largo se rechaza antes de ir al servidor', () => {
  assert.match(problemaDeMarca(v({ nombreCorto: 'x'.repeat(41) })) ?? '', /40 letras/);
  assert.equal(problemaDeMarca(v({ nombreCorto: 'x'.repeat(40) })), null);
});

const marca = (p: Partial<MarcaColegio> = {}): MarcaColegio => ({
  tenantId: 't1',
  slug: 'colegio',
  nombre: 'Colegio',
  marcaNombreCorto: 'Xico',
  marcaColorPrimario: '#1b4d3e',
  marcaLogoUrl: 'https://colegio.mx/logo.png',
  ...p,
});

test('guardar manda solo lo que cambió: el nombre nuevo no toca el color ni el logo', () => {
  assert.deepEqual(cambiosDeMarca(marca(), { nombreCorto: 'Xicoténcatl', color: '#1b4d3e', logo: 'https://colegio.mx/logo.png' }), {
    marcaNombreCorto: 'Xicoténcatl',
  });
  // sin cambios no hay nada que mandar
  assert.deepEqual(cambiosDeMarca(marca(), { nombreCorto: ' Xico ', color: '#1b4d3e', logo: 'https://colegio.mx/logo.png' }), {});
});

test('vaciar un campo que sí estaba guardado lo quita; con la marca vacía, vaciar no cambia nada', () => {
  assert.deepEqual(cambiosDeMarca(marca(), { nombreCorto: 'Xico', color: '', logo: 'https://colegio.mx/logo.png' }), {
    marcaColorPrimario: null,
  });
  const vacia = marca({ marcaNombreCorto: null, marcaColorPrimario: null, marcaLogoUrl: null });
  assert.deepEqual(cambiosDeMarca(vacia, { nombreCorto: '', color: '', logo: '' }), {});
});

test('si la marca actual no se pudo leer, nunca se manda un campo vacío: no se borra lo que no se vio', () => {
  assert.deepEqual(cambiosDeMarca(null, { nombreCorto: 'Xicoténcatl', color: '', logo: '' }), {
    marcaNombreCorto: 'Xicoténcatl',
  });
  assert.deepEqual(cambiosDeMarca(null, { nombreCorto: '', color: '', logo: '' }), {});
});
