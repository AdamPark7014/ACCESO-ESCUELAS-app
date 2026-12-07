import XCTest
@testable import MiColegio

/// La tarea a pantalla completa del alumno: los mismos casos que `TareaCompletaTest.kt`.
final class TareaCompletaTests: XCTestCase {
    private let zona = TimeZone(identifier: "America/Mexico_City")!
    private let martes = MomentoEscolar(anio: 2026, mes: 12, dia: 8, hora: 0, minuto: 0)

    private func t(_ grupo: GrupoTarea = .hoy, _ vence: String? = "2026-12-09T05:59:00Z", usados: Int = 0, restantes: Int? = nil,
                   devuelta: Bool = false) -> TareaQueSigue {
        TareaQueSigue(tareaId: "t1", titulo: "Química: Práctica 6", curso: "Química", venceEn: vence, grupo: grupo, seAcepta: true,
                      aceptaHasta: nil, devuelta: devuelta, tipoEntrega: "AMBOS", enPapel: false, esCuestionario: false,
                      minutosCuestionario: nil, intentosUsados: usados, restantes: restantes, observacion: nil)
    }

    private func d(puntos: Double? = 10, intentos: Int? = 1, materiales: [MaterialDeTarea] = []) -> DetalleDeTarea {
        DetalleDeTarea(tareaId: "t1", docente: "Mtra. Ramírez", descripcion: "Resuelve 1 a 8.", puntos: puntos,
                       intentosMax: intentos, materiales: materiales, comentarios: [])
    }

    private func m(_ id: String, _ deLaTarea: Bool, url: String? = nil, archivo: String?? = .none) -> MaterialDeTarea {
        MaterialDeTarea(id: id, titulo: "Material \(id)", url: url, nombreArchivo: archivo ?? "\(id).pdf", tipoArchivo: nil,
                        bytes: 1000, deLaTarea: deLaTarea)
    }

    func testLasPastillasDicenCuandoVenceCuantoValeYCuantosIntentosQuedan() {
        XCTAssertEqual(TareaCompleta.chips(t(), d(), hoy: martes, zona: zona), ["Vence hoy 23:59", "10 puntos", "1 intento"])
        XCTAssertEqual(TareaCompleta.chips(t(.vencida, "2026-12-07T05:59:00Z"), d(puntos: 1, intentos: nil), hoy: martes, zona: zona),
                       ["Venció el 6 dic", "1 punto"])
        // Sin detalle (aún cargando o falló): solo lo que ya se sabe.
        XCTAssertEqual(TareaCompleta.chips(t(), nil, hoy: martes, zona: zona), ["Vence hoy 23:59"])
        XCTAssertEqual(TareaCompleta.intentos(t(), d(intentos: 3)), "3 intentos")
        XCTAssertEqual(TareaCompleta.intentos(t(usados: 1, restantes: 2), d(intentos: 3)), "Te quedan 2 intentos")
        XCTAssertEqual(TareaCompleta.intentos(t(usados: 2), d(intentos: 3)), "Te queda 1 intento")
    }

    func testElBotonDiceQueSeVaAMandar() {
        XCTAssertEqual(TareaCompleta.textoDelBoton(fotos: 0, archivos: 0, conTexto: false), "Entregar")
        XCTAssertEqual(TareaCompleta.textoDelBoton(fotos: 2, archivos: 0, conTexto: false), "Entregar 2 fotos")
        XCTAssertEqual(TareaCompleta.textoDelBoton(fotos: 1, archivos: 1, conTexto: false), "Entregar 1 foto y 1 archivo")
        XCTAssertEqual(TareaCompleta.textoDelBoton(fotos: 0, archivos: 0, conTexto: true), "Entregar tu respuesta")
        XCTAssertEqual(TareaCompleta.textoDelBoton(fotos: 3, archivos: 2, conTexto: true), "Entregar 3 fotos, 2 archivos y texto")
    }

    func testAvisaAntesDeMandarSiVaTardeCorregidaOComoOtroIntento() {
        XCTAssertNil(TareaCompleta.avisoAntesDeEnviar(t()))
        XCTAssertEqual(TareaCompleta.avisoAntesDeEnviar(t(.vencida)), "Ya venció: se entrega como tarde.")
        XCTAssertEqual(TareaCompleta.avisoAntesDeEnviar(t(usados: 1)), "Ya la entregaste una vez: esto cuenta como otro intento.")
        XCTAssertEqual(TareaCompleta.avisoAntesDeEnviar(t(usados: 1, devuelta: true)),
                       "Tu maestro te la devolvió: esta entrega va con tus correcciones.")
    }

    func testElMaterialDeLaTareaVaPrimeroYSiNoHayLoUltimoDelCurso() {
        let curso = [m("a", false), m("b", false), m("c", false), m("d", false)]
        XCTAssertEqual(TareaCompleta.materialesAMostrar(curso).map(\.id), ["a", "b", "c"])
        XCTAssertEqual(TareaCompleta.materialesAMostrar(curso + [m("x", true)]).map(\.id), ["x"])
        XCTAssertEqual(TareaCompleta.etiqueta(m("a", true)), "PDF")
        XCTAssertEqual(TareaCompleta.etiqueta(m("l", true, url: "https://ejemplo.mx", archivo: .some(nil))), "LINK")
        XCTAssertTrue(TareaCompleta.esEnlace(m("l", true, url: "https://ejemplo.mx", archivo: .some(nil))))
        XCTAssertFalse(TareaCompleta.esEnlace(m("a", true)))
    }

    func testLasInicialesNoTomanElTituloDeCortesia() {
        XCTAssertEqual(TareaCompleta.iniciales("Mtra. Ramírez"), "MR")
        XCTAssertEqual(TareaCompleta.iniciales("Jorge Aguilar López"), "JA")
        XCTAssertEqual(TareaCompleta.iniciales("  "), "?")
    }
}
