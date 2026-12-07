package mx.accesoescuelas.movil.dominio

import java.time.ZoneId
import java.util.Locale

/* ══════════════════════════════════════════════════════════════════════════
   COMUNICADOS DE LA ESCUELA (lo que recibe la familia y el alumno)

   Espejo de `packages/dominio/src/comunicados.ts`. Quién manda un comunicado y
   a quién llega lo decide la API; aquí solo se pinta lo recibido y se arma el
   «Enterado». Redactar comunicados y ver quién los leyó es trabajo de
   escritorio: no está en el teléfono.
   ══════════════════════════════════════════════════════════════════════════ */

data class AutorDeComunicado(val nombre: String, val etiquetaRol: String)

data class ComunicadoEnLista(
    val id: String,
    val titulo: String,
    val extracto: String,
    val autor: AutorDeComunicado,
    val creadoEn: String,
    val pideConfirmacion: Boolean,
    val leidoEn: String?,
    val enteradoEn: String?,
    val adjuntos: Int,
)

data class BandejaDeComunicados(
    val total: Int,
    val sinLeer: Int,
    val pagina: Int,
    val items: List<ComunicadoEnLista>,
    /** Los que piden «Enterado» y aún no lo tienen, en todas las páginas (lo cuenta la API). */
    val porConfirmar: Int = 0,
)

data class AdjuntoDeComunicado(val id: String, val nombre: String, val tipo: String, val bytes: Long)

data class ComunicadoCompleto(
    val id: String,
    val titulo: String,
    val cuerpo: String,
    val autor: AutorDeComunicado,
    val creadoEn: String,
    val pideConfirmacion: Boolean,
    val destinos: List<String>,
    val adjuntos: List<AdjuntoDeComunicado>,
    val leidoEn: String?,
    val enteradoEn: String?,
)

/** Lo que devuelve «Enterado»: confirmar es leer, así que trae las dos horas. */
data class AcuseDeEnterado(val leidoEn: String?, val enteradoEn: String?)

object Comunicados {

    /** Sin leer: nadie lo abrió. Un «enterado» sin lectura se lee como leído: confirmar es leer. */
    fun sinLeer(c: ComunicadoEnLista): Boolean = c.leidoEn == null && c.enteradoEn == null

    /** ¿Falta el «Enterado»? Solo si el comunicado lo pidió y esta cuenta aún no lo da. */
    fun faltaEnterado(pideConfirmacion: Boolean, enteradoEn: String?): Boolean = pideConfirmacion && enteradoEn == null

    /** «Sin leer», «Leído», «Enterado»: el estado de un comunicado para quien lo recibe, dicho con palabras. */
    fun estadoEnPalabras(leidoEn: String?, enteradoEn: String?): String = when {
        enteradoEn != null -> "Enterado"
        leidoEn != null -> "Leído"
        else -> "Sin leer"
    }

    /** «Enterado el 5 dic 2026». Si la fecha no se puede leer, solo «Enterado». */
    fun etiquetaDeEnterado(enteradoEn: String, zona: ZoneId = RelojEscolar.ZONA_POR_OMISION): String {
        val fecha = FechasDeComunicacion.fechaCorta(enteradoEn, zona)
        return if (fecha.isBlank()) "Enterado" else "Enterado el $fecha"
    }

    /** «Mtra. Ana Ruiz · Dirección · 5 dic 2026»: quién lo manda y cuándo. */
    fun lineaDeAutor(autor: AutorDeComunicado, creadoEn: String, zona: ZoneId = RelojEscolar.ZONA_POR_OMISION): String =
        listOf(autor.nombre, autor.etiquetaRol, FechasDeComunicacion.fechaCorta(creadoEn, zona))
            .filter { it.isNotBlank() }
            .joinToString(" · ")

    /** «Para: Grupo 3.º A y Primaria». Vacío si no hay destinos. */
    fun resumenDeDestinos(destinos: List<String>): String {
        val limpios = destinos.map { it.trim() }.filter { it.isNotEmpty() }
        return when (limpios.size) {
            0 -> ""
            1 -> "Para: ${limpios[0]}"
            else -> "Para: ${limpios.dropLast(1).joinToString(", ")} y ${limpios.last()}"
        }
    }

    /** Para el lector de pantalla: título, estado, quién y cuándo, y si pide «Enterado». */
    fun descripcionAccesible(c: ComunicadoEnLista, zona: ZoneId = RelojEscolar.ZONA_POR_OMISION): String = buildString {
        append("Comunicado: ").append(c.titulo)
        append(". ").append(estadoEnPalabras(c.leidoEn, c.enteradoEn))
        append(". ").append(lineaDeAutor(c.autor, c.creadoEn, zona))
        if (faltaEnterado(c.pideConfirmacion, c.enteradoEn)) append(". Pide que confirmes con Enterado")
        if (c.adjuntos > 0) append(if (c.adjuntos == 1) ". Con 1 archivo adjunto" else ". Con ${c.adjuntos} archivos adjuntos")
    }

    /* ── Cambios locales: la pantalla responde antes de que conteste la red ── */

    fun conLeido(lista: List<ComunicadoEnLista>, id: String, leidoEn: String): List<ComunicadoEnLista> =
        lista.map { if (it.id == id && it.leidoEn == null) it.copy(leidoEn = leidoEn) else it }

    fun conEnterado(lista: List<ComunicadoEnLista>, id: String, acuse: AcuseDeEnterado): List<ComunicadoEnLista> =
        lista.map {
            if (it.id == id) it.copy(leidoEn = it.leidoEn ?: acuse.leidoEn ?: acuse.enteradoEn, enteradoEn = acuse.enteradoEn ?: it.enteradoEn)
            else it
        }

    /** Cuántos faltan por leer tras marcar uno: no baja de cero ni sube por un comunicado que ya estaba leído. */
    fun sinLeerTras(sinLeer: Int, estabaSinLeer: Boolean): Int = if (estabaSinLeer) maxOf(0, sinLeer - 1) else sinLeer

    /** El primero de la lista que todavía pide «Enterado»: «Hoy» lo abre directo, sin pasar por la bandeja. */
    fun primeroPorConfirmar(lista: List<ComunicadoEnLista>?): ComunicadoEnLista? =
        lista?.firstOrNull { faltaEnterado(it.pideConfirmacion, it.enteradoEn) }

    /** Junta páginas sin repetir ningún comunicado. */
    fun unirPaginas(actuales: List<ComunicadoEnLista>, nuevas: List<ComunicadoEnLista>): List<ComunicadoEnLista> {
        val vistos = HashSet<String>()
        return (actuales + nuevas).filter { vistos.add(it.id) }
    }

    /* ── Adjuntos ── */

    /** «340 KB», «1.2 MB». Con punto decimal, sin depender del idioma del teléfono. */
    fun tamano(bytes: Long): String = when {
        bytes < 1024 -> "$bytes B"
        bytes < 1024L * 1024 -> "${Math.round(bytes / 1024.0)} KB"
        else -> String.format(Locale.US, "%.1f MB", bytes / (1024.0 * 1024.0))
    }

    fun etiquetaDeTipo(tipo: String): String {
        val t = tipo.lowercase()
        return when {
            t == "application/pdf" -> "PDF"
            t.startsWith("image/") -> "Imagen"
            else -> "Archivo"
        }
    }

    /** «PDF · 1.2 MB». */
    fun etiquetaDeAdjunto(a: AdjuntoDeComunicado): String = "${etiquetaDeTipo(a.tipo)} · ${tamano(a.bytes)}"

    private fun extensionDe(tipo: String): String? = when (tipo.lowercase()) {
        "application/pdf" -> "pdf"
        "image/jpeg", "image/jpg" -> "jpg"
        "image/png" -> "png"
        "image/webp" -> "webp"
        "image/gif" -> "gif"
        "image/heic" -> "heic"
        else -> null
    }

    /**
     * El nombre con el que se guarda el archivo en la memoria temporal de la app: sin rutas (`../`), sin caracteres
     * que un sistema de archivos no admite, sin pasar de 100 caracteres y con la extensión del tipo real si falta. El
     * nombre llega del servidor, que a su vez lo recibió de quien subió el archivo: no se confía en él para una ruta.
     */
    fun nombreDeArchivoSeguro(nombre: String, tipo: String): String {
        val soloNombre = nombre.substringAfterLast('/').substringAfterLast('\\')
        val limpio = soloNombre
            .map { if (it.isISOControl() || it in "<>:\"|?*") '_' else it }
            .joinToString("")
            .trim()
            .trimStart('.')
        var n = limpio.ifBlank { "archivo" }
        if (n.length > 100) {
            val ext = n.substringAfterLast('.', "").take(10)
            n = if (ext.isNotEmpty() && ext.length < 90) n.take(100 - ext.length - 1) + "." + ext else n.take(100)
        }
        if (!n.contains('.')) extensionDe(tipo)?.let { n = "$n.$it" }
        return n
    }

    /** El tipo con el que se pide al sistema que lo abra; `application/octet-stream` no lo abre nadie, así que se rechaza. */
    fun tipoParaAbrir(tipo: String): String? {
        val t = tipo.lowercase().trim()
        return if (t == "application/pdf" || t.startsWith("image/")) t else null
    }
}
