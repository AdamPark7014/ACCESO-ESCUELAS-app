/**
 * Lo que se debe, repartido por hijo.
 *
 * ── Qué se arregla ──
 *
 * La portada enseñaba el total y luego los cuatro primeros cargos, cortados
 * por `DESGLOSE_VISIBLE = 4`. Con un hijo eso es el desglose entero. Con tres y
 * dos conceptos cada uno son doce, y el papá veía cuatro renglones y un «y 8
 * cargos más» que no le decía de quién eran ni cuánto sumaban. El total sí era
 * el total —eso nunca estuvo mal— pero el reparto es lo que se necesita para
 * saber a quién le falta pagar la excursión.
 *
 * Ahora el corte es por hijo: una línea por cada uno con su subtotal, que son
 * tantas como hijos hay, y dentro el detalle recortado con su cuenta. Un papá
 * de tres hijos ve tres renglones, no cuatro cargos de dos hijos.
 *
 * ── Dos cosas que no se tocan ──
 *
 * 1. **El total es la suma de TODOS los pendientes**, quepan o no en el
 *    desglose. El día que el desglose y el total no cuadren, el que manda es el
 *    total: es lo que el colegio va a cobrar.
 * 2. `montoCentavos` es entero de centavos y se suma en centavos. Pasarlo a
 *    pesos antes de sumar es cómo aparecen los descuadres de un peso.
 */

import type { HijoPortalFamilia } from '@escuela/dominio';

/**
 * Un cargo sin pagar, ya con lo poco que la pantalla necesita.
 *
 * No hay campo de concepto: `CargoPlataforma` no lo tiene. Lo que identifica a
 * un cargo para la familia es el ciclo al que pertenece, y por eso es lo que
 * se enseña. Si algún día el esquema gana un concepto, entra aquí.
 */
export interface CargoPendiente {
  id: string;
  montoCentavos: number;
  vencido: boolean;
  ciclo: string | null;
}

export interface DeudaDelHijo {
  /** `null` = cargos que no se pudieron atribuir a ninguno de sus hijos. */
  hijoId: string | null;
  hijo: string;
  totalCentavos: number;
  /** Los que caben en pantalla. */
  visibles: CargoPendiente[];
  ocultos: number;
  cuantos: number;
  /** Alguno está vencido. Es lo que decide el color del renglón. */
  hayVencido: boolean;
}

export interface DeudaDeLaFamilia {
  totalCentavos: number;
  cuantos: number;
  porHijo: DeudaDelHijo[];
}

/** Solo cuentan los que el colegio todavía espera cobrar. */
const PENDIENTES = new Set(['PENDIENTE', 'VENCIDO']);

/**
 * Lo mínimo de un cargo para repartir la deuda. Lo cumple el cargo de la cuota
 * (`CargoConAlumno`) y lo cumple una colegiatura del estado de cuenta.
 */
export interface CargoDeuda {
  id: string;
  alumnoId: string | null;
  estado: string;
  montoCentavos: number;
  ciclo?: { nombre: string } | null;
  /** Es la cuota de acceso (se paga en `/cobranza`), no una colegiatura. */
  esCuota?: boolean;
}

/**
 * Las colegiaturas pendientes del estado de cuenta, como cargos de deuda.
 *
 * La portada leía `GET /cobranza/cargos`, que es la cuota de la plataforma, y
 * decía «No debes nada» a una familia con mensualidades vencidas (auditoría
 * 04-12-2026, impacto 1). El monto es el total de hoy (con recargo) y la
 * etiqueta es el concepto («Colegiatura diciembre»).
 */
export function cargosDeColegiaturas(ec: {
  hijos: ReadonlyArray<{ alumnoId: string; pendientes: ReadonlyArray<{ id: string; descripcion: string; totalCentavos: number; vencido: boolean }> }>;
}): CargoDeuda[] {
  return ec.hijos.flatMap((h) =>
    h.pendientes.map((p) => ({
      id: p.id,
      alumnoId: h.alumnoId,
      estado: p.vencido ? 'VENCIDO' : 'PENDIENTE',
      montoCentavos: p.totalCentavos,
      ciclo: { nombre: p.descripcion },
    })),
  );
}

/**
 * La cuota de acceso que le toca pagar a la familia. Se suma a las
 * colegiaturas: leer solo una de las dos fuentes decía «No debes nada» a quien
 * debía la otra. La que paga el colegio (`quienPaga: 'ESCUELA'`) no es su deuda.
 */
export function cargosDeCuota(
  cargos: ReadonlyArray<{
    id: string;
    alumnoId: string;
    estado: string;
    montoCentavos: number;
    quienPaga: string;
    ciclo?: { nombre: string } | null;
  }>,
): CargoDeuda[] {
  return cargos
    .filter((c) => c.quienPaga === 'FAMILIA')
    .map((c) => ({
      id: c.id,
      alumnoId: c.alumnoId,
      estado: c.estado,
      montoCentavos: c.montoCentavos,
      ciclo: { nombre: `Cuota de acceso ${c.ciclo?.nombre ?? ''}`.trim() },
      esCuota: true,
    }));
}

/** Dónde se paga lo que se debe: si solo falta la cuota de acceso, directo a ella. */
export function rutaDePago(cargos: readonly CargoDeuda[]): '/colegiaturas' | '/cobranza' {
  const debe = cargos.filter((c) => PENDIENTES.has(c.estado));
  return debe.length > 0 && debe.every((c) => c.esCuota) ? '/cobranza' : '/colegiaturas';
}

/**
 * Lo que la familia debe, por hijo y en total.
 *
 * `limite` recorta el detalle **de cada hijo**, no el de la familia. El orden
 * de los hijos es el que se le pase —la pantalla ya los ordenó de forma
 * estable— y el renglón sin hijo identificado va al final.
 *
 * Un hijo que no debe nada **no sale**: al revés que en las tareas, aquí el
 * silencio no esconde nada. «Ana: $0» es una línea que no le hace falta a
 * nadie, y el caso feliz —no deber nada— ya lo dice la pantalla entera con una
 * sola frase.
 */
export function deudaPorHijo(
  cargos: readonly CargoDeuda[],
  hijos: readonly HijoPortalFamilia[],
  { limite = 3 } = {},
): DeudaDeLaFamilia {
  const pendientes = cargos.filter((c) => PENDIENTES.has(c.estado));

  const orden = new Map(hijos.map((h, i) => [h.id, i]));
  const nombreDe = new Map(hijos.map((h) => [h.id, h.persona.nombre]));

  const cubos = new Map<string, CargoPendiente[]>();
  for (const c of pendientes) {
    // `alumnoId` viene siempre en la fila del cargo; `alumno.persona.nombre`
    // puede no venir si la relación no se incluyó. Se agrupa por el id, que es
    // el dato firme, y el nombre se saca de los hijos que ya tenemos.
    const clave = c.alumnoId && orden.has(c.alumnoId) ? c.alumnoId : ' sin-hijo';
    const lista = cubos.get(clave) ?? [];
    lista.push({
      id: c.id,
      montoCentavos: c.montoCentavos,
      vencido: c.estado === 'VENCIDO',
      ciclo: c.ciclo?.nombre ?? null,
    });
    cubos.set(clave, lista);
  }

  const porHijo = [...cubos.entries()]
    .sort(([a], [b]) => (orden.get(a) ?? Number.MAX_SAFE_INTEGER) - (orden.get(b) ?? Number.MAX_SAFE_INTEGER))
    .map<DeudaDelHijo>(([clave, lista]) => {
      // De más caro a más barato: si solo caben tres, que sean los tres que
      // más pesan en la cuenta.
      const ordenados = [...lista].sort((a, b) => b.montoCentavos - a.montoCentavos);
      const visibles = ordenados.slice(0, limite);
      return {
        hijoId: clave === ' sin-hijo' ? null : clave,
        hijo: nombreDe.get(clave) ?? 'Otros cargos del expediente',
        totalCentavos: ordenados.reduce((s, c) => s + c.montoCentavos, 0),
        visibles,
        ocultos: Math.max(0, ordenados.length - visibles.length),
        cuantos: ordenados.length,
        hayVencido: ordenados.some((c) => c.vencido),
      };
    });

  return {
    // El total sale de la lista entera y no de la suma de los cubos, para que
    // no pueda desviarse si algún día el reparto se complica.
    totalCentavos: pendientes.reduce((s, c) => s + c.montoCentavos, 0),
    cuantos: pendientes.length,
    porHijo,
  };
}
