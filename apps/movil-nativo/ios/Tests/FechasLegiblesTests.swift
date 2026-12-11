import XCTest
@testable import MiColegio

/// Las fechas como las dice una persona. Los mismos casos que `FechasLegiblesTest.kt`.
final class FechasLegiblesTests: XCTestCase {

    private let mexico = TimeZone(identifier: "America/Mexico_City")!

    func testUnaFechaCortaEsDiaYMes() {
        XCTAssertEqual(FechasLegibles.corta("2026-12-08"), "8 dic")
        XCTAssertEqual(FechasLegibles.corta("2027-01-01"), "1 ene")
        XCTAssertEqual(FechasLegibles.corta("2026-12-08T10:00:00.000Z"), "8 dic")
    }

    func testElAnioSoloSaleCuandoEsOtro() {
        XCTAssertEqual(FechasLegibles.corta("2026-12-08", hoy: "2026-12-11"), "8 dic")
        XCTAssertEqual(FechasLegibles.corta("2025-12-08", hoy: "2026-12-11"), "8 dic 2025")
    }

    func testUnaFechaQueNoSeEntiendeSeDevuelveTalCual() {
        XCTAssertEqual(FechasLegibles.corta("pronto"), "pronto")
    }

    func testLosRangosSeAcortanCuandoComparteMes() {
        XCTAssertEqual(FechasLegibles.rango("2026-12-08", "2026-12-08"), "8 dic")
        XCTAssertEqual(FechasLegibles.rango("2026-12-08", "2026-12-10"), "8 al 10 dic")
        XCTAssertEqual(FechasLegibles.rango("2026-11-30", "2026-12-02"), "30 nov al 2 dic")
        XCTAssertEqual(FechasLegibles.rango("a", "b"), "a al b")
    }

    func testElDiaDelColegioNoEsElDiaEnUTC() {
        XCTAssertEqual(FechasLegibles.diaEscolar("2026-12-12T03:30:00.000Z", zona: mexico), "2026-12-11")
        XCTAssertEqual(FechasLegibles.diaEscolar("2026-12-12T03:30:00.000Z", zona: TimeZone(identifier: "UTC")!), "2026-12-12")
        XCTAssertNil(FechasLegibles.diaEscolar("nada", zona: mexico))
    }

    func testCuandoDiceHoyAyerOLaFechaConLaHoraDelColegio() {
        let ahora = RelojEscolar.instante("2026-12-11T18:00:00Z")!
        XCTAssertEqual(FechasLegibles.cuando("2026-12-11T13:42:00.000Z", zona: mexico, ahora: ahora), "Hoy · 7:42 a.m.")
        XCTAssertEqual(FechasLegibles.cuando("2026-12-10T18:00:00.000Z", zona: mexico, ahora: ahora), "Ayer · 12:00 p.m.")
        XCTAssertEqual(FechasLegibles.cuando("2026-12-03T14:00:00.000Z", zona: mexico, ahora: ahora), "3 dic · 8:00 a.m.")
    }

    func testUnDiaEnPalabras() {
        XCTAssertEqual(FechasLegibles.diaEnPalabras("2026-12-11", hoy: "2026-12-11"), "Hoy")
        XCTAssertEqual(FechasLegibles.diaEnPalabras("2026-12-10", hoy: "2026-12-11"), "Ayer")
        XCTAssertEqual(FechasLegibles.diaEnPalabras("2026-12-05", hoy: "2026-12-11"), "5 dic")
    }

    /// El selector dibuja el día en UTC: lo que se elige es lo que se manda, sin saltos por la zona del teléfono.
    func testElSelectorDeFechasIdaYVueltaNoMueveElDia() {
        for dia in ["2026-12-11", "2026-12-31", "2027-01-01", "2026-03-08"] {
            XCTAssertEqual(FechasLegibles.isoDelSelector(FechasLegibles.fechaDelSelector(dia)), dia)
        }
        let comps = FechasLegibles.calendarioDelSelector.dateComponents([.year, .month, .day], from: FechasLegibles.fechaDelSelector("2026-12-11"))
        XCTAssertEqual(comps.year, 2026)
        XCTAssertEqual(comps.month, 12)
        XCTAssertEqual(comps.day, 11)
    }
}
