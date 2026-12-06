package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/** Mensajes directos maestro ↔ familia: lo puro, caso por caso. */
class MensajesTest {

    /** Sábado 5 de diciembre de 2026, 12:00 en México. */
    private val ahora = Instant.parse("2026-12-05T18:00:00Z")

    private fun msg(id: String, iso: String, mio: Boolean = false, leido: String? = null, cuerpo: String = "hola $id") =
        MensajeDeChat(id, mio, cuerpo, iso, leido)

    private fun conv(id: String, nombre: String, noLeidos: Int = 0, ultimo: UltimoDeConversacion? = null, detalle: String = "") =
        ConversacionEnLista(id, Contraparte("p-$id", nombre, detalle), ultimo, noLeidos)

    /* ── Validación ── */

    @Test
    fun `un mensaje vacio o de espacios no se puede enviar`() {
        assertNotNull(Mensajes.impedimentoParaEnviar(""))
        assertNotNull(Mensajes.impedimentoParaEnviar("   \n  "))
        assertNull(Mensajes.impedimentoParaEnviar("Hola"))
    }

    @Test
    fun `el limite es 2000 sin contar los espacios de las orillas`() {
        assertNull(Mensajes.impedimentoParaEnviar("a".repeat(2000)))
        assertNull(Mensajes.impedimentoParaEnviar("  " + "a".repeat(2000) + "  "))
        assertEquals("El mensaje pasa de 2000 caracteres: quita 1.", Mensajes.impedimentoParaEnviar("a".repeat(2001)))
    }

    @Test
    fun `el reporte pide 1 a 1000 caracteres`() {
        assertNotNull(Mensajes.impedimentoDeReporte(""))
        assertNotNull(Mensajes.impedimentoDeReporte("  "))
        assertNull(Mensajes.impedimentoDeReporte("a".repeat(1000)))
        assertEquals("El reporte pasa de 1000 caracteres: quita 5.", Mensajes.impedimentoDeReporte("a".repeat(1005)))
    }

    @Test
    fun `el contador solo aparece cuando queda poco`() {
        assertNull(Mensajes.contadorDeLimite("a".repeat(1799)))
        assertEquals("Quedan 200", Mensajes.contadorDeLimite("a".repeat(1800)))
        assertEquals("Quedan 0", Mensajes.contadorDeLimite("a".repeat(2000)))
        assertEquals("Te pasas por 3", Mensajes.contadorDeLimite("a".repeat(2003)))
        assertEquals("Te pasas por 1", Mensajes.contadorDeLimite("a".repeat(1001), Mensajes.LIMITE_REPORTE))
    }

    /* ── Identidad ── */

    @Test
    fun `las iniciales ignoran el titulo y nunca quedan vacias`() {
        assertEquals("LP", Mensajes.iniciales("Mtra. Laura Pérez"))
        assertEquals("FL", Mensajes.iniciales("Familia López Ruiz"))
        assertEquals("A", Mensajes.iniciales("ana"))
        assertEquals("?", Mensajes.iniciales(""))
        assertEquals("?", Mensajes.iniciales("   "))
        assertEquals("A", Mensajes.iniciales("😀 Ana"))
    }

    @Test
    fun `el tono es estable y cae dentro de la paleta`() {
        val n = 5
        listOf("Ana", "Mtra. Laura Pérez", "Familia López", "", "Zoë").forEach {
            val t = Mensajes.tonoDe(it, n)
            assertTrue(t in 0 until n)
            assertEquals(t, Mensajes.tonoDe(it, n))
        }
        assertEquals(Mensajes.tonoDe("Ana", n), Mensajes.tonoDe("  ana ", n))
    }

    /* ── La lista y los contactos ── */

    @Test
    fun `buscar un contacto no distingue acentos ni mayusculas ni orden de palabras`() {
        val c = listOf(
            ContactoDeMensajes("1", "María López", "Madre de Ana López", null),
            ContactoDeMensajes("2", "José Pérez", "Padre de Luis Pérez", "conv-2"),
        )
        assertEquals(listOf("1"), Mensajes.filtrarContactos(c, "lopez").map { it.id })
        assertEquals(listOf("1"), Mensajes.filtrarContactos(c, "ANA maría").map { it.id })
        assertEquals(listOf("2"), Mensajes.filtrarContactos(c, "padre luis").map { it.id })
        assertEquals(2, Mensajes.filtrarContactos(c, "  ").size)
        assertEquals(0, Mensajes.filtrarContactos(c, "zzz").size)
    }

    @Test
    fun `la insignia de no leidos`() {
        assertNull(Mensajes.etiquetaDeNoLeidos(0))
        assertNull(Mensajes.etiquetaDeNoLeidos(-2))
        assertEquals("7", Mensajes.etiquetaDeNoLeidos(7))
        assertEquals("99", Mensajes.etiquetaDeNoLeidos(99))
        assertEquals("99+", Mensajes.etiquetaDeNoLeidos(100))
        assertEquals("1 mensaje sin leer", Mensajes.noLeidosEnPalabras(1))
        assertEquals("3 mensajes sin leer", Mensajes.noLeidosEnPalabras(3))
    }

    @Test
    fun `el aviso de familias sin cuenta`() {
        assertNull(Mensajes.avisoDeFamiliasSinCuenta(0))
        assertTrue(Mensajes.avisoDeFamiliasSinCuenta(1)!!.startsWith("1 familia de tus alumnos aún no tiene cuenta"))
        assertTrue(Mensajes.avisoDeFamiliasSinCuenta(4)!!.startsWith("4 familias de tus alumnos aún no tienen cuenta"))
    }

    @Test
    fun `los vacios hablan segun de que lado se esta`() {
        assertTrue(Mensajes.vacioDeContactos(true).second.contains("familias"))
        assertTrue(Mensajes.vacioDeContactos(false).second.contains("maestros"))
        assertTrue(Mensajes.vacioDeConversaciones(true).second.contains("familia"))
        assertTrue(Mensajes.vacioDeConversaciones(false).second.contains("maestro"))
    }

    @Test
    fun `juntar paginas no repite conversaciones y conserva el primer lugar`() {
        val a = listOf(conv("1", "A"), conv("2", "B"))
        val b = listOf(conv("2", "B"), conv("3", "C"))
        assertEquals(listOf("1", "2", "3"), Mensajes.unirPaginas(a, b).map { it.id })
        assertTrue(Mensajes.hayMasConversaciones(50, 120))
        assertFalse(Mensajes.hayMasConversaciones(120, 120))
    }

    @Test
    fun `abrir una conversacion la deja sin pendientes y ocultarla la quita`() {
        val l = listOf(conv("1", "A", noLeidos = 3), conv("2", "B", noLeidos = 1))
        val leida = Mensajes.conversacionLeida(l, "1")
        assertEquals(listOf(0, 1), leida.map { it.noLeidos })
        assertEquals(1, Mensajes.totalNoLeidos(leida))
        assertEquals(listOf("2"), Mensajes.sinConversacion(l, "1").map { it.id })
    }

    @Test
    fun `una fila se lee completa para el lector de pantalla`() {
        val c = conv(
            "1", "Madre de Ana", noLeidos = 2, detalle = "Madre de Ana López",
            ultimo = UltimoDeConversacion("¿A qué hora salen?", "2026-12-05T15:15:00Z", mio = false, visto = false),
        )
        val d = Mensajes.descripcionAccesible(c, ahora)
        assertTrue(d, d.contains("Conversación con Madre de Ana, Madre de Ana López"))
        assertTrue(d, d.contains("2 mensajes sin leer"))
        assertTrue(d, d.contains("Dijo: ¿A qué hora salen?"))
        assertTrue(d, d.contains("9:15 a.m."))

        val mio = c.copy(noLeidos = 0, ultimo = c.ultimo!!.copy(mio = true, visto = true))
        val d2 = Mensajes.descripcionAccesible(mio, ahora)
        assertTrue(d2, d2.contains("Tú dijiste: ") && d2.endsWith("Visto"))
        assertFalse(d2.contains("sin leer"))
    }

    /* ── Claves de hilo ── */

    @Test
    fun `un hilo es una conversacion que existe o una por empezar`() {
        val existe = Mensajes.claveDeHilo("c9", "p1")
        val nuevo = Mensajes.claveDeHilo(null, "p1")
        assertEquals("c9", Mensajes.conversacionDeHilo(existe))
        assertNull(Mensajes.contraparteDeHilo(existe))
        assertNull(Mensajes.conversacionDeHilo(nuevo))
        assertEquals("p1", Mensajes.contraparteDeHilo(nuevo))
    }

    /* ── Mezclar mensajes ── */

    @Test
    fun `los mensajes salen de viejo a nuevo, sin ids repetidos`() {
        val r = Mensajes.ordenados(
            listOf(msg("b", "2026-12-05T16:00:00Z"), msg("a", "2026-12-05T15:00:00Z"), msg("b", "2026-12-05T16:00:00Z")),
        )
        assertEquals(listOf("a", "b"), r.map { it.id })
    }

    @Test
    fun `con la misma hora decide el id y el orden siempre es el mismo`() {
        val t = "2026-12-05T15:00:00Z"
        val r1 = Mensajes.ordenados(listOf(msg("z", t), msg("a", t)))
        val r2 = Mensajes.ordenados(listOf(msg("a", t), msg("z", t)))
        assertEquals(listOf("a", "z"), r1.map { it.id })
        assertEquals(r1, r2)
    }

    @Test
    fun `un mensaje que ya estaba no se duplica al confirmarse`() {
        val ya = msg("m1", "2026-12-05T15:00:00Z", mio = true)
        val r = Mensajes.conMensajeNuevo(listOf(ya), ya)
        assertEquals(1, r.size)
    }

    @Test
    fun `si no hay mas viejos, la pagina del servidor es todo el historial y lo oculto desaparece`() {
        val actuales = listOf(msg("a", "2026-12-05T10:00:00Z"), msg("b", "2026-12-05T11:00:00Z"))
        val recientes = listOf(msg("b", "2026-12-05T11:00:00Z"))
        val (lista, hayMas) = Mensajes.fusionar(actuales, recientes, hayMasEnRecientes = false, hayMasPrevio = true)
        assertEquals(listOf("b"), lista.map { it.id })
        assertFalse(hayMas)
    }

    @Test
    fun `una recarga conserva lo ya cargado hacia atras`() {
        val actuales = listOf(msg("a", "2026-12-05T10:00:00Z"), msg("b", "2026-12-05T11:00:00Z"), msg("c", "2026-12-05T12:00:00Z"))
        val recientes = listOf(msg("c", "2026-12-05T12:00:00Z"), msg("d", "2026-12-05T13:00:00Z"))
        val (lista, hayMas) = Mensajes.fusionar(actuales, recientes, hayMasEnRecientes = true, hayMasPrevio = false)
        assertEquals(listOf("a", "b", "c", "d"), lista.map { it.id })
        assertFalse("lo que se cargó hacia atrás ya dijo que no hay más", hayMas)
    }

    @Test
    fun `una recarga sin nada cargado antes deja la pagina tal cual y dice que hay mas`() {
        val recientes = listOf(msg("c", "2026-12-05T12:00:00Z"))
        val (lista, hayMas) = Mensajes.fusionar(emptyList(), recientes, hayMasEnRecientes = true, hayMasPrevio = false)
        assertEquals(1, lista.size)
        assertTrue(hayMas)
    }

    @Test
    fun `cargar anteriores antepone sin repetir y el ancla es el mas viejo`() {
        val actuales = listOf(msg("c", "2026-12-05T12:00:00Z"), msg("d", "2026-12-05T13:00:00Z"))
        val ant = listOf(msg("a", "2026-12-05T10:00:00Z"), msg("c", "2026-12-05T12:00:00Z"))
        val r = Mensajes.conAnteriores(actuales, ant)
        assertEquals(listOf("a", "c", "d"), r.map { it.id })
        assertEquals("a", Mensajes.idMasAntiguo(r))
        assertNull(Mensajes.idMasAntiguo(emptyList()))
    }

    @Test
    fun `lo que escribio la otra persona queda leido aqui mismo al abrir`() {
        val l = listOf(msg("1", "2026-12-05T10:00:00Z"), msg("2", "2026-12-05T11:00:00Z", mio = true))
        assertTrue(Mensajes.hayPorLeer(l))
        val leidos = Mensajes.leidosLocalmente(l, ahora)
        assertFalse(Mensajes.hayPorLeer(leidos))
        assertNotNull(leidos[0].leidoEn)
        assertNull("lo mío lo marca el otro lado, no yo", leidos[1].leidoEn)
        assertEquals(listOf("2"), Mensajes.sinMensaje(l, "1").map { it.id })
    }

    /* ── Envío ── */

    @Test
    fun `solo se reintenta lo que puede cambiar al reintentar`() {
        listOf(null, 408, 425, 429, 500, 502, 503).forEach { assertTrue("$it", Mensajes.esReintentable(it)) }
        listOf(400, 401, 403, 404, 409, 422).forEach { assertFalse("$it", Mensajes.esReintentable(it)) }
    }

    @Test
    fun `un mensaje saliente lleva su id de cliente y el texto recortado`() {
        val s = Mensajes.saliente("uuid-1", "c:1", "  hola  ", ahora)
        assertEquals("uuid-1", s.clienteId)
        assertEquals("hola", s.cuerpo)
        assertEquals(EstadoDeEnvio.ENVIANDO, s.estado)
        assertEquals(ahora.toString(), s.creadoEn)
    }

    @Test
    fun `cambiar el estado de un saliente no toca a los demas`() {
        val a = Mensajes.saliente("a", "c:1", "uno", ahora)
        val b = Mensajes.saliente("b", "c:1", "dos", ahora)
        val l = Mensajes.conEstado(listOf(a, b), "b", EstadoDeEnvio.RECHAZADO, "Ya no atiendes a esa familia")
        assertEquals(EstadoDeEnvio.ENVIANDO, l[0].estado)
        assertEquals(EstadoDeEnvio.RECHAZADO, l[1].estado)
        assertEquals("Ya no atiendes a esa familia", l[1].motivo)
        assertEquals(listOf("a"), Mensajes.sinSaliente(l, "b").map { it.clienteId })
    }

    @Test
    fun `solo lo pendiente se reintenta, en el orden en que se escribio`() {
        val l = listOf(
            Mensajes.saliente("a", "c:1", "1", ahora).copy(estado = EstadoDeEnvio.PENDIENTE),
            Mensajes.saliente("b", "c:1", "2", ahora).copy(estado = EstadoDeEnvio.RECHAZADO),
            Mensajes.saliente("c", "c:1", "3", ahora).copy(estado = EstadoDeEnvio.PENDIENTE),
            Mensajes.saliente("d", "c:1", "4", ahora),
        )
        assertEquals(listOf("a", "c"), Mensajes.porReintentar(l).map { it.clienteId })
    }

    @Test
    fun `en un hilo por empezar solo cabe un mensaje a la vez`() {
        val s = Mensajes.saliente("a", "n:p1", "hola", ahora)
        assertTrue(Mensajes.puedeRedactar(null, emptyList()))
        assertFalse(Mensajes.puedeRedactar(null, listOf(s)))
        assertTrue(Mensajes.puedeRedactar("c1", listOf(s)))
    }

    /* ── Lo que se pinta ── */

    @Test
    fun `las burbujas van con separador de dia y los salientes al final`() {
        val mensajes = listOf(
            msg("1", "2026-12-04T20:00:00Z"),
            msg("2", "2026-12-04T20:05:00Z", mio = true, leido = "2026-12-04T20:10:00Z"),
            msg("3", "2026-12-05T15:00:00Z", mio = true),
            msg("4", "2026-12-05T15:30:00Z"),
        )
        val salientes = listOf(Mensajes.saliente("x", "c:1", "pendiente", ahora).copy(estado = EstadoDeEnvio.PENDIENTE))
        val e = Mensajes.elementos(mensajes, salientes, ahora)

        val dias = e.filterIsInstance<ElementoDeChat.Dia>()
        assertEquals(listOf("Ayer", "Hoy"), dias.map { it.etiqueta })
        assertEquals("las claves no se repiten", e.size, e.map { it.clave }.toSet().size)

        val b = e.filterIsInstance<ElementoDeChat.Burbuja>()
        assertEquals(5, b.size)
        assertEquals(EstadoDeBurbuja.RECIBIDO, b[0].estado)
        assertEquals(EstadoDeBurbuja.VISTO, b[1].estado)
        assertEquals(EstadoDeBurbuja.ENVIADO, b[2].estado)
        assertEquals(EstadoDeBurbuja.RECIBIDO, b[3].estado)
        assertEquals(EstadoDeBurbuja.PENDIENTE, b[4].estado)
        assertEquals("x", b[4].clienteId)
        assertNull(b[4].mensajeId)
        assertTrue("lo que aún no sale es lo último", e.last() is ElementoDeChat.Burbuja && (e.last() as ElementoDeChat.Burbuja).clienteId == "x")
    }

    @Test
    fun `cada racha del mismo lado abre con mas aire y un dia nuevo reinicia la racha`() {
        val mensajes = listOf(
            msg("1", "2026-12-04T20:00:00Z", mio = true),
            msg("2", "2026-12-04T20:01:00Z", mio = true),
            msg("3", "2026-12-04T20:02:00Z"),
            msg("4", "2026-12-05T15:00:00Z"),
        )
        val b = Mensajes.elementos(mensajes, emptyList(), ahora).filterIsInstance<ElementoDeChat.Burbuja>()
        assertEquals(listOf(true, false, true, true), b.map { it.inicioDeRacha })
    }

    @Test
    fun `sin mensajes ni salientes no hay nada que pintar`() {
        assertTrue(Mensajes.elementos(emptyList(), emptyList(), ahora).isEmpty())
    }

    @Test
    fun `un saliente que se escribio hoy abre su dia si es lo unico`() {
        val s = Mensajes.saliente("x", "n:p1", "hola", ahora)
        val e = Mensajes.elementos(emptyList(), listOf(s), ahora)
        assertEquals("Hoy", (e[0] as ElementoDeChat.Dia).etiqueta)
        assertEquals(EstadoDeBurbuja.ENVIANDO, (e[1] as ElementoDeChat.Burbuja).estado)
    }

    @Test
    fun `cada estado dice lo suyo debajo de la burbuja`() {
        assertEquals("", Mensajes.leyendaDeEstado(EstadoDeBurbuja.RECIBIDO))
        assertEquals("Enviado", Mensajes.leyendaDeEstado(EstadoDeBurbuja.ENVIADO))
        assertEquals("Visto", Mensajes.leyendaDeEstado(EstadoDeBurbuja.VISTO))
        assertEquals("Enviando…", Mensajes.leyendaDeEstado(EstadoDeBurbuja.ENVIANDO))
        assertEquals("No se envió. Toca para reintentar", Mensajes.leyendaDeEstado(EstadoDeBurbuja.PENDIENTE))
        assertEquals("No se envió", Mensajes.leyendaDeEstado(EstadoDeBurbuja.RECHAZADO))
    }

    @Test
    fun `una burbuja se lee con quien, hora, texto y estado`() {
        val b = Mensajes.elementos(listOf(msg("1", "2026-12-05T15:15:00Z", mio = true, leido = "2026-12-05T16:00:00Z", cuerpo = "Gracias")), emptyList(), ahora)
            .filterIsInstance<ElementoDeChat.Burbuja>().single()
        assertEquals("Tú, 9:15 a.m.: Gracias. Visto", Mensajes.descripcionDeBurbuja(b))
        val r = Mensajes.elementos(listOf(msg("2", "2026-12-05T15:15:00Z", cuerpo = "De nada")), emptyList(), ahora)
            .filterIsInstance<ElementoDeChat.Burbuja>().single()
        assertEquals("Ellos, 9:15 a.m.: De nada", Mensajes.descripcionDeBurbuja(r))
    }

    @Test
    fun `los textos de ocultar y reportar explican quien lo ve`() {
        assertTrue(Mensajes.avisoDeOcultarConversacion("Mtra. Laura").contains("Mtra. Laura la sigue viendo"))
        assertTrue(Mensajes.avisoDeOcultarConversacion("").contains("la otra persona la sigue viendo"))
        assertTrue(Mensajes.AVISO_DEL_REPORTE.contains("quedará registrado"))
        assertTrue(Mensajes.AVISO_DEL_REPORTE.contains("mensajes que ocultaste"))
    }
}
