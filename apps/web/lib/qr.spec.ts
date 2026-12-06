import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { matrizQr } from './qr';

const dibujo = (m: boolean[][]) => m.map((f) => f.map((c) => (c ? '#' : '.')).join(''));

describe('matrizQr', () => {
  it('«HOLA» sale como el código que un lector de verdad decodifica (versión 1, 21×21)', () => {
    // Comprobado a mano con OpenCV (`QRCodeDetector`) el 05-12-2026, igual que las versiones 1 a 10 y la dirección
    // otpauth de un alta: si esta matriz cambia, vuelve a decodificarse antes de aceptar el cambio.
    assert.deepEqual(dibujo(matrizQr('HOLA')), [
      '#######..#.#..#######',
      '#.....#.#####.#.....#',
      '#.###.#...#...#.###.#',
      '#.###.#..##.#.#.###.#',
      '#.###.#.#####.#.###.#',
      '#.....#...##..#.....#',
      '#######.#.#.#.#######',
      '.........#...........',
      '#.#.#.#..#..#...#..#.',
      '.##.##.#.#.#.#.#..##.',
      '.#######.###.###.#.##',
      '#..#.#...#.###.##..#.',
      '.##..####.##.###..#..',
      '........#.....#...##.',
      '#######...#.#...#.###',
      '#.....#.......#....#.',
      '#.###.#.###.#.#.#.###',
      '#.###.#....#.#.#.#.#.',
      '#.###.#.##.#.###.##.#',
      '#.....#..#####.###.#.',
      '#######.####.###..###',
    ]);
  });

  it('el tamaño crece con el texto: 4 módulos por versión y los tres buscadores siempre están', () => {
    const tamanos = new Set<number>();
    for (const n of [1, 18, 35, 52, 69, 86, 120, 154, 188, 213]) {
      const m = matrizQr('a'.repeat(n));
      assert.equal(m.length, m[0].length);
      assert.equal((m.length - 17) % 4, 0);
      tamanos.add(m.length);
      for (const [x, y] of [
        [0, 0],
        [m.length - 7, 0],
        [0, m.length - 7],
      ]) {
        // el buscador: borde oscuro de 7×7, anillo claro y centro de 3×3 oscuro
        assert.equal(m[y][x], true);
        assert.equal(m[y + 6][x + 6], true);
        assert.equal(m[y + 1][x + 1], false);
        assert.equal(m[y + 3][x + 3], true);
      }
      // el módulo oscuro fijo de la norma
      assert.equal(m[m.length - 8][8], true);
    }
    assert.ok(tamanos.size >= 8, 'versiones distintas');
  });

  it('es determinista y distingue textos', () => {
    const a = dibujo(matrizQr('otpauth://totp/x?secret=ABC'));
    assert.deepEqual(dibujo(matrizQr('otpauth://totp/x?secret=ABC')), a);
    assert.notDeepEqual(dibujo(matrizQr('otpauth://totp/x?secret=ABD')), a);
  });

  it('una dirección otpauth normal cabe (versión 8) y lo que no cabe lanza, no dibuja a medias', () => {
    const otpauth =
      'otpauth://totp/ACCESO-ESCUELAS%3Adirectora%40colegio.mx?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=ACCESO-ESCUELAS&algorithm=SHA1&digits=6&period=30';
    assert.equal(matrizQr(otpauth).length, 8 * 4 + 17);
    assert.throws(() => matrizQr('x'.repeat(214)), /demasiado largo/);
  });

  it('cuenta los bytes y no las letras: los acentos ocupan dos', () => {
    assert.equal(matrizQr('é'.repeat(106)).length, matrizQr('e'.repeat(212)).length);
    assert.throws(() => matrizQr('é'.repeat(107)), /demasiado largo/);
  });
});
