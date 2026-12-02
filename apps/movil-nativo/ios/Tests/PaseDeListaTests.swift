import XCTest
@testable import MiColegio

/// El pase de lista del maestro en iOS: los mismos casos que `PaseDeListaTest.kt`.
final class PaseDeListaTests: XCTestCase {

    private func paso(_ id: String, _ clas: String?, origen: String? = nil, sentido: String = "ENTRADA") -> PasoDelAlumno {
        PasoDelAlumno(alumnoId: id, ocurrioEn: "2026-12-02T14:00:00Z", sentido: sentido, clasificacion: clas, origen: origen)
    }

    func testUnRetardoNoEsUnaFaltaYUnaEntradaSinJuzgarNoEsPresente() {
        XCTAssertEqual(PaseDeLista.estado([paso("a", "RETARDO")]), .retardo)
        XCTAssertEqual(PaseDeLista.estado([]), .falta)
        XCTAssertEqual(PaseDeLista.estado([paso("a", nil)]), .sinClasificar)
        XCTAssertEqual(PaseDeLista.etiqueta(.falta), "Sin registro")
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

    func testUnGrupoCalladoNoEsLoMismoQueCeroPresentes() {
        func grupo(_ id: String, _ pasos: [PasoDelAlumno]) -> GrupoDelMaestro {
            GrupoDelMaestro(grupoId: id, nombre: id, materias: [],
                            alumnos: PaseDeLista.lista((1...6).map { (id: "\(id)\($0)", nombre: "Al \($0)") }, pasos))
        }
        let callado = grupo("A", [])
        XCTAssertEqual(PaseDeLista.lector([callado]), .sinSenal)
        XCTAssertEqual(PaseDeLista.lector([callado, grupo("B", [paso("B1", "ENTRADA")]), grupo("C", [paso("C1", "NINGUNA")])]),
                       .callados(["A"]))
    }

    func testLoMasAtrasadoPrimeroYTextosEnSingular() {
        let c = PaseDeLista.colaPorCalificar([
            TareaPorCalificar(tareaId: "1", titulo: "B", curso: "M", grupo: nil, porCalificar: 2, venceEn: "2026-12-05T00:00:00Z"),
            TareaPorCalificar(tareaId: "2", titulo: "A", curso: "M", grupo: nil, porCalificar: 1, venceEn: "2026-11-20T00:00:00Z"),
            TareaPorCalificar(tareaId: "3", titulo: "C", curso: "M", grupo: nil, porCalificar: 3, venceEn: nil),
            TareaPorCalificar(tareaId: "4", titulo: "D", curso: "M", grupo: nil, porCalificar: 0, venceEn: "2026-11-01T00:00:00Z"),
        ])
        XCTAssertEqual(c.map { $0.tareaId }, ["2", "1", "3"])
        XCTAssertEqual(PaseDeLista.textoResultado(creados: 1, yaTenian: 0), "1 alumno marcado como presente.")
    }

    func testElMotivoPideAlMenosTresLetras() {
        XCTAssertFalse(PaseDeLista.motivoValido("  ok "))
        XCTAssertTrue(PaseDeLista.motivoValido("Lector apagado"))
    }
}
