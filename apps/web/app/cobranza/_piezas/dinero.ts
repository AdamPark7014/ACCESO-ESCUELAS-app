import type { CargoConAlumno, EstadoCargo, ProveedorPago, QuienPaga } from '@escuela/dominio';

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
      para pintar nada. Los totales se recalculan sobre los cargos, que sí
      llegan en centavos y llegan completos (el endpoint no pagina).

   2. **Nada de `toFixed`.** Daba «$30300.00»: sin separador de miles y sin
      moneda. Trescientos pesos y treinta mil se leen igual de un vistazo si
      no hay comas. Va por `Intl` con `es-MX`/`MXN`.

   3. **El estado de un cargo se pinta siempre igual.** Cuatro estados, cuatro
      colores y cuatro frases, definidos una vez. La pantalla anterior imprimía
      la constante del enum en la cara del usuario (`PENDIENTE`, en mayúsculas
      de programador) y coloreaba solo el verde.
   ══════════════════════════════════════════════════════════════════════════ */

const FORMATO_PESOS = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Centavos → «$30,000.00». La única división entre 100 de la pantalla. */
export function pesos(centavos: number): string {
  return FORMATO_PESOS.format(centavos / 100);
}

const FORMATO_NUMERO = new Intl.NumberFormat('es-MX');

/** Conteos con separador de miles: «1,204 cargos». */
export const numero = (n: number): string => FORMATO_NUMERO.format(n);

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
  porEstado: Record<EstadoCargo, number>;
  /**
   * Qué proporción de lo cobrable ya se cobró, de 0 a 1. `null` cuando no hay
   * nada cobrable y el porcentaje no significaría nada.
   *
   * Lo condonado NO va en el denominador: es dinero al que el colegio
   * renunció, y contarlo como fallo de cobranza castiga a la escuela por dar
   * becas. Contarlo como cobrado sería peor todavía.
   */
  avance: number | null;
}

export function totalizar(cargos: readonly CargoConAlumno[]): Totales {
  const t: Totales = {
    cargos: cargos.length,
    emitidoCentavos: 0,
    cobradoCentavos: 0,
    pendienteCentavos: 0,
    vencidoCentavos: 0,
    condonadoCentavos: 0,
    porCobrarCentavos: 0,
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
  }

  t.porCobrarCentavos = t.pendienteCentavos + t.vencidoCentavos;
  const cobrable = t.cobradoCentavos + t.porCobrarCentavos;
  t.avance = cobrable > 0 ? t.cobradoCentavos / cobrable : null;
  return t;
}

/** «73 %». Sin decimales: el medio punto porcentual no cambia ninguna decisión. */
export const porcentaje = (fraccion: number): string => `${Math.round(fraccion * 100)} %`;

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
}

/**
 * Cuando el cargo apunta a una familia que no está en `/familias` —o cuando
 * ese listado no se pudo pedir— hay que decirlo, no inventar un nombre.
 */
export const SIN_FAMILIA = 'Familia sin identificar';

export function aFilas(
  cargos: readonly CargoConAlumno[],
  nombresDeFamilia: ReadonlyMap<string, string>,
): FilaCargo[] {
  return cargos.map((c) => {
    const alumno = c.alumno?.persona?.nombre ?? 'Alumno sin nombre';
    const familia = nombresDeFamilia.get(c.alumno?.familiaId ?? '') ?? SIN_FAMILIA;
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
    };
  });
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
        alumnosVistos: new Set<string>(),
      };
      mapa.set(clave, fila);
    }
    fila.cargos += 1;
    fila.alumnosVistos.add(f.alumnoId);
    if (f.estado === 'PAGADO') fila.cobradoCentavos += f.montoCentavos;
    else if (f.estado === 'CONDONADO') fila.condonadoCentavos += f.montoCentavos;
    else fila.porCobrarCentavos += f.montoCentavos;
  }

  return [...mapa.values()]
    .map(({ alumnosVistos, ...fila }) => ({ ...fila, alumnos: alumnosVistos.size }))
    .sort(
      (a, b) =>
        b.porCobrarCentavos - a.porCobrarCentavos || a.familia.localeCompare(b.familia, 'es-MX'),
    );
}
