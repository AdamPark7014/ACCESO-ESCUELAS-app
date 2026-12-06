package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Test

/** Los dos tipos de aviso nuevos se nombran como en la web (y no con el nombre del enum). */
class PreferenciasDeComunicacionTest {
    @Test
    fun `comunicados y mensajes tienen nombre en espanol`() {
        assertEquals("Comunicados de la escuela", Preferencias.nombreDelTipo("COMUNICADO"))
        assertEquals("Mensajes de los maestros", Preferencias.nombreDelTipo("MENSAJE"))
    }

    @Test
    fun `un tipo que aun no se conoce se enseña tal cual`() {
        assertEquals("OTRO_NUEVO", Preferencias.nombreDelTipo("OTRO_NUEVO"))
    }
}
