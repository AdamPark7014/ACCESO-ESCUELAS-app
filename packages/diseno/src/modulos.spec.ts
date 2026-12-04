import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hexARgb, ratioContraste, rgbAHsl } from './contraste';
import { COLOR_MODULO, colorDeModulo, type Modulo } from './modulos';
import { MARCA_BASE } from './paleta';

const MODULOS = Object.keys(COLOR_MODULO) as Modulo[];

describe('color por módulo', () => {
  it('conserva los tonos que aprobó el boceto', () => {
    // La lista de `TOKENS.md` (04-12-2026). Si alguien cambia un tono, que sea a propósito y con visto bueno.
    assert.equal(COLOR_MODULO.asistencia, '#0e9384');
    assert.equal(COLOR_MODULO.alumnos, '#2563eb');
    assert.equal(COLOR_MODULO.familias, '#db2777');
    assert.equal(COLOR_MODULO.conducta, '#e04f16');
    assert.equal(COLOR_MODULO.horario, '#7a5af8');
    assert.equal(COLOR_MODULO.aula, '#4f46e5');
    assert.equal(COLOR_MODULO.boletas, '#ca8504');
    assert.equal(COLOR_MODULO.dinero, '#079455');
    assert.equal(COLOR_MODULO.avisos, '#0086c9');
    assert.equal(COLOR_MODULO.calendario, '#dd2590');
    assert.equal(COLOR_MODULO.privacidad, '#d92d20');
    assert.equal(COLOR_MODULO.acceso, '#2f6f9f');
    assert.equal(COLOR_MODULO.ajustes, '#8a5a32');
  });

  it('cada icono llega a 3:1 sobre blanco y a 4.5:1 sobre la pizarra del menú', () => {
    for (const m of MODULOS) {
      const claro = colorDeModulo(m, 'claro');
      const pizarra = colorDeModulo(m, 'pizarra');
      assert.ok(
        ratioContraste(claro, MARCA_BASE['--marca-neutro-0']) >= 3,
        `${m} (${claro}) no llega a 3:1 sobre blanco`,
      );
      assert.ok(
        ratioContraste(pizarra, MARCA_BASE['--marca-pizarra-900']) >= 4.5,
        `${m} (${pizarra}) no llega a 4.5:1 sobre la pizarra`,
      );
    }
  });

  it('corregir no cambia el tono: el azul sigue azul y el rosa sigue rosa', () => {
    for (const m of MODULOS) {
      for (const sobre of ['claro', 'pizarra'] as const) {
        const original = rgbAHsl(hexARgb(COLOR_MODULO[m]));
        const ajustado = rgbAHsl(hexARgb(colorDeModulo(m, sobre)));
        const dif = Math.min(Math.abs(original.h - ajustado.h), 1 - Math.abs(original.h - ajustado.h));
        assert.ok(dif < 0.03, `${m} sobre ${sobre} cambió de tono`);
      }
    }
  });

  it('lo que ya se lee no se toca', () => {
    assert.equal(colorDeModulo('asistencia', 'pizarra'), COLOR_MODULO.asistencia);
    assert.equal(colorDeModulo('dinero', 'claro'), COLOR_MODULO.dinero);
  });

  it('ningún módulo es gris ni repite el color de otro (Adam, 04-12-2026)', () => {
    const vistos = new Set<string>();
    for (const m of MODULOS) {
      const c = COLOR_MODULO[m];
      assert.ok(rgbAHsl(hexARgb(c)).s >= 0.3, `${m} ${c} se ve gris`);
      if (m !== 'panel') assert.ok(!vistos.has(c), `${m} repite ${c}`);
      vistos.add(c);
    }
  });

  it('un tono oscuro se aclara sobre la pizarra para seguir leyéndose', () => {
    assert.ok(ratioContraste(COLOR_MODULO.ajustes, MARCA_BASE['--marca-pizarra-900']) < 4.5);
    assert.ok(rgbAHsl(hexARgb(colorDeModulo('ajustes', 'pizarra'))).l > rgbAHsl(hexARgb(COLOR_MODULO.ajustes)).l);
  });
});
