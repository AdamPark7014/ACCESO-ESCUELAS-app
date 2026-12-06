package mx.accesoescuelas.movil.ui

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider

/**
 * Abre un adjunto ya bajado con el visor del sistema.
 *
 * El archivo vive en la memoria temporal PRIVADA de la app (`cacheDir/adjuntos`) y se comparte con el visor por un
 * `FileProvider` con permiso de lectura de una sola vez: nunca una ruta pública ni una carpeta del teléfono. Si no
 * hay visor para ese tipo o el archivo ya no existe, se devuelve `false` y la pantalla lo explica.
 */
object AbrirArchivo {

    /** El sufijo de la autoridad que declara el `AndroidManifest` (`<applicationId>.archivos`). */
    const val SUFIJO_DE_AUTORIDAD = ".archivos"

    fun abrir(contexto: Context, archivo: ArchivoParaAbrir): Boolean = try {
        val uri = FileProvider.getUriForFile(contexto, contexto.packageName + SUFIJO_DE_AUTORIDAD, archivo.archivo)
        val intento = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, archivo.tipo)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (contexto !is Activity) intento.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        contexto.startActivity(intento)
        true
    } catch (e: ActivityNotFoundException) {
        false
    } catch (e: IllegalArgumentException) {
        false
    } catch (e: SecurityException) {
        false
    }
}
