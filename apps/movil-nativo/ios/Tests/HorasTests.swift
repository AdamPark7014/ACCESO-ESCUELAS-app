import XCTest
@testable import MiColegio

/// Las mismas pruebas que `packages/dominio/src/horas.spec.ts`.
final class HorasTests: XCTestCase {
    func testSinCeroInicial() {
        XCTAssertEqual(Horas.sinCero("08:05"), "8:05")
        XCTAssertEqual(Horas.sinCero("00:30"), "0:30")
        XCTAssertEqual(Horas.sinCero("13:00"), "13:00")
        XCTAssertEqual(Horas.sinCero("08:00:00"), "8:00:00")
        // Como `\d` en Kotlin: solo dígitos ASCII cuentan.
        XCTAssertEqual(Horas.sinCero("0٣:00"), "0٣:00")
    }

    func testRangoConRaya() {
        XCTAssertEqual(Horas.rango("08:00", "09:30"), "8:00–9:30")
        XCTAssertEqual(Horas.rango("12:00", "13:30"), "12:00–13:30")
    }
}
