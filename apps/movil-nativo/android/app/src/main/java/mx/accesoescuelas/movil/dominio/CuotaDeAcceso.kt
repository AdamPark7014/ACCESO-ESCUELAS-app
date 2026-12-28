package mx.accesoescuelas.movil.dominio

/**
 * La cuota de acceso: lo que la familia paga por la plataforma, un cargo por hijo y por ciclo escolar.
 *
 * Se junta con las colegiaturas en un solo estado de cuenta, porque para un papá es una sola pregunta: «¿cuánto debo?».
 * Leer solo las colegiaturas decía «Al corriente» a quien debía la cuota. Lo que no se junta es el cobro: cada una
 * entra a una cuenta distinta, así que la cuota lleva su propio botón y nunca se suma a los cargos elegidos.
 *
 * Espejo en iOS: `Dominio/CuotaDeAcceso.swift`. En la web: `cargosDeCuota` en `familia/_piezas/cargos.ts`.
 */

/** Una cuota sin pagar. No tiene fecha de vencimiento: el servidor solo dice si ya venció. */
data class CuotaPorPagar(
    val id: String,
    val descripcion: String,
    val totalCentavos: Long,
    val vencido: Boolean,
)

/** Una cuota tal como llega del servidor, pagada o no. */
data class CuotaDelHijo(
    val id: String,
    val alumnoId: String,
    val alumno: String,
    val descripcion: String,
    val montoCentavos: Long,
    /** `PENDIENTE`, `VENCIDO` o `PAGADO`. */
    val estado: String,
    val pagadoEn: String?,
)

object CuotaDeAcceso {

    private val PENDIENTES = setOf("PENDIENTE", "VENCIDO")

    /** El estado de cuenta con la cuota de cada hijo. Un hijo que solo tiene cuota también sale. */
    fun unir(cuenta: CuentaDeLaFamilia, cuotas: List<CuotaDelHijo>, medios: List<String>): CuentaDeLaFamilia {
        val porHijo = cuotas.groupBy { it.alumnoId }
        val conocidos = cuenta.hijos.map { it.alumnoId }.toSet()
        val nuevos = porHijo.filterKeys { it !in conocidos }
            .map { (id, suyas) -> HijoConCuenta(id, suyas.first().alumno, null, emptyList(), emptyList()) }
        val porPagar = cuotas.filter { it.estado in PENDIENTES }
        return cuenta.copy(
            hijos = (cuenta.hijos + nuevos).map { h ->
                val suyas = porHijo[h.alumnoId].orEmpty()
                h.copy(
                    cuotas = suyas.filter { it.estado in PENDIENTES }
                        .map { CuotaPorPagar(it.id, it.descripcion, it.montoCentavos, it.estado == "VENCIDO") },
                    // Lo pagado va junto, lo más reciente arriba: la pantalla solo enseña los últimos.
                    pagados = (h.pagados + suyas.filter { it.estado == "PAGADO" }
                        .map { PagoHecho(it.id, it.descripcion, it.pagadoEn, it.montoCentavos) })
                        .sortedByDescending { it.pagadoEn.orEmpty() },
                )
            },
            totalHoyCentavos = cuenta.totalHoyCentavos + porPagar.sumOf { it.montoCentavos },
            vencidoCentavos = cuenta.vencidoCentavos + porPagar.filter { it.estado == "VENCIDO" }.sumOf { it.montoCentavos },
            mediosDeCuota = medios,
        )
    }

    fun buscar(cuenta: CuentaDeLaFamilia, id: String): CuotaPorPagar? =
        cuenta.hijos.firstNotNullOfOrNull { h -> h.cuotas.firstOrNull { it.id == id } }
}
