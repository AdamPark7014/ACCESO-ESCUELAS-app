// COPIA del contrato /control/v1 de la consola central de Zynora
// (repo ZYNORA-CONSOLA-app, packages/contrato/src/esquema.ts, commit ae68cc3).
// No se edita aquí: se cambia allá y se vuelve a copiar.
/**
 * Esquema de campos por producto.
 *
 * Cada SaaS declara en su manifiesto los campos que tiene un cliente suyo
 * (una escuela, un gimnasio, una constructora…). Es un subconjunto de JSON
 * Schema con pistas de interfaz (`x-*`): la consola dibuja con él el
 * formulario de alta, la ficha del cliente y las columnas de la lista, y lo
 * usa para validar antes de mandar nada. Agregar un tipo de sistema nuevo no
 * toca el código de la consola: basta publicar su esquema.
 *
 * Se mantiene pequeño a propósito: lo que no está aquí no se acepta, para que
 * la consola pueda dibujar TODO lo que un producto declare.
 */

export type TipoCampo = 'string' | 'integer' | 'number' | 'boolean' | 'object' | 'array';

/** Formatos que la consola sabe dibujar y validar. */
export const FORMATOS = [
  'email',
  'telefono',
  'url',
  'color',
  'fecha',
  'rfc',
  'dinero', // entero en centavos
  'bps', // puntos base: 100 = 1 %
  'texto-largo',
] as const;
export type Formato = (typeof FORMATOS)[number];

/** Cuándo se puede escribir un campo desde la consola. */
export type Escritura = 'siempre' | 'solo-alta' | 'nunca';

export interface Campo {
  type: TipoCampo;
  /** Etiqueta en español para la interfaz. Obligatoria en todo campo hoja. */
  title?: string;
  description?: string;
  default?: unknown;
  enum?: readonly (string | number)[];
  /** Etiquetas de cada opción de `enum`, en el mismo orden. */
  'x-opciones'?: readonly string[];
  format?: Formato;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  properties?: Record<string, Campo>;
  required?: readonly string[];
  items?: Campo;
  minItems?: number;
  maxItems?: number;
  /** Sección de la ficha donde va («Marca», «Cobro», «Acceso»…). */
  'x-grupo'?: string;
  /** Orden dentro de su grupo; menor primero. */
  'x-orden'?: number;
  'x-escritura'?: Escritura;
  /** Se muestra en la lista de clientes del producto. */
  'x-columna'?: boolean;
  /** Dato que la consola no debe mostrar completo (se enmascara). */
  'x-sensible'?: boolean;
  /** Unidad para mostrar junto al número («alumnos», «sucursales»). */
  'x-unidad'?: string;
}

export interface EsquemaCliente extends Campo {
  type: 'object';
  properties: Record<string, Campo>;
}

export interface ErrorCampo {
  /** Ruta con puntos: `marca.color`, `sucursales.2.nombre`. */
  ruta: string;
  mensaje: string;
}

const LLAVES_PERMITIDAS = new Set([
  'type', 'title', 'description', 'default', 'enum', 'x-opciones', 'format', 'minimum', 'maximum',
  'minLength', 'maxLength', 'pattern', 'properties', 'required', 'items', 'minItems', 'maxItems',
  'x-grupo', 'x-orden', 'x-escritura', 'x-columna', 'x-sensible', 'x-unidad',
]);
const TIPOS = new Set<TipoCampo>(['string', 'integer', 'number', 'boolean', 'object', 'array']);
const NOMBRE = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/;
const MAX_PROFUNDIDAD = 4;
const MAX_CAMPOS = 200;

/**
 * Revisa que un esquema publicado por un producto sea dibujable. Devuelve la
 * lista de problemas (vacía = válido). Se corre al registrar un manifiesto.
 */
export function revisarEsquema(esquema: unknown): ErrorCampo[] {
  const errores: ErrorCampo[] = [];
  if (!esObjeto(esquema) || esquema.type !== 'object' || !esObjeto(esquema.properties)) {
    return [{ ruta: '', mensaje: 'El esquema de cliente debe ser un objeto con «properties».' }];
  }
  const cuenta = { n: 0 };
  revisarCampo(esquema, '', 0, errores, cuenta, true);
  if (cuenta.n > MAX_CAMPOS) {
    errores.push({ ruta: '', mensaje: `Un producto declara a lo más ${MAX_CAMPOS} campos.` });
  }
  return errores;
}

function revisarCampo(
  c: Record<string, unknown>,
  ruta: string,
  nivel: number,
  errores: ErrorCampo[],
  cuenta: { n: number },
  raiz = false,
): void {
  cuenta.n++;
  const aqui = ruta || '(raíz)';
  for (const k of Object.keys(c)) {
    if (!LLAVES_PERMITIDAS.has(k)) errores.push({ ruta: aqui, mensaje: `Llave no admitida: «${k}».` });
  }
  if (!TIPOS.has(c.type as TipoCampo)) {
    errores.push({ ruta: aqui, mensaje: `Tipo no admitido: «${String(c.type)}».` });
    return;
  }
  if (nivel > MAX_PROFUNDIDAD) {
    errores.push({ ruta: aqui, mensaje: `Anidado a más de ${MAX_PROFUNDIDAD} niveles.` });
    return;
  }
  const tipo = c.type as TipoCampo;
  if (!raiz && tipo !== 'object' && tipo !== 'array' && typeof c.title !== 'string') {
    errores.push({ ruta: aqui, mensaje: 'Todo campo necesita «title» (su etiqueta).' });
  }
  if (c.format !== undefined && !(FORMATOS as readonly string[]).includes(String(c.format))) {
    errores.push({ ruta: aqui, mensaje: `Formato no admitido: «${String(c.format)}».` });
  }
  if (c.enum !== undefined) {
    if (!Array.isArray(c.enum) || c.enum.length === 0) {
      errores.push({ ruta: aqui, mensaje: '«enum» debe ser una lista con al menos una opción.' });
    } else if (Array.isArray(c['x-opciones']) && c['x-opciones'].length !== c.enum.length) {
      errores.push({ ruta: aqui, mensaje: '«x-opciones» debe tener una etiqueta por opción.' });
    }
  }
  if (c.pattern !== undefined) {
    try {
      new RegExp(String(c.pattern), 'u');
    } catch {
      errores.push({ ruta: aqui, mensaje: '«pattern» no es una expresión válida.' });
    }
  }
  if (c['x-escritura'] !== undefined && !['siempre', 'solo-alta', 'nunca'].includes(String(c['x-escritura']))) {
    errores.push({ ruta: aqui, mensaje: '«x-escritura» es siempre, solo-alta o nunca.' });
  }
  if (tipo === 'object') {
    if (!esObjeto(c.properties)) {
      errores.push({ ruta: aqui, mensaje: 'Un objeto necesita «properties».' });
      return;
    }
    for (const [nombre, hijo] of Object.entries(c.properties)) {
      const r = ruta ? `${ruta}.${nombre}` : nombre;
      if (!NOMBRE.test(nombre)) errores.push({ ruta: r, mensaje: 'Nombre de campo no válido.' });
      if (!esObjeto(hijo)) {
        errores.push({ ruta: r, mensaje: 'Cada campo es un objeto.' });
        continue;
      }
      revisarCampo(hijo, r, nivel + 1, errores, cuenta);
    }
    if (c.required !== undefined) {
      const props = c.properties as Record<string, unknown>;
      if (!Array.isArray(c.required)) errores.push({ ruta: aqui, mensaje: '«required» es una lista.' });
      else for (const req of c.required) {
        if (!(String(req) in props)) errores.push({ ruta: aqui, mensaje: `«required» nombra un campo que no existe: «${String(req)}».` });
      }
    }
  }
  if (tipo === 'array') {
    if (!esObjeto(c.items)) {
      errores.push({ ruta: aqui, mensaje: 'Una lista necesita «items».' });
      return;
    }
    revisarCampo(c.items, `${ruta}[]`, nivel + 1, errores, cuenta);
  }
}

export type Modo = 'alta' | 'edicion';

/**
 * Valida y limpia los valores de un cliente contra el esquema de su producto.
 * En `edicion` el objeto es parcial (solo lo que cambia) y se rechazan los
 * campos que solo se escriben al dar de alta. Devuelve los valores con los
 * `default` aplicados (solo en alta) y sin llaves desconocidas.
 */
export function validarValores(
  esquema: EsquemaCliente,
  valores: unknown,
  modo: Modo = 'alta',
): { ok: true; valores: Record<string, unknown> } | { ok: false; errores: ErrorCampo[] } {
  const errores: ErrorCampo[] = [];
  const limpio = validarObjeto(esquema, valores, '', modo, errores, modo === 'edicion');
  if (errores.length) return { ok: false, errores };
  return { ok: true, valores: (limpio ?? {}) as Record<string, unknown> };
}

function validarObjeto(
  c: Campo,
  v: unknown,
  ruta: string,
  modo: Modo,
  errores: ErrorCampo[],
  parcial: boolean,
): Record<string, unknown> | undefined {
  if (!esObjeto(v)) {
    errores.push({ ruta: ruta || '(raíz)', mensaje: 'Se esperaba un objeto.' });
    return undefined;
  }
  const props = c.properties ?? {};
  const salida: Record<string, unknown> = {};
  for (const k of Object.keys(v)) {
    if (!(k in props)) errores.push({ ruta: unir(ruta, k), mensaje: 'Campo que este producto no tiene.' });
  }
  for (const [k, hijo] of Object.entries(props)) {
    const r = unir(ruta, k);
    const presente = Object.prototype.hasOwnProperty.call(v, k) && v[k] !== undefined;
    if (!presente) {
      if (parcial) continue;
      if (hijo.default !== undefined) {
        salida[k] = structuredClone(hijo.default);
        continue;
      }
      if (c.required?.includes(k)) errores.push({ ruta: r, mensaje: `${hijo.title ?? k}: es obligatorio.` });
      continue;
    }
    const escritura = hijo['x-escritura'] ?? 'siempre';
    if (escritura === 'nunca') {
      errores.push({ ruta: r, mensaje: `${hijo.title ?? k}: lo calcula el producto, no se escribe.` });
      continue;
    }
    if (escritura === 'solo-alta' && modo === 'edicion') {
      errores.push({ ruta: r, mensaje: `${hijo.title ?? k}: solo se fija al dar de alta.` });
      continue;
    }
    if (v[k] === null) {
      // null borra un campo opcional; un obligatorio o un grupo no se borran.
      if (c.required?.includes(k) || hijo.type === 'object') {
        errores.push({ ruta: r, mensaje: `${hijo.title ?? k}: no puede ir vacío.` });
      } else salida[k] = null;
      continue;
    }
    const val = validarCampo(hijo, v[k], r, modo, errores, parcial);
    if (val !== undefined) salida[k] = val;
  }
  return salida;
}

function validarCampo(
  c: Campo,
  v: unknown,
  ruta: string,
  modo: Modo,
  errores: ErrorCampo[],
  parcial: boolean,
): unknown {
  const nombre = c.title ?? ruta;
  if (v === null) {
    errores.push({ ruta, mensaje: `${nombre}: no puede ir vacío.` });
    return undefined;
  }
  const mal = (m: string) => {
    errores.push({ ruta, mensaje: `${nombre}: ${m}` });
    return undefined;
  };
  if (c.enum && !c.enum.includes(v as string | number)) return mal('no es una de las opciones.');
  switch (c.type) {
    case 'string': {
      if (typeof v !== 'string') return mal('se esperaba texto.');
      const s = v.trim();
      if (c.minLength !== undefined && s.length < c.minLength) return mal(`al menos ${c.minLength} caracteres.`);
      if (c.maxLength !== undefined && s.length > c.maxLength) return mal(`a lo más ${c.maxLength} caracteres.`);
      if (c.pattern && !new RegExp(c.pattern, 'u').test(s)) return mal('el formato no es válido.');
      const f = revisarFormato(c.format, s);
      if (f) return mal(f);
      return s;
    }
    case 'integer':
    case 'number': {
      if (typeof v !== 'number' || !Number.isFinite(v)) return mal('se esperaba un número.');
      if (c.type === 'integer' && !Number.isInteger(v)) return mal('se esperaba un número entero.');
      if ((c.format === 'dinero' || c.format === 'bps') && !Number.isInteger(v)) return mal('se esperaba un entero.');
      if (c.minimum !== undefined && v < c.minimum) return mal(`el mínimo es ${c.minimum}.`);
      if (c.maximum !== undefined && v > c.maximum) return mal(`el máximo es ${c.maximum}.`);
      return v;
    }
    case 'boolean':
      return typeof v === 'boolean' ? v : mal('se esperaba sí o no.');
    case 'object':
      return validarObjeto(c, v, ruta, modo, errores, parcial);
    case 'array': {
      if (!Array.isArray(v)) return mal('se esperaba una lista.');
      if (c.minItems !== undefined && v.length < c.minItems) return mal(`al menos ${c.minItems} elementos.`);
      if (c.maxItems !== undefined && v.length > c.maxItems) return mal(`a lo más ${c.maxItems} elementos.`);
      // Una lista se reemplaza completa: sus elementos se validan como alta.
      return v.map((x, i) => validarCampo(c.items as Campo, x, `${ruta}.${i}`, 'alta', errores, false));
    }
  }
}

const RFC = /^([A-ZÑ&]{3,4})(\d{6})([A-Z\d]{3})$/u;

function revisarFormato(f: Formato | undefined, s: string): string | null {
  switch (f) {
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? null : 'no es un correo válido.';
    case 'telefono':
      return /^\+?[\d\s()-]{8,20}$/.test(s) ? null : 'no es un teléfono válido.';
    case 'url':
      try {
        return new URL(s).protocol === 'https:' ? null : 'debe empezar con https://.';
      } catch {
        return 'no es una dirección válida.';
      }
    case 'color':
      return /^#[0-9a-fA-F]{6}$/.test(s) ? null : 'debe ser un color #RRGGBB.';
    case 'fecha':
      return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? null : 'debe ser una fecha AAAA-MM-DD.';
    case 'rfc':
      return RFC.test(s.toUpperCase()) ? null : 'no es un RFC válido.';
    default:
      return null;
  }
}

/** Campo hoja ya resuelto para dibujar: la interfaz recorre esta lista plana. */
export interface CampoPlano {
  ruta: string;
  campo: Campo;
  grupo: string;
  requerido: boolean;
}

/**
 * Aplana el esquema en la lista de campos a dibujar, ordenada por grupo y
 * orden. Los objetos anidados se aplanan con su ruta (`marca.color`); las
 * listas quedan como un solo campo (la interfaz las dibuja como tabla).
 */
export function aplanar(esquema: EsquemaCliente): CampoPlano[] {
  const lista: CampoPlano[] = [];
  const recorrer = (c: Campo, ruta: string, grupoPadre: string, requeridoPadre: boolean) => {
    for (const [k, hijo] of Object.entries(c.properties ?? {})) {
      const r = unir(ruta, k);
      const grupo = hijo['x-grupo'] ?? grupoPadre;
      const requerido = requeridoPadre && (c.required?.includes(k) ?? false);
      if (hijo.type === 'object') recorrer(hijo, r, hijo['x-grupo'] ?? hijo.title ?? grupo, requerido);
      else lista.push({ ruta: r, campo: hijo, grupo, requerido });
    }
  };
  recorrer(esquema, '', 'General', true);
  const ordenGrupo = new Map<string, number>();
  lista.forEach((c, i) => {
    if (!ordenGrupo.has(c.grupo)) ordenGrupo.set(c.grupo, i);
  });
  return lista
    .map((c, i) => ({ c, i }))
    .sort(
      (a, b) =>
        (ordenGrupo.get(a.c.grupo) ?? 0) - (ordenGrupo.get(b.c.grupo) ?? 0) ||
        (a.c.campo['x-orden'] ?? 1e6) - (b.c.campo['x-orden'] ?? 1e6) ||
        a.i - b.i,
    )
    .map((x) => x.c);
}

/** Lee un valor por ruta con puntos. */
export function leerRuta(obj: unknown, ruta: string): unknown {
  let actual: unknown = obj;
  for (const parte of ruta.split('.')) {
    if (!esObjeto(actual)) return undefined;
    actual = actual[parte];
  }
  return actual;
}

/** Copia de los valores con los campos `x-sensible` enmascarados. */
export function enmascarar(esquema: EsquemaCliente, valores: Record<string, unknown>): Record<string, unknown> {
  const copia = structuredClone(valores);
  for (const { ruta, campo } of aplanar(esquema)) {
    if (!campo['x-sensible']) continue;
    const partes = ruta.split('.');
    let nodo: unknown = copia;
    for (const p of partes.slice(0, -1)) nodo = esObjeto(nodo) ? nodo[p] : undefined;
    const ultima = partes.at(-1) as string;
    if (esObjeto(nodo) && typeof nodo[ultima] === 'string') {
      const s = nodo[ultima] as string;
      nodo[ultima] = s.length <= 4 ? '••••' : `••••${s.slice(-4)}`;
    }
  }
  return copia;
}

function unir(ruta: string, k: string): string {
  return ruta ? `${ruta}.${k}` : k;
}

export function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
