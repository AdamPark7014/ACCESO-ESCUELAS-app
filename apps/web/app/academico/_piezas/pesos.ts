/* ══════════════════════════════════════════════════════════════════════════
   LOS PESOS DE LOS PERIODOS, CONTADOS EN EL NAVEGADOR

   El servidor manda el veredicto (`ponderacion`) en cada respuesta, y ese es
   el que manda. Esto de aquí es para el rato en el que el director está
   TECLEANDO y todavía no ha guardado nada: enseñar la suma solo después de
   guardar es lo mismo que no enseñarla, porque el error se descubre cuando ya
   está escrito.

   El criterio es el mismo, a propósito y palabra por palabra, que
   `veredictoPesos()` y `pesosEquitativos()` de
   `apps/api/src/escuela/dominio/boleta.ts`. Si allá cambia, aquí también: una
   pantalla que diga «cuadra» sobre algo que el servidor rechaza es peor que
   una pantalla que no diga nada.

   Por qué la tolerancia no es cero: `Decimal(4,3)` guarda tres decimales, así
   que tres trimestres iguales son 0.333 + 0.333 + 0.334 y cuatro son 0.250 ×4.
   Exigir el 1.000 exacto en coma flotante rechazaría repartos que la base
   guarda perfectos.
   ══════════════════════════════════════════════════════════════════════════ */

/** Los que caben en `Decimal(4,3)`. */
const DECIMALES_PESO = 3;

/** `boleta.ts: toleranciaPesos`. Crece con el número de periodos. */
export function toleranciaDePesos(cuantosPeriodos: number): number {
  return Math.max(cuantosPeriodos, 1) * 0.0005 + 1e-9;
}

/** La suma, redondeada a seis decimales para que no salgan colas de coma flotante. */
export function sumaDePesos(pesos: readonly number[]): number {
  const bruta = pesos.reduce((t, p) => t + (Number.isFinite(p) ? p : 0), 0);
  return Math.round(bruta * 1e6) / 1e6;
}

/** Lo que falta (positivo) o lo que sobra (negativo) para llegar a 1. */
export function faltanteDePesos(pesos: readonly number[]): number {
  return Math.round((1 - sumaDePesos(pesos)) * 1e6) / 1e6;
}

/**
 * ¿Se puede calcular la calificación final del ciclo con estos pesos?
 *
 * Sin periodos NO cuadra, igual que en el servidor: cero periodos no es «todo
 * en orden», es «todavía no se puede promediar nada».
 */
export function pesosCuadran(pesos: readonly number[]): boolean {
  if (pesos.length === 0) return false;
  return Math.abs(1 - sumaDePesos(pesos)) <= toleranciaDePesos(pesos.length);
}

/** Los que están fuera de [0, 1]. Eso no es redondeo: es un dato mal capturado. */
export function pesosInvalidos<T extends { peso: number }>(periodos: readonly T[]): T[] {
  return periodos.filter((p) => !Number.isFinite(p.peso) || p.peso < 0 || p.peso > 1);
}

/**
 * El reparto que haría «Normalizar»: suma 1 EXACTO con tres decimales.
 *
 * El sobrante va al último (0.333 / 0.333 / 0.334) en vez de repartirse, para
 * que el resultado sea determinista y mañana vuelva a salir igual. Se calcula
 * aquí para poder ENSEÑARLO antes de pulsar, no para escribirlo: quien escribe
 * es `POST .../normalizar-pesos`.
 */
export function repartoEquitativo(cuantosPeriodos: number): number[] {
  if (cuantosPeriodos <= 0) return [];
  const escala = 10 ** DECIMALES_PESO;
  const base = Math.floor(escala / cuantosPeriodos);
  const pesos = Array.from({ length: cuantosPeriodos }, () => base / escala);
  pesos[cuantosPeriodos - 1] = (escala - base * (cuantosPeriodos - 1)) / escala;
  return pesos;
}

/**
 * Un peso en porcentaje, con un decimal y coma decimal.
 *
 * Un decimal y no cero: con cero, 0.333 y 0.334 se pintan los dos como «33 %»
 * y el director no puede ver por qué la suma no le da. Se formatea a mano y no
 * con `Intl` para que el texto sea el mismo en cualquier navegador.
 */
export function pesoLegible(peso: number): string {
  if (!Number.isFinite(peso)) return '—';
  return `${(peso * 100).toFixed(1).replace('.', ',')} %`;
}

/** Cómo se llama lo que pasa con la suma, en una frase para un director. */
export type VeredictoLocal = 'cuadra' | 'falta' | 'sobra' | 'sin-periodos';

export function veredictoDeLaSuma(pesos: readonly number[]): VeredictoLocal {
  if (pesos.length === 0) return 'sin-periodos';
  if (pesosCuadran(pesos)) return 'cuadra';
  return faltanteDePesos(pesos) > 0 ? 'falta' : 'sobra';
}

/**
 * La frase que va debajo de la suma. Dice qué pasa HOY con las boletas, no
 * qué debería sumar: «suman 0,7» no le explica a nadie por qué la boleta de su
 * hijo sale sin promedio final.
 */
export function explicarLaSuma(pesos: readonly number[]): string {
  const suma = sumaDePesos(pesos);
  const falta = faltanteDePesos(pesos);
  switch (veredictoDeLaSuma(pesos)) {
    case 'sin-periodos':
      return 'Todavía no hay periodos, así que no hay nada que ponderar. Mientras no los haya, no se puede capturar ninguna calificación.';
    case 'cuadra':
      return 'Los pesos cuadran: la calificación final del ciclo ya se puede calcular.';
    case 'falta':
      return `Los pesos suman ${pesoLegible(suma)} y falta ${pesoLegible(falta)}. Mientras no lleguen al 100 %, la calificación final del ciclo no se calcula: el servidor prefiere no dar un número antes que dar uno que miente.`;
    case 'sobra':
      return `Los pesos suman ${pesoLegible(suma)}, que es ${pesoLegible(-falta)} de más. Mientras se pasen del 100 %, la calificación final del ciclo no se calcula.`;
  }
}
