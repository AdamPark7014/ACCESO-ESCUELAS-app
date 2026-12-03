import XCTest
@testable import MiColegio

/// Horario y reportes en iOS: los mismos casos que `HorarioTest.kt`.
final class HorarioTests: XCTestCase {
    private func b(_ id: String, _ dia: Int, _ inicio: String) -> BloqueHorario {
        BloqueHorario(id: id, dia: dia, inicio: inicio, fin: "09:00", aula: "", materia: "Español", grupo: "1-A", docentes: [])
    }

    func testFinDeSemanaSoloSiHayClases() {
        XCTAssertEqual(Horario.diasVisibles([b("1", 1, "08:00")]), [1, 2, 3, 4, 5])
        XCTAssertEqual(Horario.diasVisibles([b("1", 6, "08:00")]), [1, 2, 3, 4, 5, 6])
    }

    func testClasesPorHoraYDomingoAbreEnLunes() {
        XCTAssertEqual(Horario.delDia([b("t", 1, "10:00"), b("m", 1, "07:00"), b("x", 2, "06:00")], 1).map { $0.id }, ["m", "t"])
        XCTAssertEqual(Horario.diaInicial(7, [b("1", 1, "08:00")]), 1)
        XCTAssertEqual(Horario.rango(b("1", 1, "08:00")), "8:00 a 9:00")
    }

    func testCuentaReportesSinLeer() {
        let r = ReporteDelHijo(id: "1", alumno: "Ana", tipo: "CONDUCTA", gravedad: "LEVE", ocurrioEn: "", descripcion: "", medidas: "", estado: "ABIERTA", cierre: "", enterado: false)
        let leido = ReporteDelHijo(id: "2", alumno: "Ana", tipo: "CONDUCTA", gravedad: "LEVE", ocurrioEn: "", descripcion: "", medidas: "", estado: "ABIERTA", cierre: "", enterado: true)
        XCTAssertEqual(Reportes.pendientes([r, leido]), 1)
    }
}
