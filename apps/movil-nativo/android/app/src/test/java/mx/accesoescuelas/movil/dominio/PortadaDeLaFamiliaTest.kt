package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** La portada «Hoy» de la familia. Los mismos casos en `PortadaDeLaFamiliaTests.swift`. */
class PortadaDeLaFamiliaTest {
    private fun acumulado(faltas: Int) = AcumuladoDelHijo(
        alumnoId = "a", nombre = "Mateo Flores", nivel = "PRIMARIA", grupoId = "g", grupoNombre = "3o A",
        periodoNombre = "Bimestre 2", periodoClave = "B2", diasHabiles = 40, presentes = 40 - faltas,
        faltas = faltas, faltasJustificadas = 0, retardos = 0, faltasTipicasDelGrupo = null,
    )

    @Test
    fun `cuenta cuantos hijos ya entraron, sin contar a quien solo tiene salida`() {
        val estados = listOf(
            EstadoDelDia.Entro("7:42 a.m.", Puntualidad.PUNTUAL, horaObservada = true),
            EstadoDelDia.Entro("8:10 a.m.", Puntualidad.RETARDO, horaObservada = true, salida = "1:30 p.m."),
            EstadoDelDia.SoloSalida("1:30 p.m."),
            EstadoDelDia.Esperando("8:00 a.m."),
            EstadoDelDia.SinEntrada,
        )
        assertEquals(2, PortadaDeLaFamilia.entraron(estados))
        assertEquals(0, PortadaDeLaFamilia.entraron(emptyList()))
        assertEquals("2 de 5", PortadaDeLaFamilia.entraronDeTodos(2, 5))
    }

    @Test
    fun `los dias sin entrada no inventan ceros y el renglon compacto los dice`() {
        assertNull(PortadaDeLaFamilia.diasSinEntrada(null))
        assertEquals("Sin datos del periodo todavía", PortadaDeLaFamilia.renglonCompacto(null))
        assertEquals("Entró todos los días", PortadaDeLaFamilia.renglonCompacto(acumulado(0)))
        assertEquals("1 día sin entrada", PortadaDeLaFamilia.renglonCompacto(acumulado(1)))
        assertEquals("3 días sin entrada", PortadaDeLaFamilia.renglonCompacto(acumulado(3)))
    }

    @Test
    fun `la pastilla solo habla del torniquete`() {
        assertNull(PortadaDeLaFamilia.pastilla(EstadoDelDia.FinDeSemana))
        assertEquals("Aún no entra" to TonoDeEntrada.NEUTRO, PortadaDeLaFamilia.pastilla(EstadoDelDia.Esperando("8:00 a.m.")))
        assertEquals("Sin entrada" to TonoDeEntrada.DENEGADO, PortadaDeLaFamilia.pastilla(EstadoDelDia.SinEntrada))
        assertEquals(
            "Entró 7:42 a.m." to TonoDeEntrada.PERMITIDO,
            PortadaDeLaFamilia.pastilla(EstadoDelDia.Entro("7:42 a.m.", Puntualidad.PUNTUAL, horaObservada = true)),
        )
        // El retardo va con palabras, no solo en ámbar.
        assertEquals(
            "Entró tarde 8:12 a.m." to TonoDeEntrada.RETARDO,
            PortadaDeLaFamilia.pastilla(EstadoDelDia.Entro("8:12 a.m.", Puntualidad.RETARDO, horaObservada = true)),
        )
        // A mano no se imprime la hora: nadie la observó.
        assertEquals(
            "Entró" to TonoDeEntrada.NEUTRO,
            PortadaDeLaFamilia.pastilla(EstadoDelDia.Entro("10:35 a.m.", Puntualidad.SIN_JUZGAR, horaObservada = false)),
        )
    }

    @Test
    fun `la deuda dice cuanto y cuantos vencidos`() {
        fun cargo(id: String, vence: String, total: Long, vencido: Boolean) =
            CargoPorPagar(id, "Colegiatura $id", vence, "MXN", total, 0, 0, total, vencido)
        val cuenta = CuentaDeLaFamilia(
            hijos = listOf(
                HijoConCuenta("a", "Mateo Flores", "3o A", listOf(cargo("dic", "2026-12-05", 488_000, true), cargo("ene", "2027-01-05", 488_000, false)), emptyList()),
            ),
            totalHoyCentavos = 976_000,
            vencidoCentavos = 488_000,
            mediosEnLinea = emptyList(),
        )
        val d = PortadaDeLaFamilia.deuda(cuenta)!!
        assertEquals(1, d.vencidos)
        assertEquals("dic", d.masViejo!!.id)
        assertEquals("Mateo", d.hijoDelMasViejo)
        assertEquals("$9,760", PortadaDeLaFamilia.pesosCortos(d.totalCentavos))
        assertEquals("por pagar · 1 vencido", PortadaDeLaFamilia.textoDeuda(d))
        assertNull(PortadaDeLaFamilia.deuda(null))
    }

    @Test
    fun `mientras no entra dice a que hora es su entrada, solo si hay hora`() {
        assertEquals("Su entrada es a las 8:00 a.m.", PortadaDeLaFamilia.lineaDeEntrada(EstadoDelDia.Esperando("8:00 a.m.")))
        assertNull(PortadaDeLaFamilia.lineaDeEntrada(EstadoDelDia.Esperando(null)))
        assertNull(PortadaDeLaFamilia.lineaDeEntrada(EstadoDelDia.SinEntrada))
    }
}
