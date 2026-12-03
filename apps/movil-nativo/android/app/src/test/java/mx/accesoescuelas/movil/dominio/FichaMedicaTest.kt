package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** La ficha médica en el teléfono. Mismas frases que la web. */
class FichaMedicaTest {
    private val vacia = FichaDelHijo(
        alumnoId = "a1", tipoSangre = null, alergias = emptyList(), padecimientos = "",
        medicamentos = emptyList(), indicaciones = "", contactos = emptyList(),
        seguroAseguradora = null, seguroPoliza = null, medicoNombre = null, medicoTelefono = null, actualizadaEn = null,
    )

    @Test
    fun `la alerta nombra solo las alergias graves`() {
        val f = vacia.copy(
            alergias = listOf(
                AlergiaDelHijo("Penicilina", "", "GRAVE"),
                AlergiaDelHijo("Polvo", "", "LEVE"),
                AlergiaDelHijo("Nuez", "", "GRAVE"),
            ),
            padecimientos = "Asma",
        )
        assertEquals("Alergias graves a Penicilina y Nuez y tiene un padecimiento.", FichaMedica.fraseDeAlerta(f))
        assertNull(FichaMedica.fraseDeAlerta(vacia.copy(alergias = listOf(AlergiaDelHijo("Polvo", "", "LEVE")))))
        assertEquals("Tiene un padecimiento.", FichaMedica.fraseDeAlerta(vacia.copy(padecimientos = "Epilepsia")))
    }

    @Test
    fun `el telefono se lee como se marca`() {
        assertEquals("222 123 4567", FichaMedica.telefonoLegible("2221234567"))
        assertEquals("+52 222 123 4567", FichaMedica.telefonoLegible("522221234567"))
    }

    @Test
    fun `sin nada escrito esta vacia`() {
        assertTrue(FichaMedica.estaVacia(vacia))
        assertFalse(FichaMedica.estaVacia(vacia.copy(indicaciones = "Llamar a la mamá")))
    }
}
