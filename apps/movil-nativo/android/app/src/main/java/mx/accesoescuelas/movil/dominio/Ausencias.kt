package mx.accesoescuelas.movil.dominio

/**
 * Avisar que un hijo no vendrá.
 *
 * Espejo de `apps/web/app/familia/justificantes/page.tsx`.
 *
 * ── Los topes los pone el servidor ──
 *
 * El contrato de paridad es explícito: «De 1 a 5 días, desde ayer. Los topes los
 * pone el servidor: no los repitas». Por eso [revisar] devuelve un **aviso** y
 * no un veredicto, y la pantalla lo enseña sin bloquear el botón salvo cuando el
 * rango está del revés —que no es un tope, es un dato imposible—.
 *
 * La diferencia importa el día que la dirección amplíe el margen a diez días: un
 * cliente que valida por su cuenta seguiría negándose con un mensaje inventado,
 * y la familia no tendría forma de saber que el colegio ya se lo permite. Aquí
 * el «no» lo dice el 400 del servidor y se enseña tal cual.
 */

/** Una ausencia ya avisada, tal como la devuelve `GET /justificantes`. */
data class Justificante(
    val id: String,
    val alumnoId: String,
    val alumno: String?,
    val desde: String,
    val hasta: String,
    val dias: Int,
    val motivo: String,
    /** Quién lo capturó. Solo quien lo registró puede quitarlo. */
    val registradoPorId: String?,
    val tutor: String?,
    val creadoEn: String,
    /**
     * `PENDIENTE` hasta que prefectura o control escolar lo revisa; `APROBADO` o `RECHAZADO`. **Solo el
     * aprobado vale** (Adam, 05-12-2026): uno pendiente no justifica la falta ni apaga el aviso de
     * inasistencia. Por omisión `PENDIENTE`: un servidor viejo que no manda el campo no hace parecer
     * justificada una falta.
     */
    val estado: String = "PENDIENTE",
    /** Por qué se rechazó; la familia lo lee. */
    val motivoRechazo: String? = null,
    /** El comprobante (nota del médico…) si lo lleva; `null` si no. El archivo se baja del portal web. */
    val comprobante: ComprobanteDeJustificante? = null,
) {
    /** Si lleva un comprobante. La API manda `comprobante: { … } | null`, no un booleano. */
    val tieneComprobante: Boolean get() = comprobante != null
}

/** Lo que la API cuenta del comprobante: nunca la llave del almacén ni el archivo. */
data class ComprobanteDeJustificante(
    val nombre: String = "",
    val tipo: String = "",
    val bytes: Long = 0,
    val version: String = "",
)

object Ausencias {

    /** Lo que el portal admite hoy. Es una **guía**, no el veredicto. */
    const val DIAS_MAXIMOS_ORIENTATIVOS = 5

    /** Hasta cuántos días atrás se puede avisar desde el portal. */
    const val RETROACTIVO_ORIENTATIVO = 1

    /** El motivo que el servidor acepta como texto. */
    const val MOTIVO_MAXIMO = 300

    /** Cuántos días de calendario cubre el rango, contando los dos extremos. */
    fun diasInclusive(desde: String, hasta: String): Int {
        val a = RelojEscolar.instante("${desde}T12:00:00.000Z")?.toEpochMilli() ?: return 0
        val b = RelojEscolar.instante("${hasta}T12:00:00.000Z")?.toEpochMilli() ?: return 0
        return Math.round((b - a).toDouble() / 86_400_000L).toInt() + 1
    }

    /**
     * Qué tiene de raro el rango, dicho para una madre. `null` = nada que decir.
     *
     * No decide si se manda: eso lo decide el servidor. Solo pone delante lo que
     * es previsible, para que no haya que mandar una petición para enterarse.
     */
    fun revisar(desde: String, hasta: String, hoy: String): String? {
        val dias = diasInclusive(desde, hasta)
        return when {
            dias < 1 -> "La fecha de fin es anterior a la de inicio."
            dias > DIAS_MAXIMOS_ORIENTATIVOS ->
                "Desde el portal se cubren hasta $DIAS_MAXIMOS_ORIENTATIVOS días seguidos. " +
                    "Para una ausencia más larga, llama al colegio."
            desde < Calendario.sumarDias(hoy, -RETROACTIVO_ORIENTATIVO) ->
                "Desde el portal se avisa a partir de ayer. Para una falta más antigua, " +
                    "llama al colegio."
            else -> null
        }
    }

    /**
     * El único caso en que la app se niega sola: un rango del revés no es un
     * tope del colegio, es un dato que no significa nada.
     */
    fun rangoImposible(desde: String, hasta: String): Boolean = diasInclusive(desde, hasta) < 1

    /**
     * Si este usuario puede quitar el justificante.
     *
     * Solo quien lo registró, y mientras el colegio no lo apruebe: uno aprobado vale en el expediente y lo
     * quita el colegio (la API contesta 403 si la familia lo intenta). Los que capturó la dirección se ven
     * pero no se borran desde aquí: si el colegio justificó una falta, quitarla desde el teléfono sería
     * deshacer una decisión que no es de la familia.
     */
    fun puedeQuitar(j: Justificante, usuarioId: String?): Boolean =
        usuarioId != null && j.registradoPorId == usuarioId && j.estado != "APROBADO"

    /** Solo un justificante aprobado justifica la falta. */
    fun justificaLaFalta(j: Justificante): Boolean = j.estado == "APROBADO"

    /** Lo que dice la etiqueta de la lista, en palabras de una madre. */
    fun estadoLegible(j: Justificante): String =
        when (j.estado) {
            "APROBADO" -> "Aprobado"
            "RECHAZADO" -> "Rechazado"
            else -> "Por revisar"
        }

    /** «12 de marzo» o «12 → 16 de marzo (5 días)». Lo que se lee en la lista. */
    fun rangoLegible(j: Justificante): String =
        if (j.desde == j.hasta) {
            j.desde
        } else {
            "${j.desde} → ${j.hasta} (${j.dias} ${if (j.dias == 1) "día" else "días"})"
        }
}
