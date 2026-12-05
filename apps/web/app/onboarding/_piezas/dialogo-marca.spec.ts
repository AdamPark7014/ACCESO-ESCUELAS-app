import test from 'node:test';
import assert from 'node:assert/strict';

import { problemaDeMarca } from './dialogo-marca';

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
