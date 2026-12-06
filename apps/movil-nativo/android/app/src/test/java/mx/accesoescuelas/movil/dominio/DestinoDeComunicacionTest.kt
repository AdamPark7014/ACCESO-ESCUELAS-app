package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** A qué registro exacto lleva un aviso de comunicado o de conversación. */
class DestinoDeComunicacionTest {

    private fun aviso(tipo: String?, id: String?) = AvisoDelPortal(
        id = "a1", tipo = "COMUNICADO", titulo = "t", cuerpo = "c", canal = null, alumnoId = null,
        leidaEn = null, creadoEn = "2026-12-05T18:00:00Z", destinoTipo = tipo, destinoId = id,
    )

    @Test
    fun `un aviso de comunicado abre ESE comunicado`() {
        assertEquals(DestinoDeComunicacion.Comunicado("com-7"), DestinoDeComunicacion.deAviso(aviso("COMUNICADO", "com-7")))
    }

    @Test
    fun `un aviso de mensaje abre ESA conversacion`() {
        assertEquals(DestinoDeComunicacion.Conversacion("conv-3"), DestinoDeComunicacion.deAviso(aviso("CONVERSACION", "conv-3")))
    }

    @Test
    fun `sin id o de otro tipo no lleva a ninguna parte de aqui`() {
        assertNull(DestinoDeComunicacion.deAviso(aviso("COMUNICADO", null)))
        assertNull(DestinoDeComunicacion.deAviso(aviso("COMUNICADO", "  ")))
        assertNull(DestinoDeComunicacion.deAviso(aviso("TAREA", "t-1")))
        assertNull(DestinoDeComunicacion.deAviso(aviso(null, "x")))
    }

    @Test
    fun `el id se recorta`() {
        assertEquals(DestinoDeComunicacion.Comunicado("c1"), DestinoDeComunicacion.deAviso("COMUNICADO", " c1 "))
    }

    @Test
    fun `el boton dice a que se va`() {
        assertEquals("Abrir el comunicado", DestinoDeComunicacion.etiquetaDelBoton(DestinoDeComunicacion.Comunicado("1")))
        assertEquals("Abrir la conversación", DestinoDeComunicacion.etiquetaDelBoton(DestinoDeComunicacion.Conversacion("1")))
    }

    @Test
    fun `los avisos de calificaciones y tareas no cambian de destino por los nuevos`() {
        val a = aviso("TAREA", null)
        assertEquals(DestinoDeAviso.CLASES, MisAvisos.destino(a))
        assertNull(DestinoDeComunicacion.deAviso(a))
    }
}
