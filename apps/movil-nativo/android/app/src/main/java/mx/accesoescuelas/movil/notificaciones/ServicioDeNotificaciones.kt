package mx.accesoescuelas.movil.notificaciones

import android.util.Log
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.runBlocking
import mx.accesoescuelas.movil.datos.AlmacenSesion

/** Lo que Firebase le entrega a la app: el identificador de este teléfono y los avisos que llegan con ella abierta. */
class ServicioDeNotificaciones : FirebaseMessagingService() {

    /** Tras cada `register()` y cuando el identificador cambia. Corre fuera del hilo principal. */
    override fun onRegistered(installationId: String) {
        runBlocking {
            runCatching {
                Notificaciones(applicationContext).registrarEnElServidor(installationId, AlmacenSesion(applicationContext).leer())
            }.onFailure { Log.w("Notificaciones", "No se pudo registrar el teléfono: ${it.javaClass.simpleName}") }
        }
    }

    /** Solo con la app a la vista; con ella cerrada la notificación la pinta Android. */
    override fun onMessageReceived(mensaje: RemoteMessage) {
        val n = mensaje.notification ?: return
        Notificaciones(applicationContext).mostrar(
            titulo = n.title.orEmpty(),
            cuerpo = n.body.orEmpty(),
            tipo = mensaje.data[Notificaciones.EXTRA_TIPO],
            avisoId = mensaje.data["avisoId"],
        )
        _llego.tryEmit(Unit)
    }

    companion object {
        private val _llego = MutableSharedFlow<Unit>(extraBufferCapacity = 1)

        /** Llegó un aviso con la app abierta: «Hoy» se recarga para no contradecir a la notificación. */
        val llego: SharedFlow<Unit> = _llego.asSharedFlow()
    }
}
