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
/**
 * La política de acceso: capacidades por rol y los destinos ya resueltos.
 *
 * Se exporta desde aquí —y no se copia a cada cliente— porque es la lección
 * que NEXARA pagó dos veces: allí la misma matriz existe en web, API, Kotlin y
 * Swift, ~1 170 líneas a mano, y nada que las sincronice. El servidor la sirve
 * masticada por `GET /tenants/:tenantId/me/navegacion`.
 */
export * from './acceso';

/**
 * Alcance de una dirección por nivel o carrera (decisión de Adam, 05-12-2026).
 */
export * from './alcance-direccion';

/**
 * Ciclos escolares y grupos: nombre generado, grados por nivel y validación (alta del colegio, 05-12-2026).
 */
export * from './estructura';

/**
 * El motivo de un justificante: categoría cerrada y nota reservada (decisión de Adam, 05-12-2026, e).
 */
export * from './justificante-motivo';

/**
 * La boleta del alumno con cuenta propia: versión por nivel y grado, y la lectura de cada resultado
 * (decisión de Adam, 05-12-2026 19:59 UTC: «todos los niveles»).
 */
export * from './boleta-alumno';

/**
 * Comunicados, mensajes directos y «Enterado»: quién manda a dónde, acuses y reglas de la conversación
 * (decisión de Adam, 05-12-2026 19:59 UTC).
 */
export * from './comunicados';

/**
 * Plantillas de institución y materias SEP 2022: alta de escuelas sin código (propuesta aprobada, 07-12-2026).
 */
export * from './plantillas';
export * from './calendarios';

/**
 * Plan de cobro ligado a la inscripción: calendario, cargos de quien entra a medio ciclo, pronto pago y el ejemplo
 * de una familia (bloque 4, 07-12-2026).
 */
export * from './plan-cobro';

/**
 * Universidad solo donde el colegio tiene oferta libre: el menú de `/me/navegacion` y la web con la misma regla
 * (bloque 5, 07-12-2026).
 */
export * from './oferta-libre';

/**
 * Horas y rangos de horas: «8:00–9:30» en web, Android e iOS (capataz, 07-12-2026).
 */
export * from './horas';
