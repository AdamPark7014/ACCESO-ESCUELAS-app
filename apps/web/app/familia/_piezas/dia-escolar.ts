/**
 * «¿Mi hijo llegó hoy?» — la única pregunta que el portal tiene que contestar
 * bien. Esto lo decide, sin React y sin pintar nada, para que la regla se
 * pueda leer entera en una pantalla y discutir.
 *
 * ── Lo que la API nos da y lo que NO ──
 *
 * `GET /asistencia?fecha=` devuelve cada marcaje con `ocurrioEn`, `sentido` y
 * `clasificacion` —el veredicto que el motor selló en el momento del paso, con
 * la jornada que regía entonces—. Lo que NO devuelve es una fila por alumno: si
 * el niño no pasó, sencillamente no hay marcaje. Así que «no llegó» es la
 * ausencia de dato, y hay que tener cuidado con eso: la ausencia también
 * aparece cuando el lector está caído.
 *
 * La hora a la que cierra la entrada tampoco viaja en el marcaje: sale de
 * `GET /jornada`, es distinta en cada nivel, y aquí llega ya resuelta a la del
 * nivel de ESTE hijo. Puede faltar —la petición es opcional y puede fallar— y
 * entonces el portal se calla, que es distinto de suponer una hora.
 *
 * ── Tres verdades que la pantalla no puede tapar ──
 *
 * 1. **Hoy no hay salidas hasta las 14:00.** No porque falte el dato: es que
 *    todavía no ha pasado. Sin entrada de salida, lo correcto es «no se ha
 *    registrado su salida», jamás «sigue en la escuela» — de eso no tenemos
 *    prueba, solo tenemos la prueba de que entró.
 * 2. **El sentido puede ser `DESCONOCIDO`.** La puerta lo trae de la config
 *    local; si nadie la configuró, el torniquete registra el paso sin decir
 *    hacia dónde. Se dice tal cual en vez de adivinar.
 * 3. **Antes de la hora de entrada, «no ha llegado» no es una alarma.** A las
 *    7:05 medio colegio no ha llegado y eso es normal.
 */

import type { JornadaEscolar, MarcajeAsistencia } from '@escuela/dominio';
import {
  ZONA_ESCOLAR,
  esFinDeSemana,
  hhmmLegible,
  hora,
  minutosDeHhMm,
  minutosDelDia,
} from '../../../lib/reloj';
import { ventanaLegible } from '../../../lib/jornada';

export type EstadoDelDia =
  /** No hay ningún marcaje suyo hoy. */
  | {
      tipo: 'sin-paso';
      finDeSemana: boolean;
      /**
       * El horario de SU nivel, o `null` si no lo sabemos —`GET /jornada` es
       * opcional y puede fallar—.
       *
       * Va todo junto en un objeto y no en tres campos sueltos a propósito: si
       * `esperado` fuese un `boolean | null` al lado de un `limite: string |
       * null`, nada impediría que la pantalla escribiera «cierra a las null».
       * Así el compilador solo deja leer la hora en la rama donde existe, y las
       * tres respuestas posibles quedan a la vista: no sabemos, todavía es
       * pronto, o ya cerró y no ha cruzado.
       */
      horario: HorarioDelNivel | null;
    }
  /**
   * Entró y no consta que haya salido. `entrada` es `null` cuando la llegada la
   * registró el colegio a mano (`entradaAMano`): consta que llegó, pero la hora
   * es la del tecleo, no la del paso, y no se enseña.
   */
  | { tipo: 'dentro'; entrada: string | null; entradaAMano: boolean; retardo: Puntualidad }
  /**
   * Entró y salió (o al menos consta la salida). `salida` es `null` si la
   * salida la registró el colegio a mano: la hora sería la del tecleo.
   */
  | {
      tipo: 'salio';
      entrada: string | null;
      entradaAMano: boolean;
      salida: string | null;
      retardo: Puntualidad;
    }
  /** Hubo paso pero la puerta no dijo si era entrada o salida. `cuando` es `null` si no fue del torniquete. */
  | { tipo: 'paso-sin-sentido'; cuando: string | null };

/**
 * Si llegó tarde, si llegó a tiempo, o si nadie lo ha juzgado.
 *
 * El tercer valor no es un capricho: `clasificacion: null` significa «este
 * paso nunca pasó por el motor», no «puntual». Decirle a una madre que su
 * hijo llegó bien cuando nadie lo ha comprobado es inventar, y esta pantalla
 * ya inventaba bastante.
 */
export type Puntualidad = 'puntual' | 'retardo' | 'sin-juzgar';

/** Lo que hay que saber del horario del nivel cuando el niño no ha cruzado. */
export interface HorarioDelNivel {
  /**
   * `false` mientras su entrada sigue abierta: no es para preocuparse. Y
   * `false` también en fin de semana, que es un día en el que no se le espera
   * a ninguna hora: se puede leer a secas, sin acordarse de mirar
   * `finDeSemana` primero.
   */
  esperado: boolean;
  /** «8:45 a.m.» — la hora a la que cierra SU entrada. */
  limite: string;
  /** «8:15 a.m. a 8:45 a.m.» — su ventana entera, para el caso calmado. */
  ventana: string;
}

/**
 * La puntualidad la decide el SERVIDOR, con la jornada del nivel del alumno.
 *
 * Esto comparaba contra una sola constante de las 8:00 —que ya no existe en
 * `lib/reloj`— aplicada a los cuatro niveles. En un colegio con horarios escalonados
 * —que es cualquiera— eso miente en las dos direcciones, y le miente al papá
 * sobre su propio hijo:
 *
 *   · Preescolar entra hasta las 8:45. Un niño de las 8:20 llega puntual y a
 *     su mamá le aparecía «retardo».
 *   · Secundaria cierra a las 7:15. Un chico de las 7:30 sí llegó tarde, y el
 *     portal se lo daba por bueno.
 *
 * El marcaje ya trae `clasificacion`, sellada por el motor en el momento del
 * paso y con la jornada que regía entonces. Es la misma corrección que se hizo
 * en la pantalla de asistencia; aquí faltaba, y aquí importa más, porque lo
 * lee quien paga.
 */
function puntualidadDe(entrada: MarcajeAsistencia | undefined): Puntualidad {
  // Sin marcaje de entrada no hay nada que juzgar. Devolver 'puntual' aquí era
  // la misma invención en pequeño: hoy no se ve —el único caso es el niño del
  // que solo consta la salida, y ahí la tarjeta escribe otra frase— pero es una
  // trampa esperando a que alguien pinte `retardo` por descarte.
  if (!entrada) return 'sin-juzgar';
  // Un marcaje tecleado por un maestro o importado no trae la hora del paso,
  // así que su clasificación no dice nada de la puntualidad (igual que el móvil,
  // `DiaDelHijo.puntualidadDe`: el origen manda sobre la clasificación).
  if (!esDeTorniquete(entrada)) return 'sin-juzgar';
  if (entrada.clasificacion === 'RETARDO') return 'retardo';
  if (entrada.clasificacion === 'ENTRADA') return 'puntual';
  // `null` (nunca juzgado) y `NINGUNA` (juzgado y no cuenta) no son puntual.
  return 'sin-juzgar';
}

/** Ausente = TORNIQUETE: es el `@default` de la columna y lo que lee el móvil. */
function esDeTorniquete(m: MarcajeAsistencia): boolean {
  return (m.origen ?? 'TORNIQUETE') === 'TORNIQUETE';
}

/**
 * Estado del día de UN alumno a partir de sus marcajes de hoy.
 *
 * `marcajes` puede venir en cualquier orden; aquí se ordena. `jornada` es la
 * de SU nivel —no la del plantel— y solo hace falta para el caso de que no
 * haya cruzado: es lo único que esta pantalla decide con horas, y decidirlo
 * con las de otro nivel es lo que le decía a una madre de preescolar que su
 * hijo faltaba a las 8:05, cuando su entrada cierra a las 8:45. Puede ser
 * `null`: entonces ese caso se responde con «no sé», no con una hora inventada.
 *
 * `zona` es la del plantel (`JornadaDelPlantel.zona`): decide qué día y qué
 * hora es en el colegio. Un plantel de Tijuana no vive en la hora de CDMX.
 */
export function estadoDelDia(
  marcajes: MarcajeAsistencia[],
  jornada: JornadaEscolar | null,
  ahora: Date = new Date(),
  zona: string = ZONA_ESCOLAR,
): EstadoDelDia {
  const orden = [...marcajes].sort((a, b) => a.ocurrioEn.localeCompare(b.ocurrioEn));

  // La primera entrada es la buena: si el niño vuelve a pasar el rostro a las
  // 10, la hora de llegada sigue siendo la de las 7:45.
  // `NINGUNA` es el motor diciendo que ese paso no cuenta (intento fallido o
  // segundo paso comido por el anti-passback): no es una llegada.
  const entrada = orden.find((m) => m.sentido === 'ENTRADA' && m.clasificacion !== 'NINGUNA');
  // La última salida, en cambio: si salió al recreo y volvió, lo que cuenta
  // para «ya se fue» es la más reciente.
  // Una salida que el motor descartó (`NINGUNA`) tampoco cuenta, igual que en las apps.
  const salida = [...orden].reverse().find((m) => m.sentido === 'SALIDA' && m.clasificacion !== 'NINGUNA');

  if (!entrada && !salida) {
    const sinSentido = orden.find((m) => m.sentido === 'DESCONOCIDO');
    if (sinSentido) return {
        tipo: 'paso-sin-sentido',
        cuando: esDeTorniquete(sinSentido) ? hora(sinSentido.ocurrioEn, zona) : null,
      };

    // El límite sale de la jornada de su nivel. `minutosDeHhMm` devuelve null
    // si el campo viniera con basura, y ese null tumba el horario entero a
    // propósito: no hay valor de reserva que no sea una mentira para tres de
    // los cuatro niveles.
    const limiteMin = jornada ? minutosDeHhMm(jornada.entradaHasta) : null;
    const minutosAhora = minutosDelDia(ahora.toISOString(), zona);
    const finDeSemana = esFinDeSemana(ahora, zona);
    return {
      tipo: 'sin-paso',
      finDeSemana,
      horario:
        jornada && limiteMin !== null
          ? {
              /* El sábado no se le espera a ninguna hora, así que `esperado`
                 tiene que mirar también el día. Antes solo comparaba la hora
                 contra el cierre de la entrada, y salía `true` un sábado a las
                 nueve. No se veía porque `tarjeta-hijo.tsx` comprueba
                 `!estado.finDeSemana` antes de leer el horario, pero eso es una
                 trampa esperando: los dos campos viajan en el mismo objeto y
                 nada obliga a la siguiente pantalla a hacer la comprobación de
                 fuera. Un dato que solo es correcto si quien lo lee recuerda
                 mirar otro es un dato incorrecto. */
              esperado: !finDeSemana && minutosAhora > limiteMin,
              limite: hhmmLegible(jornada.entradaHasta),
              ventana: ventanaLegible(jornada),
            }
          : null,
    };
  }

  const retardo = puntualidadDe(entrada);
  const entradaAMano = entrada !== undefined && !esDeTorniquete(entrada);
  const horaEntrada = entrada && !entradaAMano ? hora(entrada.ocurrioEn, zona) : null;

  if (salida) {
    return {
      tipo: 'salio',
      entrada: horaEntrada,
      entradaAMano,
      salida: esDeTorniquete(salida) ? hora(salida.ocurrioEn, zona) : null,
      retardo,
    };
  }

  return { tipo: 'dentro', entrada: horaEntrada, entradaAMano, retardo };
}

/** Agrupa los marcajes del día por alumno. Una sola pasada. */
export function marcajesPorAlumno(
  marcajes: MarcajeAsistencia[],
): Map<string, MarcajeAsistencia[]> {
  const mapa = new Map<string, MarcajeAsistencia[]>();
  for (const m of marcajes) {
    const previos = mapa.get(m.alumnoId);
    if (previos) previos.push(m);
    else mapa.set(m.alumnoId, [m]);
  }
  return mapa;
}
