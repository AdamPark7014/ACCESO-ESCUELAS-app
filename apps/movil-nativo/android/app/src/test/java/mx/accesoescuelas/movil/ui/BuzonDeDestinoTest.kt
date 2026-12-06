package mx.accesoescuelas.movil.ui

import mx.accesoescuelas.movil.dominio.DestinoDeComunicacion
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** El salto de un aviso a su registro se recoge una sola vez: girar el teléfono no lo repite. */
class BuzonDeDestinoTest {

    @After
    fun limpiar() {
        BuzonDeDestino.recoger()
    }

    @Test
    fun `lo que se deja se recoge una vez y queda vacio`() {
        assertNull(BuzonDeDestino.recoger())
        BuzonDeDestino.poner(DestinoDeComunicacion.Comunicado("k1"))
        assertEquals(DestinoDeComunicacion.Comunicado("k1"), BuzonDeDestino.pendiente.value)
        assertEquals(DestinoDeComunicacion.Comunicado("k1"), BuzonDeDestino.recoger())
        assertNull(BuzonDeDestino.recoger())
        assertNull(BuzonDeDestino.pendiente.value)
    }

    @Test
    fun `un aviso nuevo reemplaza al que nadie recogio`() {
        BuzonDeDestino.poner(DestinoDeComunicacion.Comunicado("k1"))
        BuzonDeDestino.poner(DestinoDeComunicacion.Conversacion("c2"))
        assertEquals(DestinoDeComunicacion.Conversacion("c2"), BuzonDeDestino.recoger())
        assertNull(BuzonDeDestino.recoger())
    }
}
