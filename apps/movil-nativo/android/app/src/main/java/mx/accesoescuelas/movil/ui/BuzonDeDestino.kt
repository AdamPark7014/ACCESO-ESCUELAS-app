package mx.accesoescuelas.movil.ui

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import mx.accesoescuelas.movil.dominio.DestinoDeComunicacion

/**
 * Donde una pantalla deja «llévame a este comunicado / esta conversación» y el portal lo recoge.
 *
 * Un aviso de comunicado o de mensaje trae el id del registro: tocarlo abre ESE registro, no la bandeja. La pantalla
 * de avisos no conoce los modelos de comunicados y mensajes (y no debe), así que lo deja aquí y `Portal` lo lleva a
 * la pestaña que toca y abre el registro. Es un buzón de un solo lugar: se recoge una vez y queda vacío, así que girar
 * el teléfono o volver a la pantalla no repite el salto.
 */
object BuzonDeDestino {
    private val _pendiente = MutableStateFlow<DestinoDeComunicacion?>(null)
    val pendiente: StateFlow<DestinoDeComunicacion?> = _pendiente.asStateFlow()

    fun poner(destino: DestinoDeComunicacion) {
        _pendiente.value = destino
    }

    /** Lo que había, y lo deja vacío. `null` si no había nada. */
    fun recoger(): DestinoDeComunicacion? {
        while (true) {
            val actual = _pendiente.value ?: return null
            if (_pendiente.compareAndSet(actual, null)) return actual
        }
    }
}
