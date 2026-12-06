package mx.accesoescuelas.movil.dominio

import java.text.Normalizer
import java.time.Instant
import java.time.ZoneId

/* ══════════════════════════════════════════════════════════════════════════
   MENSAJES DIRECTOS MAESTRO ↔ FAMILIA (lo puro)

   Espejo de `apps/web/app/mensajes/_piezas` (los .ts) y de `packages/dominio/src/
   comunicados.ts`. La regla de negocio —quién puede escribirle a quién, qué ve
   cada lado, qué se oculta— la decide la API: aquí solo se pinta y se valida lo
   que el teléfono ya puede saber antes de mandar (vacío, 2000 caracteres).
   ══════════════════════════════════════════════════════════════════════════ */

data class Contraparte(val id: String, val nombre: String, val detalle: String)

/** El último mensaje de una conversación tal como lo ve quien mira la lista. */
data class UltimoDeConversacion(
    val extracto: String,
    val creadoEn: String,
    /** Lo escribí yo. */
    val mio: Boolean,
    /** Lo escribí yo y la otra persona ya lo leyó. */
    val visto: Boolean,
)

data class ConversacionEnLista(
    val id: String,
    val contraparte: Contraparte,
    val ultimo: UltimoDeConversacion?,
    val noLeidos: Int,
)

data class PaginaDeConversaciones(
    val totalNoLeidos: Int,
    val total: Int,
    val pagina: Int,
    val items: List<ConversacionEnLista>,
)

data class MensajeDeChat(
    val id: String,
    val mio: Boolean,
    val cuerpo: String,
    val creadoEn: String,
    /** Cuándo lo leyó la otra persona (en un mensaje mío) o yo (en uno suyo). `null` = sin leer. */
    val leidoEn: String?,
)

data class CabeceraDeConversacion(
    val id: String,
    val contraparte: Contraparte,
    val puedeEscribir: Boolean,
    /** Por qué no se puede escribir, con las palabras de la API. Solo si `puedeEscribir` es falso. */
    val motivoBloqueo: String?,
    /** El aviso fijo («La escuela conserva esta conversación…»): lo manda la API. */
    val avisoEscuela: String,
)

data class PaginaDeMensajes(
    val cabecera: CabeceraDeConversacion,
    /** De más viejo a más nuevo. */
    val mensajes: List<MensajeDeChat>,
    val hayMas: Boolean,
)

data class ContactoDeMensajes(
    val id: String,
    val nombre: String,
    val detalle: String,
    /** Ya hay una conversación con esta persona. */
    val conversacionId: String?,
)

data class ListaDeContactos(val contactos: List<ContactoDeMensajes>, val sinCuenta: Int)

data class MensajeEnviado(val conversacionId: String, val mensaje: MensajeDeChat)

/** Cómo va un mensaje mío que aún no está confirmado por el servidor. */
enum class EstadoDeEnvio {
    ENVIANDO,

    /** No hubo respuesta (sin señal, tiempo, falla del servidor): se puede reintentar con el mismo `clienteId`. */
    PENDIENTE,

    /** El servidor dijo que no (ya no atiendes a esa familia, texto inválido): reintentar no cambia nada. */
    RECHAZADO,
}

/**
 * Un mensaje mío que sale o no ha salido. Lleva el `clienteId` con el que se manda y se reintenta: el servidor lo
 * reconoce y devuelve el que ya guardó en vez de escribir otro, así que un doble toque o un reintento no duplican.
 */
data class MensajeSaliente(
    val clienteId: String,
    /** A qué hilo pertenece (ver `Mensajes.claveDeHilo`). */
    val hilo: String,
    val cuerpo: String,
    val creadoEn: String,
    val estado: EstadoDeEnvio = EstadoDeEnvio.ENVIANDO,
    /** Solo si fue rechazado: lo que dijo el servidor. */
    val motivo: String? = null,
)

enum class EstadoDeBurbuja { RECIBIDO, ENVIADO, VISTO, ENVIANDO, PENDIENTE, RECHAZADO }

/** Lo que se pinta en la conversación, de más viejo a más nuevo. */
sealed interface ElementoDeChat {
    /** Llave estable para la lista perezosa. */
    val clave: String

    data class Dia(override val clave: String, val etiqueta: String) : ElementoDeChat

    data class Burbuja(
        override val clave: String,
        /** `null` mientras es un envío local. */
        val mensajeId: String?,
        val clienteId: String?,
        val mio: Boolean,
        val cuerpo: String,
        val hora: String,
        val estado: EstadoDeBurbuja,
        /** Primera de una racha del mismo lado: lleva más aire arriba. */
        val inicioDeRacha: Boolean,
        val motivo: String?,
    ) : ElementoDeChat
}

object Mensajes {

    const val LIMITE_CUERPO = 2000
    const val LIMITE_REPORTE = 1000

    /**
     * El aviso fijo cuando todavía no hay conversación y la API no lo ha mandado (el primer mensaje a alguien nuevo).
     * Es el mismo texto de `AVISO_ESCUELA_CONSERVA_LA_CONVERSACION`; en cuanto hay conversación manda el de la API.
     */
    const val AVISO_POR_OMISION =
        "La escuela conserva esta conversación. Si algo no se siente bien, usa «Reportar»: solo entonces la dirección puede revisarla."

    /** Lo que se le dice a quien va a reportar: quién leerá y que queda registrado. */
    const val AVISO_DEL_REPORTE =
        "La dirección del colegio podrá leer esta conversación completa, también los mensajes que ocultaste. " +
            "Cada vez que la abra quedará registrado quién la leyó, cuándo y cuál conversación."

    /** Cuándo usar «Reportar»: no es para cualquier desacuerdo. */
    const val AVISO_DE_USO_DEL_REPORTE = "Úsalo solo si algo no se siente bien. Cuéntale a la dirección qué pasó."

    /** Lo que se le explica a quien oculta una conversación. */
    fun avisoDeOcultarConversacion(nombre: String): String =
        "Solo la ocultas tú: ${nombre.ifBlank { "la otra persona" }} la sigue viendo y la escuela la conserva. " +
            "Si vuelve a escribirte, verás únicamente los mensajes nuevos."

    const val AVISO_DE_OCULTAR_MENSAJE = "Solo tú dejas de verlo: la otra persona y la escuela lo conservan."

    /* ── Validación del compositor ── */

    /** El servidor recorta los espacios de las orillas y rechaza lo vacío y lo que pasa de 2000. */
    fun impedimentoParaEnviar(texto: String): String? {
        val limpio = texto.trim()
        return when {
            limpio.isEmpty() -> "Escribe un mensaje para poder enviarlo."
            limpio.length > LIMITE_CUERPO -> "El mensaje pasa de $LIMITE_CUERPO caracteres: quita ${limpio.length - LIMITE_CUERPO}."
            else -> null
        }
    }

    /** El reporte: 1 a 1000 caracteres. */
    fun impedimentoDeReporte(texto: String): String? {
        val limpio = texto.trim()
        return when {
            limpio.isEmpty() -> "Cuéntale a la dirección qué pasó."
            limpio.length > LIMITE_REPORTE -> "El reporte pasa de $LIMITE_REPORTE caracteres: quita ${limpio.length - LIMITE_REPORTE}."
            else -> null
        }
    }

    /** El contador junto al compositor: solo aparece cuando ya queda poco (o ya se pasó). */
    fun contadorDeLimite(texto: String, maximo: Int = LIMITE_CUERPO): String? {
        val restantes = maximo - texto.trim().length
        return when {
            restantes < 0 -> "Te pasas por ${-restantes}"
            restantes <= 200 -> "Quedan $restantes"
            else -> null
        }
    }

    /* ── Identidad ── */

    private val TITULOS = setOf("mtra", "mtro", "prof", "profa", "profr", "lic", "licda", "dr", "dra", "ing", "sra", "sr", "srita")

    private fun primeraLetra(palabra: String): String? {
        val i = palabra.indexOfFirst { it.isLetterOrDigit() }
        if (i < 0) return null
        return palabra.substring(i, palabra.offsetByCodePoints(i, 1)).uppercase()
    }

    /** Las iniciales del avatar: «Mtra. Laura Pérez» → «LP», «Familia López Ruiz» → «FL». Nunca vacío. */
    fun iniciales(nombre: String): String {
        val palabras = nombre.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
        val sinTitulo = palabras.filterNot { it.trimEnd('.').lowercase() in TITULOS }.ifEmpty { palabras }
        return sinTitulo.mapNotNull { primeraLetra(it) }.take(2).joinToString("").ifBlank { "?" }
    }

    /** Un tono estable entre 0 y `cuantos - 1` para el avatar de esta persona. */
    fun tonoDe(nombre: String, cuantos: Int): Int = Math.floorMod(nombre.trim().lowercase().hashCode(), cuantos)

    /* ── La lista de conversaciones ── */

    /** Para buscar: minúsculas y sin acentos («Lopez» encuentra «López»). */
    fun normalizar(texto: String): String =
        Normalizer.normalize(texto, Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")
            .lowercase()
            .replace(Regex("\\s+"), " ")
            .trim()

    private fun coincide(busqueda: String, vararg textos: String?): Boolean {
        val palabras = normalizar(busqueda).split(' ').filter { it.isNotEmpty() }
        if (palabras.isEmpty()) return true
        val pajar = normalizar(textos.filterNotNull().joinToString(" "))
        return palabras.all { it in pajar }
    }

    fun filtrarContactos(contactos: List<ContactoDeMensajes>, busqueda: String): List<ContactoDeMensajes> =
        contactos.filter { coincide(busqueda, it.nombre, it.detalle) }

    /** El número de la insignia: «7», «99+». `null` si no hay nada que contar. */
    fun etiquetaDeNoLeidos(n: Int): String? = when {
        n <= 0 -> null
        n > 99 -> "99+"
        else -> n.toString()
    }

    /** Para el lector de pantalla: «3 mensajes sin leer». */
    fun noLeidosEnPalabras(n: Int): String = if (n == 1) "1 mensaje sin leer" else "$n mensajes sin leer"

    /** El aviso del selector: las familias sin cuenta no se pueden contactar por aquí. */
    fun avisoDeFamiliasSinCuenta(n: Int): String? = when {
        n <= 0 -> null
        n == 1 -> "1 familia de tus alumnos aún no tiene cuenta en el portal. Cuando la active podrás escribirle aquí."
        else -> "$n familias de tus alumnos aún no tienen cuenta en el portal. Cuando la activen podrás escribirles aquí."
    }

    /** Lo que dice el vacío del selector, según de qué lado está quien escribe. */
    fun vacioDeContactos(esDocente: Boolean): Pair<String, String> =
        if (esDocente) {
            "Aún no hay familias a quienes escribir" to
                "Aquí aparecen las familias de los alumnos de los grupos que atiendes, en cuanto activan su cuenta en el portal."
        } else {
            "Aún no hay maestros a quienes escribir" to "Aquí aparecen los maestros que atienden a tus hijos en este ciclo."
        }

    /** Lo que dice el vacío de la lista, según de qué lado está quien escribe. */
    fun vacioDeConversaciones(esDocente: Boolean): Pair<String, String> =
        if (esDocente) {
            "Todavía no hay conversaciones" to "Escríbele a la familia de un alumno de tus grupos. Verás aquí sus respuestas."
        } else {
            "Todavía no hay conversaciones" to "Escríbele al maestro de tu hijo. Verás aquí sus respuestas."
        }

    fun hayMasConversaciones(cargadas: Int, total: Int): Boolean = cargadas < total

    /** Junta páginas de la lista sin repetir ninguna conversación: la que salió en las dos conserva su primer lugar. */
    fun unirPaginas(actuales: List<ConversacionEnLista>, nuevas: List<ConversacionEnLista>): List<ConversacionEnLista> {
        val vistos = HashSet<String>()
        return (actuales + nuevas).filter { vistos.add(it.id) }
    }

    fun totalNoLeidos(lista: List<ConversacionEnLista>): Int = lista.sumOf { it.noLeidos }

    /** Abrir una conversación la deja sin pendientes en la lista, sin esperar a otra petición. */
    fun conversacionLeida(lista: List<ConversacionEnLista>, id: String): List<ConversacionEnLista> =
        lista.map { if (it.id == id && it.noLeidos > 0) it.copy(noLeidos = 0) else it }

    fun sinConversacion(lista: List<ConversacionEnLista>, id: String): List<ConversacionEnLista> =
        lista.filterNot { it.id == id }

    /** Lo que lee el lector de pantalla de una fila: quién, cuántos sin leer, qué dijo y cuándo. */
    fun descripcionAccesible(c: ConversacionEnLista, ahora: Instant, zona: ZoneId = RelojEscolar.ZONA_POR_OMISION): String =
        buildString {
            append("Conversación con ").append(c.contraparte.nombre)
            if (c.contraparte.detalle.isNotBlank()) append(", ").append(c.contraparte.detalle)
            if (c.noLeidos > 0) append(". ").append(noLeidosEnPalabras(c.noLeidos))
            c.ultimo?.let {
                append(". ").append(if (it.mio) "Tú dijiste: " else "Dijo: ").append(it.extracto)
                val cuando = FechasDeComunicacion.marcaDeLista(it.creadoEn, ahora, zona)
                if (cuando.isNotBlank()) append(". ").append(cuando)
                if (it.mio) append(if (it.visto) ". Visto" else ". Enviado")
            }
        }

    /* ── El hilo ── */

    /** Un hilo abierto es una conversación que ya existe (`c:<id>`) o una por empezar con alguien (`n:<contraparte>`). */
    fun claveDeHilo(conversacionId: String?, contraparteId: String): String =
        if (conversacionId != null) "c:$conversacionId" else "n:$contraparteId"

    /** La conversación de una clave de hilo, o `null` si es un hilo por empezar. */
    fun conversacionDeHilo(clave: String): String? = if (clave.startsWith("c:")) clave.substring(2) else null

    /** La persona a quien se le escribe en un hilo por empezar, o `null` si la conversación ya existe. */
    fun contraparteDeHilo(clave: String): String? = if (clave.startsWith("n:")) clave.substring(2) else null

    private data class Orden(val instante: Long, val id: String)

    private fun orden(m: MensajeDeChat) = Orden(RelojEscolar.instante(m.creadoEn)?.toEpochMilli() ?: 0L, m.id)

    private val porTiempo = Comparator<MensajeDeChat> { a, b ->
        val x = orden(a)
        val y = orden(b)
        if (x.instante != y.instante) x.instante.compareTo(y.instante) else x.id.compareTo(y.id)
    }

    /** De más viejo a más nuevo y sin ids repetidos (gana el primero que aparece). */
    fun ordenados(mensajes: List<MensajeDeChat>): List<MensajeDeChat> =
        mensajes.distinctBy { it.id }.sortedWith(porTiempo)

    /** El mensaje que acaba de salir, sin duplicar si ya estaba (una recarga pudo traerlo antes que la respuesta). */
    fun conMensajeNuevo(mensajes: List<MensajeDeChat>, nuevo: MensajeDeChat): List<MensajeDeChat> =
        ordenados(listOf(nuevo) + mensajes)

    /**
     * Pone al día lo cargado con la última página del servidor (la recarga cada pocos segundos). El servidor manda la
     * verdad de lo más reciente —también lo que se ocultó—, y lo ya cargado hacia atrás con «Cargar anteriores» se
     * conserva. Si el servidor dice que no hay nada más viejo, su página es todo el historial.
     */
    fun fusionar(
        actuales: List<MensajeDeChat>,
        recientes: List<MensajeDeChat>,
        hayMasEnRecientes: Boolean,
        hayMasPrevio: Boolean,
    ): Pair<List<MensajeDeChat>, Boolean> {
        if (!hayMasEnRecientes || actuales.isEmpty()) return ordenados(recientes) to hayMasEnRecientes
        val primero = recientes.firstOrNull() ?: return actuales to hayMasPrevio
        val limite = orden(primero)
        val viejos = actuales.filter {
            val o = orden(it)
            o.instante < limite.instante || (o.instante == limite.instante && o.id < limite.id)
        }
        return ordenados(viejos + recientes) to (if (viejos.isNotEmpty()) hayMasPrevio else true)
    }

    /** Antepone una página más vieja sin repetir ninguno. */
    fun conAnteriores(actuales: List<MensajeDeChat>, anteriores: List<MensajeDeChat>): List<MensajeDeChat> =
        ordenados(anteriores + actuales)

    /** El id del mensaje más viejo cargado: el ancla de «Cargar anteriores». */
    fun idMasAntiguo(mensajes: List<MensajeDeChat>): String? = mensajes.firstOrNull()?.id

    fun hayPorLeer(mensajes: List<MensajeDeChat>): Boolean = mensajes.any { !it.mio && it.leidoEn == null }

    /** Los de la otra persona quedan leídos aquí mismo, sin esperar al servidor. */
    fun leidosLocalmente(mensajes: List<MensajeDeChat>, ahora: Instant): List<MensajeDeChat> {
        val iso = ahora.toString()
        return mensajes.map { if (!it.mio && it.leidoEn == null) it.copy(leidoEn = iso) else it }
    }

    fun sinMensaje(mensajes: List<MensajeDeChat>, id: String): List<MensajeDeChat> = mensajes.filterNot { it.id == id }

    /* ── Envío ── */

    /**
     * ¿Vale la pena reintentar? Sin respuesta (señal, tiempo), 408/425/429 y los 5xx sí; un 403 («ya no atiendes a esa
     * familia») o un 422 («escribe el mensaje») no cambian por intentarlo otra vez.
     */
    fun esReintentable(codigoHttp: Int?): Boolean =
        codigoHttp == null || codigoHttp == 408 || codigoHttp == 425 || codigoHttp == 429 || codigoHttp >= 500

    fun saliente(clienteId: String, hilo: String, cuerpo: String, ahora: Instant): MensajeSaliente =
        MensajeSaliente(clienteId = clienteId, hilo = hilo, cuerpo = cuerpo.trim(), creadoEn = ahora.toString())

    fun conEstado(salientes: List<MensajeSaliente>, clienteId: String, estado: EstadoDeEnvio, motivo: String? = null): List<MensajeSaliente> =
        salientes.map { if (it.clienteId == clienteId) it.copy(estado = estado, motivo = motivo) else it }

    fun sinSaliente(salientes: List<MensajeSaliente>, clienteId: String): List<MensajeSaliente> =
        salientes.filterNot { it.clienteId == clienteId }

    /** Los que quedaron sin salir y pueden reintentarse, en el orden en que se escribieron. */
    fun porReintentar(salientes: List<MensajeSaliente>): List<MensajeSaliente> =
        salientes.filter { it.estado == EstadoDeEnvio.PENDIENTE }

    /** En un hilo por empezar solo cabe un mensaje a la vez: el segundo necesita que exista la conversación. */
    fun puedeRedactar(conversacionId: String?, salientes: List<MensajeSaliente>): Boolean =
        conversacionId != null || salientes.isEmpty()

    /* ── Qué se pinta ── */

    /**
     * Las burbujas con sus separadores de día. Los mensajes del servidor van en el orden que traen; los que aún no
     * salen van al final (son lo más nuevo para quien los escribió), con el día en que se escribieron.
     */
    fun elementos(
        mensajes: List<MensajeDeChat>,
        salientes: List<MensajeSaliente>,
        ahora: Instant,
        zona: ZoneId = RelojEscolar.ZONA_POR_OMISION,
    ): List<ElementoDeChat> {
        val salida = ArrayList<ElementoDeChat>()
        var dia: String? = null
        var ultimoMio: Boolean? = null

        fun abrirDiaSiHaceFalta(iso: String) {
            val clave = FechasDeComunicacion.claveDeDia(iso, zona) ?: dia ?: return
            if (clave != dia) {
                salida += ElementoDeChat.Dia("dia:${salida.size}:$clave", FechasDeComunicacion.etiquetaDeDia(clave, ahora, zona))
                dia = clave
                ultimoMio = null
            }
        }

        for (m in mensajes) {
            abrirDiaSiHaceFalta(m.creadoEn)
            salida += ElementoDeChat.Burbuja(
                clave = "m:${m.id}",
                mensajeId = m.id,
                clienteId = null,
                mio = m.mio,
                cuerpo = m.cuerpo,
                hora = FechasDeComunicacion.hora(m.creadoEn, zona),
                estado = when {
                    !m.mio -> EstadoDeBurbuja.RECIBIDO
                    m.leidoEn != null -> EstadoDeBurbuja.VISTO
                    else -> EstadoDeBurbuja.ENVIADO
                },
                inicioDeRacha = ultimoMio != m.mio,
                motivo = null,
            )
            ultimoMio = m.mio
        }
        for (s in salientes) {
            abrirDiaSiHaceFalta(s.creadoEn)
            salida += ElementoDeChat.Burbuja(
                clave = "s:${s.clienteId}",
                mensajeId = null,
                clienteId = s.clienteId,
                mio = true,
                cuerpo = s.cuerpo,
                hora = FechasDeComunicacion.hora(s.creadoEn, zona),
                estado = when (s.estado) {
                    EstadoDeEnvio.ENVIANDO -> EstadoDeBurbuja.ENVIANDO
                    EstadoDeEnvio.PENDIENTE -> EstadoDeBurbuja.PENDIENTE
                    EstadoDeEnvio.RECHAZADO -> EstadoDeBurbuja.RECHAZADO
                },
                inicioDeRacha = ultimoMio != true,
                motivo = s.motivo,
            )
            ultimoMio = true
        }
        return salida
    }

    /** Lo que dice una burbuja mía bajo el texto; vacío si no hace falta (recibidos y enviados no dicen nada). */
    fun leyendaDeEstado(estado: EstadoDeBurbuja): String = when (estado) {
        EstadoDeBurbuja.ENVIANDO -> "Enviando…"
        EstadoDeBurbuja.PENDIENTE -> "No se envió. Toca para reintentar"
        EstadoDeBurbuja.RECHAZADO -> "No se envió"
        EstadoDeBurbuja.ENVIADO -> "Enviado"
        EstadoDeBurbuja.VISTO -> "Visto"
        EstadoDeBurbuja.RECIBIDO -> ""
    }

    /** Para el lector de pantalla: quién, a qué hora, qué dijo y cómo va. */
    fun descripcionDeBurbuja(b: ElementoDeChat.Burbuja): String = buildString {
        append(if (b.mio) "Tú" else "Ellos")
        if (b.hora.isNotBlank()) append(", ").append(b.hora)
        append(": ").append(b.cuerpo)
        val leyenda = leyendaDeEstado(b.estado)
        if (leyenda.isNotBlank()) append(". ").append(leyenda)
    }
}
