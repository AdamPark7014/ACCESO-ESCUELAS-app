package mx.accesoescuelas.movil.datos

import mx.accesoescuelas.movil.dominio.CargoPorPagar
import mx.accesoescuelas.movil.dominio.CuentaDeLaFamilia
import mx.accesoescuelas.movil.dominio.CuotaDeAcceso
import mx.accesoescuelas.movil.dominio.CuotaDelHijo
import mx.accesoescuelas.movil.dominio.HijoConCuenta
import mx.accesoescuelas.movil.dominio.PagoHecho

/** Las que la app sabe abrir. */
private val PASARELAS = setOf("STRIPE", "MERCADOPAGO")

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
    mediosEnLinea = mediosEnLinea.filter { it in PASARELAS },
)

/** Las colegiaturas y la cuota de acceso, en un solo estado de cuenta. */
fun CuentaDeLaFamilia.conCuota(c: CuotaDeLaFamiliaDto): CuentaDeLaFamilia = CuotaDeAcceso.unir(
    cuenta = this,
    cuotas = c.cargos.map {
        CuotaDelHijo(it.id, it.alumnoId, it.alumno ?: "Sin nombre", it.descripcion, it.montoCentavos, it.estado, it.pagadoEn)
    },
    medios = c.mediosEnLinea.filter { it in PASARELAS },
)
