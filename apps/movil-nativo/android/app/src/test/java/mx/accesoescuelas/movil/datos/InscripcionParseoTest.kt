package mx.accesoescuelas.movil.datos

import com.squareup.moshi.Moshi
import mx.accesoescuelas.movil.dominio.MiInscripcion
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** La respuesta real de `GET mi-aula/inscripcion` (base local con datos ficticios) se lee completa. */
class InscripcionParseoTest {
    private val moshi = Moshi.Builder().build()
    private val adaptador = moshi.adapter(ProyeccionInscripcionDto::class.java)

    @Test
    fun `con periodo trae cita, creditos, inscritas y secciones con su motivo`() {
        val texto = javaClass.classLoader!!.getResource("mi-aula-inscripcion.json")!!.readText()
        val d = adaptador.fromJson(texto)!!.aDominio()
        assertTrue(d is MiInscripcion.ConPeriodo)
        val p = (d as MiInscripcion.ConPeriodo).p
        assertEquals("Primavera 2027", p.periodo)
        assertEquals(20, p.creditosMax)
        assertTrue(p.ventanaAbierta)
        assertTrue(p.inscritas.isNotEmpty())
        assertTrue(p.materias.flatMap { it.secciones }.any { it.rechazos.isNotEmpty() })
    }

    @Test
    fun `sin periodo trae solo el mensaje`() {
        val d = adaptador.fromJson("""{"periodo":null,"mensaje":"No hay periodo de inscripción abierto."}""")!!.aDominio()
        assertEquals(MiInscripcion.SinPeriodo("No hay periodo de inscripción abierto."), d)
    }

    @Test
    fun `el horario de una seccion universitaria llega sin grupo y no truena`() {
        val texto = """[{"id":"b1","dia":1,"inicio":"08:00","fin":"09:30","aula":"","curso":{"id":"c1","nombre":"Cálculo I"},"grupo":null,"docentes":["Mtra. Ochoa"]}]"""
        val tipo = com.squareup.moshi.Types.newParameterizedType(List::class.java, BloqueHorarioDto::class.java)
        val bloques = moshi.adapter<List<BloqueHorarioDto>>(tipo).fromJson(texto)!!
        assertEquals(null, bloques.single().grupo)
    }
}
