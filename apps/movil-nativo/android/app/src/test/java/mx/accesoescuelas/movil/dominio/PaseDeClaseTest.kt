package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Pase en un toque: los mismos casos que `apps/web/app/horario/_piezas/pase-con-puerta.spec.ts`. */
class PaseDeClaseTest {
    private fun a(id: String, puerta: EstadoEnPuerta?, estado: EstadoClase? = null) = AlumnoDelPaseDeClase(
        id = id,
        nombre = id,
        estado = estado,
        puerta = puerta,
        horaEntrada = if (puerta == EstadoEnPuerta.DENTRO) "07:18" else null,
        horaSalida = if (puerta == EstadoEnPuerta.SALIO) "09:40" else null,
        sugerido = when (puerta) {
            EstadoEnPuerta.DENTRO -> EstadoClase.PRESENTE
            EstadoEnPuerta.SIN_ENTRADA -> EstadoClase.FALTA
            else -> null
        },
    )

    private val grupo = listOf(
        a("ana", EstadoEnPuerta.DENTRO),
        a("diego", EstadoEnPuerta.SIN_ENTRADA),
        a("tomas", EstadoEnPuerta.SALIO),
        a("lu", EstadoEnPuerta.SIN_ENTRADA),
        a("x", EstadoEnPuerta.INCIERTO),
    )

    private fun pase(alumnos: List<AlumnoDelPaseDeClase>, conPuerta: Boolean = true) =
        PaseDeClase("c1", "Matemáticas", "2026-12-07", enHorario = true, tomado = false, conPuerta = conPuerta, alumnos = alumnos)

    @Test
    fun `cuenta lo que dice la puerta`() {
        assertEquals(ResumenDePuerta(dentro = 1, sinEntrada = 2, salio = 1, inciertos = 1), PaseConPuerta.resumen(grupo))
        assertEquals("Todos presentes menos 2", PaseConPuerta.textoBoton(PaseConPuerta.resumen(grupo)))
        assertEquals("Todos presentes", PaseConPuerta.textoBoton(PaseConPuerta.resumen(listOf(a("ana", EstadoEnPuerta.DENTRO)))))
    }

    @Test
    fun `revisa estos lleva primero a quien no entro y luego a quien salio`() {
        val (revisa, dentro) = PaseConPuerta.porRevisar(grupo)
        assertEquals(listOf("diego", "lu", "tomas", "x"), revisa.map { it.id })
        assertEquals(listOf("ana"), dentro.map { it.id })
        assertEquals(listOf("Revisa estos 4", "Dentro del plantel · 1"), PaseConPuerta.secciones(pase(grupo)).map { it.titulo })
    }

    @Test
    fun `el boton marca presente y falta y deja sin marcar a quien salio`() {
        val m = PaseConPuerta.aplicarPuerta(grupo, PaseConPuerta.marcasIniciales(grupo))
        assertEquals(
            mapOf("ana" to EstadoClase.PRESENTE, "diego" to EstadoClase.FALTA, "tomas" to null, "lu" to EstadoClase.FALTA, "x" to null),
            m,
        )
        assertEquals(2, PaseConPuerta.sinDecidir(grupo, m))
        assertEquals("Falta decidir 2", PaseConPuerta.textoGuardar(2, guardando = false))
        assertEquals("Guardar pase", PaseConPuerta.textoGuardar(0, guardando = false))
    }

    @Test
    fun `no pisa un pase que ya se habia guardado`() {
        val ya = listOf(a("diego", EstadoEnPuerta.SIN_ENTRADA, estado = EstadoClase.JUSTIFICADA))
        assertEquals(mapOf("diego" to EstadoClase.JUSTIFICADA), PaseConPuerta.aplicarPuerta(ya, PaseConPuerta.marcasIniciales(ya)))
    }

    @Test
    fun `sin puerta no cambia nada y no hay secciones`() {
        val sin = listOf(a("ana", null))
        assertEquals(mapOf("ana" to EstadoClase.PRESENTE), PaseConPuerta.aplicarPuerta(sin, mapOf("ana" to EstadoClase.PRESENTE)))
        assertNull(PaseConPuerta.detalle(sin[0]))
        assertEquals(listOf<String?>(null), PaseConPuerta.secciones(pase(sin, conPuerta = false)).map { it.titulo })
    }

    @Test
    fun `texto bajo el nombre`() {
        assertEquals("entró 7:18", PaseConPuerta.detalle(a("ana", EstadoEnPuerta.DENTRO)))
        assertEquals("sin entrada hoy", PaseConPuerta.detalle(a("d", EstadoEnPuerta.SIN_ENTRADA)))
        assertEquals("salió 9:40 · decide tú", PaseConPuerta.detalle(a("t", EstadoEnPuerta.SALIO)))
        assertEquals("entró 10:05", PaseConPuerta.detalle(a("z", EstadoEnPuerta.DENTRO).copy(horaEntrada = "10:05")))
    }

    @Test
    fun `cuenta, aviso e iniciales`() {
        assertEquals("1 falta · 0 retardos", PaseConPuerta.cuenta(listOf(EstadoClase.FALTA, EstadoClase.PRESENTE, null)))
        assertEquals("Pase guardado: todos presentes.", PaseConPuerta.avisoGuardado(listOf(a("ana", null, EstadoClase.PRESENTE))))
        assertEquals("Pase guardado: 2 faltas.", PaseConPuerta.avisoGuardado(listOf(a("a", null, EstadoClase.FALTA), a("b", null, EstadoClase.FALTA))))
        assertEquals("DR", PaseConPuerta.iniciales("Diego  Ramírez López"))
    }
}
