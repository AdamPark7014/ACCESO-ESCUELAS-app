package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Comunicados de la escuela que recibe la familia y el alumno: lo puro. */
class ComunicadosTest {

    private fun item(
        id: String,
        leido: String? = null,
        enterado: String? = null,
        pide: Boolean = false,
        adjuntos: Int = 0,
        titulo: String = "Reunión de padres",
    ) = ComunicadoEnLista(
        id = id, titulo = titulo, extracto = "extracto", autor = AutorDeComunicado("Mtra. Ana Ruiz", "Dirección"),
        creadoEn = "2026-12-05T18:00:00Z", pideConfirmacion = pide, leidoEn = leido, enteradoEn = enterado, adjuntos = adjuntos,
    )

    @Test
    fun `sin leer es que nadie lo abrio y un enterado cuenta como leido`() {
        assertTrue(Comunicados.sinLeer(item("1")))
        assertFalse(Comunicados.sinLeer(item("1", leido = "2026-12-05T19:00:00Z")))
        assertFalse(Comunicados.sinLeer(item("1", enterado = "2026-12-05T19:00:00Z")))
    }

    @Test
    fun `el enterado solo falta si el comunicado lo pidio y aun no se da`() {
        assertTrue(Comunicados.faltaEnterado(true, null))
        assertFalse(Comunicados.faltaEnterado(true, "2026-12-05T19:00:00Z"))
        assertFalse(Comunicados.faltaEnterado(false, null))
    }

    @Test
    fun `Hoy abre el primero que todavia pide Enterado, no uno solo sin leer ni uno ya confirmado`() {
        val lista = listOf(
            item("1"),
            item("2", pide = true, enterado = "2026-12-05T19:00:00Z"),
            item("3", pide = true, leido = "2026-12-05T19:00:00Z"),
            item("4", pide = true),
        )
        assertEquals("3", Comunicados.primeroPorConfirmar(lista)?.id)
        assertNull(Comunicados.primeroPorConfirmar(listOf(item("1"), item("2", pide = true, enterado = "x"))))
        assertNull(Comunicados.primeroPorConfirmar(null))
    }

    @Test
    fun `el estado se dice con palabras`() {
        assertEquals("Sin leer", Comunicados.estadoEnPalabras(null, null))
        assertEquals("Leído", Comunicados.estadoEnPalabras("2026-12-05T19:00:00Z", null))
        assertEquals("Enterado", Comunicados.estadoEnPalabras("2026-12-05T19:00:00Z", "2026-12-05T19:05:00Z"))
    }

    @Test
    fun `Enterado el dia, y sin dia si la fecha no se lee`() {
        assertEquals("Enterado el 5 dic 2026", Comunicados.etiquetaDeEnterado("2026-12-05T19:00:00Z"))
        assertEquals("Enterado", Comunicados.etiquetaDeEnterado("raro"))
    }

    @Test
    fun `autor, rol y fecha en una linea`() {
        assertEquals("Mtra. Ana Ruiz · Dirección · 5 dic 2026", Comunicados.lineaDeAutor(AutorDeComunicado("Mtra. Ana Ruiz", "Dirección"), "2026-12-05T18:00:00Z"))
        assertEquals("Dirección · 5 dic 2026", Comunicados.lineaDeAutor(AutorDeComunicado("", "Dirección"), "2026-12-05T18:00:00Z"))
    }

    @Test
    fun `los destinos se enumeran como una frase`() {
        assertEquals("", Comunicados.resumenDeDestinos(emptyList()))
        assertEquals("", Comunicados.resumenDeDestinos(listOf("  ")))
        assertEquals("Para: Grupo 3.º A", Comunicados.resumenDeDestinos(listOf("Grupo 3.º A")))
        assertEquals("Para: Grupo 3.º A y Primaria", Comunicados.resumenDeDestinos(listOf("Grupo 3.º A", "Primaria")))
        assertEquals("Para: A, B y C", Comunicados.resumenDeDestinos(listOf("A", "B", "C")))
    }

    @Test
    fun `la descripcion para el lector de pantalla dice estado, autor y lo que pide`() {
        val d = Comunicados.descripcionAccesible(item("1", pide = true, adjuntos = 2))
        assertTrue(d, d.startsWith("Comunicado: Reunión de padres. Sin leer."))
        assertTrue(d, d.contains("Pide que confirmes con Enterado"))
        assertTrue(d, d.endsWith("Con 2 archivos adjuntos"))
        assertTrue(Comunicados.descripcionAccesible(item("1", adjuntos = 1)).endsWith("Con 1 archivo adjunto"))
        val listo = Comunicados.descripcionAccesible(item("1", pide = true, leido = "x", enterado = "2026-12-05T19:00:00Z"))
        assertFalse(listo, listo.contains("Pide que confirmes"))
        assertTrue(listo, listo.contains("Enterado."))
    }

    @Test
    fun `abrir lo marca leido en la lista sin tocar los demas ni pisar la hora anterior`() {
        val l = listOf(item("1"), item("2", leido = "2026-12-01T10:00:00Z"))
        val r = Comunicados.conLeido(l, "1", "2026-12-05T20:00:00Z")
        assertEquals("2026-12-05T20:00:00Z", r[0].leidoEn)
        assertEquals("2026-12-01T10:00:00Z", Comunicados.conLeido(l, "2", "2026-12-05T20:00:00Z")[1].leidoEn)
    }

    @Test
    fun `el enterado deja leido y enterado en la lista`() {
        val l = listOf(item("1", pide = true), item("2", pide = true))
        val r = Comunicados.conEnterado(l, "1", AcuseDeEnterado(leidoEn = "2026-12-05T20:00:00Z", enteradoEn = "2026-12-05T20:00:01Z"))
        assertEquals("2026-12-05T20:00:00Z", r[0].leidoEn)
        assertEquals("2026-12-05T20:00:01Z", r[0].enteradoEn)
        assertNull(r[1].enteradoEn)
        // Confirmar es leer: si el acuse no trae «leído», se toma la hora del enterado.
        val r2 = Comunicados.conEnterado(l, "1", AcuseDeEnterado(leidoEn = null, enteradoEn = "2026-12-05T20:00:01Z"))
        assertEquals("2026-12-05T20:00:01Z", r2[0].leidoEn)
    }

    @Test
    fun `el contador de sin leer nunca baja de cero ni baja por uno que ya estaba leido`() {
        assertEquals(2, Comunicados.sinLeerTras(3, estabaSinLeer = true))
        assertEquals(3, Comunicados.sinLeerTras(3, estabaSinLeer = false))
        assertEquals(0, Comunicados.sinLeerTras(0, estabaSinLeer = true))
    }

    @Test
    fun `juntar paginas no repite comunicados`() {
        val r = Comunicados.unirPaginas(listOf(item("1"), item("2")), listOf(item("2"), item("3")))
        assertEquals(listOf("1", "2", "3"), r.map { it.id })
    }

    @Test
    fun `el tamano se escribe con punto decimal`() {
        assertEquals("0 B", Comunicados.tamano(0))
        assertEquals("900 B", Comunicados.tamano(900))
        assertEquals("340 KB", Comunicados.tamano(340L * 1024))
        assertEquals("1.2 MB", Comunicados.tamano((1.2 * 1024 * 1024).toLong()))
    }

    @Test
    fun `el tipo de adjunto se dice con una palabra`() {
        assertEquals("PDF", Comunicados.etiquetaDeTipo("application/pdf"))
        assertEquals("Imagen", Comunicados.etiquetaDeTipo("image/jpeg"))
        assertEquals("Archivo", Comunicados.etiquetaDeTipo("application/zip"))
        assertEquals("PDF · 340 KB", Comunicados.etiquetaDeAdjunto(AdjuntoDeComunicado("a", "x.pdf", "application/pdf", 340L * 1024)))
    }

    @Test
    fun `el nombre del archivo nunca sale de su carpeta`() {
        assertEquals("passwd.pdf", Comunicados.nombreDeArchivoSeguro("../../etc/passwd", "application/pdf"))
        assertEquals("boveda.png", Comunicados.nombreDeArchivoSeguro("C:\\Users\\x\\boveda.png", "image/png"))
        assertEquals("secreto.pdf", Comunicados.nombreDeArchivoSeguro("...secreto.pdf", "application/pdf"))
    }

    @Test
    fun `el nombre del archivo no lleva caracteres que un sistema de archivos rechaza`() {
        val limpio = Comunicados.nombreDeArchivoSeguro("a<b>c:d\"e|f?g*h.pdf", "application/pdf")
        assertEquals("a_b_c_d_e_f_g_h.pdf", limpio)
        assertEquals("a_b.pdf", Comunicados.nombreDeArchivoSeguro("a\u0000b.pdf", "application/pdf"))
    }

    @Test
    fun `sin nombre o sin extension se completa con el tipo real`() {
        assertEquals("archivo.pdf", Comunicados.nombreDeArchivoSeguro("", "application/pdf"))
        assertEquals("Circular.pdf", Comunicados.nombreDeArchivoSeguro("Circular", "application/pdf"))
        assertEquals("foto.jpg", Comunicados.nombreDeArchivoSeguro("foto", "image/jpeg"))
        assertEquals("datos", Comunicados.nombreDeArchivoSeguro("datos", "application/zip"))
    }

    @Test
    fun `un nombre larguisimo se recorta y conserva la extension`() {
        val n = Comunicados.nombreDeArchivoSeguro("a".repeat(300) + ".pdf", "application/pdf")
        assertTrue(n.length <= 100)
        assertTrue(n.endsWith(".pdf"))
    }

    @Test
    fun `solo se abren con el visor del sistema los pdf y las imagenes`() {
        assertEquals("application/pdf", Comunicados.tipoParaAbrir("Application/PDF"))
        assertEquals("image/png", Comunicados.tipoParaAbrir("image/png"))
        assertNull(Comunicados.tipoParaAbrir("application/octet-stream"))
        assertNull(Comunicados.tipoParaAbrir("text/html"))
        assertNull(Comunicados.tipoParaAbrir(""))
    }
}
