package mx.accesoescuelas.movil.datos

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.accesoescuelas.movil.dominio.AcuseDeEnterado
import mx.accesoescuelas.movil.dominio.AdjuntoDeComunicado
import mx.accesoescuelas.movil.dominio.BandejaDeComunicados
import mx.accesoescuelas.movil.dominio.ComunicadoCompleto
import mx.accesoescuelas.movil.dominio.Comunicados
import java.io.File
import java.io.IOException

/**
 * De dónde salen los comunicados. Una interfaz para probar el modelo sin red. Es lo que RECIBE la familia y el
 * alumno: redactar y ver quién lo leyó es trabajo de escritorio.
 */
interface FuenteDeComunicados {
    suspend fun bandeja(tenantId: String, pagina: Int): BandejaDeComunicados

    suspend fun ver(tenantId: String, id: String): ComunicadoCompleto

    /** «Leído»: idempotente en el servidor; devuelve la hora que quedó. */
    suspend fun marcarLeido(tenantId: String, id: String): AcuseDeEnterado

    /** «Enterado»: solo si el comunicado lo pidió (si no, 422). Idempotente. */
    suspend fun enterado(tenantId: String, id: String): AcuseDeEnterado

    /**
     * Baja el adjunto con la sesión de la cuenta a la memoria temporal PRIVADA de la app (nunca a una carpeta pública)
     * y devuelve el archivo. Si ya se bajó completo, lo reutiliza.
     */
    suspend fun descargarAdjunto(tenantId: String, comunicadoId: String, adjunto: AdjuntoDeComunicado): File
}

class RepositorioComunicados(
    private val api: ApiComunicacion,
    /** `cacheDir` de la app: la carpeta de adjuntos cuelga de aquí y el sistema puede vaciarla cuando necesite espacio. */
    private val carpetaTemporal: File,
) : FuenteDeComunicados {

    override suspend fun bandeja(tenantId: String, pagina: Int): BandejaDeComunicados =
        api.bandejaDeComunicados(tenantId, pagina.takeIf { it > 1 }).aDominio()

    override suspend fun ver(tenantId: String, id: String): ComunicadoCompleto = api.comunicado(tenantId, id).aDominio()

    override suspend fun marcarLeido(tenantId: String, id: String): AcuseDeEnterado =
        api.marcarComunicadoLeido(tenantId, id).aDominio()

    override suspend fun enterado(tenantId: String, id: String): AcuseDeEnterado = api.enterado(tenantId, id).aDominio()

    override suspend fun descargarAdjunto(tenantId: String, comunicadoId: String, adjunto: AdjuntoDeComunicado): File =
        withContext(Dispatchers.IO) {
            val raiz = File(carpetaTemporal, CARPETA).apply { mkdirs() }
            borrarLoViejo(raiz)
            // Una carpeta por adjunto: dos comunicados con «Circular.pdf» no se pisan.
            val carpeta = File(raiz, "${soloLetras(comunicadoId)}_${soloLetras(adjunto.id)}").apply { mkdirs() }
            val destino = File(carpeta, Comunicados.nombreDeArchivoSeguro(adjunto.nombre, adjunto.tipo))
            if (destino.isFile && adjunto.bytes > 0 && destino.length() == adjunto.bytes) return@withContext destino

            val parcial = File(carpeta, destino.name + ".parte")
            try {
                api.adjunto(tenantId, comunicadoId, adjunto.id).use { cuerpo ->
                    cuerpo.byteStream().use { entrada -> parcial.outputStream().use { salida -> entrada.copyTo(salida) } }
                }
                if (!parcial.renameTo(destino)) throw IOException("No se pudo guardar el archivo.")
            } finally {
                // Una descarga cortada no deja un archivo a medias que parezca bueno.
                if (parcial.exists()) parcial.delete()
            }
            destino
        }

    private fun soloLetras(id: String): String = id.filter { it.isLetterOrDigit() || it == '-' || it == '_' }.take(64).ifBlank { "x" }

    /** Lo que lleva más de un día en la carpeta se borra: un adjunto de una familia no se queda en el teléfono. */
    private fun borrarLoViejo(raiz: File) {
        val limite = System.currentTimeMillis() - UN_DIA_MS
        raiz.walkBottomUp().forEach { f ->
            if (f == raiz) return@forEach
            if (f.isFile && f.lastModified() < limite) f.delete()
            else if (f.isDirectory && f.list().isNullOrEmpty()) f.delete()
        }
    }

    companion object {
        /** La subcarpeta de `cacheDir` que declara `res/xml/rutas_de_archivos.xml` para el `FileProvider`. */
        const val CARPETA = "adjuntos"
        private const val UN_DIA_MS = 24L * 60 * 60 * 1000
    }
}
