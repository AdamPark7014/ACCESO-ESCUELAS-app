package mx.accesoescuelas.movil.datos

import retrofit2.HttpException
import java.io.IOException

/**
 * Por qué falló una petición, dicho de la forma que le sirve a la pantalla: no es lo mismo «no hay señal» (se enseña
 * lo último que se guardó y se reintenta) que «tu cuenta no puede» (no se reintenta) o «ese comunicado no existe»
 * (una versión vieja de la app contra una API nueva, o un aviso de algo ya retirado).
 *
 * El texto de cada caso es el que el servidor ya redactó en español (`MensajeDelServidor`); si no hay, el de respaldo.
 */
sealed interface Fallo {
    val mensaje: String

    /** El código HTTP, o `null` si no hubo respuesta. */
    val codigoHttp: Int?

    /** No hubo respuesta: sin señal, tiempo agotado, conexión cortada. */
    data class SinSenal(override val mensaje: String) : Fallo {
        override val codigoHttp: Int? = null
    }

    /** 403: la cuenta no puede (o ya no puede) hacer esto. */
    data class SinPermiso(override val mensaje: String) : Fallo {
        override val codigoHttp: Int? = 403
    }

    /** 404: no existe, o no es de esta cuenta. */
    data class NoExiste(override val mensaje: String) : Fallo {
        override val codigoHttp: Int? = 404
    }

    /** Otro 4xx: el servidor rechazó lo que se mandó (422 «escribe el mensaje», 409…). */
    data class Rechazo(override val codigoHttp: Int, override val mensaje: String) : Fallo

    /** 5xx: falló el servidor. */
    data class DelServidor(override val codigoHttp: Int, override val mensaje: String) : Fallo

    /** Cualquier otra cosa (una respuesta que no se pudo leer). */
    data class Otro(override val mensaje: String) : Fallo {
        override val codigoHttp: Int? = null
    }
}

object Fallos {

    const val SIN_SENAL = "No hay conexión. Revisa tu señal e inténtalo de nuevo."

    fun de(e: Throwable, respaldo: String): Fallo {
        val codigo = MensajeDelServidor.estado(e)
        return when {
            e is HttpException -> when {
                codigo == 403 -> Fallo.SinPermiso(MensajeDelServidor.de(e, respaldo))
                codigo == 404 -> Fallo.NoExiste(MensajeDelServidor.de(e, respaldo))
                codigo != null && codigo >= 500 -> Fallo.DelServidor(codigo, respaldo)
                codigo != null -> Fallo.Rechazo(codigo, MensajeDelServidor.de(e, respaldo))
                else -> Fallo.Otro(respaldo)
            }
            e is IOException -> Fallo.SinSenal(SIN_SENAL)
            else -> Fallo.Otro(respaldo)
        }
    }
}
