import type { EstadoCargo, ProveedorPago, QuienPaga } from '@escuela/dominio';
import type { CargoDelCobroConSimulado, TotalesDeCobranza } from '../../../lib/api';

/**
 * El cargo con los cuatro campos del pago simulado que la fila ya trae.
 *
 * `CargoConAlumno` de `@escuela/dominio` no los declara todavía y este turno no
 * toca el paquete de dominio; el ensanche vive en `lib/api.ts` (W3-DINERO),
 * donde está comprobado contra la respuesta viva.
 */
type CargoConAlumno = CargoDelCobroConSimulado;

/* ══════════════════════════════════════════════════════════════════════════
   EL DINERO, EN UN SOLO SITIO

   Tres reglas que esta pantalla no puede romper, y por eso viven aquí y no
   repartidas por el JSX:

   1. **Los importes son enteros de centavos.** La API los guarda así a
      propósito. En cuanto un total se acumula en pesos con decimales
      flotantes, `300.00 * 77` deja de dar lo que da la caja. Aquí se suma en
      centavos y se divide UNA vez, al pintar.

      Ojo con `GET /cobranza/resumen`: su `pesosPendientes` ya viene dividido
      entre 100 —o sea, ya es un flotante— y por eso esta pantalla no lo usa
      para pintar nada.

      **Y ojo con de dónde salen los totales.** Se sumaban aquí sobre los 201
      cargos porque el endpoint los mandaba todos. Desde el 5-sep-2026
      `/cargos` pagina si se le pide, y sumar lo que hay a la vista pasa a ser
      la suma de una página: el indicador diría «cobrado $5,700» con un
      plantel que lleva cobrados $22,800, sin avisar de nada. Ahora hay dos
      productores del MISMO tipo `Totales` —`desdeSobre`, que es la verdad del
      servidor, y `totalizar`, que solo vale cuando el navegador tiene la
      colección entera— y la pantalla elige a sabiendas.

   2. **Nada de `toFixed`.** Daba «$30300.00»: sin separador de miles y sin
      moneda. Trescientos pesos y treinta mil se leen igual de un vistazo si
      no hay comas. Va por `Intl` con `es-MX`/`MXN`.

   3. **El estado de un cargo se pinta siempre igual.** Cuatro estados, cuatro
      colores y cuatro frases, definidos una vez. La pantalla anterior imprimía
      la constante del enum en la cara del usuario (`PENDIENTE`, en mayúsculas
      de programador) y coloreaba solo el verde.
   ══════════════════════════════════════════════════════════════════════════ */

/*
 * Los tres formatos salen ya de `lib/formato.ts`, que es donde el resto del
 * panel los busca. Estaban duplicados aquí y en otras cinco pantallas, con la
 * consecuencia previsible: el mismo dato escrito de dos maneras según la
 * pantalla. Las reglas de arriba no cambian —`pesos` sigue siendo la única
 * división entre 100— solo cambia dónde vive la línea.
 *
 * `pesos` de `lib/formato.ts` no fija `maximumFractionDigits`, pero con
 * `minimumFractionDigits: 2` y una moneda de dos decimales el resultado es el
 * mismo: «$30,000.00».
 */
export { numero, pesos, porcentaje } from '../../../lib/formato';

/**
 * Texto comparable para el buscador: sin acentos y en minúsculas.
 *
 * Sin esto, escribir «gomez» no encuentra a la Familia Gómez, que es
 * exactamente lo que teclea quien busca deprisa.
 */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/* ── Los cuatro estados ────────────────────────────────────────────────── */

export interface PintaEstado {
  /** Cómo se llama en pantalla. Nunca la constante del enum. */
  texto: string;
  /** Color del `Chip` de MUI. El tema los mapea a los tokens semánticos. */
  color: 'success' | 'warning' | 'error' | 'info';
  /** Token CSS para cifras y para el `tono` de un `Kpi`. */
  variable: string;
  /** Qué significa para quien lee. Va en el `title` y en las ayudas. */
  explicacion: string;
}

export const PINTA: Record<EstadoCargo, PintaEstado> = {
  PAGADO: {
    texto: 'Pagado',
    color: 'success',
    variable: 'var(--ae-exito)',
    explicacion: 'El dinero entró. No hay nada más que hacer con este cargo.',
  },
  PENDIENTE: {
    texto: 'Pendiente',
    color: 'warning',
    variable: 'var(--ae-aviso)',
    explicacion: 'Emitido y sin pagar. Es el único estado que admite cobro en línea.',
  },
  VENCIDO: {
    texto: 'Vencido',
    color: 'error',
    variable: 'var(--ae-peligro)',
    explicacion:
      'Fuera de plazo. La pasarela NO lo acepta: hay que resolverlo con la administración.',
  },
  CONDONADO: {
    texto: 'Condonado',
    color: 'info',
    variable: 'var(--ae-info)',
    explicacion: 'El colegio renunció a cobrarlo. Sigue contando como emitido, pero no como adeudo.',
  },
};

/** Quién paga, dicho en castellano y no en mayúsculas de base de datos. */
export const QUIEN_PAGA: Record<QuienPaga, string> = {
  FAMILIA: 'La familia',
  ESCUELA: 'El colegio',
};

/**
 * Un cargo solo se puede cobrar si está PENDIENTE.
 *
 * No es una regla de esta pantalla: `pagos.service.ts` (`assertPuedeCheckout`)
 * responde 400 «El cargo no está pendiente de pago» para cualquier otro
 * estado. Como en la base sembrada hay 24 cargos VENCIDOS, ofrecer el botón
 * garantizaba un error por cada clic.
 */
export const sePuedeCobrar = (estado: EstadoCargo): boolean => estado === 'PENDIENTE';

/**
 * Condonar sí acepta VENCIDO: el servicio solo rechaza PAGADO (no se condona
 * lo ya cobrado) y trata CONDONADO como idempotente.
 */
export const sePuedeCondonar = (estado: EstadoCargo): boolean =>
  estado === 'PENDIENTE' || estado === 'VENCIDO';

/* ── Totales ───────────────────────────────────────────────────────────── */

export interface Totales {
  cargos: number;
  emitidoCentavos: number;
  cobradoCentavos: number;
  pendienteCentavos: number;
  vencidoCentavos: number;
  condonadoCentavos: number;
  /** Lo que de verdad falta por entrar en caja: pendiente + vencido. */
  porCobrarCentavos: number;
  /**
   * De lo «cobrado», cuánto NO cobró nada: cargos dados por pagados por
   * simulación. Es la diferencia entre lo que la escuela cree tener y lo que
   * tiene, y por eso viaja en los totales y no solo en la fila.
   */
  simuladoCentavos: number;
  simuladoCargos: number;
  porEstado: Record<EstadoCargo, number>;
  /**
   * Qué proporción de lo cobrable ya se cobró, de 0 a 1. `null` cuando no hay
   * nada cobrable y el porcentaje no significaría nada.
   *
   * Lo condonado NO va en el denominador: es dinero al que el colegio
   * renunció, y contarlo como fallo de cobranza castiga a la escuela por dar
   * becas. Contarlo como cobrado sería peor todavía.
   *
   * Lo simulado sí sigue contando como cobrado aquí, a propósito: este
   * porcentaje mide gestión de cobranza —cuántos cargos se cerraron— y el
   * hueco de caja se dice aparte, con su propia cifra, que es donde se
   * entiende. Restarlo en dos sitios a la vez sería contarlo dos veces.
   */
  avance: number | null;
}

/**
 * Cuánto de lo cobrado es dinero de verdad.
 *
 * La pregunta de quien administra, en una función y no repetida en el JSX,
 * porque es una resta que no se puede equivocar.
 */
export const cobradoDeVerdadCentavos = (t: Totales): number =>
  t.cobradoCentavos - t.simuladoCentavos;

/**
 * Los totales del SERVIDOR, que son los del alcance completo.
 *
 * Es la fuente buena en cuanto la pantalla pide una página, y tiene una
 * propiedad que la suma local no puede tener: **no se mueve al filtrar por
 * estado**. `porEstado` llega de un `groupBy` y solo trae los estados que
 * existen, así que cada uno se lee con su cero.
 */
export function desdeSobre(t: TotalesDeCobranza): Totales {
  const de = (e: EstadoCargo) => t.porEstado[e] ?? { cargos: 0, centavos: 0 };
  const cobrable = t.cobradoCentavos + t.porCobrarCentavos;
  return {
    cargos: t.cargos,
    emitidoCentavos: t.emitidoCentavos,
    cobradoCentavos: t.cobradoCentavos,
    pendienteCentavos: de('PENDIENTE').centavos,
    vencidoCentavos: de('VENCIDO').centavos,
    condonadoCentavos: t.condonadoCentavos,
    porCobrarCentavos: t.porCobrarCentavos,
    simuladoCentavos: t.simuladoCentavos,
    simuladoCargos: t.simuladoCargos,
    porEstado: {
      PENDIENTE: de('PENDIENTE').cargos,
      PAGADO: de('PAGADO').cargos,
      VENCIDO: de('VENCIDO').cargos,
      CONDONADO: de('CONDONADO').cargos,
    },
    avance: cobrable > 0 ? t.cobradoCentavos / cobrable : null,
  };
}

/**
 * Suma local. **Solo vale si el navegador tiene la colección completa**: sobre
 * una página da el total de la página. Quien la llame tiene que haberlo
 * comprobado (`paginas === 1`); si no, lo que toca es `desdeSobre`.
 *
 * Sigue haciendo falta para un ámbito que el servidor no sabe agregar: el
 * filtro por ciclo, que `/cargos` no acepta.
 */
export function totalizar(cargos: readonly CargoConAlumno[]): Totales {
  const t: Totales = {
    cargos: cargos.length,
    emitidoCentavos: 0,
    cobradoCentavos: 0,
    pendienteCentavos: 0,
    vencidoCentavos: 0,
    condonadoCentavos: 0,
    porCobrarCentavos: 0,
    simuladoCentavos: 0,
    simuladoCargos: 0,
    porEstado: { PENDIENTE: 0, PAGADO: 0, CONDONADO: 0, VENCIDO: 0 },
    avance: null,
  };

  for (const c of cargos) {
    t.emitidoCentavos += c.montoCentavos;
    t.porEstado[c.estado] += 1;
    if (c.estado === 'PAGADO') t.cobradoCentavos += c.montoCentavos;
    else if (c.estado === 'PENDIENTE') t.pendienteCentavos += c.montoCentavos;
    else if (c.estado === 'VENCIDO') t.vencidoCentavos += c.montoCentavos;
    else t.condonadoCentavos += c.montoCentavos;
    if (esSimulado(c)) {
      t.simuladoCentavos += c.montoCentavos;
      t.simuladoCargos += 1;
    }
  }

  t.porCobrarCentavos = t.pendienteCentavos + t.vencidoCentavos;
  const cobrable = t.cobradoCentavos + t.porCobrarCentavos;
  t.avance = cobrable > 0 ? t.cobradoCentavos / cobrable : null;
  return t;
}

/* ── El pago que no cobró nada ─────────────────────────────────────────── */

/**
 * ¿Este cargo figura pagado sin que entrara un peso?
 *
 * Se lee `simulado`, que es lo que **calcula el servidor**, y no `pagoSimulado`
 * a secas: la columna nació el 5-sep-2026 y en los cargos que se saldaron antes
 * vale `false` aunque nadie pagara nada —ahí el único rastro es el `PagoIntento`
 * con proveedor DEMO, que el servidor ya mira—. Deducirlo aquí otra vez sería
 * una segunda opinión sobre el mismo hecho, y la que fallara sería esta.
 */
export const esSimulado = (c: CargoConAlumno): boolean => c.simulado === true;

/**
 * El importe unitario que se está usando en un ciclo.
 *
 * El precio no es una constante del producto: vive en `tenant.montoAnualCentavos`
 * y ninguna ruta lo publica. Lo que sí tenemos son los cargos ya emitidos, y
 * todos los de un ciclo valen lo mismo. Se toma el más repetido en vez del
 * primero por si alguna vez conviven dos importes tras un cambio de precio.
 *
 * `null` cuando no hay ni un cargo de ese ciclo: entonces no se sabe, y el
 * diálogo de emisión lo dice en vez de inventarse trescientos pesos.
 */
export function importeUnitario(cargos: readonly CargoConAlumno[]): number | null {
  if (cargos.length === 0) return null;
  const cuenta = new Map<number, number>();
  for (const c of cargos) cuenta.set(c.montoCentavos, (cuenta.get(c.montoCentavos) ?? 0) + 1);
  let mejor: number | null = null;
  let veces = 0;
  for (const [monto, n] of cuenta) {
    if (n > veces) {
      mejor = monto;
      veces = n;
    }
  }
  return mejor;
}

/* ── Filas de la tabla de cargos ───────────────────────────────────────── */

/**
 * El cargo aplanado para el `DataGrid`.
 *
 * Se aplana porque ordenar por `alumno.persona.nombre` obliga a un
 * `valueGetter` por columna, y porque el buscador necesita un solo texto ya
 * normalizado en vez de recorrer tres objetos en cada tecla.
 */
export interface FilaCargo {
  id: string;
  alumno: string;
  alumnoId: string;
  familiaId: string;
  familia: string;
  ciclo: string;
  cicloId: string;
  quienPaga: QuienPaga;
  estado: EstadoCargo;
  montoCentavos: number;
  motivo: string | null;
  /** Nombre de alumno + familia, sin acentos, para filtrar por texto. */
  buscable: string;
  /** Cuántos intentos de pago hay registrados (la API manda los 3 últimos). */
  intentos: number;
  /** Proveedor del intento más reciente, si alguna vez se intentó cobrar. */
  ultimoProveedor: ProveedorPago | null;
  /** Figura pagado y no entró dinero. Ver `esSimulado`. */
  simulado: boolean;
  /** Por qué se dio por pagado sin cobrar, si consta en la fila. */
  motivoPago: string | null;
  /** Id de quien lo registró. La API no publica su nombre, solo el id. */
  registradoPorId: string | null;
}

/**
 * Cuando el cargo apunta a una familia que no está en `/familias` —o cuando
 * ese listado no se pudo pedir— hay que decirlo, no inventar un nombre.
 */
export const SIN_FAMILIA = 'Familia sin identificar';

export function aFilas(
  cargos: readonly CargoConAlumno[],
  nombresDeFamilia: ReadonlyMap<string, string> = new Map(),
): FilaCargo[] {
  return cargos.map((c) => {
    const alumno = c.alumno?.persona?.nombre ?? 'Alumno sin nombre';
    const familia =
      c.alumno?.familia?.nombre ??
      nombresDeFamilia.get(c.alumno?.familiaId ?? '') ??
      SIN_FAMILIA;
    const ultimo = c.intentos?.[0] ?? null;
    return {
      id: c.id,
      alumno,
      alumnoId: c.alumnoId,
      familiaId: c.alumno?.familiaId ?? '',
      familia,
      ciclo: c.ciclo?.nombre ?? 'Sin ciclo',
      cicloId: c.cicloId,
      quienPaga: c.quienPaga,
      estado: c.estado,
      montoCentavos: c.montoCentavos,
      motivo: c.motivoCondonacion,
      buscable: normalizar(`${alumno} ${familia}`),
      intentos: c.intentos?.length ?? 0,
      ultimoProveedor: ultimo ? ultimo.proveedor : null,
      simulado: esSimulado(c),
      motivoPago: c.motivoPago ?? null,
      registradoPorId: c.registradoPorId ?? null,
    };
  });
}

/**
 * Cómo se pinta un cargo simulado, que NO es cómo se pinta uno cobrado.
 *
 * `PINTA` va por estado y un cargo simulado está PAGADO: por esa puerta le
 * tocaría el verde de «el dinero entró», que es exactamente la frase falsa. En
 * vez de meter el caso dentro de `PINTA` —que es un mapa del enum y debe
 * seguir siéndolo— se resuelve aquí, en un solo sitio, y la tabla y el estado
 * de cuenta beben de él.
 *
 * El ámbar y no el rojo a propósito: no es un error del sistema ni un fraude,
 * es una decisión firmada por alguien de dirección con su motivo. Lo que no
 * puede es leerse como caja.
 */
export function pintaDeFila(fila: { estado: EstadoCargo; simulado: boolean }): PintaEstado {
  if (!fila.simulado) return PINTA[fila.estado];
  return {
    texto: 'Pagado sin cobro',
    color: 'warning',
    variable: 'var(--ae-aviso)',
    explicacion:
      'Alguien de dirección lo dio por pagado sin que entrara dinero. Cuenta como cargo cerrado, pero no como caja.',
  };
}

/* ── Totales por familia ───────────────────────────────────────────────── */

/**
 * La pregunta que la tabla de cargos no contesta: **a quién hay que llamar**.
 *
 * Con 201 cargos y 138 familias, una lista por cargo no dice que los Ramírez
 * deben tres colegiaturas. Esto agrupa por familia y ordena por adeudo, que es
 * el orden en el que se hacen las llamadas.
 */
export interface FilaFamilia {
  id: string;
  familia: string;
  alumnos: number;
  cargos: number;
  porCobrarCentavos: number;
  cobradoCentavos: number;
  condonadoCentavos: number;
  /**
   * Cuánto de lo «pagado» de esta familia no cobró nada. Va aquí y no solo en
   * el total del plantel porque la pregunta «¿esta familia pagó?» se contesta
   * en esta fila, y un «Pagado: $600» de una familia que no pagó nada es la
   * misma mentira en pequeño.
   */
  simuladoCentavos: number;
}

export function porFamilia(filas: readonly FilaCargo[]): FilaFamilia[] {
  const mapa = new Map<string, FilaFamilia & { alumnosVistos: Set<string> }>();

  for (const f of filas) {
    // La clave es el id, no el nombre: dos familias pueden apellidarse igual.
    const clave = f.familiaId || `sin-familia:${f.alumnoId}`;
    let fila = mapa.get(clave);
    if (!fila) {
      fila = {
        id: clave,
        familia: f.familia,
        alumnos: 0,
        cargos: 0,
        porCobrarCentavos: 0,
        cobradoCentavos: 0,
        condonadoCentavos: 0,
        simuladoCentavos: 0,
        alumnosVistos: new Set<string>(),
      };
      mapa.set(clave, fila);
    }
    /* El nombre lo pone el primer cargo que llegue con uno de verdad, no el
       primero a secas. `/cargos` viaja paginado y el orden lo elige el
       servidor: si el cargo que abría el grupo venía sin `alumno.familia`, la
       familia entera se quedaba «sin identificar» —y con otra página, con su
       nombre—. El mismo hogar salía llamado de dos maneras según por dónde se
       hubiera entrado, y una lista de llamadas no se puede leer así. */
    if (fila.familia === SIN_FAMILIA && f.familia !== SIN_FAMILIA) fila.familia = f.familia;
    fila.cargos += 1;
    fila.alumnosVistos.add(f.alumnoId);
    if (f.estado === 'PAGADO') fila.cobradoCentavos += f.montoCentavos;
    else if (f.estado === 'CONDONADO') fila.condonadoCentavos += f.montoCentavos;
    else fila.porCobrarCentavos += f.montoCentavos;
    if (f.simulado) fila.simuladoCentavos += f.montoCentavos;
  }

  return [...mapa.values()]
    .map(({ alumnosVistos, ...fila }) => ({ ...fila, alumnos: alumnosVistos.size }))
    .sort(
      (a, b) =>
        b.porCobrarCentavos - a.porCobrarCentavos || a.familia.localeCompare(b.familia, 'es-MX'),
    );
}
