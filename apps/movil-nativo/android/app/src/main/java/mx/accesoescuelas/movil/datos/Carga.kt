package mx.accesoescuelas.movil.datos

/**
 * Lo que la pantalla sabe de algo que se pide al servidor.
 *
 * ── Un 403 no es un error: es «esto no es para ti» ──
 *
 * Cuando el colegio no le da a esta cuenta los avisos, los justificantes o los permisos, el servidor contesta 403. La
 * pantalla **no** pinta una tarjeta de «no tienes permiso»: la entrada simplemente no existe (`noDisponible`). Los
 * demás fallos —sin señal, un 500— sí se dicen, con «Reintentar», y lo que ya estaba a la vista no se borra.
 */
data class Carga<T>(
    val datos: T? = null,
    val cargando: Boolean = false,
    /** Ya redactado para una persona. */
    val error: String? = null,
    /** El servidor contestó 403: la entrada no se muestra. */
    val noDisponible: Boolean = false,
) {
    /** Si la entrada debe verse: todo menos un 403 conocido. Mientras llega la primera respuesta, se ve. */
    val visible: Boolean get() = !noDisponible
}

/** Se empieza a pedir: lo anterior se queda a la vista. */
fun <T> Carga<T>.pidiendo(): Carga<T> = copy(cargando = true, error = null)

/** Llegó. Borra cualquier error y cualquier «no disponible» de antes. */
fun <T> Carga<T>.llego(datos: T): Carga<T> = Carga(datos = datos)

/** No llegó: un 403 esconde la entrada; lo demás se dice y conserva lo que había. */
fun <T> Carga<T>.fallo(e: Throwable, respaldo: String): Carga<T> =
    if (MensajeDelServidor.estado(e) == 403) {
        Carga(noDisponible = true)
    } else {
        copy(cargando = false, error = Fallos.de(e, respaldo).mensaje)
    }
