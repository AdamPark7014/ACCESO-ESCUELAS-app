package mx.accesoescuelas.movil.datos

import retrofit2.HttpException

/**
 * El texto que el servidor ya redactó en español (`message` de Nest), o el de
 * respaldo. Antes todo fallo decía «revisa tu conexión», también un 409 de
 * «ese cargo ya se pagó» o un 503 de «el colegio no acepta pagos en línea».
 */
object MensajeDelServidor {
    fun de(e: Throwable, respaldo: String): String {
        val http = e as? HttpException ?: return respaldo
        val cuerpo = runCatching { http.response()?.errorBody()?.string() }.getOrNull().orEmpty()
        val m = Regex("\"message\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"").find(cuerpo)?.groupValues?.get(1)
        return m?.takeIf { it.isNotBlank() && it.length < 300 } ?: respaldo
    }

    fun estado(e: Throwable): Int? = (e as? HttpException)?.code()
}
