package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.ZoneId

/**
 * «¿Llegó mi hijo hoy?», comprobado.
 *
 * Cada prueba se nombra por lo que le pasaría a una familia si fallara, no por
 * la función que ejercita. Las tres que más importan son las que fijan que
 * SIN_JUZGAR no se confunda con PUNTUAL, que un marcaje a mano no imprima hora,
 * y que el día se calcule en la zona del colegio y no en la del aparato: los
 * tres son defectos que ya ocurrieron en el portal web.
 */
class DiaDelHijoTest {

    private val cdmx: ZoneId = ZoneId.of("America/Mexico_City")

    /** Miércoles 9 de septiembre de 2026, 07:50 en CDMX (UTC−6). */
    private val miercolesTemprano: Instant = Instant.parse("2026-09-09T13:50:00Z")

    /** El mismo miércoles, 09:30 en CDMX: la entrada ya cerró. */
    private val miercolesTarde: Instant = Instant.parse("2026-09-09T15:30:00Z")

    /** Sábado 12 de septiembre de 2026, 09:00 en CDMX. */
    private val sabado: Instant = Instant.parse("2026-09-12T15:00:00Z")

    private fun paso(
        clasificacion: String?,
        origen: String? = null,
        sentido: String = "ENTRADA",
        ocurrioEn: String = "2026-09-09T13:43:00Z",
    ) = MarcajeDelDia("a1", ocurrioEn, sentido, clasificacion, origen)

    // ── Los tres estados de la puntualidad ────────────────────────────────

    @Test
    fun `un paso sellado como entrada sale puntual`() {
        val e = DiaDelHijo.estado(listOf(paso("ENTRADA")), "08:00", cdmx, miercolesTemprano)
        assertEquals(Puntualidad.PUNTUAL, (e as EstadoDelDia.Entro).puntualidad)
    }

    @Test
    fun `un paso sellado como retardo sale retardo`() {
        val e = DiaDelHijo.estado(listOf(paso("RETARDO")), "08:00", cdmx, miercolesTemprano)
        assertEquals(Puntualidad.RETARDO, (e as EstadoDelDia.Entro).puntualidad)
    }

    @Test
    fun `un paso que nadie ha clasificado NO se pinta como puntual`() {
        // Este es el defecto de las 1.868 entradas de preescolar: tratar la
        // puntualidad como booleano hacía que «no sabemos» acabara en un lado.
        val e = DiaDelHijo.estado(listOf(paso(null)), "08:00", cdmx, miercolesTemprano)
        assertEquals(Puntualidad.SIN_JUZGAR, (e as EstadoDelDia.Entro).puntualidad)
    }

    // ── El marcaje a mano ─────────────────────────────────────────────────

    @Test
    fun `un marcaje a mano cuenta como que vino, pero sin hora`() {
        // Consta la asistencia; la hora es la que tecleó el maestro, a veces al
        // final de la jornada. Imprimirla sería afirmar lo que nadie observó.
        val e = DiaDelHijo.estado(
            listOf(paso(null, origen = "MANUAL")), "08:00", cdmx, miercolesTemprano,
        ) as EstadoDelDia.Entro
        assertNull(e.hora)
        assertTrue(!e.horaObservada)
        assertEquals(Puntualidad.SIN_JUZGAR, e.puntualidad)
    }

    @Test
    fun `un marcaje a mano nunca sale como puntual, ni aunque llegue clasificado`() {
        val e = DiaDelHijo.estado(
            listOf(paso("ENTRADA", origen = "MANUAL")), "08:00", cdmx, miercolesTemprano,
        ) as EstadoDelDia.Entro
        assertEquals(Puntualidad.SIN_JUZGAR, e.puntualidad)
    }

    @Test
    fun `un paso sin origen declarado se lee como del torniquete`() {
        // Es el valor por omisión de la columna y lo que son las 22.802 filas
        // anteriores a la migración: leerlo como manual las descartaría todas.
        val e = DiaDelHijo.estado(listOf(paso("ENTRADA")), "08:00", cdmx, miercolesTemprano)
        assertTrue((e as EstadoDelDia.Entro).horaObservada)
    }

    // ── Cuando no ha cruzado ──────────────────────────────────────────────

    @Test
    fun `antes de la hora de entrada no se alarma a nadie`() {
        val e = DiaDelHijo.estado(emptyList(), "08:00", cdmx, miercolesTemprano)
        assertTrue(e is EstadoDelDia.Esperando)
    }

    @Test
    fun `pasada la hora de entrada y sin cruzar, se dice que no llego`() {
        val e = DiaDelHijo.estado(emptyList(), "08:00", cdmx, miercolesTarde)
        assertEquals(EstadoDelDia.SinEntrada, e)
    }

    @Test
    fun `sin hora de corte configurada NUNCA se afirma que no llego`() {
        // Un colegio que no configuró la jornada no puede hacer que la app le
        // diga a doscientas familias que su hijo no llegó.
        val e = DiaDelHijo.estado(emptyList(), null, cdmx, miercolesTarde)
        assertTrue(e is EstadoDelDia.Esperando)
    }

    @Test
    fun `en el minuto exacto del cierre todavia se espera`() {
        // 08:00 en CDMX = 14:00 UTC. El corte es «pasado», no «alcanzado».
        val enPunto = Instant.parse("2026-09-09T14:00:00Z")
        val e = DiaDelHijo.estado(emptyList(), "08:00", cdmx, enPunto)
        assertTrue(e is EstadoDelDia.Esperando)
    }

    // ── El fin de semana ──────────────────────────────────────────────────

    @Test
    fun `un sabado no es un dia en que el nino no llego`() {
        val e = DiaDelHijo.estado(emptyList(), "08:00", cdmx, sabado)
        assertEquals(EstadoDelDia.FinDeSemana, e)
    }

    // ── La zona del colegio, no la del teléfono ───────────────────────────

    @Test
    fun `el dia se calcula en la zona del colegio, no en la del aparato`() {
        // Miércoles 21:30 en CDMX es jueves 03:30 en Madrid. Un papá de viaje
        // con el teléfono en hora peninsular pediría la asistencia de mañana
        // —que no existe— y la app le diría que su hijo no ha llegado.
        val miercolesNoche = Instant.parse("2026-09-10T03:30:00Z")
        assertEquals("2026-09-09", RelojEscolar.fechaEscolarDeHoy(cdmx, miercolesNoche))
        assertEquals("2026-09-10", RelojEscolar.fechaEscolarDeHoy(ZoneId.of("Europe/Madrid"), miercolesNoche))
    }

    @Test
    fun `un colegio de Tijuana no usa la hora de la capital`() {
        /* La ventana en que los dos husos discrepan dura exactamente una hora,
           y hay que apuntarle bien. Desde 2022 la mayor parte de México no
           cambia de horario y la capital se quedó fija en UTC−6; Tijuana, que
           es zona fronteriza, sí lo cambia y en septiembre va en UTC−7.

           Así que la medianoche de la capital cae a las 06:00 UTC y la de
           Tijuana a las 07:00 UTC: entre esas dos, y solo entre esas dos, un
           colegio y otro están en días distintos.

           Lo escribo porque la primera versión de esta prueba daba a Tijuana
           UTC−8 —su horario de invierno— y fallaba. El código estaba bien; la
           aritmética de quien la escribió, no. */
        val jueves0030EnLaCapital = Instant.parse("2026-09-10T06:30:00Z")
        assertEquals("2026-09-10", RelojEscolar.fechaEscolarDeHoy(cdmx, jueves0030EnLaCapital))
        assertEquals(
            "2026-09-09",
            RelojEscolar.fechaEscolarDeHoy(ZoneId.of("America/Tijuana"), jueves0030EnLaCapital),
        )
    }

    // ── Qué paso cuenta como «su entrada» ─────────────────────────────────

    @Test
    fun `un paso descartado por el motor no cuenta como llegada`() {
        // NINGUNA es el motor diciendo que ese paso no vale: intento fallido o
        // segundo paso comido por el anti-passback.
        val e = DiaDelHijo.estado(listOf(paso("NINGUNA")), "08:00", cdmx, miercolesTemprano)
        assertTrue(e is EstadoDelDia.Esperando)
    }

    @Test
    fun `entre dos entradas vale la primera`() {
        val entrada = DiaDelHijo.entradaDelDia(
            listOf(
                paso("RETARDO", ocurrioEn = "2026-09-09T14:20:00Z"),
                paso("ENTRADA", ocurrioEn = "2026-09-09T13:43:00Z"),
            ),
        )
        assertEquals("2026-09-09T13:43:00Z", entrada?.ocurrioEn)
    }

    @Test
    fun `una salida sola dice que salio y que no hay registro de entrada`() {
        // Decisión de Adam (06-12-2026): el torniquete dice lo que pasó por la
        // puerta. Ni «estuvo» ni «no vino»: consta la salida, con su hora.
        val e = DiaDelHijo.estado(
            listOf(paso("ENTRADA", sentido = "SALIDA")), "08:00", cdmx, miercolesTemprano,
        )
        assertEquals(EstadoDelDia.SoloSalida("7:43 a.m."), e)
    }

    @Test
    fun `entrada y salida del dia salen las dos`() {
        val e = DiaDelHijo.estado(
            listOf(paso("ENTRADA"), paso("SALIDA", sentido = "SALIDA", ocurrioEn = "2026-09-09T20:10:00Z")),
            "08:00", cdmx, Instant.parse("2026-09-09T21:00:00Z"),
        ) as EstadoDelDia.Entro
        assertEquals("7:43 a.m.", e.hora)
        assertEquals("2:10 p.m.", e.salida)
    }

    @Test
    fun `un sabado con evento ensena la entrada del torniquete`() {
        val e = DiaDelHijo.estado(
            listOf(paso("ENTRADA", ocurrioEn = "2026-09-12T15:10:00Z")), "08:00", cdmx, sabado,
        )
        assertTrue(e is EstadoDelDia.Entro)
    }

    @Test
    fun `los marcajes se reparten por alumno sin mezclar hermanos`() {
        val marcajes = listOf(
            MarcajeDelDia("a1", "2026-09-09T13:43:00Z", "ENTRADA", "ENTRADA", null),
            MarcajeDelDia("a2", "2026-09-09T14:20:00Z", "ENTRADA", "RETARDO", null),
        )
        val porAlumno = DiaDelHijo.porAlumno(marcajes)
        assertEquals(1, porAlumno["a1"]?.size)
        assertEquals(1, porAlumno["a2"]?.size)
    }
}
