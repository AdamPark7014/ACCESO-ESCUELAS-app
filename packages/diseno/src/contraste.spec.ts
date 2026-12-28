import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  ajustarSiIlegible,
  colorLegibleSobre,
  ContrasteError,
  cumple,
  FONDO_PAGINA_REFERENCIA,
  hexARgb,
  hslARgb,
  luminancia,
  minimoPara,
  paletaDeMarca,
  PARES_CONTRASTE,
  ratioContraste,
  rgbAHex,
  rgbAHsl,
} from './contraste';
import { COLORES_ACCESO, MARCA_BASE, TOKENS_ACCESO } from './paleta';
import {
  leerTokens,
  resolver,
  TokenError,
  tokensDeDominio,
  tokensDeMarca,
  tokensDelSistema,
} from './tokens';

const aqui = dirname(fileURLToPath(import.meta.url));
const leer = (rel: string) => readFileSync(resolve(aqui, rel), 'utf8');

const cssBase = leer('./tokens.base.css');
const cssDominio = leer('./dominio.css');
const cssMarcaBase = leer('./marca/base.css');
const cssMarcaHostil = leer('./marca/prueba-hostil.css');

/** Devuelve la lista legible de pares que no llegan al mínimo. Vacía = todo bien. */
function paresQueFallan(tabla: Map<string, string>): string[] {
  const fallos: string[] = [];
  for (const par of PARES_CONTRASTE) {
    const texto = resolver(tabla, par.texto);
    const fondo = resolver(tabla, par.fondo);
    if (!cumple(texto, fondo, par.nivel)) {
      fallos.push(
        `${par.donde}: ${par.texto} (${texto}) sobre ${par.fondo} (${fondo}) da ` +
          `${ratioContraste(texto, fondo).toFixed(2)}:1, hace falta ${minimoPara(par.nivel)}:1`,
      );
    }
  }
  return fallos;
}

/**
 * Aplica al mapa de tokens la misma corrección que hace el tema al arrancar.
 *
 * Es importante que esto sea EXACTAMENTE lo que hace `crearTema()` en
 * `apps/web/components/tema.ts`: si la prueba corrigiera más cosas que la
 * aplicación, estaría verificando una interfaz que no existe.
 */
function comoLoCorrigeElTema(tabla: Map<string, string>): Map<string, string> {
  const out = new Map(tabla);
  const primario = paletaDeMarca(resolver(tabla, '--marca-primario'));
  const secundario = paletaDeMarca(resolver(tabla, '--marca-secundario'));

  out.set('--marca-primario', primario.relleno);
  out.set('--marca-primario-sobre-claro', primario.tinta);
  out.set('--marca-primario-contraste', primario.contraste);
  out.set('--marca-secundario', secundario.relleno);
  out.set('--marca-secundario-sobre-claro', secundario.tinta);
  out.set('--marca-secundario-contraste', secundario.contraste);
  return out;
}

describe('conversión de color', () => {
  it('acepta hex de 6 y de 3 dígitos', () => {
    assert.deepEqual(hexARgb('#0f5c9c'), { r: 15, g: 92, b: 156 });
    assert.deepEqual(hexARgb('#fff'), { r: 255, g: 255, b: 255 });
    assert.deepEqual(hexARgb('121920'), { r: 18, g: 25, b: 32 });
  });

  it('rechaza lo que no es un color en vez de devolver algo raro', () => {
    assert.throws(
      () => hexARgb('var(--ae-primario)'),
      (e: unknown) => e instanceof ContrasteError && e.code === 'HEX_INVALIDO',
    );
  });

  it('la luminancia va de 0 a 1 en los extremos', () => {
    assert.equal(luminancia(hexARgb('#000000')), 0);
    assert.equal(luminancia(hexARgb('#ffffff')), 1);
  });

  it('rgb → hsl → rgb no pierde el color por el camino', () => {
    for (const hex of ['#0f5c9c', '#ffe100', '#15803d', '#b91c1c', '#ffffff', '#000000', '#525b64']) {
      assert.equal(rgbAHex(hslARgb(rgbAHsl(hexARgb(hex)))), hex);
    }
  });
});

describe('ratio de contraste', () => {
  it('negro sobre blanco da el máximo de la escala', () => {
    assert.equal(Number(ratioContraste('#000000', '#ffffff').toFixed(2)), 21);
  });

  it('un color contra sí mismo da 1', () => {
    assert.equal(Number(ratioContraste('#0f5c9c', '#0f5c9c').toFixed(2)), 1);
  });

  it('es simétrico: da igual cuál va de texto y cuál de fondo', () => {
    assert.equal(
      ratioContraste('#121920', '#ffe100').toFixed(4),
      ratioContraste('#ffe100', '#121920').toFixed(4),
    );
  });

  it('los umbrales son los de la norma', () => {
    assert.equal(minimoPara('AA'), 4.5);
    assert.equal(minimoPara('AA-grande'), 3);
    assert.equal(minimoPara('AAA'), 7);
  });
});

describe('el amarillo del escudo', () => {
  it('no se lee como texto sobre blanco', () => {
    assert.equal(cumple('#ffe100', '#ffffff', 'AA'), false);
    assert.equal(ratioContraste('#ffe100', '#ffffff') < 2, true);
  });

  it('tampoco aguanta texto blanco encima', () => {
    assert.equal(cumple('#ffffff', '#ffe100', 'AA'), false);
  });

  it('sí funciona de relleno con texto oscuro encima', () => {
    assert.equal(cumple(colorLegibleSobre('#ffe100'), '#ffe100', 'AA'), true);
  });
});

describe('colorLegibleSobre', () => {
  it('elige oscuro sobre fondos claros y claro sobre fondos oscuros', () => {
    assert.equal(colorLegibleSobre('#ffe100'), '#121920');
    assert.equal(colorLegibleSobre('#0f5c9c'), '#ffffff');
  });

  it('no adivina por "claro u oscuro": calcula los dos y compara', () => {
    // El ámbar #a16207 es un caso donde el ojo duda. Con blanco da 4.92:1 y
    // con casi-negro 3.65:1, así que gana el blanco aunque el fondo no sea
    // oscuro. Una heurística de luminosidad se equivocaría aquí.
    const elegido = colorLegibleSobre('#a16207');
    assert.equal(elegido, '#ffffff');
    assert.equal(cumple(elegido, '#a16207', 'AA'), true);
  });

  it('devuelve el mejor de los dos, siempre', () => {
    // No basta con que "elija bien" en los casos que se nos ocurran: se
    // compara contra el máximo calculado a mano en toda la rueda.
    for (let h = 0; h < 360; h += 7) {
      for (const l of [0.15, 0.25, 0.45, 0.65, 0.85]) {
        const fondo = rgbAHex(hslARgb({ h: h / 360, s: 0.6, l }));
        const elegido = colorLegibleSobre(fondo);
        const mejor = Math.max(ratioContraste('#ffffff', fondo), ratioContraste('#121920', fondo));
        assert.equal(ratioContraste(elegido, fondo).toFixed(4), mejor.toFixed(4), `falló con ${fondo}`);
      }
    }
  });

  it('cumple AA en el rango que usa el avatar de iniciales', () => {
    // Hay una franja de luminosidad media donde NINGÚN texto llega a 4.5:1
    // encima —ni blanco ni negro—. Por eso `iniciales.tsx` no deja que el
    // color derivado del nombre caiga ahí: lo fija en la zona oscura.
    for (let h = 0; h < 360; h += 7) {
      for (const l of [0.2, 0.25, 0.3]) {
        const fondo = rgbAHex(hslARgb({ h: h / 360, s: 0.55, l }));
        assert.equal(cumple(colorLegibleSobre(fondo), fondo, 'AA'), true, `falló con ${fondo}`);
      }
    }
  });
});

describe('ajustarSiIlegible', () => {
  it('deja intacto lo que ya se lee', () => {
    assert.equal(ajustarSiIlegible('#0f5c9c'), '#0f5c9c');
    assert.equal(ajustarSiIlegible('#15803d'), '#15803d');
  });

  it('oscurece el amarillo hasta que se lee, y ni un paso más', () => {
    const corregido = ajustarSiIlegible('#ffe100');
    assert.equal(cumple(corregido, '#ffffff', 'AA'), true);
    // Ni un paso más: un 1 % más claro ya no cumpliría.
    const hsl = rgbAHsl(hexARgb(corregido));
    const unPocoMasClaro = rgbAHex(hslARgb({ ...hsl, l: hsl.l + 0.012 }));
    assert.equal(cumple(unPocoMasClaro, '#ffffff', 'AA'), false);
  });

  it('conserva el tono: el amarillo sigue siendo amarillo', () => {
    const original = rgbAHsl(hexARgb('#ffe100'));
    const corregido = rgbAHsl(hexARgb(ajustarSiIlegible('#ffe100')));
    assert.ok(Math.abs(original.h - corregido.h) < 0.02, 'el tono se movió');
    assert.ok(corregido.s > 0.5, 'se desaturó hasta volverse beige');
  });

  it('aclara en vez de oscurecer cuando el fondo es oscuro', () => {
    const corregido = ajustarSiIlegible('#0f5c9c', { fondo: '#121920' });
    assert.equal(cumple(corregido, '#121920', 'AA'), true);
    assert.ok(rgbAHsl(hexARgb(corregido)).l > rgbAHsl(hexARgb('#0f5c9c')).l);
  });

  it('sirve cualquier color de la rueda contra blanco', () => {
    for (let h = 0; h < 360; h += 5) {
      for (const s of [0.4, 0.8, 1]) {
        const color = rgbAHex(hslARgb({ h: h / 360, s, l: 0.6 }));
        assert.equal(cumple(ajustarSiIlegible(color), '#ffffff', 'AA'), true, `falló con ${color}`);
      }
    }
  });

  it('falla con nombre cuando no hay ajuste posible', () => {
    // En AA siempre hay salida: para cualquier fondo, o el negro o el blanco
    // llegan a 4.5:1 (los dos umbrales de luminancia se solapan). En AAA no:
    // contra un gris de luminancia 0.18 el negro se queda en 4.62:1 y el
    // blanco en 4.54:1, y ninguno llega a 7:1. Ahí falla con nombre en vez de
    // devolver un color que se ve mal.
    assert.throws(
      () => ajustarSiIlegible('#808080', { fondo: '#767676', nivel: 'AAA' }),
      (e: unknown) => e instanceof ContrasteError && e.code === 'SIN_AJUSTE_POSIBLE',
    );
  });
});

describe('paletaDeMarca', () => {
  it('con el azul institucional no hay nada que corregir', () => {
    const p = paletaDeMarca('#0f5c9c');
    assert.equal(p.relleno, '#0f5c9c');
    assert.equal(p.tinta, '#0f5c9c');
    assert.equal(p.contraste, '#ffffff');
    assert.equal(p.ajustado, false);
  });

  it('con el amarillo conserva el relleno y corrige la tinta', () => {
    const p = paletaDeMarca('#ffe100');
    assert.equal(p.relleno, '#ffe100', 'el botón debe seguir siendo del color del colegio');
    assert.equal(p.ajustado, true);
    assert.equal(cumple(p.tinta, '#ffffff', 'AA'), true);
    assert.equal(cumple(p.contraste, p.relleno, 'AA'), true);
  });

  it('normaliza la forma corta', () => {
    assert.equal(paletaDeMarca('#08c').relleno, '#0088cc');
  });
});

describe('lectura de tokens desde el CSS', () => {
  const tabla = leerTokens(cssMarcaBase, cssDominio, cssBase);

  it('lee las tres capas', () => {
    assert.ok(tokensDeMarca(tabla).length >= 20, 'faltan tokens de marca');
    assert.equal(tokensDeDominio(tabla).length, 4);
    assert.ok(tokensDelSistema(tabla).length >= 60, 'faltan tokens de sistema');
  });

  it('resuelve la cadena de var() hasta el hex', () => {
    assert.equal(resolver(tabla, '--ae-primario'), '#0f4e96'); // Tinta QuillSlate (boceto aprobado, 04-12-2026)
    assert.equal(resolver(tabla, '--ae-fondo'), '#f5f4f0'); // papel cálido
    assert.equal(resolver(tabla, '--ae-superficie'), '#ffffff');
    // Tres saltos: --ae-foco → --ae-primario-texto → --marca-primario-sobre-claro
    assert.equal(resolver(tabla, '--ae-foco'), '#0f4e96');
  });

  it('el fondo de referencia de la corrección es el de verdad', () => {
    // Si alguien cambia `--ae-fondo` y no toca la constante, la marca se
    // corregiría contra un fondo que ya no existe y volvería el 4.31:1.
    assert.equal(resolver(tabla, '--ae-fondo'), FONDO_PAGINA_REFERENCIA);
  });

  it('un token inexistente falla con nombre, no en silencio', () => {
    assert.throws(
      () => resolver(tabla, '--ae-no-existe'),
      (e: unknown) => e instanceof TokenError && e.code === 'TOKEN_INEXISTENTE',
    );
  });
});

describe('la separación de capas', () => {
  it('tokens.base.css no contiene ni un hex', () => {
    // El único literal admitido en la base es el rgb() de las sombras, que no
    // es color de marca sino profundidad. Los hexes son marca por definición.
    // Los comentarios sí pueden nombrar colores: ahí documentan, no pintan.
    const sinComentarios = cssBase.replace(/\/\*[\s\S]*?\*\//g, '');
    assert.deepEqual(sinComentarios.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [], []);
  });

  it('cada marca define el mismo juego de tokens', () => {
    // Si una marca olvida un token, la base lo referencia, no existe, y el
    // navegador lo pinta transparente sin avisar de nada.
    assert.deepEqual(
      tokensDeMarca(leerTokens(cssMarcaHostil, cssDominio, cssBase)),
      tokensDeMarca(leerTokens(cssMarcaBase, cssDominio, cssBase)),
    );
  });

  it('el semáforo no es de la marca', () => {
    // La regla del producto: aunque el colegio sea rojo, permitido es verde.
    for (const css of [cssMarcaBase, cssMarcaHostil]) {
      assert.deepEqual(
        [...css.matchAll(/--dominio-[a-z0-9-]+/g)].map((m) => m[0]),
        [],
        'una marca está redefiniendo el semáforo de acceso',
      );
    }
  });

  it('el espejo TypeScript coincide con el CSS', () => {
    // MUI necesita hexes en JS y no puede recibir var(); esta prueba es lo
    // único que impide que el espejo se convierta en una segunda verdad.
    const tabla = leerTokens(cssMarcaBase, cssDominio, cssBase);

    for (const [token, hex] of Object.entries(MARCA_BASE)) {
      assert.equal(resolver(tabla, token), hex, `${token} difiere entre el CSS y paleta.ts`);
    }
    for (const [tono, token] of Object.entries(TOKENS_ACCESO)) {
      assert.equal(resolver(tabla, token), COLORES_ACCESO[tono as keyof typeof COLORES_ACCESO]);
    }

    // Y al revés: ningún color de marca puede faltar en el espejo, o MUI se
    // quedaría sin él sin que nadie lo note.
    const sinEspejar = tokensDeMarca(tabla).filter(
      (t) => !(t in MARCA_BASE) && !t.includes('fuente') && !t.includes('nombre'),
    );
    assert.deepEqual(sinEspejar, [], 'hay tokens de marca que paleta.ts no refleja');
  });

  it('cada color del semáforo se lee también sobre su propio fondo tenue', () => {
    // La etiqueta «Permitido» es tinta verde sobre ese mismo verde al 10 %: medir solo contra blanco dejó pasar 4.38:1.
    for (const [tono, tinta] of Object.entries(COLORES_ACCESO)) {
      const t = hexARgb(tinta);
      const suave = (c: number) => Math.round(c * 0.1 + 255 * 0.9);
      const fondo = rgbAHex({ r: suave(t.r), g: suave(t.g), b: suave(t.b) });
      assert.equal(cumple(tinta, fondo, 'AA'), true, `${tono} no se lee sobre ${fondo}`);
    }
  });

  it('ninguna capa pisa tokens de otra', () => {
    // Si esto falla, el orden de los @import pasa a importar y el sistema se
    // vuelve dependiente de en qué línea del globals.css está cada archivo.
    const nombres = (css: string) =>
      new Set([...css.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gim)].map((m) => m[1]!));
    const deBase = nombres(cssBase);
    const deDominio = nombres(cssDominio);
    const deMarca = nombres(cssMarcaBase);
    for (const [a, b, etiqueta] of [
      [deBase, deDominio, 'base/dominio'],
      [deBase, deMarca, 'base/marca'],
      [deDominio, deMarca, 'dominio/marca'],
    ] as const) {
      const solapan = [...a].filter((n) => b.has(n));
      assert.deepEqual(solapan, [], `${etiqueta} declaran el mismo token`);
    }
  });
});

/**
 * Las pruebas que justifican todo el paquete.
 *
 * La primera dice que la marca del producto se lee. La segunda —la importante—
 * dice que el verificador tiene dientes: si la marca hostil dejara de fallar,
 * significaría que el verificador lleva quién sabe cuánto dando vía libre a
 * todo, y la primera prueba no lo detectaría nunca.
 */
describe('contraste del sistema', () => {
  it('marca base: todos los pares cumplen', () => {
    const fallos = paresQueFallan(leerTokens(cssMarcaBase, cssDominio, cssBase));
    assert.deepEqual(fallos, [], `\n  - ${fallos.join('\n  - ')}\n`);
  });

  it('marca hostil EN CRUDO: falla, como debe', () => {
    const fallos = paresQueFallan(leerTokens(cssMarcaHostil, cssDominio, cssBase));
    assert.ok(
      fallos.length >= 4,
      'el amarillo neón pasó el verificador. Eso no es una buena noticia: ' +
        'significa que el verificador está roto.',
    );
    // Y falla exactamente donde debe: en los pares de marca, no en el semáforo.
    assert.ok(fallos.every((f) => !f.includes('--ae-acceso-')));
  });

  it('marca hostil CORREGIDA por el tema: todos los pares cumplen', () => {
    const tabla = comoLoCorrigeElTema(leerTokens(cssMarcaHostil, cssDominio, cssBase));
    const fallos = paresQueFallan(tabla);
    assert.deepEqual(fallos, [], `\n  - ${fallos.join('\n  - ')}\n`);
  });

  it('corregir no borra la marca: el amarillo sigue de relleno', () => {
    const tabla = comoLoCorrigeElTema(leerTokens(cssMarcaHostil, cssDominio, cssBase));
    assert.equal(resolver(tabla, '--ae-primario'), '#ffe100');
    assert.notEqual(resolver(tabla, '--ae-primario-texto'), '#ffe100');
  });
});
