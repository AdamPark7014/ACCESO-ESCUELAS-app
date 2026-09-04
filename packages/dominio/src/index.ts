/**
 * `@escuela/dominio` — el vocabulario compartido entre el API y la web.
 *
 * Existe para que `apps/web` deje de tipar `Promise<any[]>`. Los tipos están
 * derivados de los servicios reales de `apps/api` y las enumeraciones están
 * verificadas contra `schema.prisma` por una prueba, no por confianza.
 *
 * Dos cosas que hay que saber antes de usarlo:
 *
 *  1. Las fechas viajan como **string ISO**, no como `Date`. Ver `FechaIso`.
 *  2. Aquí no hay ni habrá plantillas biométricas ni `photoData`. Es una
 *     regla del producto, no un descuido (ADR-0005 / LFPDPPP).
 */
export * from './enums';
export * from './entidades';
export * from './respuestas';
