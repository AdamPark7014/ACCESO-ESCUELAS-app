package mx.accesoescuelas.movil.notificaciones

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import mx.accesoescuelas.movil.BuildConfig
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.datos.ClienteApi
import mx.accesoescuelas.movil.datos.PeticionRegistrarTelefono
import mx.accesoescuelas.movil.datos.PeticionRetirarTelefono
import mx.accesoescuelas.movil.datos.Sesion
import mx.accesoescuelas.movil.ui.ActividadPrincipal

/** Lo que el modelo necesita del teléfono para que suene. Interfaz para poder probar el modelo sin Firebase. */
interface TelefonoDeAvisos {
    /** Con sesión de familia: este teléfono recibe sus avisos. Se llama en cada apertura. */
    fun encender()

    /** Al cerrar sesión: deja de recibir los de esa cuenta. */
    fun apagar(sesion: Sesion)
}

/**
 * Las notificaciones de «ya está en la escuela».
 *
 * Firebase se configura al compilar (`FCM_APP_ID` y compañía, ver `app/build.gradle.kts`). Sin esos datos la app
 * funciona igual y nada de esto hace nada: ni pide el permiso.
 *
 * El registro automático está apagado en el manifiesto: el teléfono solo se da de alta con una sesión de familia. El
 * identificador lo entrega Firebase a [ServicioDeNotificaciones], y es él quien lo manda al servidor.
 */
class Notificaciones(contexto: Context) : TelefonoDeAvisos {
    private val contexto = contexto.applicationContext
    private val prefs = this.contexto.getSharedPreferences("notificaciones", Context.MODE_PRIVATE)

    /** ¿Este paquete salió con los datos de Firebase? */
    val configuradas: Boolean get() = FirebaseApp.getApps(contexto).isNotEmpty()

    /** Las tiene apagadas en los ajustes del teléfono (o dijo que no al permiso). */
    val apagadasEnElTelefono: Boolean
        get() = configuradas && !NotificationManagerCompat.from(contexto).areNotificationsEnabled()

    /** Android 13 y posteriores piden permiso. Se pregunta una vez por instalación; después, desde «Cómo te avisamos». */
    fun hayQuePedirPermiso(): Boolean =
        configuradas && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !prefs.getBoolean(PREGUNTADO, false) &&
            ContextCompat.checkSelfPermission(contexto, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED

    fun permisoPedido() = prefs.edit().putBoolean(PREGUNTADO, true).apply()

    fun ajustes(): Intent =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, contexto.packageName)
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.fromParts("package", contexto.packageName, null))
        }

    override fun encender() {
        if (!configuradas) return
        crearCanal()
        FirebaseMessaging.getInstance().register()
    }

    override fun apagar(sesion: Sesion) {
        val id = prefs.getString(ID, null)
        prefs.edit().remove(ID).apply()
        NotificationManagerCompat.from(contexto).cancelAll()
        if (!configuradas) return
        // Los dos caminos, porque cada uno falla solo: sin red el servidor no se entera, pero el teléfono sí.
        FirebaseMessaging.getInstance().unregister()
        val tenant = sesion.tenantId ?: return
        if (id != null) {
            alcance.launch {
                runCatching { ClienteApi.telefono.retirar(tenant, "Bearer ${sesion.token}", PeticionRetirarTelefono(id)) }
            }
        }
    }

    /** Manda al servidor el identificador que dio Firebase. Si falla, se reintenta sola la próxima vez que se abra. */
    suspend fun registrarEnElServidor(id: String, sesion: Sesion?) {
        val tenant = sesion?.tenantId ?: return
        if (sesion.rol != "TUTOR") return
        prefs.edit().putString(ID, id).apply()
        ClienteApi.telefono.registrar(
            tenant,
            "Bearer ${sesion.token}",
            PeticionRegistrarTelefono(
                token = id,
                plataforma = "ANDROID",
                modelo = "${Build.MANUFACTURER} ${Build.MODEL}".take(80),
                appVersion = BuildConfig.VERSION_NAME.take(40),
            ),
        )
    }

    /** Con la app abierta Android no la enseña sola: se pinta aquí, igual que la pintaría el sistema. */
    fun mostrar(titulo: String, cuerpo: String, tipo: String?, avisoId: String?) {
        if (!NotificationManagerCompat.from(contexto).areNotificationsEnabled()) return
        crearCanal()
        val abrir = PendingIntent.getActivity(
            contexto,
            avisoId.hashCode(),
            Intent(contexto, ActividadPrincipal::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(EXTRA_TIPO, tipo),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val n = NotificationCompat.Builder(contexto, CANAL)
            .setSmallIcon(R.drawable.ic_notificacion)
            .setColor(ContextCompat.getColor(contexto, R.color.marca))
            .setContentTitle(titulo)
            .setContentText(cuerpo)
            .setStyle(NotificationCompat.BigTextStyle().bigText(cuerpo))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setContentIntent(abrir)
            .build()
        // El permiso se puede retirar entre la pregunta de arriba y esta línea.
        try {
            NotificationManagerCompat.from(contexto).notify(avisoId, 0, n)
        } catch (_: SecurityException) {
        }
    }

    private fun crearCanal() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val canal = NotificationChannel(CANAL, "Avisos de la escuela", NotificationManager.IMPORTANCE_HIGH)
        canal.description = "Entrada, salida, faltas y pagos de tus hijos."
        contexto.getSystemService(NotificationManager::class.java).createNotificationChannel(canal)
    }

    companion object {
        /** El mismo que manda el servidor (`CANAL_ANDROID` en `push-fcm.ts`) y el de omisión del manifiesto. */
        const val CANAL = "avisos_escuela"

        /** El dato que manda el servidor con cada notificación; al tocarla llega en el `Intent`. */
        const val EXTRA_TIPO = "tipo"

        private const val PREGUNTADO = "permiso_preguntado"
        private const val ID = "id_de_instalacion"
        private val alcance = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    }
}
