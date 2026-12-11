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

    private fun pref(origen: String, baja: Boolean = false) = PreferenciaDeAviso(
        tipo = "ENTRADA",
        canales = listOf("INAPP"),
        origen = origen,
        bajaVoluntaria = baja,
        permitidos = listOf("INAPP", "EMAIL"),
    )

    @Test
    fun `de donde sale la eleccion se dice en habla de familia`() {
        assertEquals("Tu elección", Preferencias.procedencia(pref("preferencia")))
        assertEquals("Como lo dejó el colegio", Preferencias.procedencia(pref("omision")))
        assertEquals("No te llegará nada de esto", Preferencias.procedencia(pref("preferencia", baja = true)))
    }

    @Test
    fun `el canal de la app se llama En la app`() {
        assertEquals("En la app", Preferencias.nombreDelCanal("INAPP"))
    }
}
