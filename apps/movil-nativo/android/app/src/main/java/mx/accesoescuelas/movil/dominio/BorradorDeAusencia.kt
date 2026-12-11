package mx.accesoescuelas.movil.dominio

/**
 * Lo que la familia va llenando para avisar que un hijo no vendrá.
 *
 * Las reglas del colegio —de 1 a 5 días, desde ayer— las pone el servidor y salen como **guía**, no como candado
 * (`Ausencias.revisar`); aquí solo se decide si el botón puede apretarse y qué se manda. Espejo en iOS:
 * `Dominio/BorradorDeAusencia.swift`.
 */
data class BorradorDeAusencia(
    val alumnoId: String?,
    /** «YYYY-MM-DD», día de calendario del colegio. */
    val desde: String,
    val hasta: String,
    /** `ENFERMEDAD`, `CITA_MEDICA` u `OTRO`; `null` = todavía no elige. */
    val categoria: String?,
    val nota: String,
)

object NuevaAusencia {

    /** Un borrador de hoy a hoy. Con un solo hijo ya viene elegido. */
    fun inicial(hoy: String, alumnoId: String?) = BorradorDeAusencia(alumnoId, hoy, hoy, null, "")

    /** Si cambia el inicio y el fin queda antes, el fin se va con él: nadie quiere un rango del revés. */
    fun conDesde(b: BorradorDeAusencia, desde: String): BorradorDeAusencia =
        b.copy(desde = desde, hasta = if (Ausencias.rangoImposible(desde, b.hasta)) desde else b.hasta)

    fun conHasta(b: BorradorDeAusencia, hasta: String): BorradorDeAusencia =
        b.copy(hasta = hasta, desde = if (Ausencias.rangoImposible(b.desde, hasta)) hasta else b.desde)

    /** Qué falta para poder avisar, dicho para una madre; `null` = se puede mandar. */
    fun falta(b: BorradorDeAusencia): String? = when {
        b.alumnoId == null -> "Elige a quién avisas."
        Ausencias.rangoImposible(b.desde, b.hasta) -> "La fecha de fin es anterior a la de inicio."
        else -> Ausencias.faltaEnElMotivo(b.categoria, b.nota)
    }

    /** Lo que el colegio permite, como orientación. No bloquea: el 400 del servidor es el veredicto. */
    fun guia(b: BorradorDeAusencia, hoy: String): String? =
        if (Ausencias.rangoImposible(b.desde, b.hasta)) null else Ausencias.revisar(b.desde, b.hasta, hoy)

    /** La nota que se manda: sin espacios de más, y `null` si va vacía (solo `OTRO` la exige). */
    fun notaParaEnviar(b: BorradorDeAusencia): String? = b.nota.trim().ifEmpty { null }

    /** «3 días» o «1 día». */
    fun diasEnPalabras(b: BorradorDeAusencia): String {
        val n = Ausencias.diasInclusive(b.desde, b.hasta)
        return "$n ${if (n == 1) "día" else "días"}"
    }
}
