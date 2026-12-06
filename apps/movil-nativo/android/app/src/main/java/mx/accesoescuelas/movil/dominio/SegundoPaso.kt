package mx.accesoescuelas.movil.dominio

import java.time.Duration
import java.time.Instant

/**
 * Reglas del segundo paso al entrar (verificación en dos pasos), las mismas que la web (`apps/web/lib/dos-pasos.ts`):
 * el código de la aplicación son 6 números y uno de respaldo son 10 letras o números con forma `ABCDE-12345`. El
 * servidor normaliza los dos; aquí solo se decide cuándo dejar apretar «Entrar» y cómo se ve lo que se escribe.
 */
object SegundoPaso {

    /** Lo que dura el desafío en el servidor (`expiresIn: '5m'` en `auth.service.ts`). */
    val VIGENCIA: Duration = Duration.ofMinutes(5)

    /** Si pegan «123 456» o «123-456» queda `123456`. */
    fun soloSeisNumeros(texto: String): String = texto.filter { it in '0'..'9' }.take(6)

    fun codigoCompleto(texto: String): Boolean = Regex("^[0-9]{6}$").matches(texto)

    /** Las letras y números de un código de respaldo (`codigos-respaldo.ts`): sin 0/O, 1/I/L, que se confunden. */
    private const val ALFABETO_RESPALDO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

    /**
     * «abcde12345», «ABCDE 12345» o «abcde-12345» se ven como `ABCDE-12345`. Lo que no puede estar en un código (O, 0,
     * I, 1, L) no entra: mandarlo solo sumaría un intento fallido hacia el bloqueo de la cuenta.
     */
    fun formaDeRespaldo(texto: String): String {
        val limpio = texto.uppercase().filter { it in ALFABETO_RESPALDO }.take(10)
        return if (limpio.length > 5) limpio.take(5) + "-" + limpio.drop(5) else limpio
    }

    fun respaldoCompleto(texto: String): Boolean = Regex("^[A-Z0-9]{5}-[A-Z0-9]{5}$").matches(formaDeRespaldo(texto))

    /** Qué decir cuando el segundo paso falla, y si hay que volver a la contraseña. */
    data class Fallo(val texto: String, val volverALaContrasena: Boolean)

    /**
     * El mismo criterio que la web (`mensajeDelSegundoPaso` en `apps/web/lib/dos-pasos.ts`), más un caso: con la cuenta
     * bloqueada o cerrada el servidor contesta «Credenciales inválidas» a cualquier código, y quedarse en esta pantalla
     * sería un callejón sin salida. Ahí también se vuelve a la contraseña.
     */
    fun fallo(codigoHttp: Int?, mensajeDelServidor: String?, conRespaldo: Boolean, sinSenal: Boolean): Fallo {
        if (sinSenal) return Fallo("No hay conexión. Revisa tu señal e inténtalo de nuevo.", false)
        val m = mensajeDelServidor.orEmpty()
        if (Regex("venci|inválido", RegexOption.IGNORE_CASE).containsMatchIn(m) && Regex("desaf", RegexOption.IGNORE_CASE).containsMatchIn(m)) {
            return Fallo("Pasaron más de 5 minutos. Vuelve a escribir tu correo y tu contraseña.", true)
        }
        return when (codigoHttp) {
            401 -> if (m.contains("Credenciales", ignoreCase = true)) {
                Fallo("No pudimos entrar. Vuelve a escribir tu correo y tu contraseña.", true)
            } else if (conRespaldo) {
                Fallo("Ese código de respaldo no sirve: está mal escrito o ya lo usaste. Cada uno sirve una sola vez.", false)
            } else {
                Fallo("Ese número no coincide. Escribe el que se ve ahora en tu aplicación: cambia cada 30 segundos.", false)
            }
            403 -> Fallo("Tu cuenta quedó bloqueada unos minutos por tantos intentos. Espera 15 minutos y vuelve a entrar.", true)
            429 -> Fallo("Demasiados intentos seguidos. Espera un minuto y vuelve a probar.", false)
            else -> Fallo("No pudimos comprobarlo. Revisa tu conexión y vuelve a intentar.", false)
        }
    }

    /** Pasados 5 minutos el servidor ya no acepta el desafío: se vuelve a pedir la contraseña sin gastar un intento. */
    fun desafioVencido(pedidoEn: Instant, ahora: Instant): Boolean = !Duration.between(pedidoEn, ahora).minus(VIGENCIA).isNegative
}
