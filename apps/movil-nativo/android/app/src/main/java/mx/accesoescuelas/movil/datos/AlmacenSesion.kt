package mx.accesoescuelas.movil.datos

import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/** Lo que se guarda de quien entró. Nada de esto es dato de un menor. */
data class Sesion(
    val token: String,
    val usuarioId: String,
    val correo: String,
    val nombre: String,
    val rol: String,
    val tenantId: String?,
    val tutorId: String?,
)

/**
 * La sesión en el teléfono, cifrada.
 *
 * ── Por qué hay un plan B ──
 *
 * `EncryptedSharedPreferences` se apoya en el Keystore del aparato, y el
 * Keystore de algunos fabricantes está roto: hay teléfonos en los que
 * `MasterKey.Builder` lanza y no hay nada que la app pueda hacer al respecto.
 * Sin este `catch`, entrar a la aplicación es un cierre inesperado del que el
 * usuario no sale reinstalando, porque el fallo está en su teléfono y no en el
 * paquete. Es la misma degradación que hace NEXARA, y por el mismo motivo.
 *
 * Cuando eso pasa se guarda en claro, en el almacén privado de la app, y se
 * deja constancia en el registro. Es peor que cifrado y mucho mejor que una
 * app que no abre. Lo que se guarda es un token de ocho horas, no una
 * contraseña.
 *
 * ── Qué NO se guarda aquí ──
 *
 * La contraseña, nunca. Y ningún dato de un menor: el nombre de los hijos y su
 * asistencia se piden al servidor en cada arranque y viven en memoria. Un
 * teléfono perdido no puede ser un expediente escolar perdido.
 */
class AlmacenSesion(contexto: Context) {

    private val prefs: SharedPreferences = abrir(contexto)

    fun guardar(s: Sesion) {
        prefs.edit()
            .putString(TOKEN, s.token)
            .putString(USUARIO, s.usuarioId)
            .putString(CORREO, s.correo)
            .putString(NOMBRE, s.nombre)
            .putString(ROL, s.rol)
            .putString(TENANT, s.tenantId)
            .putString(TUTOR, s.tutorId)
            .apply()
    }

    fun leer(): Sesion? {
        val token = prefs.getString(TOKEN, null) ?: return null
        return Sesion(
            token = token,
            usuarioId = prefs.getString(USUARIO, "").orEmpty(),
            correo = prefs.getString(CORREO, "").orEmpty(),
            nombre = prefs.getString(NOMBRE, "").orEmpty(),
            rol = prefs.getString(ROL, "").orEmpty(),
            tenantId = prefs.getString(TENANT, null),
            tutorId = prefs.getString(TUTOR, null),
        )
    }

    /** El token vigente, o `null`. Es lo que lee el interceptor en cada petición. */
    fun token(): String? = prefs.getString(TOKEN, null)

    fun borrar() = prefs.edit().clear().apply()

    private companion object {
        const val ARCHIVO = "sesion_colegio"
        const val ARCHIVO_PLANO = "sesion_colegio_sin_cifrar"
        const val TOKEN = "token"
        const val USUARIO = "usuario_id"
        const val CORREO = "correo"
        const val NOMBRE = "nombre"
        const val ROL = "rol"
        const val TENANT = "tenant_id"
        const val TUTOR = "tutor_id"

        fun abrir(contexto: Context): SharedPreferences = try {
            val llave = MasterKey.Builder(contexto)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            EncryptedSharedPreferences.create(
                contexto,
                ARCHIVO,
                llave,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
            )
        } catch (e: Exception) {
            Log.w(
                "AlmacenSesion",
                "Keystore no disponible en este aparato; la sesión se guarda sin cifrar",
                e,
            )
            contexto.getSharedPreferences(ARCHIVO_PLANO, Context.MODE_PRIVATE)
        }
    }
}
