package mx.accesoescuelas.movil.dominio

/**
 * El comprobante opcional de un justificante (nota del médico, receta): una foto o un PDF.
 *
 * El servidor es quien manda: mira el tipo real del archivo, su tamaño y un antivirus (`archivos/verificar.ts`). Aquí
 * solo se evita subir 25 MB para enterarse de que no sirve. Espejo en iOS: `Dominio/Comprobantes.swift`.
 */
object Comprobantes {

    /** El tope del servidor (`MAX_BYTES_ARCHIVO`). */
    const val MAX_BYTES = 25L * 1024 * 1024

    /** Lo que se ofrece en el selector de archivos. */
    val TIPOS_QUE_SE_OFRECEN = arrayOf("image/*", "application/pdf")

    private val CONOCIDOS = mapOf(
        "pdf" to "application/pdf",
        "jpg" to "image/jpeg",
        "jpeg" to "image/jpeg",
        "png" to "image/png",
        "webp" to "image/webp",
        "heic" to "image/heic",
        "gif" to "image/gif",
    )

    /** El tipo con el que se manda: el que dio el sistema si es útil; si no, el que dice la extensión. */
    fun tipoDeContenido(nombre: String, tipoDelSistema: String?): String {
        val dado = tipoDelSistema?.trim()?.lowercase()
        if (!dado.isNullOrEmpty() && dado != "application/octet-stream") return dado
        return CONOCIDOS[nombre.substringAfterLast('.', "").lowercase()] ?: "application/octet-stream"
    }

    /** Qué tiene de malo el archivo, dicho para una madre; `null` = sirve. */
    fun revisar(nombre: String, tipo: String, bytes: Long): String? = when {
        bytes <= 0L -> "Ese archivo está vacío."
        bytes > MAX_BYTES -> "«$nombre» pesa más de 25 MB. Elige una foto más ligera o un PDF más corto."
        !(tipo.startsWith("image/") || tipo == "application/pdf") -> "Solo se aceptan fotos y PDF."
        else -> null
    }

    /** El nombre que se muestra y se manda: sin rutas ni espacios de más; con uno de respaldo si viene vacío. */
    fun nombreLimpio(nombre: String?, tipo: String): String {
        val limpio = nombre?.substringAfterLast('/')?.trim().orEmpty()
        if (limpio.isNotEmpty()) return limpio
        return if (tipo == "application/pdf") "comprobante.pdf" else "comprobante.jpg"
    }

    /** «1.2 MB» o «340 KB». */
    fun tamanoLegible(bytes: Long): String = when {
        bytes >= 1024L * 1024 -> String.format(java.util.Locale.US, "%.1f MB", bytes / (1024.0 * 1024.0))
        bytes >= 1024 -> "${bytes / 1024} KB"
        else -> "$bytes B"
    }
}
