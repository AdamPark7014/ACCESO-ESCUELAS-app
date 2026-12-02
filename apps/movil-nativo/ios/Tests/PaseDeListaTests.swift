import XCTest
@testable import MiColegio

/// El pase de lista del maestro en iOS: los mismos casos que `PaseDeListaTest.kt`.
final class PaseDeListaTests: XCTestCase {

    private func paso(_ id: String, _ clas: String?, origen: String? = nil, sentido: String = "ENTRADA") -> PasoDelAlumno {
        PasoDelAlumno(alumnoId: id, ocurrioEn: "2026-12-02T14:00:00Z", sentido: sentido, clasificacion: clas, origen: origen)
    }

    func testUnRetardoNoEsUnaFalta() {
        XCTAssertEqual(PaseDeLista.estado([paso("a", "RETARDO")]), .retardo)
        XCTAssertEqual(PaseDeLista.estado([]), .falta)
    }

    func testUnPasoAManoNoSeVuelveAMarcar() {
        let l = PaseDeLista.lista([(id: "a", nombre: "Ana")], [paso("a", nil, origen: "MANUAL")])
        XCTAssertEqual(l[0].estado, .marcadoAMano)
        XCTAssertFalse(l[0].marcable)
    }

    func testSoloSeOfreceMarcarAQuienFaltaOElLectorDescarto() {
        let l = PaseDeLista.lista(
            [(id: "a", nombre: "Ana"), (id: "b", nombre: "Beto"), (id: "c", nombre: "Carla"), (id: "d", nombre: "Dani")],
            [paso("b", "ENTRADA"), paso("c", "NINGUNA"), paso("d", nil, sentido: "SALIDA")]
        )
        let porId = Dictionary(uniqueKeysWithValues: l.map { ($0.alumnoId, $0) })
        XCTAssertTrue(porId["a"]!.marcable)
        XCTAssertFalse(porId["b"]!.marcable)
        XCTAssertTrue(porId["c"]!.marcable)
        XCTAssertEqual(porId["d"]!.estado, .sinEntrada)
        XCTAssertEqual(l.first?.alumnoId, "a")
    }

    func testElMotivoPideAlMenosTresLetras() {
        XCTAssertFalse(PaseDeLista.motivoValido("  ok "))
        XCTAssertTrue(PaseDeLista.motivoValido("Lector apagado"))
    }
}
