package mx.accesoescuelas.movil.datos

import retrofit2.HttpException

/**
 * El texto que el servidor ya redactó en español (`message` de Nest), o el de
 * respaldo. Antes todo fallo decía «revisa tu conexión», también un 409 de
 * «ese cargo ya se pagó» o un 503 de «el colegio no acepta pagos en línea».
 *
 * `message` puede venir como lista (validación); se une. Un texto muy largo
 * (p. ej. el 403 que nombra a los alumnos fuera de tus grupos) se recorta en
 * vez de cambiarse por un genérico que no ayuda a corregir.
 */
object MensajeDelServidor {
    private const val TOPE = 600
    const val DEMASIADAS = "Hay muchas consultas a la vez. Espera un minuto y vuelve a intentarlo."

    fun de(e: Throwable, respaldo: String): String {
        val http = e as? HttpException ?: return respaldo
        // El limitador de la API contesta en inglés («Too Many Requests»): se dice en cristiano.
        if (http.code() == 429) return DEMASIADAS
        val cuerpo = runCatching { http.response()?.errorBody()?.string() }.getOrNull().orEmpty()
        val crudo = runCatching {
            @Suppress("UNCHECKED_CAST")
            val mapa = ClienteApi.moshi.adapter(Map::class.java).fromJson(cuerpo) as? Map<String, Any?>
            when (val m = mapa?.get("message")) {
                is String -> m
                is List<*> -> m.filterIsInstance<String>().joinToString(". ")
                else -> null
            }
        }.getOrNull()?.trim()
        if (crudo.isNullOrBlank()) return respaldo
        return if (crudo.length > TOPE) crudo.take(TOPE).trimEnd() + "…" else crudo
    }

    fun estado(e: Throwable): Int? = (e as? HttpException)?.code()
}
