import XCTest
@testable import MiColegio

/// La cuota de acceso en el estado de cuenta: los mismos casos que `CuotaDeAccesoTest.kt`.
final class CuotaDeAccesoTests: XCTestCase {

    private func cuota(_ id: String, _ alumno: String, _ estado: String, pagadoEn: String? = nil) -> CuotaDelHijo {
        CuotaDelHijo(id: id, alumnoId: alumno, alumno: "Ana Ruiz", descripcion: "Cuota de acceso 2026-2027",
                     montoCentavos: 20_000, estado: estado, pagadoEn: pagadoEn)
    }

    private let colegiatura = CargoPorPagar(
        id: "c1", descripcion: "Colegiatura diciembre", venceEn: "2026-12-10T05:59:59.000Z", moneda: "MXN",
        baseCentavos: 485_000, descuentoCentavos: 0, recargoCentavos: 0, totalCentavos: 485_000, vencido: true
    )

    private func cuenta(pendientes: [CargoPorPagar] = [], pagados: [PagoHecho] = []) -> CuentaDeLaFamilia {
        let total = pendientes.reduce(Int64(0)) { $0 + $1.totalCentavos }
        return CuentaDeLaFamilia(
            hijos: [HijoConCuenta(alumnoId: "a1", nombre: "Ana Ruiz", grupo: "3-A", pendientes: pendientes, pagados: pagados)],
            totalHoyCentavos: total, vencidoCentavos: total, mediosEnLinea: []
        )
    }

    func testQuienSoloDebeLaCuotaNoSaleAlCorriente() {
        let c = CuotaDeAcceso.unir(cuenta(), cuotas: [cuota("q1", "a1", "PENDIENTE")], medios: ["STRIPE"])
        XCTAssertEqual(c.totalHoyCentavos, 20_000)
        XCTAssertEqual(c.vencidoCentavos, 0)
        XCTAssertTrue(c.hijos[0].debeAlgo)
        XCTAssertEqual(PortadaDeLaFamilia.textoDeuda(PortadaDeLaFamilia.deuda(c)!), "por pagar")
    }

    func testLaCuotaSeSumaALaDeudaPeroNuncaALosCargosElegidos() {
        let c = CuotaDeAcceso.unir(cuenta(pendientes: [colegiatura]), cuotas: [cuota("q1", "a1", "VENCIDO")], medios: ["STRIPE"])
        XCTAssertEqual(c.totalHoyCentavos, 505_000)
        XCTAssertEqual(c.vencidoCentavos, 505_000)
        XCTAssertEqual(Colegiaturas.seleccionInicial(c), ["c1"])
        XCTAssertEqual(Colegiaturas.totalElegido(c, ["c1", "q1"]), 485_000)
        XCTAssertEqual(PortadaDeLaFamilia.deuda(c)?.vencidos, 2)
        XCTAssertEqual(PortadaDeLaFamilia.deuda(c)?.masViejo?.id, "c1")
    }

    func testLaCuotaPagadaPasaALoPagadoLoMasRecienteArriba() {
        let antes = PagoHecho(id: "p1", descripcion: "Colegiatura noviembre", pagadoEn: "2026-11-05T16:30:00.000Z", montoCentavos: 485_000)
        let c = CuotaDeAcceso.unir(cuenta(pagados: [antes]), cuotas: [cuota("q1", "a1", "PAGADO", pagadoEn: "2026-12-28T16:30:00.000Z")], medios: [])
        XCTAssertEqual(c.totalHoyCentavos, 0)
        XCTAssertFalse(c.hijos[0].debeAlgo)
        XCTAssertEqual(c.hijos[0].pagados.map { $0.id }, ["q1", "p1"])
    }

    func testUnHijoQueSoloTieneCuotaTambienSale() {
        let c = CuotaDeAcceso.unir(cuenta(), cuotas: [cuota("q2", "a2", "PENDIENTE")], medios: ["STRIPE"])
        XCTAssertEqual(c.hijos.map { $0.alumnoId }, ["a1", "a2"])
        XCTAssertEqual(Colegiaturas.conPendientesPrimero(c.hijos).map { $0.alumnoId }, ["a2", "a1"])
        XCTAssertEqual(CuotaDeAcceso.buscar(c, id: "q2")?.id, "q2")
        XCTAssertNil(CuotaDeAcceso.buscar(c, id: "otra"))
    }
}
