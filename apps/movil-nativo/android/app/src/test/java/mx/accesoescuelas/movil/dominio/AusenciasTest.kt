package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** El motivo del justificante en el teléfono: categoría cerrada y nota reservada (Adam, 05-12-2026, e). */
class AusenciasTest {
    @Test
    fun `las etiquetas son las de la web y lo desconocido se lee como otro motivo`() {
        assertEquals("Enfermedad", Ausencias.etiquetaDeCategoria("ENFERMEDAD"))
        assertEquals("Cita médica", Ausencias.etiquetaDeCategoria("CITA_MEDICA"))
        assertEquals("Otro motivo", Ausencias.etiquetaDeCategoria("OTRO"))
        assertEquals("Otro motivo", Ausencias.etiquetaDeCategoria("VARICELA"))
        assertEquals("Otro motivo", Ausencias.etiquetaDeCategoria(null))
    }

    @Test
    fun `sin categoria no se avisa y otro motivo exige la nota`() {
        assertTrue(Ausencias.faltaEnElMotivo(null, "Gripa")!!.contains("Elige el motivo"))
        assertTrue(Ausencias.faltaEnElMotivo("VARICELA", "")!!.contains("Elige el motivo"))
        assertTrue(Ausencias.faltaEnElMotivo("OTRO", "   ")!!.contains("nota"))
        assertNull(Ausencias.faltaEnElMotivo("OTRO", "Viaje familiar"))
        assertNull(Ausencias.faltaEnElMotivo("ENFERMEDAD", ""))
        assertNull(Ausencias.faltaEnElMotivo("CITA_MEDICA", "Pediatra a las 9"))
        assertTrue(Ausencias.faltaEnElMotivo("ENFERMEDAD", "a".repeat(301))!!.contains("300"))
    }

    @Test
    fun `un servidor viejo sin categoria no hace pasar el motivo por enfermedad`() {
        val j = Justificante(
            id = "j1", alumnoId = "a1", alumno = null, desde = "2026-12-05", hasta = "2026-12-05", dias = 1,
            motivo = "Gripa", registradoPorId = null, tutor = null, creadoEn = "2026-12-05T12:00:00.000Z",
        )
        assertEquals("OTRO", j.categoria)
        assertNull(j.notaReservada)
    }
}
