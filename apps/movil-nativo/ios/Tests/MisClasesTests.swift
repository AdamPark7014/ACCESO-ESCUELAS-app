import XCTest
@testable import MiColegio

/// «Mis clases» en iOS: los mismos casos que `MisClasesTest.kt`.
final class MisClasesTests: XCTestCase {

    private func tarea(
        grupo: GrupoTarea = .pronto, seAcepta: Bool = true, devuelta: Bool = false,
        enPapel: Bool = false, cuestionario: Bool = false, usados: Int = 0, restantes: Int? = nil
    ) -> TareaQueSigue {
        TareaQueSigue(
            tareaId: "t", titulo: "Ecuaciones", curso: "Matemáticas", venceEn: "2026-12-10T05:59:59.000Z",
            grupo: grupo, seAcepta: seAcepta, aceptaHasta: nil, devuelta: devuelta, enPapel: enPapel,
            esCuestionario: cuestionario, minutosCuestionario: cuestionario ? 20 : nil,
            intentosUsados: usados, restantes: restantes, observacion: nil
        )
    }

    func testLoQueYaNoSeAceptaOVaEnPapelNoOfreceBoton() {
        XCTAssertNil(MisClases.accion(tarea(seAcepta: false)))
        XCTAssertNil(MisClases.accion(tarea(enPapel: true)))
    }

    func testElBotonDiceLoQueToca() {
        XCTAssertEqual(MisClases.accion(tarea()), "Entregar")
        XCTAssertEqual(MisClases.accion(tarea(grupo: .vencida)), "Entregar tarde")
        XCTAssertEqual(MisClases.accion(tarea(devuelta: true)), "Corregir")
        XCTAssertEqual(MisClases.accion(tarea(cuestionario: true)), "Contestar")
    }

    func testLosIntentosQueQuedanCuentanElQueVaAMandar() {
        XCTAssertEqual(MisClases.detalle(tarea(usados: 1, restantes: 1)) { _ in "9 dic 2026" },
                       "Matemáticas · vence el 9 dic 2026 · te quedan 2 intentos")
        XCTAssertEqual(MisClases.detalle(tarea(usados: 1, restantes: 0)) { _ in "9 dic 2026" },
                       "Matemáticas · vence el 9 dic 2026 · último intento")
    }

    func testElPromedioGeneralSoloCuentaMateriasConNota() {
        let p = [PromedioMateria(curso: "Mate", total: 88.5), PromedioMateria(curso: "Español", total: 92), PromedioMateria(curso: "EF", total: nil)]
        XCTAssertEqual(MisClases.promedioGeneral(p)!, 90.3, accuracy: 0.0001)
        XCTAssertNil(MisClases.promedioGeneral([PromedioMateria(curso: "EF", total: nil)]))
    }
}
