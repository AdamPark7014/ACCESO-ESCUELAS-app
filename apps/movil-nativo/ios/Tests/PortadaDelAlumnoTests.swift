import XCTest
@testable import MiColegio

/// La portada «Hoy» del alumno: los mismos casos que `PortadaDelAlumnoTest.kt`.
final class PortadaDelAlumnoTests: XCTestCase {
    private let zona = TimeZone(identifier: "America/Mexico_City")!
    // Martes 8 de diciembre de 2026; el sábado 12.
    private let martes = MomentoEscolar(anio: 2026, mes: 12, dia: 8, hora: 0, minuto: 0)
    private let sabado = MomentoEscolar(anio: 2026, mes: 12, dia: 12, hora: 0, minuto: 0)

    private func t(_ id: String, _ grupo: GrupoTarea, _ vence: String?, seAcepta: Bool = true) -> TareaQueSigue {
        TareaQueSigue(tareaId: id, titulo: "Tarea \(id)", curso: "Ciencias", venceEn: vence, grupo: grupo, seAcepta: seAcepta,
                      aceptaHasta: nil, devuelta: false, tipoEntrega: "ARCHIVO", enPapel: false, esCuestionario: false,
                      minutosCuestionario: nil, intentosUsados: 0, restantes: nil, observacion: nil)
    }

    private func clases(_ p: [TareaQueSigue], promedios: [Double?] = []) -> ClasesDelAlumno {
        ClasesDelAlumno(pendientes: p, recientes: [], periodo: "Bimestre 2",
                        promedios: promedios.enumerated().map { PromedioMateria(cursoId: "c\($0.offset)", curso: "M\($0.offset)", total: $0.element) })
    }

    private func bloque(_ dia: Int, _ inicio: String, _ materia: String, docente: String? = "Prof. Ruiz") -> BloqueHorario {
        BloqueHorario(id: "\(dia)\(inicio)", dia: dia, inicio: inicio, fin: "00:00", aula: "Aula 3", materia: materia,
                      grupo: "2o A", docentes: docente.map { [$0] } ?? [])
    }

    func testLaPastillaDiceCuandoVenceEnPalabras() {
        XCTAssertEqual(PortadaDelAlumno.pastilla(t("1", .vencida, "2026-12-07T05:59:00Z"), hoy: martes, zona: zona), "Atrasada")
        XCTAssertEqual(PortadaDelAlumno.pastilla(t("2", .hoy, "2026-12-09T05:59:00Z"), hoy: martes, zona: zona), "Hoy")
        XCTAssertEqual(PortadaDelAlumno.pastilla(t("3", .pronto, "2026-12-10T05:59:00Z"), hoy: martes, zona: zona), "Mañana")
        XCTAssertEqual(PortadaDelAlumno.pastilla(t("4", .pronto, "2026-12-12T05:59:00Z"), hoy: martes, zona: zona), "Vie")
        XCTAssertEqual(PortadaDelAlumno.pastilla(t("5", .pronto, "2026-12-16T05:59:00Z"), hoy: martes, zona: zona), "15 dic")
        XCTAssertEqual(PortadaDelAlumno.pastilla(t("6", .sinFecha, nil), hoy: martes, zona: zona), "Sin fecha")
        XCTAssertEqual(PortadaDelAlumno.cuandoVence(t("1", .vencida, "2026-12-07T05:59:00Z"), hoy: martes, zona: zona), "venció el 6 dic")
        XCTAssertEqual(PortadaDelAlumno.cuandoVence(t("2", .hoy, "2026-12-09T05:59:00Z"), hoy: martes, zona: zona), "hoy 23:59")
        XCTAssertEqual(PortadaDelAlumno.cuandoVence(t("3", .pronto, "2026-12-10T05:59:00Z"), hoy: martes, zona: zona), "mañana 23:59")
        XCTAssertEqual(PortadaDelAlumno.cuandoVence(t("4", .pronto, "2026-12-12T05:59:00Z"), hoy: martes, zona: zona), "viernes")
        XCTAssertEqual(PortadaDelAlumno.cuandoVence(t("5", .pronto, "2026-12-16T05:59:00Z"), hoy: martes, zona: zona), "el 15 dic")
        XCTAssertNil(PortadaDelAlumno.cuandoVence(t("6", .sinFecha, nil), hoy: martes, zona: zona))
        XCTAssertTrue(PortadaDelAlumno.urgente(t("7", .hoy, nil)))
        XCTAssertFalse(PortadaDelAlumno.urgente(t("8", .pronto, nil)))
    }

    func testEnFinDeSemanaMiraAlLunesYLoAtrasadoQueAunSeAcepta() {
        XCTAssertEqual(PortadaDelAlumno.primerDiaDeClases(sabado).iso, "2026-12-14")
        XCTAssertEqual(PortadaDelAlumno.primerDiaDeClases(martes).iso, "2026-12-09")
        let c = clases([
            t("1", .vencida, "2026-12-11T05:59:00Z"),
            t("2", .vencida, "2026-12-10T05:59:00Z", seAcepta: false),
            t("3", .pronto, "2026-12-15T05:59:00Z"),
            t("4", .pronto, "2026-12-17T05:59:00Z"),
            t("5", .sinFecha, nil),
        ])
        let lunes = PortadaDelAlumno.primerDiaDeClases(sabado)
        XCTAssertEqual(PortadaDelAlumno.paraElDia(c, dia: lunes, zona: zona)?.map { $0.tareaId }, ["3"])
        XCTAssertEqual(PortadaDelAlumno.atrasadas(c)?.map { $0.tareaId }, ["1"])
        XCTAssertEqual(PortadaDelAlumno.enLaSemana(c, hoy: sabado, zona: zona), 2)
        XCTAssertNil(PortadaDelAlumno.paraElDia(nil, dia: lunes, zona: zona))
        XCTAssertEqual(PortadaDelAlumno.nombreDelDia(lunes), "Lunes 14")
    }

    func testComoVasOrdenaDeLaMasBajaALaMasAlta() {
        XCTAssertEqual(PortadaDelAlumno.comoVas(clases([], promedios: [92, nil, 71.5, 85]))?.map { $0.curso }, ["M2", "M3", "M0"])
        XCTAssertNil(PortadaDelAlumno.comoVas(nil))
    }

    func testElDetalleDeLaClaseDiceQuienLaDaYCuantasHay() {
        let horario = [bloque(3, "08:00", "Ciencias"), bloque(3, "09:00", "Historia"), bloque(4, "08:00", "Arte", docente: nil)]
        let miercoles = MomentoEscolar(anio: 2026, mes: 12, dia: 9, hora: 0, minuto: 0)
        let jueves = MomentoEscolar(anio: 2026, mes: 12, dia: 10, hora: 0, minuto: 0)
        XCTAssertEqual(PortadaDelAlumno.detalleDeClase(ClaseClave(bloque: horario[0], ahora: true, enDias: 0, fecha: miercoles), horario: horario), "Prof. Ruiz")
        XCTAssertEqual(PortadaDelAlumno.detalleDeClase(ClaseClave(bloque: horario[0], ahora: false, enDias: 1, fecha: miercoles), horario: horario),
                       "Prof. Ruiz · la primera de 2 clases")
        XCTAssertEqual(PortadaDelAlumno.detalleDeClase(ClaseClave(bloque: horario[1], ahora: false, enDias: 0, fecha: miercoles), horario: horario),
                       "Prof. Ruiz · 2 clases hoy")
        XCTAssertEqual(PortadaDelAlumno.detalleDeClase(ClaseClave(bloque: horario[2], ahora: false, enDias: 2, fecha: jueves), horario: horario),
                       "tu única clase de ese día")
    }

    func testCadaMateriaTieneSuColorElMismoEnLasDosApps() {
        // C+i+e+n+c+i+a+s = 799; 799 mod 8 = 7.
        XCTAssertEqual(PortadaDelAlumno.indiceDeMateria("Ciencias"), 7)
        XCTAssertTrue((0..<PortadaDelAlumno.coloresDeMateria).contains(PortadaDelAlumno.indiceDeMateria("Ética y Ciudadanía")))
    }
}
