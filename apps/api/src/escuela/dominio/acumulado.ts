import type { NivelEscolar } from '@escuela/dominio';

/**
 * Cuántas faltas lleva un alumno en el periodo, y cuántas lleva su grupo.
 *
 * ── Por qué existe este archivo ──
 *
 * El portal del papá contestaba «¿llegó hoy?» y nada más. Eso no es lo que
 * cambia el comportamiento: lo que lo cambia es el ACUMULADO, y está medido.
 *
 * Rogers y Feller (*Nature Human Behaviour*, abril 2018), sobre 28,000 alumnos
 * de K-12, mandaron a las familias hasta cinco postales durante el ciclo. Un
 * recordatorio genérico —«la asistencia importa»— bajó la probabilidad de
 * faltar un 8 %. Decirle al tutor **cuántos días lleva faltando su hijo** la
 * bajó un 10 %. Y decírselo **comparado con lo que faltan sus compañeros**, un
 * 11 %. El mecanismo que identificaron: los papás subestiman cuánto se acumula
 * a lo largo de un año, porque cada falta suelta parece poca cosa.
 *
 * Bergman y Chan (*Journal of Human Resources* 56(1), 2021) llegan a lo mismo
 * por otro camino: avisos semanales automáticos con faltas, calificaciones y
 * tareas pendientes dieron 27 % menos materias reprobadas y 12 % más
 * asistencia, con efecto mayor en los alumnos que peor iban.
 *
 * De ahí las dos cifras que este módulo calcula y ninguna más: **lo que lleva
 * el alumno** y **lo que lleva el grupo**. No es un tablero de analítica.
 *
 * ── Lo que aquí NO se hace ──
 *
 * No se decide si hoy alguien está ausente. Eso lo hace el motor de
 * `dominio/inasistencia.ts`, que mira la hora de corte del nivel, la salud de
 * las puertas y los candados de concentración. Esto solo cuenta hacia atrás
 * sobre lo que ya pasó, y por eso puede ser una función pura.
 */

/** Un día que el plantel no abre. `nivel: null` = no abre para nadie. */
export interface DiaNoLaborableRef {
  fecha: string;
  nivel: NivelEscolar | null;
}

/** «desde» y «hasta» inclusive, como los guarda `Justificante`. */
export interface RangoJustificado {
  desde: string;
  hasta: string;
}

export interface AlumnoParaAcumular {
  alumnoId: string;
  nivel: NivelEscolar;
  grupoId: string | null;
  /**
   * Días «YYYY-MM-DD» con al menos un paso de entrada. Puede traer repetidos.
   *
   * **Todos los orígenes cuentan**, torniquete y captura a mano: la pregunta
   * es «¿vino?», y un lector averiado no puede convertir a un niño que vino en
   * una falta.
   */
  diasConEntrada: readonly string[];
  /**
   * Días cuya entrada el motor selló como RETARDO.
   *
   * **Solo pasos del torniquete.** Quien llene esta lista tiene que filtrar por
   * origen antes: un RETARDO deducido de la hora que tecleó un adulto no es un
   * retardo, es una suposición con formato de dato. El filtro vive en
   * `AcumuladoService.calcular`, que es quien habla con la base.
   */
  diasConRetardo: readonly string[];
  justificantes: readonly RangoJustificado[];
}

export interface AcumuladoDeAlumno {
  alumnoId: string;
  /** Días que el plantel abrió para SU nivel dentro del rango. */
  diasHabiles: number;
  /** Días hábiles en los que consta que entró. */
  presentes: number;
  /** Días hábiles sin entrada y sin justificante. Es la cifra que se enseña. */
  faltas: number;
  /** Días hábiles sin entrada pero cubiertos por un justificante. */
  faltasJustificadas: number;
  /** Días hábiles en los que entró tarde. Llegar tarde NO es faltar. */
  retardos: number;
}

/**
 * Con menos de este número de alumnos, el grupo no se publica como referencia.
 *
 * No es una decisión de estadística sino de privacidad: en un grupo de tres, «tu
 * hijo lleva 4 y el grupo lleva 1» permite deducir las faltas de los otros dos.
 * Es el mismo umbral que usa `MINIMO_ALUMNOS_PARA_CANDADO` en el motor de
 * inasistencia, y por la misma razón: por debajo de cinco, un agregado deja de
 * ser un agregado.
 */
export const MINIMO_ALUMNOS_PARA_COMPARAR = 5;

const DIA_MS = 86_400_000;

/**
 * Los días «YYYY-MM-DD» del rango, extremos incluidos.
 *
 * Ancladas a mediodía UTC, igual que en el resto del proyecto: a las 12:00Z
 * ninguna zona de México cambia de día, ni con horario de verano. Sumar 24 h
 * sobre medianoche sí salta o repite un día en el cambio de horario.
 */
export function diasDelRango(desde: string, hasta: string): string[] {
  const dias: string[] = [];
  let t = Date.parse(`${desde}T12:00:00Z`);
  const fin = Date.parse(`${hasta}T12:00:00Z`);
  // Tope de seguridad: un ciclo escolar no pasa de ~400 días. Si alguien pide
  // un rango absurdo por la URL, esto no se convierte en un bucle eterno.
  for (let i = 0; t <= fin && i < 400; i++, t += DIA_MS) {
    dias.push(new Date(t).toISOString().slice(0, 10));
  }
  return dias;
}

/** Sábado o domingo, leído a mediodía UTC. */
export function esFinDeSemana(fecha: string): boolean {
  const d = new Date(`${fecha}T12:00:00Z`).getUTCDay();
  return d === 0 || d === 6;
}

/**
 * Los días que el plantel abrió para un nivel, dentro del rango.
 *
 * Un día no laborable con `nivel: null` cierra para todos; con nivel, solo para
 * ese —el consejo técnico de preescolar no le quita un día hábil a secundaria—.
 */
export function diasHabilesDe(
  desde: string,
  hasta: string,
  nivel: NivelEscolar,
  diasNoLaborables: readonly DiaNoLaborableRef[],
): string[] {
  const cerrados = new Set(
    diasNoLaborables
      .filter((d) => d.nivel === null || d.nivel === nivel)
      .map((d) => d.fecha),
  );
  return diasDelRango(desde, hasta).filter((f) => !esFinDeSemana(f) && !cerrados.has(f));
}

/** ¿Cae `fecha` dentro de algún justificante? Los rangos son inclusivos. */
export function estaJustificado(
  fecha: string,
  justificantes: readonly RangoJustificado[],
): boolean {
  return justificantes.some((j) => fecha >= j.desde && fecha <= j.hasta);
}

/**
 * El acumulado de UN alumno sobre los días hábiles que se le pasen.
 *
 * Tres decisiones que valen más que el código:
 *
 * 1. **Un retardo cuenta como presente.** Llegar tarde no es faltar, y meterlos
 *    en el mismo número le diría a una madre que su hijo faltó cuando estuvo
 *    todo el día en clase. Van por separado.
 * 2. **Las entradas fuera de día hábil se ignoran.** Si un alumno pasó el
 *    torniquete un sábado —un ensayo, un partido— eso no le regala un día.
 * 3. **Lo justificado se resta de las faltas y se dice aparte.** «3 faltas, 1
 *    justificada» es la verdad; enseñar solo «3» castiga al que avisó, que es
 *    justo el comportamiento que el portal quiere premiar.
 */
export function acumularAlumno(
  alumno: AlumnoParaAcumular,
  diasHabiles: readonly string[],
): AcumuladoDeAlumno {
  const habiles = new Set(diasHabiles);
  const entradas = new Set([...alumno.diasConEntrada].filter((f) => habiles.has(f)));
  const retardos = new Set([...alumno.diasConRetardo].filter((f) => entradas.has(f)));

  let faltas = 0;
  let justificadas = 0;
  for (const dia of diasHabiles) {
    if (entradas.has(dia)) continue;
    if (estaJustificado(dia, alumno.justificantes)) justificadas++;
    else faltas++;
  }

  return {
    alumnoId: alumno.alumnoId,
    diasHabiles: diasHabiles.length,
    presentes: entradas.size,
    faltas,
    faltasJustificadas: justificadas,
    retardos: retardos.size,
  };
}

/**
 * La cifra con la que se compara: la MODA de faltas del grupo.
 *
 * Moda y no promedio, y es exactamente lo que midieron Rogers y Feller: «the
 * modal number of absences among their child's classmates». La razón es que el
 * promedio lo arrastra un solo alumno con veinte faltas y deja al resto del
 * grupo pareciendo peor de lo que está; la moda dice «lo normal en su salón»,
 * que es la comparación que el papá entiende y la que movió la aguja.
 *
 * Devuelve `null` cuando el grupo es demasiado pequeño para publicar un
 * agregado sin señalar a nadie. `null` significa «no se compara», nunca cero.
 */
export function modaDeFaltas(
  faltasDelGrupo: readonly number[],
  minimo: number = MINIMO_ALUMNOS_PARA_COMPARAR,
): number | null {
  if (faltasDelGrupo.length < minimo) return null;

  const cuenta = new Map<number, number>();
  for (const n of faltasDelGrupo) cuenta.set(n, (cuenta.get(n) ?? 0) + 1);

  let moda = 0;
  let mejor = -1;
  // Empate: gana el valor más bajo. Con dos modas igual de frecuentes, decirle
  // al papá la mayor le da una excusa que el dato no sostiene.
  for (const [valor, veces] of [...cuenta.entries()].sort((a, b) => a[0] - b[0])) {
    if (veces > mejor) {
      mejor = veces;
      moda = valor;
    }
  }
  return moda;
}
