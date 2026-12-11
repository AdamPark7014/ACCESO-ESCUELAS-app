package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.ZoneId

/** El día de un hijo al que se llega desde un aviso: hoy o uno ya pasado. */
class DiaConsultadoTest {

    private val zona = ZoneId.of("America/Mexico_City")

    /** Viernes 11-12-2026, 12:00 en la Ciudad de México. */
    private val ahora = Instant.parse("2026-12-11T18:00:00Z")

    private fun paso(
        sentido: String,
        ocurrioEn: String,
        clasificacion: String? = "ENTRADA",
        origen: String? = null,
        alumnoId: String = "a1",
    ) = MarcajeDelDia(alumnoId, ocurrioEn, sentido, clasificacion, origen)

    @Test
    fun `un dia pasado sin entrada es sin entrada, con o sin hora de cierre`() {
        assertEquals(EstadoDelDia.SinEntrada, DiaConsultado.estado(emptyList(), "08:30", zona, "2026-12-10", ahora))
        // Sin cierre configurado, hoy dice «espera»; ayer ya no: el día terminó.
        assertEquals(EstadoDelDia.SinEntrada, DiaConsultado.estado(emptyList(), null, zona, "2026-12-10", ahora))
    }

    @Test
    fun `hoy se sigue diciendo como siempre`() {
        val antes = Instant.parse("2026-12-11T13:00:00Z") // 7:00 a.m.
        assertTrue(DiaConsultado.estado(emptyList(), "08:30", zona, "2026-12-11", antes) is EstadoDelDia.Esperando)
        assertEquals(EstadoDelDia.SinEntrada, DiaConsultado.estado(emptyList(), "08:30", zona, "2026-12-11", ahora))
    }

    @Test
    fun `un dia pasado con entrada dice cuando entro`() {
        val e = DiaConsultado.estado(
            listOf(paso("ENTRADA", "2026-12-10T13:42:00.000Z"), paso("SALIDA", "2026-12-10T20:10:00.000Z", clasificacion = null)),
            "08:30", zona, "2026-12-10", ahora,
        ) as EstadoDelDia.Entro
        assertEquals("7:42 a.m.", e.hora)
        assertEquals("2:10 p.m.", e.salida)
    }

    @Test
    fun `un sabado pasado sin pasos no es falta`() {
        // El sábado 5-12-2026.
        val e = DiaConsultado.estado(emptyList(), "08:30", zona, "2026-12-05", ahora)
        assertEquals(EstadoDelDia.FinDeSemana, e)
    }

    @Test
    fun `los pasos salen en orden y sin los que el motor descarto`() {
        val pasos = DiaConsultado.pasos(
            listOf(
                paso("SALIDA", "2026-12-11T20:10:00.000Z", clasificacion = null),
                paso("ENTRADA", "2026-12-11T13:42:00.000Z", clasificacion = "RETARDO"),
                paso("ENTRADA", "2026-12-11T13:40:00.000Z", clasificacion = "NINGUNA"),
                paso("ENTRADA", "2026-12-11T13:30:00.000Z", alumnoId = "a2"),
            ),
            "a1", zona,
        )
        assertEquals(listOf("Entrada", "Salida"), pasos.map { it.etiqueta })
        assertEquals(listOf("7:42 a.m.", "2:10 p.m."), pasos.map { it.hora })
        assertEquals("Con retardo", pasos[0].nota)
        assertNull(pasos[1].nota)
    }

    @Test
    fun `un paso capturado a mano no imprime una hora que nadie vio`() {
        val p = DiaConsultado.pasos(
            listOf(paso("ENTRADA", "2026-12-11T16:35:00.000Z", clasificacion = null, origen = "MANUAL")),
            "a1", zona,
        ).single()
        assertNull(p.hora)
        assertEquals("Registrado por el colegio", p.nota)
    }

    @Test
    fun `la fecha larga se dice en espanol y lo ilegible se respeta`() {
        assertEquals("Viernes 11 de diciembre", DiaConsultado.fechaLarga("2026-12-11"))
        assertEquals("pronto", DiaConsultado.fechaLarga("pronto"))
    }

    @Test
    fun `el dia vecino va un dia atras o adelante y nunca al futuro`() {
        assertEquals("2026-12-10", DiaConsultado.vecino("2026-12-11", -1, "2026-12-11"))
        assertEquals("2026-12-11", DiaConsultado.vecino("2026-12-10", 1, "2026-12-11"))
        // Mañana no existe todavía: el botón de «siguiente» se apaga.
        assertNull(DiaConsultado.vecino("2026-12-11", 1, "2026-12-11"))
    }

    @Test
    fun `el dia vecino se detiene a los sesenta dias y no inventa fechas`() {
        // 60 días atrás todavía se puede ver; 61 ya no.
        assertEquals("2026-10-12", DiaConsultado.vecino("2026-10-13", -1, "2026-12-11"))
        assertNull(DiaConsultado.vecino("2026-10-12", -1, "2026-12-11"))
        assertNull(DiaConsultado.vecino("pronto", -1, "2026-12-11"))
        assertNull(DiaConsultado.vecino("2026-12-10", -1, "hoy"))
        // Cruza el cambio de mes y de año sin tropezar.
        assertEquals("2026-11-30", DiaConsultado.vecino("2026-12-01", -1, "2026-12-11"))
        assertEquals("2027-01-01", DiaConsultado.vecino("2026-12-31", 1, "2027-01-05"))
    }
}
