import XCTest
@testable import MiColegio

/// «Mis calificaciones» y «Mis avisos» en iOS: los mismos casos que `MisCalificacionesTest.kt` (A-03, A-01).
final class MisCalificacionesTests: XCTestCase {

    private func tarea(_ id: String, _ estado: EstadoDeTarea, nota: Double? = nil) -> TareaConNota {
        TareaConNota(tareaId: id, titulo: "Tarea \(id)", categoria: nil, venceEn: nil, puntos: nil,
                     estado: estado, calificacion: nota, observacion: nil)
    }

    private func materia(_ nombre: String, _ total: Double?, _ tareas: [TareaConNota] = []) -> MateriaConNotas {
        MateriaConNotas(cursoId: "c-\(nombre)", curso: nombre, total: total, tareas: tareas)
    }

    func testUnEstadoDesconocidoSeTrataComoPendienteYNoTumbaLaPantalla() {
        XCTAssertEqual(EstadoDeTarea.de("CALIFICADA"), .calificada)
        XCTAssertEqual(EstadoDeTarea.de("ALGO_NUEVO"), .pendiente)
    }

    func testCadaEstadoTieneElMismoTextoQueLaWeb() {
        XCTAssertEqual(Notas.etiqueta(.calificada), "Calificada")
        XCTAssertEqual(Notas.etiqueta(.porCalificar), "Entregada · por calificar")
        XCTAssertEqual(Notas.etiqueta(.devuelta), "Devuelta para corregir")
        XCTAssertEqual(Notas.etiqueta(.sinEntregar), "Sin entregar · cuenta 0")
        XCTAssertEqual(Notas.etiqueta(.conProrroga), "Con prórroga")
    }

    func testSoloLoDevueltoOSinEntregarPideAtencion() {
        XCTAssertTrue(Notas.pideAtencion(.devuelta))
        XCTAssertTrue(Notas.pideAtencion(.sinEntregar))
        XCTAssertFalse(Notas.pideAtencion(.calificada))
        XCTAssertFalse(Notas.pideAtencion(.pendiente))
    }

    func testElPromedioGeneralEsElDeLasMateriasConNotaYNoCuentaLasVacias() {
        let m = [materia("Mate", 88.5), materia("Español", 92), materia("EF", nil)]
        XCTAssertEqual(Notas.promedioGeneral(m)!, 90.3, accuracy: 0.0001)
        XCTAssertNil(Notas.promedioGeneral([materia("EF", nil)]))
        XCTAssertNil(Notas.promedioGeneral([]))
    }

    func testElPromedioGeneralDaLoMismoQueMisClasesConLasMismasMaterias() {
        let misClases = [PromedioMateria(cursoId: "c1", curso: "Mate", total: 88.5), PromedioMateria(cursoId: "c2", curso: "Español", total: 92)]
        let notas = [materia("Mate", 88.5), materia("Español", 92)]
        XCTAssertEqual(MisClases.promedioGeneral(misClases), Notas.promedioGeneral(notas))
    }

    func testCuentaLasTareasPorEstadoDeTodasLasMaterias() {
        let m = [
            materia("A", 80, [tarea("1", .calificada, nota: 80), tarea("2", .porCalificar)]),
            materia("B", 0, [tarea("3", .sinEntregar), tarea("4", .devuelta)]),
        ]
        let c = Notas.contar(m)
        XCTAssertEqual(c[.calificada], 1)
        XCTAssertEqual(c[.sinEntregar], 1)
        XCTAssertEqual(c[.exenta], 0)
        XCTAssertEqual(Notas.porCalificar(c), 2)
    }

    private func aviso(_ id: String, leida: String? = nil, creado: String = "2026-12-05T10:00:00Z", destino: String? = nil) -> AvisoDelPortal {
        AvisoDelPortal(id: id, tipo: "TAREA", titulo: "t", cuerpo: "c", canal: "INAPP", alumnoId: nil,
                       leidaEn: leida, creadoEn: creado, destinoTipo: destino)
    }

    func testLosAvisosSinLeerVanAntesQueLosLeidosYLosMasNuevosArriba() {
        let lista = [
            aviso("leido-nuevo", leida: "2026-12-05T11:00:00Z", creado: "2026-12-05T10:30:00Z"),
            aviso("pendiente-viejo", creado: "2026-12-04T10:00:00Z"),
            aviso("pendiente-nuevo", creado: "2026-12-05T10:00:00Z"),
        ]
        XCTAssertEqual(MisAvisos.ordenados(lista).map { $0.id }, ["pendiente-nuevo", "pendiente-viejo", "leido-nuevo"])
        XCTAssertEqual(MisAvisos.sinLeer(lista), 2)
    }

    func testUnAvisoLlevaALaPestanaQueExplica() {
        XCTAssertEqual(MisAvisos.destino(aviso("a", destino: "TAREA")), .clases)
        XCTAssertEqual(MisAvisos.destino(aviso("b", destino: "CALIFICACION")), .notas)
        // La boleta la abre todo nivel desde el 05-12-2026 19:59 UTC: el aviso lleva a «Mi boleta».
        XCTAssertEqual(MisAvisos.destino(aviso("c", destino: "BOLETA")), .boleta)
        XCTAssertNil(MisAvisos.destino(aviso("d")))
    }

    func testMarcarLeidoSoloTocaAlAvisoPedidoYNoPisaLaHoraDeUnoYaLeido() {
        let nuevo = aviso("a")
        XCTAssertEqual(MisAvisos.marcado(nuevo, id: "a", en: "2026-12-05T12:00:00Z").leidaEn, "2026-12-05T12:00:00Z")
        XCTAssertNil(MisAvisos.marcado(nuevo, id: "otro", en: "2026-12-05T12:00:00Z").leidaEn)
        let leido = aviso("b", leida: "2026-12-05T09:00:00Z")
        XCTAssertEqual(MisAvisos.marcado(leido, id: "b", en: "2026-12-05T12:00:00Z").leidaEn, "2026-12-05T09:00:00Z")
    }
}
