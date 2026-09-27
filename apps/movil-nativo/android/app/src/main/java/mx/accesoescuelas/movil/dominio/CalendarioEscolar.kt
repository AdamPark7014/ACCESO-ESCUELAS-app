package mx.accesoescuelas.movil.dominio

import java.time.Instant

/**
 * Lo que viene en el calendario del colegio.
 *
 * Traducción de `apps/web/app/familia/_piezas/calendario.ts`. Dos preguntas
 * distintas y dos rutas distintas:
 *
 * 1. **¿Qué hay?** `GET /calendario` está abierto al TUTOR y ya le llega
 *    recortado: los eventos sin curso son del plantel y los ve todo el mundo;
 *    los de un curso, solo si es de un grupo de sus hijos. El recorte lo hace el
 *    servidor; aquí no se vuelve a decidir quién ve qué.
 * 2. **¿Mañana hay clases?** `GET /inasistencia/calendario` también admite al
 *    TUTOR y devuelve los días no laborables. Es la pregunta de todos los
 *    domingos por la noche.
 *
 * ── El día de un evento es su día LOCAL ──
 *
 * `inicia` es ISO con hora. Un examen guardado como `2026-09-21T00:00:00Z` cae
 * el **20** de septiembre en el horario del centro de México. Aquí no se hace
 * ninguna aritmética de fechas con el calendario del aparato: se compara contra
 * el día escolar que [RelojEscolar] calcula en la zona del colegio, que es la
 * única forma de que un papá de viaje no vea el día equivocado.
 */

/** `GET /calendario`, ya recortado por el servidor a los grupos de sus hijos. */
data class EventoDelCalendario(
    val id: String,
    val titulo: String,
    val inicia: String,
    /** El nombre del curso, o `null` cuando el evento es del plantel entero. */
    val cursoNombre: String?,
)

data class EventoProximo(
    val id: String,
    val titulo: String,
    val inicia: String,
    val curso: String?,
)

/** `GET /inasistencia/calendario`. `nivel` a `null` = todo el colegio. */
data class DiaSinClases(
    val id: String,
    /** «YYYY-MM-DD», día de calendario del colegio. */
    val fecha: String,
    val tipo: String?,
    val motivo: String,
    val nivel: String?,
)

data class DiaSinClasesProximo(
    val id: String,
    val fecha: String,
    val motivo: String,
    /** `null` = no abre para nadie. Con nivel, solo para ese. */
    val nivel: String?,
    /** 0 = hoy, 1 = mañana. */
    val enDias: Int,
)

object Calendario {

    private const val MS_DIA = 86_400_000L

    /**
     * Los eventos que aún no han pasado, del más cercano al más lejano.
     *
     * Se compara contra el instante actual y no contra el principio del día: un
     * examen de esta mañana a las nueve, a las once ya no es «lo que viene». La
     * ventana existe para que la lista no se llene con la excursión de junio.
     */
    fun eventosProximos(
        eventos: List<EventoDelCalendario>,
        ahora: Instant,
        dias: Int = 30,
        limite: Int = 4,
    ): List<EventoProximo> {
        val desde = ahora.toEpochMilli()
        val hasta = desde + dias * MS_DIA

        return eventos
            .filter {
                val cuando = RelojEscolar.instante(it.inicia)?.toEpochMilli()
                cuando != null && cuando >= desde && cuando <= hasta
            }
            .sortedBy { it.inicia }
            .take(limite)
            .map { EventoProximo(it.id, it.titulo, it.inicia, it.cursoNombre) }
    }

    /**
     * Los próximos días en que el plantel no abre, para los niveles que le
     * tocan.
     *
     * `nivel: null` en la fila significa «todo el colegio» y le sirve a
     * cualquier familia. Con nivel, solo se le enseña a quien tenga un hijo en
     * ese nivel: a la madre de un niño de preescolar no le importa que
     * secundaria tenga consejo técnico, y decírselo la hace dudar de si mañana
     * lleva al suyo o no.
     *
     * Las fechas se comparan como cadenas «YYYY-MM-DD», que es como llegan del
     * servidor y como `RelojEscolar.fechaEscolarDeHoy()` devuelve el día del
     * colegio. Es deliberado: convertirlas a fecha para compararlas es cómo se
     * cuela el fallo de la zona horaria.
     */
    fun diasSinClasesProximos(
        dias: List<DiaSinClases>,
        nivelesDeLaFamilia: Collection<String>,
        hoy: String,
        limite: Int = 3,
    ): List<DiaSinClasesProximo> {
        val mios = nivelesDeLaFamilia.toSet()

        return dias
            .filter { it.fecha >= hoy }
            .filter { it.nivel == null || it.nivel in mios }
            .sortedBy { it.fecha }
            .take(limite)
            .map {
                DiaSinClasesProximo(
                    id = it.id,
                    fecha = it.fecha,
                    motivo = it.motivo,
                    nivel = it.nivel,
                    enDias = diferenciaEnDias(hoy, it.fecha),
                )
            }
    }

    /**
     * Cuántos días de calendario hay entre dos «YYYY-MM-DD».
     *
     * Se hace a mediodía UTC a propósito: sumar 86 400 000 milisegundos sobre
     * medianoche cruza mal los cambios de horario, y a mediodía sobra margen
     * para que ninguna hora de verano mueva el día.
     */
    fun diferenciaEnDias(desde: String, hasta: String): Int {
        val a = RelojEscolar.instante("${desde}T12:00:00.000Z")?.toEpochMilli() ?: return 0
        val b = RelojEscolar.instante("${hasta}T12:00:00.000Z")?.toEpochMilli() ?: return 0
        return Math.round((b - a).toDouble() / MS_DIA).toInt()
    }

    /** «hoy» / «mañana». Lo demás lo pone la pantalla, con la fecha larga. */
    fun cuandoEnPalabras(enDias: Int): String? = when (enDias) {
        0 -> "hoy"
        1 -> "mañana"
        else -> null
    }

    /**
     * «YYYY-MM-DD» más N días, anclado a mediodía UTC.
     *
     * A mediodía y no a medianoche a propósito: es la única hora del día que
     * sobrevive a cualquier huso sin cambiar de fecha, y este cálculo alimenta
     * una consulta al servidor. Pedir un día de más o de menos aquí es enseñarle
     * al papá un calendario corrido.
     */
    fun sumarDias(iso: String, dias: Int): String {
        val base = RelojEscolar.instante("${iso}T12:00:00.000Z") ?: return iso
        val movido = base.plusMillis(dias * MS_DIA)
        return movido.toString().substring(0, 10)
    }
}
