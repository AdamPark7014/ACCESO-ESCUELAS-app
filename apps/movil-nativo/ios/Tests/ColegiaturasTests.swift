import XCTest
@testable import MiColegio

/// Pagos de colegiaturas en iOS: los mismos casos que `ColegiaturasTest.kt`.
final class ColegiaturasTests: XCTestCase {

    private func cargo(_ id: String, _ total: Int64, vencido: Bool) -> CargoPorPagar {
        CargoPorPagar(
            id: id, descripcion: "Colegiatura \(id)", venceEn: "2026-12-10T05:59:59.000Z", moneda: "MXN",
            baseCentavos: total, descuentoCentavos: 0, recargoCentavos: 0, totalCentavos: total, vencido: vencido
        )
    }

    private var cuenta: CuentaDeLaFamilia {
        CuentaDeLaFamilia(
            hijos: [
                HijoConCuenta(alumnoId: "a1", nombre: "Ana Ruiz", grupo: "3-A",
                              pendientes: [cargo("c1", 485_000, vencido: true), cargo("c2", 485_000, vencido: false)], pagados: []),
                HijoConCuenta(alumnoId: "a2", nombre: "Luis Ruiz", grupo: "1-B",
                              pendientes: [cargo("c3", 562_050, vencido: true)], pagados: []),
            ],
            totalHoyCentavos: 1_047_050,
            vencidoCentavos: 1_047_050,
            mediosEnLinea: ["STRIPE", "MERCADOPAGO"]
        )
    }

    func testLoVencidoDeTodosLosHijosVieneMarcado() {
        XCTAssertEqual(Colegiaturas.seleccionInicial(cuenta), ["c1", "c3"])
    }

    func testElTotalSeSumaEnCentavosSinDescuadre() {
        XCTAssertEqual(Colegiaturas.totalElegido(cuenta, ["c1", "c3"]), 1_047_050)
        XCTAssertEqual(Colegiaturas.pesos(1_047_050), "$10,470.50")
    }

    func testLoPagadoEnCajaSaleDeLoElegido() {
        let despues = CuentaDeLaFamilia(hijos: [cuenta.hijos[0]], totalHoyCentavos: 0, vencidoCentavos: 0, mediosEnLinea: [])
        XCTAssertEqual(Colegiaturas.depurar(despues, ["c1", "c3"]), ["c1"])
    }

    func testConTarjetaNoSeCobraMenosDeDiezPesos() {
        XCTAssertNotNil(Colegiaturas.impedimento(medio: "STRIPE", totalCentavos: 999, elegidos: 1))
        XCTAssertNil(Colegiaturas.impedimento(medio: "MERCADOPAGO", totalCentavos: 999, elegidos: 1))
        XCTAssertNotNil(Colegiaturas.impedimento(medio: "STRIPE", totalCentavos: 50_000, elegidos: 0))
        XCTAssertNil(Colegiaturas.impedimento(medio: "STRIPE", totalCentavos: 50_000, elegidos: 2))
    }

    func testLosPesosSeEscribenComoEnUnRecibo() {
        XCTAssertEqual(Colegiaturas.pesos(5), "$0.05")
        XCTAssertEqual(Colegiaturas.pesos(123_456_789), "$1,234,567.89")
        XCTAssertEqual(Colegiaturas.pesos(-1_200), "-$12.00")
    }

    func testLaFechaEsLaDelColegioYNoUnDiaDeMas() {
        // Vence al terminar el 9 de diciembre en México: en UTC ya es el 10.
        XCTAssertEqual(Colegiaturas.fechaCorta("2026-12-10T05:59:59.000Z"), "9 dic 2026")
    }

    func testSoloSeAbreUnaPasarelaConocidaPorHttps() {
        XCTAssertTrue(Colegiaturas.esPasarelaValida(URL(string: "https://checkout.stripe.com/c/pay/cs_test_1")!))
        XCTAssertTrue(Colegiaturas.esPasarelaValida(URL(string: "https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=1")!))
        XCTAssertFalse(Colegiaturas.esPasarelaValida(URL(string: "http://checkout.stripe.com/x")!))
        XCTAssertFalse(Colegiaturas.esPasarelaValida(URL(string: "https://otromercadopago.com/x")!))
    }
}
