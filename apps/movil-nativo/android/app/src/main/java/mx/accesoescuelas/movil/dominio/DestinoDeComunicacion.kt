package mx.accesoescuelas.movil.dominio

/**
 * A qué registro exacto lleva un aviso de comunicado o de mensaje: el comunicado, la conversación, no la bandeja.
 *
 * La API serializa el destino de una notificación como `{ tipo: 'COMUNICADO', comunicadoId }` o
 * `{ tipo: 'CONVERSACION', conversacionId }` (`DestinoAviso` en `packages/dominio/src/entidades.ts`). Un destino sin
 * id, o de otro tipo, no lleva a ninguna parte de aquí: el aviso se queda como cualquier otro.
 */
sealed interface DestinoDeComunicacion {

    /** La lista de comunicados, sin uno en particular (el alumno la abre desde «Avisos»). */
    data object ListaDeComunicados : DestinoDeComunicacion

    data class Comunicado(val id: String) : DestinoDeComunicacion

    data class Conversacion(val id: String) : DestinoDeComunicacion

    companion object {
        fun deAviso(destinoTipo: String?, destinoId: String?): DestinoDeComunicacion? {
            val id = destinoId?.trim()?.takeIf { it.isNotEmpty() } ?: return null
            return when (destinoTipo) {
                "COMUNICADO" -> Comunicado(id)
                "CONVERSACION" -> Conversacion(id)
                else -> null
            }
        }

        fun deAviso(a: AvisoDelPortal): DestinoDeComunicacion? = deAviso(a.destinoTipo, a.destinoId)

        /** El texto del botón de un aviso que lleva a un comunicado o a una conversación. */
        fun etiquetaDelBoton(d: DestinoDeComunicacion): String = when (d) {
            is Comunicado -> "Abrir el comunicado"
            is Conversacion -> "Abrir la conversación"
            ListaDeComunicados -> "Ver los comunicados"
        }
    }
}
