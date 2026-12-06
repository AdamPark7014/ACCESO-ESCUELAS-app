import XCTest
@testable import MiColegio

/// «Mi boleta» del alumno en todos los niveles (decisión de Adam, 05-12-2026 19:59 UTC): qué versión toca por
/// nivel y grado y cómo se lee cada resultado. Los mismos casos que `BoletaDelAlumnoTest.kt`, que
/// `packages/dominio/src/boleta-alumno.spec.ts` y que `apps/web/app/boletas/_piezas/boleta-alumno-logica.spec.ts`:
/// si una cambia, cambian las cuatro.
final class BoletaDelAlumnoTests: XCTestCase {

    private func boleta(
        _ id: String = "b1",
        nivel: String? = "PRIMARIA",
        grupo: String? = nil,
        grado: Int? = nil,
        publicadaEn: String? = "2026-12-01T00:00:00Z",
        periodo: String = "Parcial 1",
        materias: [MateriaDeBoletaPropia]? = nil
    ) -> BoletaPropia {
        let porOmision = [
            MateriaDeBoletaPropia(cursoId: "c2", nombre: "Español", valor: 78, comentario: "Lee con gusto"),
            MateriaDeBoletaPropia(cursoId: "c1", nombre: "Matemáticas", valor: 92, comentario: nil),
            MateriaDeBoletaPropia(cursoId: "c3", nombre: "Artes", valor: 55.5, comentario: nil),
        ]
        return BoletaPropia(
            id: id, periodo: periodo, ciclo: "2026-2027", publicadaEn: publicadaEn, alumno: "Iker Ruiz Pérez",
            nivel: nivel, grupo: grupo, gradoDelGrupo: grado, materias: materias ?? porOmision
        )
    }

    func testTodoNivelQueSeConoceVeSuBoletaYUnoQueNoNo() {
        for n in ["PREESCOLAR", "PRIMARIA", "SECUNDARIA", "PREPARATORIA", "UNIVERSIDAD"] {
            XCTAssertTrue(BoletaDelAlumno.alumnoVeSuBoleta(nivel: n), n)
        }
        XCTAssertFalse(BoletaDelAlumno.alumnoVeSuBoleta(nivel: nil))
        for n in ["", "KINDER", "primaria"] {
            XCTAssertFalse(BoletaDelAlumno.alumnoVeSuBoleta(nivel: n), n)
        }
    }

    func testPreescolarEsVisualEnSusTresGrados() {
        for g in [1, 2, 3, nil] {
            XCTAssertEqual(BoletaDelAlumno.presentacion(nivel: "PREESCOLAR", grado: g), .visual)
        }
    }

    func testPrimariaDe1A3EsVisualYDe4A6LlevaColor() {
        let esperado: [Int: PresentacionDeBoleta] = [1: .visual, 2: .visual, 3: .visual, 4: .conColor, 5: .conColor, 6: .conColor]
        for (g, version) in esperado {
            XCTAssertEqual(BoletaDelAlumno.presentacion(nivel: "PRIMARIA", grado: g), version, "grado \(g)")
        }
    }

    func testUnaPrimariaSinGradoConocidoRecibeLaDelMedio() {
        for g in [nil, 0, -1] {
            XCTAssertEqual(BoletaDelAlumno.presentacion(nivel: "PRIMARIA", grado: g), .conColor)
        }
    }

    func testDeSecundariaEnAdelanteEsLaBoletaCompletaSeaCualSeaElGrado() {
        for n in ["SECUNDARIA", "PREPARATORIA", "UNIVERSIDAD"] {
            for g in [nil, 1, 3, 6, 12] {
                XCTAssertEqual(BoletaDelAlumno.presentacion(nivel: n, grado: g), .completa, "\(n) \(String(describing: g))")
            }
        }
    }

    func testUnNivelQueNoSeConoceRecibeLaCompleta() {
        for n in [nil, "", "KINDER", "primaria"] {
            XCTAssertEqual(BoletaDelAlumno.presentacion(nivel: n, grado: 1), .completa)
        }
    }

    func testElGradoMandaYSinElSaleDelNombreDelGrupo() {
        XCTAssertEqual(BoletaDelAlumno.gradoDeGrupo(grado: 4, nombre: "1o Primaria A"), 4)
        XCTAssertEqual(BoletaDelAlumno.gradoDeGrupo(grado: nil, nombre: "1o Primaria A"), 1)
        XCTAssertEqual(BoletaDelAlumno.gradoDeGrupo(grado: nil, nombre: "Kínder 2 A"), 2)
        XCTAssertEqual(BoletaDelAlumno.gradoDeGrupo(grado: nil, nombre: "3er Semestre B"), 3)
        XCTAssertEqual(BoletaDelAlumno.gradoDeGrupo(grado: nil, nombre: "3°A"), 3)
        XCTAssertEqual(BoletaDelAlumno.gradoDeGrupo(grado: nil, nombre: "2 A prim"), 2)
        XCTAssertEqual(BoletaDelAlumno.gradoDeGrupo(grado: nil, nombre: "primero A"), 1)
        XCTAssertEqual(BoletaDelAlumno.gradoDeGrupo(grado: nil, nombre: "Sexto B"), 6)
        XCTAssertEqual(BoletaDelAlumno.gradoDeGrupo(grado: nil, nombre: "  4º Primaria "), 4)
        for nombre in [nil, "", "Maternal A", "Grupo especial"] {
            XCTAssertNil(BoletaDelAlumno.gradoDeGrupo(grado: nil, nombre: nombre))
        }
        XCTAssertNil(BoletaDelAlumno.gradoDeGrupo(grado: 0, nombre: "x"))
    }

    func testLaBoletaEligeSuVersionConElNivelYElGradoDeSuGrupo() {
        XCTAssertEqual(boleta(nivel: "PRIMARIA", grupo: "2o Primaria A").presentacion, .visual)
        XCTAssertEqual(boleta(nivel: "PRIMARIA", grupo: "5o Primaria A").presentacion, .conColor)
        XCTAssertEqual(boleta(nivel: "PRIMARIA", grupo: "Grupo especial").presentacion, .conColor)
        XCTAssertEqual(boleta(nivel: "PREESCOLAR", grupo: "Maternal A").presentacion, .visual)
        XCTAssertEqual(boleta(nivel: "SECUNDARIA", grupo: "1o Secundaria A", grado: 1).presentacion, .completa)
        XCTAssertEqual(boleta(nivel: "UNIVERSIDAD", grupo: "Derecho 3er cuatrimestre", grado: 3).presentacion, .completa)
    }

    func testEnLosCortesDeLaEscalaMandaLaCifraDeArriba() {
        XCTAssertEqual(BoletaDelAlumno.resultado(100), .excelente)
        XCTAssertEqual(BoletaDelAlumno.resultado(90), .excelente)
        XCTAssertEqual(BoletaDelAlumno.resultado(89.9), .muyBien)
        XCTAssertEqual(BoletaDelAlumno.resultado(80), .muyBien)
        XCTAssertEqual(BoletaDelAlumno.resultado(79.9), .bien)
        XCTAssertEqual(BoletaDelAlumno.resultado(Academico.aprobatoria), .bien)
        XCTAssertEqual(BoletaDelAlumno.resultado(Academico.aprobatoria - 0.1), .aReforzar)
        XCTAssertEqual(BoletaDelAlumno.resultado(0), .aReforzar)
    }

    func testUnaCifraFueraDeLaEscalaOQueNoEsNumeroNoSePintaComoNada() {
        for v in [-1.0, 100.1, Double.nan, Double.infinity] {
            XCTAssertNil(BoletaDelAlumno.resultado(v))
        }
        XCTAssertNil(BoletaDelAlumno.resultado(nil))
    }

    func testAReforzarEsExactamenteLoQueLaBoletaCompletaLlamaNoAprobatoria() {
        var v = 0.0
        while v <= 100.0 {
            XCTAssertEqual(v < Academico.aprobatoria, BoletaDelAlumno.resultado(v) == .aReforzar, "\(v)")
            v += 0.5
        }
    }

    func testLasEtiquetasSonCortasYDistintas() {
        let etiquetas = ResultadoDeMateria.allCases.map { $0.etiqueta }
        XCTAssertEqual(etiquetas.count, Set(etiquetas).count)
        XCTAssertTrue(etiquetas.allSatisfy { (1...12).contains($0.count) })
    }

    func testLaMasNuevaPrimeroYLasQueNoTraenFechaAlFinal() {
        let vieja = boleta("vieja", publicadaEn: "2026-10-01T00:00:00Z", periodo: "Parcial 1")
        let nueva = boleta("nueva", publicadaEn: "2026-12-01T00:00:00Z", periodo: "Parcial 2")
        let sinFecha = boleta("sin-fecha", publicadaEn: nil, periodo: "Parcial 3")
        XCTAssertEqual(BoletaDelAlumno.delMasNuevoAlMasViejo([vieja, sinFecha, nueva]).map { $0.id }, ["nueva", "vieja", "sin-fecha"])
    }

    func testSeAbreLaElegidaSiEsSuyaYSiNoLaMasNueva() {
        let vieja = boleta("vieja", publicadaEn: "2026-10-01T00:00:00Z")
        let nueva = boleta("nueva", publicadaEn: "2026-12-01T00:00:00Z")
        XCTAssertEqual(BoletaDelAlumno.queSeAbre([vieja, nueva], elegida: nil)?.id, "nueva")
        XCTAssertEqual(BoletaDelAlumno.queSeAbre([vieja, nueva], elegida: "vieja")?.id, "vieja")
        XCTAssertEqual(BoletaDelAlumno.queSeAbre([vieja, nueva], elegida: "de-otro-alumno")?.id, "nueva")
        XCTAssertNil(BoletaDelAlumno.queSeAbre([], elegida: "vieja"))
    }

    func testLasMateriasVanEnOrdenAlfabeticoYElPromedioEsElDeLaBoletaCompleta() {
        let b = boleta()
        XCTAssertEqual(BoletaDelAlumno.materiasOrdenadas(b).map { $0.nombre }, ["Artes", "Español", "Matemáticas"])
        XCTAssertEqual(BoletaDelAlumno.promedio(b)!, 75.2, accuracy: 0.0001)
        XCTAssertNil(BoletaDelAlumno.promedio(boleta(materias: [])))
    }

    func testUnaCifraQueNoEsNumeroSeDescarta() {
        let b = boleta(materias: [
            MateriaDeBoletaPropia(cursoId: "c1", nombre: "Matemáticas", valor: Double.nan, comentario: nil),
            MateriaDeBoletaPropia(cursoId: "c2", nombre: "Español", valor: 70, comentario: nil),
        ])
        XCTAssertEqual(BoletaDelAlumno.materiasOrdenadas(b).map { $0.nombre }, ["Español"])
        XCTAssertEqual(BoletaDelAlumno.promedio(b)!, 70, accuracy: 0.0001)
    }

    func testLaCifraSeLeeEnteraOConUnDecimalYElLectorDePantallaOyeMateriaResultadoYCifra() {
        XCTAssertEqual(BoletaDelAlumno.cifra(92), "92")
        XCTAssertEqual(BoletaDelAlumno.cifra(55.5), "55.5")
        XCTAssertEqual(BoletaDelAlumno.frase(MateriaDeBoletaPropia(cursoId: "c1", nombre: "Matemáticas", valor: 92, comentario: nil)), "Matemáticas: Excelente, 92")
        XCTAssertEqual(BoletaDelAlumno.frase(MateriaDeBoletaPropia(cursoId: "c3", nombre: "Artes", valor: 55.5, comentario: nil)), "Artes: A reforzar, 55.5")
        XCTAssertEqual(BoletaDelAlumno.frase(MateriaDeBoletaPropia(cursoId: "c2", nombre: "Español", valor: 120, comentario: nil)), "Español: 120")
    }

    func testElPrimerNombreParaSaludar() {
        XCTAssertEqual(BoletaDelAlumno.primerNombre("Iker Ruiz Pérez"), "Iker")
        XCTAssertEqual(BoletaDelAlumno.primerNombre("  María  José "), "María")
        XCTAssertEqual(BoletaDelAlumno.primerNombre(""), "")
    }

    func testCadaMateriaRecibeElTonoQueLeTocaEnLaWeb() {
        let casos: [String: String] = [
            "Matemáticas": "aula", "Pensamiento matemático": "aula", "Español": "familias",
            "Lenguaje y comunicación": "familias", "Inglés": "avisos", "Lengua extranjera": "avisos",
            "Ciencias naturales": "asistencia", "Exploración del mundo natural": "asistencia", "Física": "asistencia",
            "Educación Física": "dinero", "Historia": "conducta", "Formación Cívica y Ética": "conducta",
            "Música": "horario", "Artes": "calendario", "Expresión artística": "calendario",
            "Computación": "panel", "Desarrollo personal y social": "ajustes",
        ]
        for (nombre, tono) in casos {
            XCTAssertEqual(BoletaDelAlumno.tonoDeMateria(nombre), tono, nombre)
        }
        // La misma materia, siempre el mismo color; un «departamento» no es un arte.
        XCTAssertEqual(BoletaDelAlumno.tonoDeMateria("Taller de cocina"), BoletaDelAlumno.tonoDeMateria("taller de cocina"))
        XCTAssertEqual(BoletaDelAlumno.tonoDeMateria("Departamento de partes"), BoletaDelAlumno.tonoDeMateria("departamento de partes"))
        XCTAssertNotEqual(BoletaDelAlumno.tonoDeMateria("Departamento de partes"), "calendario")
    }

    func testLaInicialDelCuadroDeColor() {
        XCTAssertEqual(BoletaDelAlumno.inicialDeMateria("matemáticas"), "M")
        XCTAssertEqual(BoletaDelAlumno.inicialDeMateria("  Español"), "E")
        XCTAssertEqual(BoletaDelAlumno.inicialDeMateria("123"), "•")
    }
}
