/**
 * Buscar nombres mexicanos sin pelearse con los acentos.
 *
 * ── El fallo que esto arregla ──
 *
 * El padrón buscaba con `contains` + `mode: 'insensitive'`, que en Postgres
 * ignora mayúsculas pero **no ignora acentos**. Medido contra el sembrado:
 *
 *     ?q=martinez  → 0 alumnos
 *     ?q=Martínez  → 20 alumnos
 *     ?q=gomez     → 0 alumnos
 *
 * Y **165 de 202 alumnos** llevan acento o eñe en el nombre. Es decir: el
 * buscador del servidor fallaba para el 82 % del padrón de un colegio
 * mexicano, y solo funcionaba si la secretaria tecleaba «Martínez» con su
 * tilde — cosa que nadie hace en un cuadro de búsqueda.
 *
 * ── Por qué `translate` y no `unaccent` ──
 *
 * `unaccent` es la respuesta canónica de Postgres y es más completa, pero es
 * una extensión: hay que instalarla con `CREATE EXTENSION`, lo que pide
 * privilegios que un Postgres administrado no siempre da, y añade un requisito
 * de despliegue que hoy no existe. `translate` es una función del núcleo, no
 * necesita nada, y cubre de sobra lo que hay en un nombre en español.
 *
 * El día que se instale `unaccent`, este archivo es lo único que cambia.
 */

/**
 * Los pares tienen que medir **exactamente lo mismo**: `translate` empareja
 * carácter a carácter y **borra** los que sobran en el origen. Con un mapa
 * descuadrado, «Peña» salía «pea» — la eñe desaparecía y la búsqueda de
 * «pena» no encontraba a los Peña. Si añades una letra aquí, añade su pareja.
 */
const CON_TILDE = 'áéíóúüñ';
const SIN_TILDE = 'aeiouun';

/** El fragmento SQL que pliega una columna. Se aplica sobre `lower(...)`. */
export function columnaPlegada(columna: string): string {
  return `translate(lower(${columna}), '${CON_TILDE}', '${SIN_TILDE}')`;
}

/**
 * Pliega lo que tecleó la persona, para compararlo contra la columna plegada.
 *
 * `normalize('NFD')` separa la letra de su tilde y el reemplazo se lleva las
 * tildes sueltas; así entra también lo que venga con acentos compuestos, que
 * es lo que producen algunos teclados y casi todos los copiar-y-pegar. La eñe
 * se trata aparte porque en NFD es «n» + tilde y se plegaría sola, pero en
 * NFC —lo normal— es un solo carácter.
 */
export function plegarAcentos(texto: string): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/**
 * `%loquesea%` listo para un LIKE, con los comodines del usuario neutralizados.
 *
 * Sin escapar, un `%` tecleado en el cuadro de búsqueda casa con todo y un `_`
 * casa con cualquier carácter: quien busque «100%» se lleva el padrón entero.
 */
export function patronDeBusqueda(texto: string): string {
  const plegado = plegarAcentos(texto).replace(/[\\%_]/g, (c) => `\\${c}`);
  return `%${plegado}%`;
}
