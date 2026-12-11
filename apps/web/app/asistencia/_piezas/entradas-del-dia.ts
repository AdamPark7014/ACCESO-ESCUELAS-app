/**
 * «¿Quién faltó hoy en tercero B?» — la pregunta que esta pantalla existe
 * para contestar. Aquí se contesta, sin React y sin pintar nada, para que la
 * regla se pueda leer entera y discutir.
 *
 * ── El problema de fondo ──
 *
 * `GET /asistencia?fecha=` devuelve **quién sí pasó**. Del que no pasó no hay
 * fila: la falta es la ausencia de dato. Para contar faltas hay que traerse
 * la matrícula y restar, y eso tiene tres trampas que este archivo trata una
 * por una:
 *
 * 1. **Los alumnos dados de baja no son faltas.** Hay ocho en la base
 *    sembrada. Contarlos infla el ausentismo y con él la conversación con las
 *    familias. Se excluyen y se dice cuántos se excluyeron.
 * 2. **Un lector caído se ve exactamente igual que un grupo que no vino.**
 *    Es la lección de `escuela/dominio/salud-puertas.ts`. Por eso
 *    `gruposMudos` marca al grupo con cero pasos mientras el resto del
 *    plantel sí registró: antes de contarlo como veinte faltas, hay que ir a
 *    mirar el torniquete.
 * 3. **La matrícula es la de HOY, los marcajes son los del día consultado.**
 *    Al mirar un día de hace tres semanas se cruza con el padrón actual: un
 *    alumno inscrito después no aparece, y uno dado de baja desde entonces
 *    tampoco. Es una aproximación y la pantalla lo dice cuando la fecha no es
 *    la de hoy.
 *
 * ── Y el retardo: ya no se calcula aquí ──
 *
 * Hasta hoy este archivo recibía un `limiteRetardoMin` y comparaba horas en el
 * navegador contra un campo que el usuario podía mover. Eso se acabó: cada
 * marcaje **viaja con su `clasificacion`**, congelada por el motor de acceso
 * en el momento del paso y contra la jornada del NIVEL del alumno —que no es
 * la misma para secundaria (07:15) que para preescolar (08:45), y una hora
 * única en la pantalla no podía ser correcta para los dos a la vez—.
 *
 * La regla nueva cabe en una línea: **el veredicto se lee, no se deduce.** Y
 * de ahí sale la única sutileza que hay que entender antes de tocar esto:
 *
 * > `clasificacion: null` NO es «puntual». Es «este paso nunca pasó por el
 * > motor»: es el estado de todo lo anterior a que la jornada existiera como
 * > dato, y en la base hay marcajes así a propósito. Pintarlo como presente
 * > puntual sería exactamente el mismo pecado que quitamos —afirmar una
 * > puntualidad que nadie ha calculado—, solo que ahora en silencio y sin el
 * > letrero que al menos avisaba. Por eso tiene estado propio,
 * > `SIN_CLASIFICAR`, y se cuenta aparte.
 *
 * Se rellena desde `/asistencia/jornada`, con el botón de reclasificar.
 */

import type { ClasificacionPaso, MarcajeAsistencia, NivelEscolar } from '@escuela/dominio';

/** Lo mínimo que necesita la consulta de entradas de un alumno. */
export interface AlumnoEnLista {
  id: string;
  nombre: string;
  activo: boolean;
  nivel: NivelEscolar;
  grupoId: string | null;
  /** Ya resuelto a texto: «3o Primaria B» o «Sin grupo». */
  grupo: string;
}

export const SIN_GRUPO = 'Sin grupo';

/**
 * Estado del día de un alumno. Seis, y ninguno es decorativo:
 *
 * - `FALTA` — ni un solo paso. La ausencia de dato.
 * - `RETARDO` — el motor dijo `RETARDO`. Cuenta en el expediente.
 * - `DESCARTADO` — el motor vio la entrada y dijo `NINGUNA`: un intento que
 *   el lector marcó fallido, o un segundo paso comido por el anti-passback.
 *   Consta que el torniquete habló, no que el alumno entrara.
 * - `MARCADO_A_MANO` — el maestro (o dirección) registró la entrada a mano
 *   (pase de lista, 11-12-2026): consta que estuvo, no a qué hora llegó. La
 *   hora guardada es la del tecleo, así que ni se enseña como llegada ni se
 *   juzga su puntualidad.
 * - `SIN_CLASIFICAR` — hay entrada y **nadie la ha juzgado** (`null`). Ni
 *   puntual ni retardo: desconocido, y así se dice.
 * - `SIN_ENTRADA` — no es teórico: si el torniquete de entrada falla y el de
 *   salida no, consta que el alumno estuvo pero no a qué hora llegó.
 *   Contarlo como falta sería falso; contarlo como puntual también.
 * - `PRESENTE` — el motor dijo `ENTRADA`. Llegó dentro de la ventana.
 */
export type EstadoAsistencia =
  | 'FALTA'
  | 'RETARDO'
  | 'DESCARTADO'
  | 'SIN_CLASIFICAR'
  | 'MARCADO_A_MANO'
  | 'SIN_ENTRADA'
  | 'PRESENTE';

/** Orden para la columna: cuanto más pide que alguien haga algo, más arriba. */
const ORDEN: Record<EstadoAsistencia, number> = {
  FALTA: 0,
  RETARDO: 1,
  DESCARTADO: 2,
  SIN_CLASIFICAR: 3,
  MARCADO_A_MANO: 4,
  SIN_ENTRADA: 5,
  PRESENTE: 6,
};

export interface FilaPase {
  /** El id del alumno: hay una fila por alumno, no por marcaje. */
  id: string;
  alumno: string;
  grupoId: string | null;
  grupo: string;
  nivel: NivelEscolar;
  estado: EstadoAsistencia;
  /** Para ordenar la columna de estado por gravedad, no por alfabeto. */
  ordenEstado: number;
  /** La entrada la tecleó una persona (pase de lista): su hora no es una llegada observada. */
  aMano: boolean;
  entradaIso: string | null;
  /**
   * El veredicto tal cual lo guardó el motor para el paso de entrada. Se
   * conserva crudo —`null` incluido— para que la pantalla pueda enseñar el
   * dato del sistema y no una traducción de la traducción.
   */
  veredicto: ClasificacionPaso | null;
  salidaIso: string | null;
  /** Minutos entre la primera entrada y la última salida. `null` si falta una. */
  minutosDentro: number | null;
}

export interface TotalesPase {
  /** Alumnos activos del alcance. El denominador de todo lo demás. */
  esperados: number;
  /**
   * Alumnos de los que **consta que estuvieron**: PRESENTE, RETARDO,
   * SIN_CLASIFICAR y SIN_ENTRADA. Los tres últimos entran porque en los tres
   * hay un paso que el motor no rechazó —o una salida registrada, que solo se
   * tiene estando dentro—: lo que se ignora es la HORA, no la presencia.
   *
   * `DESCARTADO` no entra, y esa es la diferencia con `esperados - faltas`.
   * Ver la explicación entera en `totalizar`.
   */
  presentes: number;
  faltas: number;
  retardos: number;
  /** Presentes cuya salida ya quedó registrada. */
  conSalida: number;
  /** Presentes sin hora de entrada (pasó el de salida y el de entrada no). */
  sinEntrada: number;
  /**
   * Alumnos cuya entrada nunca pasó por el motor. **No son puntuales**: son
   * desconocidos. Si este número no es cero, «Retardos» es un mínimo y no un
   * total, y la pantalla tiene que decirlo.
   */
  sinClasificar: number;
  /** Entradas que el motor vio y descartó (`NINGUNA`). */
  descartados: number;
  /** Bajas excluidas del cálculo. Se enseña para que nadie eche en falta el número. */
  bajas: number;
  /** `null` cuando no hay a quién contar: 0/0 no es 0 %. */
  porcentaje: number | null;
}

export interface FilaGrupo {
  /** El grupoId, o el nombre cuando no hay grupo asignado. */
  id: string;
  grupo: string;
  nivel: NivelEscolar | null;
  esperados: number;
  /** Mismo criterio que `TotalesPase.presentes`: los descartados no cuentan. */
  presentes: number;
  faltas: number;
  retardos: number;
  /** Sin veredicto del motor. Con esto > 0, `retardos` es un mínimo. */
  sinClasificar: number;
  /**
   * Entradas que el motor vio y descartó. No son presentes ni faltas, y aquí
   * hacen falta por `gruposMudos`: un grupo con un descartado NO está callado
   * —el torniquete habló—, aunque su cuenta de presentes sea cero.
   */
  descartados: number;
  porcentaje: number | null;
}

/** Agrupa los marcajes del día por alumno. Una sola pasada. */
export function marcajesPorAlumno(
  marcajes: readonly MarcajeAsistencia[],
): Map<string, MarcajeAsistencia[]> {
  const mapa = new Map<string, MarcajeAsistencia[]>();
  for (const m of marcajes) {
    const previos = mapa.get(m.alumnoId);
    if (previos) previos.push(m);
    else mapa.set(m.alumnoId, [m]);
  }
  return mapa;
}

/**
 * Una fila por alumno **activo**. Los de baja se quedan fuera del pase: ni
 * cuentan como falta ni como presente.
 *
 * Ya no recibe hora límite. El veredicto de cada paso viene en el marcaje y
 * aquí solo se elige CUÁL de los pasos del alumno es su entrada del día.
 */
export function construirPase(
  alumnos: readonly AlumnoEnLista[],
  marcajes: readonly MarcajeAsistencia[],
): FilaPase[] {
  const porAlumno = marcajesPorAlumno(marcajes);

  const filas = alumnos
    .filter((a) => a.activo)
    .map<FilaPase>((a) => {
      const suyos = [...(porAlumno.get(a.id) ?? [])].sort((x, y) =>
        x.ocurrioEn.localeCompare(y.ocurrioEn),
      );

      /**
       * Cuál de sus pasos es «su entrada». La regla de siempre —la PRIMERA
       * entrada es la buena, porque si el niño vuelve a pasar el rostro a las
       * diez su hora de llegada sigue siendo la de las 7:45— con una sola
       * excepción, y la excepción tiene dueño:
       *
       * > **Solo el motor puede decir que un paso no cuenta.** Un `NINGUNA` es
       * > el motor diciéndolo con todas las letras —el lector marcó fallido el
       * > intento, o el anti-passback se lo comió— y por eso se salta y se
       * > busca el siguiente. Un `null` NO es eso: es que nadie lo ha mirado.
       * > Saltárselo sería la pantalla decidiendo por su cuenta qué paso
       * > cuenta, que es justo la atribución que este trabajo le quitó.
       *
       * La diferencia no es teórica y hay un caso así sembrado en la base: un
       * alumno de primaria con una entrada a las 7:45 sin clasificar y otra a
       * las 8:17 marcada como retardo. Saltarse el `null` le pondría un
       * retardo a un niño que llegó a las 7:45 —quince minutos antes de que
       * cerrara la entrada de su nivel—. Respetándolo, la pantalla dice lo
       * único cierto: llegó a las 7:45 y nadie ha juzgado ese paso.
       */
      const entradas = suyos.filter((m) => m.sentido === 'ENTRADA');
      const entrada =
        entradas.find((m) => m.clasificacion !== 'NINGUNA') ?? entradas[0] ?? null;

      // La ÚLTIMA salida, en cambio: si salió al recreo y volvió, lo que
      // cuenta para «ya se fue» es la más reciente.
      const salida = [...suyos].reverse().find((m) => m.sentido === 'SALIDA') ?? null;

      const veredicto = entrada?.clasificacion ?? null;

      // El origen manda sobre el veredicto: un paso a mano llega sin clasificar y no es «sin juzgar» por descuido.
      const aMano = !!entrada && (entrada.origen ?? 'TORNIQUETE') !== 'TORNIQUETE';

      let estado: EstadoAsistencia;
      if (suyos.length === 0) estado = 'FALTA';
      else if (!entrada) estado = 'SIN_ENTRADA';
      else if (aMano) estado = 'MARCADO_A_MANO';
      else if (veredicto === 'RETARDO') estado = 'RETARDO';
      else if (veredicto === 'ENTRADA') estado = 'PRESENTE';
      else if (veredicto === 'NINGUNA') estado = 'DESCARTADO';
      // Queda `null` —el paso nunca vio el motor— y el imposible teórico de
      // una `SALIDA` elegida como entrada. Los dos son «no se sabe», y eso es
      // lo que hay que decir; inventarles puntualidad es lo que se vino a
      // quitar de esta pantalla.
      else estado = 'SIN_CLASIFICAR';

      const minutosDentro =
        entrada && salida && !aMano
          ? Math.max(
              0,
              Math.round(
                (Date.parse(salida.ocurrioEn) - Date.parse(entrada.ocurrioEn)) / 60_000,
              ),
            )
          : null;

      return {
        id: a.id,
        alumno: a.nombre,
        grupoId: a.grupoId,
        grupo: a.grupo,
        nivel: a.nivel,
        estado,
        ordenEstado: ORDEN[estado],
        aMano,
        entradaIso: entrada?.ocurrioEn ?? null,
        veredicto,
        salidaIso: salida?.ocurrioEn ?? null,
        minutosDentro,
      };
    });

  // Orden natural de una lista de clase: por grupo y dentro del grupo por nombre.
  // El usuario puede reordenar por cualquier columna; esto es solo el punto
  // de partida, y es el que hace que la tabla se lea como una lista de clase.
  return filas.sort(
    (a, b) => a.grupo.localeCompare(b.grupo, 'es') || a.alumno.localeCompare(b.alumno, 'es'),
  );
}

/**
 * Los totales del día — y la decisión que hay detrás de `presentes`.
 *
 * Hasta hoy era `esperados - faltas`, o sea «todo el que tenga algún paso».
 * Con esa cuenta un alumno cuyo único paso fue `DESCARTADO` daba 100 % de
 * asistencia. Ya no: **`DESCARTADO` no cuenta como presente**, y conviene que
 * quede escrito por qué, porque el caso es discutible y alguien lo va a
 * reabrir.
 *
 * Los cuatro estados que no son `FALTA` no dicen lo mismo:
 *
 *   · `PRESENTE` y `RETARDO` — el motor aceptó su entrada. Consta que entró.
 *   · `SIN_CLASIFICAR` — hay una entrada aceptada que nadie ha juzgado. Consta
 *     que entró; se ignora si a tiempo.
 *   · `SIN_ENTRADA` — su salida está registrada. No se sale de donde no se
 *     entró: consta que estuvo, se ignora a qué hora llegó.
 *   · `DESCARTADO` — el motor vio el paso y dijo `NINGUNA`: lector fallido o
 *     anti-passback. Y como `construirPase` solo cae aquí cuando TODOS sus
 *     pasos de entrada fueron descartados, no hay ni uno aceptado detrás.
 *
 * En los tres primeros lo desconocido es la hora; en el cuarto lo desconocido
 * es el hecho. Contarlo como presente es afirmar lo que el propio estado
 * documenta que no consta —«consta que el torniquete habló, no que el alumno
 * entrara»— y además contradice a la pantalla, que en la fila de ese alumno ya
 * escribe «Paso descartado» mientras el resumen lo suma a la asistencia. Es la
 * misma contradicción fila-contra-indicador que se corrigió en el censo.
 *
 * La asimetría del error decide el resto: dar por presente a quien quizá no
 * entró es, en un sistema de control de acceso escolar, el fallo caro —nadie
 * va a mirar—; dejarlo fuera baja el porcentaje unas décimas y manda a alguien
 * a comprobarlo, que es exactamente lo que hay que hacer.
 *
 * Y se queda en el DENOMINADOR: `esperados` sigue siendo la matrícula activa,
 * de modo que `presentes / esperados` no cambia de significado ni deja de
 * cuadrar con el «N de M activos» que enseña la tarjeta. El número de
 * descartados viaja aparte, en `descartados`, para que ese hueco tenga nombre.
 *
 * Lo que NO cambia: `gruposMudos`. Ahí la pregunta es si el lector está vivo,
 * y un paso descartado prueba que lo está.
 */
export function totalizar(filas: readonly FilaPase[], bajas: number): TotalesPase {
  const esperados = filas.length;
  const faltas = filas.filter((f) => f.estado === 'FALTA').length;
  const descartados = filas.filter((f) => f.estado === 'DESCARTADO').length;
  const presentes = esperados - faltas - descartados;
  return {
    esperados,
    presentes,
    faltas,
    retardos: filas.filter((f) => f.estado === 'RETARDO').length,
    conSalida: filas.filter((f) => f.salidaIso !== null).length,
    sinEntrada: filas.filter((f) => f.estado === 'SIN_ENTRADA').length,
    sinClasificar: filas.filter((f) => f.estado === 'SIN_CLASIFICAR').length,
    descartados,
    bajas,
    porcentaje: esperados === 0 ? null : (presentes / esperados) * 100,
  };
}

/** Un renglón por grupo, ordenado por nivel escolar y luego por nombre. */
export function porGrupo(filas: readonly FilaPase[]): FilaGrupo[] {
  const mapa = new Map<string, FilaGrupo>();
  for (const f of filas) {
    const id = f.grupoId ?? SIN_GRUPO;
    let g = mapa.get(id);
    if (!g) {
      g = {
        id,
        grupo: f.grupo,
        nivel: f.grupoId ? f.nivel : null,
        esperados: 0,
        presentes: 0,
        faltas: 0,
        retardos: 0,
        sinClasificar: 0,
        descartados: 0,
        porcentaje: null,
      };
      mapa.set(id, g);
    }
    g.esperados++;
    // El mismo reparto que `totalizar`, y por las mismas razones: el
    // porcentaje del grupo y el del plantel tienen que contar igual o vuelven
    // a salir dos cifras que se contradicen en la misma pantalla.
    if (f.estado === 'FALTA') g.faltas++;
    else if (f.estado === 'DESCARTADO') g.descartados++;
    else g.presentes++;
    if (f.estado === 'RETARDO') g.retardos++;
    if (f.estado === 'SIN_CLASIFICAR') g.sinClasificar++;
  }

  const ORDEN_NIVEL: NivelEscolar[] = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'];
  return [...mapa.values()]
    .map((g) => ({
      ...g,
      porcentaje: g.esperados === 0 ? null : (g.presentes / g.esperados) * 100,
    }))
    .sort(
      (a, b) =>
        ORDEN_NIVEL.indexOf(a.nivel ?? 'PREPARATORIA') -
          ORDEN_NIVEL.indexOf(b.nivel ?? 'PREPARATORIA') || a.grupo.localeCompare(b.grupo, 'es'),
    );
}

/**
 * Grupos donde no pasó absolutamente nadie mientras el resto del plantel sí.
 *
 * Es la firma de un lector muerto, no la de un grupo entero de vacaciones —y
 * confundirlos cuesta veinte llamadas a veinte familias—. Se exige un mínimo
 * de tres alumnos para no señalar a un grupo de dos donde faltaron los dos, y
 * se exige que el plantel esté por encima de la mitad para no gritar en un
 * día de puente, que es cuando faltar de verdad es lo normal.
 *
 * `descartados === 0` va en la condición desde que los descartados dejaron de
 * contar como presentes: aquí la pregunta no es quién entró sino si el lector
 * está vivo, y un paso descartado prueba que habló. Sin esta línea, el arreglo
 * de `totalizar` habría convertido a un grupo con un solo paso descartado en
 * un aviso de torniquete muerto.
 */
export function gruposMudos(grupos: readonly FilaGrupo[], totales: TotalesPase): FilaGrupo[] {
  if (totales.esperados === 0 || totales.porcentaje === null || totales.porcentaje < 50) return [];
  return grupos.filter((g) => g.presentes === 0 && g.descartados === 0 && g.esperados >= 3);
}

/** El texto del porcentaje. Un decimal: «96.4 %». */
export function porcentaje(valor: number | null): string {
  return valor === null ? '—' : `${valor.toFixed(1)} %`;
}

/** «PRIMARIA» → «Primaria». En pantalla no se grita. */
export function nivelLegible(nivel: NivelEscolar | null): string {
  if (!nivel) return '—';
  return nivel.charAt(0) + nivel.slice(1).toLowerCase();
}

/**
 * Los niveles distintos que hay delante, en orden escolar.
 *
 * Existe para contestar «¿qué hora límite enseño?». Con un grupo de
 * secundaria elegido la respuesta es una sola hora —las 7:15— y se puede
 * escribir. Con el plantel entero son cuatro horas distintas y escribir una
 * sería volver al error que esta pantalla acaba de dejar atrás, así que la
 * pantalla las enseña todas o remite a la jornada.
 */
export function nivelesDelPase(filas: readonly FilaPase[]): NivelEscolar[] {
  const ORDEN_NIVEL: NivelEscolar[] = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'];
  const vistos = new Set(filas.map((f) => f.nivel));
  return ORDEN_NIVEL.filter((n) => vistos.has(n));
}
