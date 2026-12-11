import XCTest
@testable import MiColegio

/// La lista de entradas del maestro y su pase a mano en iOS: los mismos casos que `PaseDeListaTest.kt`.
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

    func testUnPasoAManoCuentaComoAsistenciaNuncaComoPuntualidad() {
        let l = PaseDeLista.lista([(id: "a", nombre: "Ana")], [paso("a", nil, origen: "MANUAL")])
        XCTAssertEqual(l[0].estado, .marcadoAMano)
        XCTAssertEqual(PaseDeLista.etiqueta(.marcadoAMano), "Entrada a mano")
        XCTAssertEqual(PaseDeLista.etiqueta(.retardo), "Entró tarde")
    }

    func testQuienFaltaVaPrimeroYUnaSalidaSinEntradaSeDice() {
        let l = PaseDeLista.lista(
            [(id: "a", nombre: "Ana"), (id: "b", nombre: "Beto"), (id: "c", nombre: "Carla"), (id: "d", nombre: "Dani")],
            [paso("b", "ENTRADA"), paso("c", "NINGUNA"), paso("d", nil, sentido: "SALIDA")]
        )
        let porId = Dictionary(uniqueKeysWithValues: l.map { ($0.alumnoId, $0) })
        XCTAssertEqual(porId["a"]!.estado, .falta)
        XCTAssertEqual(porId["b"]!.estado, .presente)
        XCTAssertEqual(porId["c"]!.estado, .descartado)
        XCTAssertEqual(porId["d"]!.estado, .sinEntrada)
        XCTAssertEqual(l.first?.alumnoId, "a")
    }

    func testLosNombresSeOrdenanEnEspanol() {
        let l = PaseDeLista.lista([(id: "z", nombre: "Zoe"), (id: "a", nombre: "Álvaro"), (id: "o", nombre: "óscar")], [])
        XCTAssertEqual(l.map { $0.nombre }, ["Álvaro", "óscar", "Zoe"])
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

    func testLosGruposSeOrdenanPorNombre() {
        let gs = ["Beta", "alfa", "Álamo"].map { GrupoDelMaestro(grupoId: $0, nombre: $0, materias: [], alumnos: []) }
        XCTAssertEqual(PaseDeLista.ordenarPorNombre(gs).map { $0.nombre }, ["Álamo", "alfa", "Beta"])
    }

    func testSoloSeOfreceMarcarPresenteAQuienNoTienePasoOAQuienElLectorDescarto() {
        XCTAssertTrue(PaseDeLista.sePuedeMarcar(.falta))
        XCTAssertTrue(PaseDeLista.sePuedeMarcar(.descartado))
        for e in [EstadoEnLista.retardo, .presente, .sinClasificar, .marcadoAMano, .sinEntrada] {
            XCTAssertFalse(PaseDeLista.sePuedeMarcar(e), "\(e)")
        }
    }

    func testQuienYaSeMarcoAManoDejaDeOfrecerseYCuentaComoPresenteEnSuGrupo() {
        let g = GrupoDelMaestro(
            grupoId: "g", nombre: "3o A", materias: [],
            alumnos: PaseDeLista.lista([(id: "a", nombre: "Ana"), (id: "b", nombre: "Beto")], [paso("a", nil, origen: "MANUAL")])
        )
        XCTAssertEqual(g.presentes, 1)
        XCTAssertFalse(PaseDeLista.sePuedeMarcar(g.alumnos.first { $0.alumnoId == "a" }!.estado))
        XCTAssertTrue(PaseDeLista.sePuedeMarcar(g.alumnos.first { $0.alumnoId == "b" }!.estado))
        XCTAssertEqual(PortadaDelMaestro.sinEntrar(JornadaDelMaestro(fecha: "2026-12-11", grupos: [g])), 1)
    }

    func testElMotivoPideAlMenosTresLetrasSinContarEspacios() {
        XCTAssertFalse(PaseDeLista.motivoValido(""))
        XCTAssertFalse(PaseDeLista.motivoValido("  x "))
        XCTAssertTrue(PaseDeLista.motivoValido("lector"))
    }

    func testLoQueSeLeDiceAlMaestroTrasMarcarAMano() {
        XCTAssertEqual(PaseDeLista.textoDeResultado(nombre: "Ana", ResultadoDelPase(creados: 1, yaTenian: 0, familiasAvisadas: 1)),
                       "Ana quedó presente. Se avisó a su familia.")
        XCTAssertEqual(PaseDeLista.textoDeResultado(nombre: "Ana", ResultadoDelPase(creados: 1, yaTenian: 0, familiasAvisadas: 0)),
                       "Ana quedó presente.")
        XCTAssertEqual(PaseDeLista.textoDeResultado(nombre: "Ana", ResultadoDelPase(creados: 0, yaTenian: 1, familiasAvisadas: 0)),
                       "Ana ya tenía registro de hoy: no se duplicó.")
        XCTAssertEqual(PaseDeLista.textoDeResultado(nombre: "Ana", ResultadoDelPase(creados: 0, yaTenian: 0, familiasAvisadas: 0)),
                       "No se registró a Ana.")
    }
}
