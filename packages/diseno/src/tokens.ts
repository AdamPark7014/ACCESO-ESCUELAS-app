/**
 * Lectura y resolución de los tokens del sistema.
 *
 * ── Por qué se parsea el CSS en vez de duplicar los valores aquí ──
 *
 * La tentación evidente era escribir la paleta también en TypeScript, para que
 * el tema de MUI y la prueba la pudieran leer. Serían dos fuentes de verdad, y
 * dos fuentes de verdad siempre acaban discrepando: alguien ajusta el azul en
 * el CSS, nadie se acuerda del TS, y el verificador de contraste pasa a
 * comprobar colores que ya no existen en ninguna pantalla.
 *
 * Así que el CSS manda y esto lo lee. Si un token desaparece del CSS, aquí
 * revienta con nombre y apellido en vez de devolver una cadena vacía —que es
 * lo que hace el navegador con un `var()` roto: pintar transparente y callarse.
 */

export class TokenError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'TokenError';
  }
}

/** Quita comentarios para que no confundan al lector de bloques. */
function sinComentarios(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * Extrae los cuerpos de todos los bloques cuyo selector case con `patron`.
 *
 * Cuenta llaves en vez de usar una expresión regular sobre el bloque entero,
 * porque cualquier regex ingenua se rompe con bloques anidados y devuelve
 * cuerpos truncados sin avisar.
 */
function cuerposDe(css: string, patron: RegExp): string[] {
  const fuera: string[] = [];
  const texto = sinComentarios(css);

  for (const m of texto.matchAll(patron)) {
    const inicio = texto.indexOf('{', m.index! + m[0].length - 1);
    if (inicio === -1) continue;

    let profundidad = 0;
    for (let i = inicio; i < texto.length; i++) {
      if (texto[i] === '{') profundidad++;
      else if (texto[i] === '}') {
        profundidad--;
        if (profundidad === 0) {
          fuera.push(texto.slice(inicio + 1, i));
          break;
        }
      }
    }
  }
  return fuera;
}

function declaracionesDe(cuerpo: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const m of cuerpo.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    out.push([m[1]!.trim(), m[2]!.trim()]);
  }
  return out;
}

/**
 * Construye la tabla de tokens a partir de las tres capas.
 *
 * El orden de los argumentos es el de la cascada real: marca, dominio y base
 * se concatenan y todos declaran sobre `:root`, así que gana la última
 * declaración de cada nombre. Como ninguna capa redefine tokens de otra, el
 * orden en la práctica da igual — y `contraste.spec.ts` comprueba que siga
 * siendo así.
 */
export function leerTokens(cssMarca: string, cssDominio: string, cssBase: string): Map<string, string> {
  const css = `${cssMarca}\n${cssDominio}\n${cssBase}`;
  const tabla = new Map<string, string>();

  for (const cuerpo of cuerposDe(css, /(^|\})\s*:root\s*(?=\{)/gm)) {
    for (const [k, v] of declaracionesDe(cuerpo)) tabla.set(k, v);
  }

  if (tabla.size === 0) {
    throw new TokenError('SIN_TOKENS', 'No se encontró ningún bloque :root con tokens.');
  }
  return tabla;
}

const MAX_SALTOS = 12;

/**
 * Resuelve un token hasta su valor final siguiendo las cadenas de `var()`.
 *
 * `--ae-foco` apunta a `--ae-primario-texto`, que apunta a
 * `--marca-primario-sobre-claro`, que ya es un hex. Un ciclo se corta con
 * error en vez de colgar el proceso.
 */
export function resolver(tabla: Map<string, string>, nombre: string): string {
  let actual = nombre;

  for (let salto = 0; salto < MAX_SALTOS; salto++) {
    const valor = tabla.get(actual);
    if (valor === undefined) {
      throw new TokenError(
        'TOKEN_INEXISTENTE',
        `El token ${actual} no está definido. Un var() a un token inexistente no falla ` +
          'en el navegador: pinta transparente y llega a producción.',
      );
    }

    const ref = valor.match(/^var\(\s*(--[a-z0-9-]+)\s*(?:,[^)]*)?\)$/i);
    if (!ref) return valor;
    actual = ref[1]!;
  }

  throw new TokenError('CICLO_DE_TOKENS', `Cadena de var() demasiado larga o cíclica desde ${nombre}.`);
}

const conPrefijo = (tabla: Map<string, string>, prefijo: string) =>
  [...tabla.keys()].filter((k) => k.startsWith(prefijo)).sort();

/** Tokens `--marca-*`: los que un colegio puede cambiar. */
export const tokensDeMarca = (tabla: Map<string, string>) => conPrefijo(tabla, '--marca-');

/** Tokens `--dominio-*`: el semáforo de acceso, que nadie puede cambiar. */
export const tokensDeDominio = (tabla: Map<string, string>) => conPrefijo(tabla, '--dominio-');

/** Tokens `--ae-*`: los únicos que las pantallas tienen permitido usar. */
export const tokensDelSistema = (tabla: Map<string, string>) => conPrefijo(tabla, '--ae-');
