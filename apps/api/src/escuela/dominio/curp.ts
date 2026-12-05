/**
 * La CURP, validada con el formato oficial (RENAPO). B-17: el padrón aceptaba
 * cualquier texto de hasta 18 caracteres y se guardó `XXXX010101HDFXXX00`.
 *
 * Dominio puro: sin Prisma ni Nest. Valida la ESTRUCTURA y el dígito
 * verificador; no puede saber si la CURP existe en el registro, eso solo lo
 * dice RENAPO.
 *
 * Estructura (18 caracteres):
 *   4 letras  — iniciales del nombre (la 2.ª es vocal o X)
 *   6 dígitos — fecha de nacimiento AAMMDD
 *   1 letra   — sexo: H, M o X (no binario, desde 2023)
 *   2 letras  — entidad de nacimiento (o NE si nació en el extranjero)
 *   3 letras  — consonantes internas
 *   1 carácter— homoclave (dígito si nació antes del 2000, letra desde el 2000)
 *   1 dígito  — verificador
 */

const ENTIDADES = 'AS|B[CS]|C[CLMSH]|D[FG]|G[TR]|HG|JC|M[CNS]|N[ETL]|OC|PL|Q[TR]|S[PLR]|T[CSL]|VZ|YN|ZS';

const FORMATO = new RegExp(
  String.raw`^[A-Z][AEIOUX][A-Z]{2}` + // iniciales
    String.raw`\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])` + // fecha AAMMDD
    '[HMX]' + // sexo
    `(?:${ENTIDADES})` + // entidad
    '[B-DF-HJ-NP-TV-Z]{3}' + // consonantes internas
    String.raw`[A-Z\d]` + // homoclave
    String.raw`\d$`, // verificador
);

/** El diccionario oficial del dígito verificador: la Ñ ocupa el lugar 24. */
const DICCIONARIO = '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';

/** Mayúsculas y sin espacios: así se compara y así se guarda. */
export function normalizarCurp(valor: string): string {
  return valor.replace(/\s+/g, '').toUpperCase();
}

/** El dígito verificador que le toca a los primeros 17 caracteres. */
export function digitoVerificadorCurp(base17: string): number {
  let suma = 0;
  for (let i = 0; i < 17; i++) {
    const valor = DICCIONARIO.indexOf(base17[i] ?? '');
    suma += (valor < 0 ? 0 : valor) * (18 - i);
  }
  return (10 - (suma % 10)) % 10;
}

/** ¿Es una fecha que existe? `AAMMDD` no distingue siglo, así que basta que exista en alguno. */
function fechaPosible(aa: number, mm: number, dd: number): boolean {
  // 29 de febrero: existe si el año es bisiesto en el siglo XX (aa % 4) o en el XXI (casi igual salvo 00).
  const diasPorMes = [31, aa % 4 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return dd >= 1 && dd <= (diasPorMes[mm - 1] ?? 0);
}

/**
 * ¿Es una CURP bien formada, con fecha posible y dígito verificador correcto?
 * Recibe el texto tal cual lo escribió la persona: lo normaliza.
 */
export function curpValida(valor: string): boolean {
  const curp = normalizarCurp(valor);
  if (curp.length !== 18 || !FORMATO.test(curp)) return false;
  const aa = Number(curp.slice(4, 6));
  const mm = Number(curp.slice(6, 8));
  const dd = Number(curp.slice(8, 10));
  if (!fechaPosible(aa, mm, dd)) return false;
  return digitoVerificadorCurp(curp.slice(0, 17)) === Number(curp[17]);
}

/** Lo que se le dice a quien la captura. */
export const MENSAJE_CURP_INVALIDA =
  'La CURP no es válida: debe tener 18 caracteres con el formato oficial y su dígito verificador correcto. Revísala contra el acta de nacimiento.';
