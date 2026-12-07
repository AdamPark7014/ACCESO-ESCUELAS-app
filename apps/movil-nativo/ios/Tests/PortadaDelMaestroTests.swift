import XCTest
@testable import MiColegio

/// La portada del maestro en iOS: los mismos casos que `PortadaDelMaestroTest.kt`.
final class PortadaDelMaestroTests: XCTestCase {
    private func b(_ id: String, _ dia: Int, _ inicio: String, _ fin: String, _ grupo: String = "2-B") -> BloqueHorario {
        BloqueHorario(id: id, dia: dia, inicio: inicio, fin: fin, aula: "Aula 12", materia: "Matemáticas", grupo: grupo, docentes: [])
    }

    private var horario: [BloqueHorario] {
        [b("lun1", 1, "07:30", "08:20", "2-A"), b("mar1", 2, "09:00", "09:50"), b("mar2", 2, "11:00", "11:50", "2-A")]
    }

    // Martes 8 de diciembre de 2026.
    private func martes(_ h: Int, _ m: Int = 0) -> MomentoEscolar { MomentoEscolar(anio: 2026, mes: 12, dia: 8, hora: h, minuto: m) }
    private let sabado = MomentoEscolar(anio: 2026, mes: 12, dia: 5, hora: 11, minuto: 40)

    func testLaClaseQueEstaPasandoEsLaDeAhora() {
        let c = PortadaDelMaestro.claseClave(horario, ahora: martes(9, 12))!
        XCTAssertEqual(c.bloque.id, "mar1")
        XCTAssertTrue(c.ahora)
        XCTAssertEqual(PortadaDelMaestro.cuando(c), "Ahora · hasta 9:50")
    }

    func testAntesDeLaPrimeraClaseDeHoyLaJornadaNoHaEmpezado() {
        XCTAssertTrue(PortadaDelMaestro.jornadaSinEmpezar(horario, ahora: martes(3, 30)))
        XCTAssertFalse(PortadaDelMaestro.jornadaSinEmpezar(horario, ahora: martes(9)))
        XCTAssertFalse(PortadaDelMaestro.jornadaSinEmpezar(horario, ahora: martes(13)))
        // Sin clases ese día (miércoles) o sin horario, se queda como estaba.
        XCTAssertFalse(PortadaDelMaestro.jornadaSinEmpezar(horario, ahora: MomentoEscolar(anio: 2026, mes: 12, dia: 9, hora: 3, minuto: 30)))
        XCTAssertFalse(PortadaDelMaestro.jornadaSinEmpezar(nil, ahora: martes(3, 30)))
    }

    func testElPaseDeListaEmpiezaPorElGrupoDeLaClaseDeHoy() {
        let grupos = ["1-A", "2-A", "2-B"].map { GrupoDelMaestro(grupoId: $0, nombre: $0, materias: [], alumnos: []) }
        let c = PortadaDelMaestro.claseClave(horario, ahora: martes(10))
        XCTAssertEqual(PortadaDelMaestro.gruposEnOrden(grupos, clave: c).map(\.nombre), ["2-A", "1-A", "2-B"])
        XCTAssertEqual(PortadaDelMaestro.gruposEnOrden(grupos, clave: nil).map(\.nombre), ["1-A", "2-A", "2-B"])
    }

    func testLaBandejaSeFiltraPorGrupo() {
        let cola = [
            TareaPorCalificar(tareaId: "1", titulo: "A", curso: "Mate", grupo: "2-B", porCalificar: 3, venceEn: nil),
            TareaPorCalificar(tareaId: "2", titulo: "B", curso: "Mate", grupo: "1-A", porCalificar: 1, venceEn: nil),
            TareaPorCalificar(tareaId: "3", titulo: "C", curso: "Mate", grupo: nil, porCalificar: 2, venceEn: nil),
            TareaPorCalificar(tareaId: "4", titulo: "D", curso: "Mate", grupo: "2-B", porCalificar: 1, venceEn: nil),
        ]
        XCTAssertEqual(PortadaDelMaestro.gruposDeLaCola(cola), ["1-A", "2-B"])
        XCTAssertEqual(PortadaDelMaestro.colaDelGrupo(cola, grupo: "2-B").map(\.tareaId), ["1", "4"])
        XCTAssertEqual(PortadaDelMaestro.colaDelGrupo(cola, grupo: nil).count, 4)
    }

    func testEntreClasesSaleLaSiguienteDeHoy() {
        let c = PortadaDelMaestro.claseClave(horario, ahora: martes(10))!
        XCTAssertEqual(c.bloque.id, "mar2")
        XCTAssertEqual(PortadaDelMaestro.cuando(c), "Hoy · 11:00")
    }

    func testElSabadoSaleLaPrimeraDelLunes() {
        let c = PortadaDelMaestro.claseClave(horario, ahora: sabado)!
        XCTAssertEqual(c.bloque.id, "lun1")
        XCTAssertEqual(c.enDias, 2)
        XCTAssertEqual(PortadaDelMaestro.cuando(c), "Lunes 7 · 7:30")
    }

    func testSinHorarioNoHayClaseClave() {
        XCTAssertNil(PortadaDelMaestro.claseClave([], ahora: martes(12)))
    }

    func testCuentaEntregasYLoQueCierraEnSieteDias() {
        let cola = [
            TareaPorCalificar(tareaId: "1", titulo: "Fracciones", curso: "Mate", grupo: "2-B", porCalificar: 14, venceEn: "2026-12-07T23:59:00Z"),
            TareaPorCalificar(tareaId: "2", titulo: "Proporción", curso: "Mate", grupo: "2-A", porCalificar: 9, venceEn: "2026-12-09T23:59:00Z"),
            TareaPorCalificar(tareaId: "3", titulo: "Ecuaciones", curso: "Mate", grupo: "2-A", porCalificar: 4, venceEn: "2026-12-30T23:59:00Z"),
        ]
        XCTAssertEqual(PortadaDelMaestro.totalPorCalificar(cola), 27)
        XCTAssertNil(PortadaDelMaestro.totalPorCalificar(nil))
        XCTAssertEqual(PortadaDelMaestro.vencenPronto(cola, hoy: martes(9))!.map { $0.tareaId }, ["2"])
        XCTAssertEqual(PortadaDelMaestro.plazo("2026-12-07T23:59:00Z", hoy: martes(9)), "cerró ayer")
        XCTAssertEqual(PortadaDelMaestro.plazo("2026-12-08", hoy: martes(9)), "cierra hoy")
        XCTAssertEqual(PortadaDelMaestro.plazo("2026-12-11", hoy: martes(9)), "cierra el viernes")
    }

    func testLaProximaSemanaVaDiaPorDia() {
        let cola = [TareaPorCalificar(tareaId: "1", titulo: "Fracciones", curso: "Mate", grupo: "2-B", porCalificar: 3, venceEn: "2026-12-08T23:59:00Z")]
        let semana = PortadaDelMaestro.proximaSemana(horario, cola: cola, hoy: sabado)
        XCTAssertEqual(semana.map { $0.fecha.iso }, ["2026-12-07", "2026-12-08"])
        XCTAssertEqual(PortadaDelMaestro.resumenDelDia(semana[0]), "1 clase · 2-A")
        XCTAssertEqual(PortadaDelMaestro.resumenDelDia(semana[1]), "2 clases · 2-B y 2-A")
        XCTAssertEqual(semana[1].vencen.map { $0.tareaId }, ["1"])
        XCTAssertEqual(PortadaDelMaestro.diaCorto(semana[1].fecha), "Mar")
    }

    func testSaludoPorHoraYFinDeSemana() {
        XCTAssertEqual(PortadaDelMaestro.saludo(martes(9), nombre: "Laura Ríos", finDeSemana: false), "Buenos días, Laura")
        XCTAssertEqual(PortadaDelMaestro.saludo(martes(15), nombre: nil, finDeSemana: false), "Buenas tardes")
        XCTAssertEqual(PortadaDelMaestro.saludo(martes(9), nombre: "Laura", finDeSemana: true), "Buen fin de semana")
        XCTAssertEqual(PortadaDelMaestro.fechaLarga(MomentoEscolar(anio: 2026, mes: 12, dia: 5)), "Sábado 5 de diciembre")
    }

    func testSinEntrarNoCuentaEnFinDeSemana() {
        let alumnos = [
            AlumnoEnLista(alumnoId: "a", nombre: "Ana", estado: .falta, marcable: true),
            AlumnoEnLista(alumnoId: "b", nombre: "Beto", estado: .presente, marcable: false),
        ]
        var j = JornadaDelMaestro(fecha: "2026-12-08", grupos: [GrupoDelMaestro(grupoId: "g", nombre: "2-B", materias: ["Mate"], alumnos: alumnos)], porCalificar: [])
        XCTAssertEqual(PortadaDelMaestro.sinEntrar(j), 1)
        let c = PortadaDelMaestro.claseClave(horario, ahora: martes(9, 12))!
        XCTAssertEqual(PortadaDelMaestro.entradaDelGrupo(j, c)?.presentes, 1)
        XCTAssertEqual(PortadaDelMaestro.entradaDelGrupo(j, c)?.total, 2)
        j.finDeSemana = true
        XCTAssertEqual(PortadaDelMaestro.sinEntrar(j), 0)
    }

    func testElMomentoSeLeeEnLaZonaDelColegio() {
        // 06:00 UTC del domingo 6 = 00:00 en Ciudad de México.
        let m = MomentoEscolar(Date(timeIntervalSince1970: 1_796_536_800), zona: TimeZone(identifier: "America/Mexico_City")!)
        XCTAssertEqual(m.iso, "2026-12-06")
        XCTAssertEqual(m.diaIso, 7)
    }
}
