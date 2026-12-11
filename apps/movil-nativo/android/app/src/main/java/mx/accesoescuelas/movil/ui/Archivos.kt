package mx.accesoescuelas.movil.ui

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.accesoescuelas.movil.datos.ArchivoPorSubir
import mx.accesoescuelas.movil.dominio.Comprobantes
import java.io.ByteArrayOutputStream

/**
 * Lo que se sabe de un archivo elegido sin leerlo entero: el nombre, el tipo y, si el sistema lo dice, el tamaño.
 *
 * El comprobante se elige con el selector del sistema (`OpenDocument`): no hace falta ningún permiso de almacenamiento
 * ni de cámara, y la app solo ve el archivo que la persona escogió.
 */
internal data class DatosDeArchivo(val nombre: String, val tipo: String, val bytes: Long?)

internal fun datosDeArchivo(contexto: Context, uri: Uri): DatosDeArchivo {
    val r = contexto.contentResolver
    var nombre: String? = null
    var tamano: Long? = null
    runCatching {
        r.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                nombre = c.getString(0)
                if (!c.isNull(1)) tamano = c.getLong(1)
            }
        }
    }
    val tipo = Comprobantes.tipoDeContenido(nombre.orEmpty(), runCatching { r.getType(uri) }.getOrNull())
    return DatosDeArchivo(Comprobantes.nombreLimpio(nombre, tipo), tipo, tamano)
}

/** Un archivo que no sirve, con la razón ya dicha para una persona. */
internal class ArchivoNoSirve(mensaje: String) : Exception(mensaje)

/**
 * Lee el archivo en memoria con tope (25 MB + 1 byte: basta para saber que se pasó sin cargar un video de 2 GB).
 * Devuelve el archivo o el motivo por el que no sirve.
 */
internal suspend fun leerComprobante(contexto: Context, uri: Uri): Result<ArchivoPorSubir> =
    withContext(Dispatchers.IO) {
        try {
            val datos = datosDeArchivo(contexto, uri)
            datos.bytes?.let { n -> Comprobantes.revisar(datos.nombre, datos.tipo, n)?.let { throw ArchivoNoSirve(it) } }
            val flujo = contexto.contentResolver.openInputStream(uri) ?: throw ArchivoNoSirve("No pudimos abrir ese archivo.")
            val salida = ByteArrayOutputStream()
            flujo.use { entrada ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val n = entrada.read(buffer)
                    if (n < 0) break
                    salida.write(buffer, 0, n)
                    if (salida.size() > Comprobantes.MAX_BYTES) break
                }
            }
            val bytes = salida.toByteArray()
            Comprobantes.revisar(datos.nombre, datos.tipo, bytes.size.toLong())?.let { throw ArchivoNoSirve(it) }
            Result.success(ArchivoPorSubir(datos.nombre, datos.tipo, bytes))
        } catch (e: ArchivoNoSirve) {
            Result.failure(e)
        } catch (e: Exception) {
            Result.failure(ArchivoNoSirve("No pudimos leer ese archivo. Elige otro."))
        }
    }
