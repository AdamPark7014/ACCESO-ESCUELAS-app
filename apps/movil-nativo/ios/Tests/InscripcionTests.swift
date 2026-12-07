import XCTest
@testable import MiColegio

/// La inscripción del universitario en iOS: los mismos casos que `InscripcionTest.kt`,
/// `InscripcionParseoTest.kt` y `ModeloInscripcionTest.kt`.
final class InscripcionTests: XCTestCase {
    private func sec(_ id: String, inscrita: Bool = false, rechazos: [RechazoDeSeccion] = [], lugares: Int? = 10) -> SeccionParaInscribir {
        SeccionParaInscribir(id: id, nrc: "100\(id)", nombre: "Cálculo I", docente: "Mtra. Ochoa", creditos: 8, lugares: lugares,
                             horario: [BloqueDeSeccion(dia: 1, inicio: "08:00", fin: "09:30")], inscrita: inscrita, rechazos: rechazos)
    }

    private func proy(abierta: Bool = true, bloqueos: [BloqueoDeInscripcion] = []) -> ProyeccionDeInscripcion {
        ProyeccionDeInscripcion(periodo: "Primavera 2027", inscripcionCierra: "2026-12-12T19:05:52Z", altasBajasCierra: "2026-12-17T19:05:52Z",
                                creditosMax: 20, plan: "Sistemas 2024 (ISC-2024)", citaAbre: "2026-12-05T20:05:52Z", ventanaAbierta: abierta,
                                mensajeVentana: abierta ? nil : "Tu cita abre el 9 dic", bajasAbiertas: true, bloqueos: bloqueos, inscritas: [],
                                creditos: 8, precioCreditoCentavos: 95000, estimadoCentavos: 760000, materias: [])
    }

    func testHorarioAgrupaDiasEn24hSinCero() {
        XCTAssertEqual(
            Inscripcion.horarioLegible([BloqueDeSeccion(dia: 1, inicio: "08:00", fin: "09:30"), BloqueDeSeccion(dia: 3, inicio: "08:00", fin: "09:30"),
                                        BloqueDeSeccion(dia: 5, inicio: "10:00", fin: "11:00")]),
            "Lun y Mié 8:00–9:30 · Vie 10:00–11:00")
        XCTAssertEqual(Inscripcion.horarioLegible([5, 1, 3].map { BloqueDeSeccion(dia: $0, inicio: "12:00", fin: "13:00") }), "Lun, Mié y Vie 12:00–13:00")
        XCTAssertEqual(Inscripcion.horarioLegible([]), "Sin horario")
    }

    func testLugaresEnEspanol() {
        XCTAssertEqual(Inscripcion.lugares(nil), "cupo abierto")
        XCTAssertEqual(Inscripcion.lugares(0), "sin lugares")
        XCTAssertEqual(Inscripcion.lugares(1), "queda 1 lugar")
        XCTAssertEqual(Inscripcion.lugares(12), "quedan 12 lugares")
    }

    func testSoloSeOfreceInscribirSinNadaEnContra() {
        XCTAssertTrue(Inscripcion.sePuede(proy(), sec("1")))
        XCTAssertFalse(Inscripcion.sePuede(proy(abierta: false), sec("1")))
        XCTAssertFalse(Inscripcion.sePuede(proy(bloqueos: [BloqueoDeInscripcion(descripcion: "Adeudo vencido", automatico: true)]), sec("1")))
        XCTAssertFalse(Inscripcion.sePuede(proy(), sec("2", inscrita: true)))
        XCTAssertFalse(Inscripcion.sePuede(proy(), sec("3", rechazos: [RechazoDeSeccion(motivo: "SIN_CUPO", mensaje: "Ya no hay lugares.")])))
    }

    func testElPrerrequisitoSeDiceEnLaMateria() {
        let s = sec("1", rechazos: [RechazoDeSeccion(motivo: "PRERREQUISITO", mensaje: "Te falta Cálculo I."), RechazoDeSeccion(motivo: "CHOQUE", mensaje: "Choca con NRC 1001.")])
        XCTAssertEqual(Inscripcion.motivo(s), "Te falta Cálculo I.")
        XCTAssertEqual(Inscripcion.motivoVisible(s), "Choca con NRC 1001.")
        XCTAssertNil(Inscripcion.motivoVisible(sec("2", rechazos: [RechazoDeSeccion(motivo: "PRERREQUISITO", mensaje: "x")])))
    }

    func testPorSemestreEnOrdenYSinAcreditadas() {
        func m(_ id: String, _ semestre: Int, acreditada: Bool = false) -> MateriaParaInscribir {
            MateriaParaInscribir(materiaId: id, nombre: id, clave: nil, semestre: semestre, creditos: 6, obligatoria: true, acreditada: acreditada, prerrequisitos: [], secciones: [])
        }
        let r = Inscripcion.porSemestre([m("b", 2), m("a", 1), m("x", 1, acreditada: true)])
        XCTAssertEqual(r.map { $0.semestre }, [1, 2])
        XCTAssertEqual(r[0].materias.map { $0.materiaId }, ["a"])
    }

    func testLaFilaDelHorarioDiceElEstado() {
        XCTAssertEqual(Inscripcion.resumen(proy()).0, "Inscripción · Primavera 2027")
        XCTAssertEqual(Inscripcion.resumen(proy()).1, "Abierta · llevas 8 de 20 créditos")
        XCTAssertEqual(Inscripcion.resumen(proy(abierta: false)).1, "Tu cita abre el 9 dic")
        XCTAssertEqual(Inscripcion.resumen(proy(bloqueos: [BloqueoDeInscripcion(descripcion: "x", automatico: false)])).1, "Tienes un bloqueo")
    }

    func testAvisos() {
        XCTAssertEqual(Inscripcion.avisoInscrita("Álgebra", nrc: "1004", totalCentavos: 760000), "Quedaste en Álgebra (NRC 1004). Tu costo de inscripción va en $7,600.00.")
        XCTAssertEqual(Inscripcion.avisoInscrita("Álgebra", nrc: nil, totalCentavos: nil), "Quedaste en Álgebra.")
        XCTAssertEqual(Inscripcion.avisoBaja("Álgebra"), "Diste de baja Álgebra. Tu costo se ajusta solo.")
    }

    // MARK: - JSON de la API (forma real de `GET mi-aula/inscripcion`, datos ficticios)

    func testLeeLaProyeccionConPeriodo() throws {
        let json = """
        {"periodo":{"id":"p1","nombre":"Primavera 2027","inicio":"2027-01-11T06:00:00.000Z","fin":"2027-05-15T06:00:00.000Z",
          "inscripcionAbre":"2026-12-05T19:05:52.000Z","inscripcionCierra":"2026-12-12T19:05:52.000Z","altasBajasCierra":"2026-12-17T19:05:52.000Z","creditosMax":20},
         "plan":{"id":"pl1","clave":"ISC-2024","nombre":"Sistemas 2024"},"cita":{"abre":"2026-12-05T20:05:52.000Z"},
         "ventana":{"abierta":true,"mensaje":null},"bajasAbiertas":true,"bloqueos":[],
         "inscritas":[{"cursoId":"c1","nombre":"Cálculo I","nrc":"1001","creditos":8,"docente":"Mtra. Carmen Ochoa","horario":[{"dia":1,"inicio":"08:00","fin":"09:30"}]}],
         "creditos":8,"poliza":{"precioCreditoCentavos":95000,"estimadoCentavos":760000},
         "materias":[{"materiaId":"m2","nombre":"Programación I","clave":"PRG1","semestre":1,"creditos":6,"obligatoria":true,"acreditada":false,"prerrequisitos":[],
           "secciones":[{"id":"c3","nrc":"1003","nombre":"Programación I","docente":"Mtra. Carmen Ochoa","creditos":6,"lugares":30,
             "horario":[{"dia":1,"inicio":"09:00","fin":"10:30"}],"inscrita":false,"rechazos":[{"motivo":"CHOQUE","mensaje":"Choca con Cálculo I (NRC 1001)."}]}]}]}
        """
        let d = try JSONDecoder().decode(ProyeccionInscripcionDto.self, from: Data(json.utf8)).aDominio()
        guard case let .conPeriodo(p) = d else { return XCTFail("debía traer periodo") }
        XCTAssertEqual(p.periodo, "Primavera 2027")
        XCTAssertEqual(p.plan, "Sistemas 2024 (ISC-2024)")
        XCTAssertEqual(p.creditosMax, 20)
        XCTAssertEqual(p.inscritas.first?.nrc, "1001")
        XCTAssertEqual(Inscripcion.motivoVisible(p.materias[0].secciones[0]), "Choca con Cálculo I (NRC 1001).")
    }

    func testSinPeriodoTraeSoloElMensaje() throws {
        let d = try JSONDecoder().decode(ProyeccionInscripcionDto.self, from: Data(#"{"periodo":null,"mensaje":"No hay periodo de inscripción abierto."}"#.utf8)).aDominio()
        XCTAssertEqual(d, .sinPeriodo("No hay periodo de inscripción abierto."))
    }

    func testElHorarioDeUnaSeccionUniversitariaLlegaSinGrupo() throws {
        let json = #"[{"id":"b1","dia":1,"inicio":"08:00","fin":"09:30","aula":"","curso":{"id":"c1","nombre":"Cálculo I"},"grupo":null,"docentes":["Mtra. Ochoa"]}]"#
        let bloques = try JSONDecoder().decode([BloqueHorarioDto].self, from: Data(json.utf8))
        XCTAssertNil(bloques[0].grupo)
    }
}

/// El modelo sin red: un toque a la vez y la verdad siempre vuelve de la API.
@MainActor
final class ModeloInscripcionTests: XCTestCase {
    private final class Servidor: FuenteDeInscripcion {
        var vistas = 0
        var altas = 0
        var fallaVer: Error?
        var fallaAlta: Error?
        func ver(tenantId: String) async throws -> MiInscripcion {
            vistas += 1
            if let e = fallaVer { throw e }
            return .sinPeriodo("v\(vistas)")
        }
        func inscribir(tenantId: String, cursoId: String) async throws -> Int64? {
            altas += 1
            if let e = fallaAlta { throw e }
            return 760000
        }
        func baja(tenantId: String, cursoId: String) async throws -> Int64? { 0 }
    }

    func testUnAlumnoDeK12NoVeLaFilaYNoEsError() async {
        let s = Servidor()
        s.fallaVer = ErrorApi.http(403, #"{"message":"No te toca"}"#)
        let m = ModeloInscripcion(fuente: s)
        await m.cargar(tenantId: "t1")
        XCTAssertTrue(m.estado.noAplica)
        XCTAssertNil(m.estado.error)
    }

    func testCargarNoRepiteLaPeticion() async {
        let s = Servidor()
        let m = ModeloInscripcion(fuente: s)
        await m.cargar(tenantId: "t1")
        await m.cargar(tenantId: "t1")
        XCTAssertEqual(s.vistas, 1)
    }

    func testInscribirAvisaConElCostoYVuelveAPedirLaProyeccion() async {
        let s = Servidor()
        let m = ModeloInscripcion(fuente: s)
        await m.cargar(tenantId: "t1")
        await m.inscribir(seccionId: "s1", materia: "Álgebra", nrc: "1004")
        XCTAssertEqual(s.altas, 1)
        XCTAssertEqual(s.vistas, 2)
        XCTAssertEqual(m.estado.aviso, "Quedaste en Álgebra (NRC 1004). Tu costo de inscripción va en $7,600.00.")
        XCTAssertNil(m.estado.ocupado)
    }

    func testUnRechazoDelServidorSeDiceConSuTexto() async {
        let s = Servidor()
        let m = ModeloInscripcion(fuente: s)
        await m.cargar(tenantId: "t1")
        s.fallaAlta = ErrorApi.http(409, #"{"message":"Ya no hay lugares en esta sección."}"#)
        await m.inscribir(seccionId: "s1", materia: "Álgebra", nrc: "1004")
        XCTAssertEqual(m.estado.aviso, "Ya no hay lugares en esta sección.")
    }
}
