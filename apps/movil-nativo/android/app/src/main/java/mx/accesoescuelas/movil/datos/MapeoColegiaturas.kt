package mx.accesoescuelas.movil.datos

import mx.accesoescuelas.movil.dominio.CargoPorPagar
import mx.accesoescuelas.movil.dominio.CuentaDeLaFamilia
import mx.accesoescuelas.movil.dominio.HijoConCuenta
import mx.accesoescuelas.movil.dominio.PagoHecho

/** Del contrato del servidor al modelo de la pantalla. El dominio no conoce los DTO. */
fun EstadoDeCuentaDto.aDominio(): CuentaDeLaFamilia = CuentaDeLaFamilia(
    hijos = hijos.map { h ->
        HijoConCuenta(
            alumnoId = h.alumnoId,
            nombre = h.nombre ?: "Sin nombre",
            grupo = h.grupo,
            pendientes = h.pendientes.map {
                CargoPorPagar(
                    id = it.id,
                    descripcion = it.descripcion,
                    venceEn = it.venceEn,
                    moneda = it.moneda,
                    baseCentavos = it.baseCentavos,
                    descuentoCentavos = it.descuentoCentavos,
                    recargoCentavos = it.recargoCentavos,
                    totalCentavos = it.totalCentavos,
                    vencido = it.vencido,
                )
            },
            pagados = h.pagados.map { PagoHecho(it.id, it.descripcion, it.pagadoEn, it.montoCentavos) },
        )
    },
    totalHoyCentavos = totalHoyCentavos,
    vencidoCentavos = vencidoCentavos,
    mediosEnLinea = mediosEnLinea.filter { it == "STRIPE" || it == "MERCADOPAGO" },
)
