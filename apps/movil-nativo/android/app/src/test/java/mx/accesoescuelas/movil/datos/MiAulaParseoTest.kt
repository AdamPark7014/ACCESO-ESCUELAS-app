package mx.accesoescuelas.movil.datos

import com.squareup.moshi.Moshi
import org.junit.Assert.assertTrue
import org.junit.Test

/** La respuesta real de `GET mi-aula/calificaciones` (base de simulación) se lee sin tronar. */
class MiAulaParseoTest {
    private val moshi = Moshi.Builder().build()
    private fun recurso(n: String) = javaClass.classLoader!!.getResource(n)!!.readText()

    @Test
    fun `las calificaciones del alumno se leen tal como las manda la API`() {
        val dto = moshi.adapter(CalificacionesDto::class.java).fromJson(recurso("mi-aula-calificaciones.json"))!!
        assertTrue(dto.cursos.isNotEmpty())
        dto.aDominio()
    }

    @Test
    fun `las calificaciones de un hijo (familia) se leen igual que las del alumno`() {
        val dto = moshi.adapter(CalificacionesDto::class.java).fromJson(recurso("familia-calificaciones-hijo.json"))!!
        assertTrue(dto.cursos.isNotEmpty())
        dto.aDominio()
    }
}
