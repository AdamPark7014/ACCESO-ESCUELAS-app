package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.ZoneId

/** Lo que dice la bandeja de avisos de acceso: quién entró, quién salió, y a dónde lleva cada aviso. */
class AvisosDeAccesoTest {

    private val zona = ZoneId.of("America/Mexico_City")

    /** 12:00 del 11-12-2026 en la Ciudad de México (UTC−6 en diciembre). */
    private val ahora = Instant.parse("2026-12-11T18:00:00Z")

    private val hijos = listOf(
        HijoDelPortal("a1", "Mateo Pérez López", "PRIMARIA", null, "3A"),
        HijoDelPortal("a2", "Sofía Pérez López", "PREESCOLAR", null, "2B"),
    )

    private fun aviso(
        id: String,
        tipo: String,
        creadoEn: String,
        alumnoId: String? = "a1",
        leidaEn: String? = null,
        titulo: String = "Título $tipo",
        cuerpo: String = "Cuerpo $tipo",
    ) = AvisoDelPortal(id, tipo, titulo, cuerpo, "INAPP", alumnoId, leidaEn, creadoEn)

    private fun renglon(a: AvisoDelPortal) =
        AvisosDeAcceso.renglon(Avisos.etiquetar(listOf(a), hijos).single(), zona, ahora)

    @Test
    fun `solo se ensenan los avisos de acceso, los mas nuevos primero`() {
        val todos = listOf(
            aviso("viejo", "ENTRADA", "2026-12-10T13:00:00.000Z"),
            aviso("tarea", "TAREA", "2026-12-11T13:00:00.000Z"),
            aviso("nuevo", "SALIDA", "2026-12-11T20:00:00.000Z"),
            aviso("calif", "CALIFICACION", "2026-12-11T14:00:00.000Z"),
            aviso("cobro", "COBRO", "2026-12-11T15:00:00.000Z", alumnoId = null),
            aviso("com", "COMUNICADO", "2026-12-11T16:00:00.000Z"),
        )
        assertEquals(listOf("nuevo", "cobro", "viejo"), AvisosDeAcceso.delProducto(todos).map { it.id })
    }

    @Test
    fun `la campana cuenta solo los de acceso sin leer`() {
        val avisos = listOf(
            aviso("1", "ENTRADA", "2026-12-11T13:00:00.000Z"),
            aviso("2", "SALIDA", "2026-12-11T19:00:00.000Z", leidaEn = "2026-12-11T19:05:00.000Z"),
            aviso("3", "TAREA", "2026-12-11T13:00:00.000Z"),
            aviso("4", "INASISTENCIA", "2026-12-11T14:00:00.000Z"),
        )
        assertEquals(2, AvisosDeAcceso.sinLeer(avisos))
        assertEquals(2, AvisosDeAcceso.sinLeerDe(avisos, "a1"))
        assertEquals(0, AvisosDeAcceso.sinLeerDe(avisos, "a2"))
        assertEquals(0, AvisosDeAcceso.sinLeer(emptyList()))
    }

    @Test
    fun `la insignia no pasa de 9+`() {
        assertEquals("0", AvisosDeAcceso.cuentaParaInsignia(0))
        assertEquals("9", AvisosDeAcceso.cuentaParaInsignia(9))
        assertEquals("9+", AvisosDeAcceso.cuentaParaInsignia(10))
        assertEquals("9+", AvisosDeAcceso.cuentaParaInsignia(100))
    }

    @Test
    fun `una entrada dice quien entro y a que hora, en la hora del colegio`() {
        val r = renglon(aviso("n1", "ENTRADA", "2026-12-11T13:42:00.000Z"))
        assertEquals("Mateo entró", r.titulo)
        assertNull("la hora ya va en «cuando»", r.detalle)
        assertEquals("Hoy · 7:42 a.m.", r.cuando)
        assertFalse(r.leido)
        assertEquals(DestinoDeAviso.DIA_DEL_HIJO, r.destino)
        assertEquals("a1", r.alumnoId)
        assertEquals("2026-12-11", r.fecha)
    }

    @Test
    fun `una salida de ayer dice ayer`() {
        val r = renglon(aviso("n2", "SALIDA", "2026-12-10T19:05:00.000Z", alumnoId = "a2"))
        assertEquals("Sofía salió", r.titulo)
        assertEquals("Ayer · 1:05 p.m.", r.cuando)
        assertEquals("2026-12-10", r.fecha)
    }

    @Test
    fun `un aviso de hace dias lleva su fecha`() {
        val r = renglon(aviso("n3", "ENTRADA", "2026-12-05T13:42:00.000Z"))
        assertEquals("5 dic · 7:42 a.m.", r.cuando)
    }

    @Test
    fun `el dia que abre es el del colegio, no el del servidor`() {
        // 03:30 UTC del 12 son las 21:30 del 11 en la Ciudad de México.
        val r = renglon(aviso("n4", "SALIDA", "2026-12-12T03:30:00.000Z"))
        assertEquals("2026-12-11", r.fecha)
        assertEquals("Hoy · 9:30 p.m.", r.cuando)
    }

    @Test
    fun `un aviso de un hijo que ya no esta no abre ningun dia y conserva el titulo del colegio`() {
        val r = renglon(aviso("n5", "ENTRADA", "2026-12-11T13:42:00.000Z", alumnoId = "otro", titulo = "Entrada al plantel"))
        assertEquals("Entrada al plantel", r.titulo)
        assertEquals(DestinoDeAviso.NINGUNO, r.destino)
        assertNull(r.fecha)
        assertNull(r.alumnoId)
    }

    @Test
    fun `la inasistencia abre el dia del hijo y dice lo que dijo el colegio`() {
        val r = renglon(
            aviso("n6", "INASISTENCIA", "2026-12-11T15:00:00.000Z", titulo = "Sin registro de entrada", cuerpo = "Mateo no registró entrada hoy."),
        )
        assertEquals("Sin registro de entrada", r.titulo)
        assertEquals("Mateo no registró entrada hoy.", r.detalle)
        assertEquals(DestinoDeAviso.DIA_DEL_HIJO, r.destino)
    }

    @Test
    fun `el cobro lleva a pagos y el consentimiento a privacidad`() {
        assertEquals(DestinoDeAviso.PAGOS, renglon(aviso("c", "COBRO", "2026-12-11T15:00:00.000Z", alumnoId = null)).destino)
        assertEquals(
            DestinoDeAviso.PRIVACIDAD,
            renglon(aviso("p", "CONSENTIMIENTO", "2026-12-11T15:00:00.000Z", alumnoId = null)).destino,
        )
    }

    @Test
    fun `una marca de tiempo ilegible no tumba la fila ni inventa un dia`() {
        val r = renglon(aviso("x", "ENTRADA", "no es una fecha"))
        assertEquals(DestinoDeAviso.NINGUNO, r.destino)
        assertNull(r.fecha)
        assertEquals("no es una fecha", r.cuando)
    }

    @Test
    fun `marcar leido es idempotente y se puede deshacer`() {
        val lista = listOf(
            aviso("1", "ENTRADA", "2026-12-11T13:00:00.000Z"),
            aviso("2", "SALIDA", "2026-12-11T19:00:00.000Z", leidaEn = "2026-12-11T19:05:00.000Z"),
        )
        val leida = AvisosDeAcceso.conLeido(lista, "1", "2026-12-11T18:00:00Z")
        assertEquals("2026-12-11T18:00:00Z", leida[0].leidaEn)
        // Uno que ya estaba leído conserva su hora.
        assertEquals("2026-12-11T19:05:00.000Z", AvisosDeAcceso.conLeido(leida, "2", "2026-12-12T00:00:00Z")[1].leidaEn)
        assertTrue(AvisosDeAcceso.conSinLeer(leida, "1")[0].leidaEn == null)
    }
}
