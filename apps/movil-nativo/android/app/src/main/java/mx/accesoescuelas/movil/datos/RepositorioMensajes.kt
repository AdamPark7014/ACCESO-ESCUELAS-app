package mx.accesoescuelas.movil.datos

import mx.accesoescuelas.movil.dominio.ListaDeContactos
import mx.accesoescuelas.movil.dominio.MensajeDeChat
import mx.accesoescuelas.movil.dominio.MensajeEnviado
import mx.accesoescuelas.movil.dominio.PaginaDeConversaciones
import mx.accesoescuelas.movil.dominio.PaginaDeMensajes

/**
 * De dónde salen los mensajes directos. Una interfaz para que el modelo de la pantalla se pruebe sin red (igual que
 * `FuenteDelPortal`): el repositorio de verdad es una capa delgada sobre `ApiComunicacion`.
 *
 * Las reglas —quién puede escribirle a quién, qué ve cada lado, qué se oculta— las decide la API. Aquí no se
 * recalcula nada: un 403 llega como `Fallo.SinPermiso` con el texto del servidor.
 */
interface FuenteDeMensajes {
    /** Cuántos mensajes hay sin leer (la insignia de la pestaña). */
    suspend fun noLeidos(tenantId: String): Int

    suspend fun conversaciones(tenantId: String, pagina: Int): PaginaDeConversaciones

    suspend fun contactos(tenantId: String): ListaDeContactos

    /** Una conversación mía: los mensajes que veo, de más viejo a más nuevo. `antes` = el mensaje más viejo que ya tengo. */
    suspend fun abrir(tenantId: String, conversacionId: String, antes: String?): PaginaDeMensajes

    /** Empieza una conversación (o reutiliza la que ya hay) con su primer mensaje. Idempotente por `clienteId`. */
    suspend fun iniciar(tenantId: String, contraparteId: String, cuerpo: String, clienteId: String): MensajeEnviado

    /** Manda un mensaje. Idempotente por `clienteId`: reintentar devuelve el que ya quedó, no escribe otro. */
    suspend fun enviar(tenantId: String, conversacionId: String, cuerpo: String, clienteId: String): MensajeDeChat

    suspend fun marcarLeida(tenantId: String, conversacionId: String)

    suspend fun ocultarConversacion(tenantId: String, conversacionId: String)

    suspend fun ocultarMensaje(tenantId: String, conversacionId: String, mensajeId: String)

    /** «Reportar». Devuelve `true` si esta persona ya había reportado la conversación (no se abre otro reporte). */
    suspend fun reportar(tenantId: String, conversacionId: String, descripcion: String): Boolean
}

class RepositorioMensajes(private val api: ApiComunicacion) : FuenteDeMensajes {

    override suspend fun noLeidos(tenantId: String): Int = api.resumenDeMensajes(tenantId).noLeidos

    override suspend fun conversaciones(tenantId: String, pagina: Int): PaginaDeConversaciones =
        api.conversaciones(tenantId, pagina.takeIf { it > 1 }).aDominio()

    override suspend fun contactos(tenantId: String): ListaDeContactos = api.contactos(tenantId).aDominio()

    override suspend fun abrir(tenantId: String, conversacionId: String, antes: String?): PaginaDeMensajes =
        api.abrirConversacion(tenantId, conversacionId, antes).aDominio()

    override suspend fun iniciar(tenantId: String, contraparteId: String, cuerpo: String, clienteId: String): MensajeEnviado =
        api.iniciarConversacion(tenantId, PeticionIniciarConversacion(contraparteId, cuerpo, clienteId)).aDominio()

    override suspend fun enviar(tenantId: String, conversacionId: String, cuerpo: String, clienteId: String): MensajeDeChat =
        api.enviarMensaje(tenantId, conversacionId, PeticionMensaje(cuerpo, clienteId)).aDominio()

    override suspend fun marcarLeida(tenantId: String, conversacionId: String) {
        api.marcarConversacionLeida(tenantId, conversacionId)
    }

    override suspend fun ocultarConversacion(tenantId: String, conversacionId: String) {
        api.ocultarConversacion(tenantId, conversacionId)
    }

    override suspend fun ocultarMensaje(tenantId: String, conversacionId: String, mensajeId: String) {
        api.ocultarMensaje(tenantId, conversacionId, mensajeId)
    }

    override suspend fun reportar(tenantId: String, conversacionId: String, descripcion: String): Boolean =
        api.reportarConversacion(tenantId, conversacionId, PeticionReporte(descripcion.trim())).yaReportada
}
