package mx.accesoescuelas.movil.dominio

import mx.accesoescuelas.movil.datos.HijoConSuDia
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

/** La portada «Hoy» de la familia. Los mismos casos en `PortadaDeLaFamiliaTests.swift`. */
class PortadaDeLaFamiliaTest {
    private val zona = ZoneId.of("America/Mexico_City")

    // Martes 8 de diciembre de 2026.
    private val martes = LocalDate.of(2026, 12, 8)

    private fun t(id: String, grupo: GrupoTarea, vence: String?, seAcepta: Boolean = true, curso: String = "Ciencias") =
        TareaQueSigue(
            tareaId = id, titulo = "Tarea $id", curso = curso, venceEn = vence, grupo = grupo,
            seAcepta = seAcepta, aceptaHasta = null, devuelta = false, tipoEntrega = "ARCHIVO", enPapel = false,
            esCuestionario = false, minutosCuestionario = null, intentosUsados = 0, restantes = null, observacion = null,
        )

    private fun clases(vararg p: TareaQueSigue, promedios: List<Double?> = emptyList()) =
        ClasesDelAlumno(p.toList(), emptyList(), "Bimestre 2", promedios.mapIndexed { i, n -> PromedioMateria("M$i", n) })

    private fun hijo(id: String, nombre: String) = HijoConSuDia(id, nombre, "3o A", "PRIMARIA", emptyList(), "08:00")

    @Test
    fun `el promedio es la media de las materias con nota, con un decimal`() {
        assertEquals(86.7, PortadaDeLaFamilia.promedio(clases(promedios = listOf(90.0, null, 85.0, 85.0)))!!, 0.0001)
        assertNull(PortadaDeLaFamilia.promedio(clases(promedios = listOf(null))))
        assertNull(PortadaDeLaFamilia.promedio(null))
        assertEquals("86.7", PortadaDeLaFamilia.numero(86.7))
        assertEquals("90", PortadaDeLaFamilia.numero(90.0))
    }

    @Test
    fun `por entregar no cuenta lo cerrado ni lo que no tiene fecha`() {
        val c = clases(
            t("1", GrupoTarea.VENCIDA, "2026-12-04T05:59:00Z", seAcepta = false),
            t("2", GrupoTarea.VENCIDA, "2026-12-07T05:59:00Z"),
            t("3", GrupoTarea.HOY, "2026-12-09T05:59:00Z"),
            t("4", GrupoTarea.SIN_FECHA, null),
        )
        assertEquals(listOf("2", "3"), PortadaDeLaFamilia.porEntregar(c)!!.map { it.tareaId })
        assertNull(PortadaDeLaFamilia.porEntregar(null))
    }

    @Test
    fun `el plazo se lee en la zona del colegio`() {
        // 05:59 UTC del jueves 10 = 23:59 del miércoles 9 en Ciudad de México.
        assertEquals(LocalDate.of(2026, 12, 9), PortadaDeLaFamilia.diaEnZona("2026-12-10T05:59:00Z", zona))
        assertEquals(LocalDate.of(2026, 12, 10), PortadaDeLaFamilia.diaEnZona("2026-12-10", zona))
        assertNull(PortadaDeLaFamilia.diaEnZona("mañana", zona))
    }

    @Test
    fun `lo siguiente dice el dia y la tarea`() {
        val c = clases(t("9", GrupoTarea.PRONTO, "2026-12-11T05:59:00Z"))
        assertEquals("Jueves" to "Tarea 9 · Ciencias", PortadaDeLaFamilia.loSiguiente(c, martes, zona))
        assertEquals("Atrasada" to "Tarea 2 · Ciencias", PortadaDeLaFamilia.loSiguiente(clases(t("2", GrupoTarea.VENCIDA, "2026-12-07T05:59:00Z")), martes, zona))
        assertNull(PortadaDeLaFamilia.loSiguiente(clases(), martes, zona))
        assertEquals("Hoy", PortadaDeLaFamilia.cuandoEs(martes, martes))
        assertEquals("Mañana", PortadaDeLaFamilia.cuandoEs(martes.plusDays(1), martes))
        assertEquals("Martes 15", PortadaDeLaFamilia.cuandoEs(martes.plusDays(7), martes))
    }

    @Test
    fun `el total de entregas no inventa ceros`() {
        val hijos = listOf(hijo("a", "Mateo Flores"), hijo("b", "Valeria Flores"))
        assertNull(PortadaDeLaFamilia.totalPorEntregar(hijos, null))
        assertNull(PortadaDeLaFamilia.totalPorEntregar(hijos, mapOf("a" to ResumenDelHijo(null, null))))
        val r = mapOf(
            "a" to ResumenDelHijo(clases(t("1", GrupoTarea.HOY, "2026-12-09T05:59:00Z")), null),
            "b" to ResumenDelHijo(clases(t("2", GrupoTarea.PRONTO, "2026-12-08T05:59:00Z"), t("3", GrupoTarea.PRONTO, null)), null),
        )
        assertEquals(3, PortadaDeLaFamilia.totalPorEntregar(hijos, r))
        // Lo más urgente primero y con el nombre de pila.
        assertEquals(listOf("Valeria", "Mateo", "Valeria"), PortadaDeLaFamilia.entregables(hijos, r, zona).map { it.hijo })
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
