package mx.accesoescuelas.movil.dominio

/**
 * La bandeja de avisos, sabiendo de qué hijo es cada uno.
 *
 * Traducción de `apps/web/app/familia/_piezas/avisos.ts`.
 *
 * ── El dato estaba y no se enseñaba ──
 *
 * `Notificacion.alumnoId` existe en la base y el servidor devuelve la fila
 * entera, así que el campo viaja en cada respuesta. El tipo del dominio no lo
 * declaraba y la pantalla no lo miraba: una madre con tres hijos abría «14
 * avisos sin leer» y tenía que deducir de quién era cada uno por el texto
 * —cuando el texto lo dice, que no siempre—. «Entrada al plantel» tres veces
 * seguidas no distingue nada.
 *
 * ── Los avisos que no son de ningún hijo ──
 *
 * Un cobro del ciclo, un aviso de consentimiento o un resumen semanal llegan con
 * `alumnoId: null`, y eso **no es un fallo del dato**: son de la familia entera.
 * Se agrupan aparte, con su propia etiqueta, y no se reparten entre los hijos ni
 * se esconden. Repartirlos duplicaría el mismo aviso tres veces; esconderlos
 * dejaría fuera precisamente los de dinero.
 *
 * ── Y los de un hijo que ya no está en el expediente ──
 *
 * Un aviso puede nombrar a un alumno que hoy no aparece en `GET /familia/hijos`:
 * se dio de baja, se cambió de colegio, o el vínculo se corrigió. El aviso sigue
 * siendo suyo y sigue en la bandeja. Aquí se trata como el caso general —sin
 * nombre que ponerle— en vez de tirarlo: borrar de la vista un aviso que la
 * escuela mandó es peor que enseñarlo sin etiqueta.
 */

/** `GET /familia/notificaciones`. Las últimas 100, leídas y sin leer. */
data class AvisoDelPortal(
    val id: String,
    /** `ENTRADA`, `SALIDA`, `TAREA`, `COBRO`… El catálogo de `TipoNotificacion`. */
    val tipo: String,
    val titulo: String,
    val cuerpo: String,
    val canal: String?,
    /** `null` = de la familia entera. Ver la cabecera. */
    val alumnoId: String?,
    /** `null` = sin leer. */
    val leidaEn: String?,
    val creadoEn: String,
    /** De los avisos del alumno: a qué lleva (`TAREA`, `CALIFICACION`…); `null` = a ninguna parte. */
    val destinoTipo: String? = null,
    /** Del destino `COMUNICADO` o `CONVERSACION`: el id del registro exacto al que lleva. `null` en los demás. */
    val destinoId: String? = null,
)

data class AvisoConHijo(
    val aviso: AvisoDelPortal,
    /** `null` = de la familia entera, o de un alumno que ya no está. */
    val hijoId: String?,
    /** El nombre de pila, para la etiqueta. `null` cuando no hay a quién ponerle. */
    val hijo: String?,
)

/** Cuántos avisos tiene cada hijo. El orden es el de `hijos`. */
data class ConteoDeAvisos(
    val hijoId: String?,
    val hijo: String,
    val sinLeer: Int,
    val total: Int,
)

/**
 * A quién se filtra la bandeja.
 *
 * En la web esto es un `hijoId?: string | null` donde `undefined` significa
 * «todos» y `null` significa «solo los de la familia». Kotlin no tiene esa
 * distinción entre ausente y nulo, y colapsarla sería perder justo el caso que
 * la web probó aparte: filtrar por «la familia» **no** es lo mismo que no
 * filtrar. De ahí este tipo, que dice las tres cosas en voz alta.
 */
sealed interface AlcanceDeAvisos {
    /** Sin filtro de hijo. */
    data object Todos : AlcanceDeAvisos

    /** Solo los que no son de ningún hijo en concreto. */
    data object DeLaFamilia : AlcanceDeAvisos

    data class DeUnHijo(val hijoId: String) : AlcanceDeAvisos
}

object Avisos {

    /** Cómo se llama la fila de los avisos que no son de ningún hijo. */
    const val ETIQUETA_FAMILIA = "De la familia"

    /** Le pone a cada aviso el hijo del que habla, si es de alguno. */
    fun etiquetar(
        avisos: List<AvisoDelPortal>,
        hijos: List<HijoDelPortal>,
    ): List<AvisoConHijo> {
        val nombreDe = hijos.associate { it.id to it.nombreDePila }
        return avisos.map { aviso ->
            val nombre = aviso.alumnoId?.let { nombreDe[it] }
            AvisoConHijo(
                aviso = aviso,
                // Un `alumnoId` que no está entre los hijos de hoy se trata como
                // los de la familia: el aviso se queda, sin etiqueta que no se
                // puede escribir.
                hijoId = if (nombre != null) aviso.alumnoId else null,
                hijo = nombre,
            )
        }
    }

    /**
     * El conteo por hijo, para los filtros de la bandeja.
     *
     * Los hijos sin un solo aviso salen igual, con cero. Un filtro que aparece y
     * desaparece según el día es un filtro que no se aprende a usar.
     *
     * La fila de «la familia» solo sale si de verdad hay avisos sin hijo: un
     * botón que siempre enseña «(0)» ocupa una línea de un móvil para nada.
     */
    fun conteoPorHijo(
        etiquetados: List<AvisoConHijo>,
        hijos: List<HijoDelPortal>,
    ): List<ConteoDeAvisos> {
        var familiaSinLeer = 0
        var familiaTotal = 0
        val sinLeer = HashMap<String, Int>()
        val total = HashMap<String, Int>()
        val conocidos = hijos.map { it.id }.toSet()

        for (e in etiquetados) {
            val id = e.hijoId?.takeIf { it in conocidos }
            if (id == null) {
                familiaTotal += 1
                if (e.aviso.leidaEn == null) familiaSinLeer += 1
            } else {
                total[id] = (total[id] ?: 0) + 1
                if (e.aviso.leidaEn == null) sinLeer[id] = (sinLeer[id] ?: 0) + 1
            }
        }

        val filas = hijos.map {
            ConteoDeAvisos(
                hijoId = it.id,
                hijo = it.nombreDePila,
                sinLeer = sinLeer[it.id] ?: 0,
                total = total[it.id] ?: 0,
            )
        }

        return if (familiaTotal > 0) {
            filas + ConteoDeAvisos(null, ETIQUETA_FAMILIA, familiaSinLeer, familiaTotal)
        } else {
            filas
        }
    }

    /** Aplica los dos filtros de la bandeja en una sola pasada. */
    fun filtrar(
        etiquetados: List<AvisoConHijo>,
        alcance: AlcanceDeAvisos = AlcanceDeAvisos.Todos,
        soloSinLeer: Boolean = false,
    ): List<AvisoConHijo> = etiquetados.filter { e ->
        if (soloSinLeer && e.aviso.leidaEn != null) return@filter false
        when (alcance) {
            is AlcanceDeAvisos.Todos -> true
            is AlcanceDeAvisos.DeLaFamilia -> e.hijoId == null
            is AlcanceDeAvisos.DeUnHijo -> e.hijoId == alcance.hijoId
        }
    }
}
