import XCTest
@testable import MiColegio

/// La portada del maestro en iOS: los mismos casos que `PortadaDelMaestroTest.kt`.
final class PortadaDelMaestroTests: XCTestCase {
    // Martes 8 de diciembre de 2026.
    private func martes(_ h: Int, _ m: Int = 0) -> MomentoEscolar { MomentoEscolar(anio: 2026, mes: 12, dia: 8, hora: h, minuto: m) }

    private func jornada(finDeSemana: Bool = false) -> JornadaDelMaestro {
        let alumnos = [
            AlumnoEnLista(alumnoId: "a", nombre: "Ana", estado: .falta),
            AlumnoEnLista(alumnoId: "b", nombre: "Beto", estado: .presente),
            AlumnoEnLista(alumnoId: "c", nombre: "Caro", estado: .retardo),
            AlumnoEnLista(alumnoId: "d", nombre: "Dani", estado: .descartado),
        ]
        return JornadaDelMaestro(
            fecha: "2026-12-08",
            grupos: [GrupoDelMaestro(grupoId: "g", nombre: "2-B", materias: ["Mate"], alumnos: alumnos)],
            finDeSemana: finDeSemana
        )
    }

    func testSaludoPorHoraYFinDeSemana() {
        XCTAssertEqual(PortadaDelMaestro.saludo(martes(9), nombre: "Laura Ríos", finDeSemana: false), "Buenos días, Laura")
        XCTAssertEqual(PortadaDelMaestro.saludo(martes(15), nombre: nil, finDeSemana: false), "Buenas tardes")
        XCTAssertEqual(PortadaDelMaestro.saludo(martes(9), nombre: "Laura", finDeSemana: true), "Buen fin de semana")
        XCTAssertEqual(PortadaDelMaestro.fechaLarga(MomentoEscolar(anio: 2026, mes: 12, dia: 5)), "Sábado 5 de diciembre")
    }

    func testSinEntrarNoCuentaEnFinDeSemana() {
        XCTAssertEqual(PortadaDelMaestro.sinEntrar(jornada()), 2)
        XCTAssertEqual(PortadaDelMaestro.sinEntrar(jornada(finDeSemana: true)), 0)
    }

    func testEntraronCuentaAQuienTieneEntradaTardeOATiempoYNoAlDescartado() {
        let j = jornada()
        XCTAssertEqual(PortadaDelMaestro.entraron(j), 2)
        XCTAssertEqual(PortadaDelMaestro.totalDeAlumnos(j), 4)
    }

    func testAntesDeLaHoraDeCierreDeEntradaLaJornadaNoHaEmpezado() {
        XCTAssertTrue(PortadaDelMaestro.jornadaSinEmpezar(cierreDeEntrada: "08:00", ahora: martes(6, 30)))
        XCTAssertFalse(PortadaDelMaestro.jornadaSinEmpezar(cierreDeEntrada: "08:00", ahora: martes(8, 0)))
        XCTAssertFalse(PortadaDelMaestro.jornadaSinEmpezar(cierreDeEntrada: "08:00", ahora: martes(13)))
        // Una hora de un dígito («8:00») también se lee.
        XCTAssertTrue(PortadaDelMaestro.jornadaSinEmpezar(cierreDeEntrada: "8:00", ahora: martes(6, 30)))
        // Sin hora configurada o ilegible, se queda como estaba.
        XCTAssertFalse(PortadaDelMaestro.jornadaSinEmpezar(cierreDeEntrada: nil, ahora: martes(3, 30)))
        XCTAssertFalse(PortadaDelMaestro.jornadaSinEmpezar(cierreDeEntrada: "pronto", ahora: martes(3, 30)))
    }

    func testElCierreMasTempranoDeLosNivelesManda() {
        XCTAssertEqual(PortadaDelMaestro.cierreMasTemprano(["08:30", "07:45", "09:00"]), "07:45")
        XCTAssertEqual(PortadaDelMaestro.cierreMasTemprano(["nada", "08:00"]), "08:00")
        XCTAssertNil(PortadaDelMaestro.cierreMasTemprano([]))
        XCTAssertNil(PortadaDelMaestro.cierreMasTemprano(["nada"]))
    }

    func testElMomentoSeLeeEnLaZonaDelColegio() {
        // 06:00 UTC del domingo 6 = 00:00 en Ciudad de México.
        let m = MomentoEscolar(Date(timeIntervalSince1970: 1_796_536_800), zona: TimeZone(identifier: "America/Mexico_City")!)
        XCTAssertEqual(m.iso, "2026-12-06")
        XCTAssertEqual(m.diaIso, 7)
    }

    func testLosRetardosSeCuentanAparteDeLosQueNoHanEntrado() {
        let j = jornada()
        XCTAssertEqual(PortadaDelMaestro.conRetardo(j), 1)
        XCTAssertEqual(PortadaDelMaestro.sinEntrar(j), 2)
    }

    func testAQuienElLectorNoLeyoBienTampocoLeConstaEntradaComoEnLaWeb() {
        let alumnos = [
            AlumnoEnLista(alumnoId: "a", nombre: "Ana", estado: .falta),
            AlumnoEnLista(alumnoId: "b", nombre: "Beto", estado: .descartado),
            AlumnoEnLista(alumnoId: "c", nombre: "Caro", estado: .presente),
        ]
        let j = JornadaDelMaestro(fecha: "2026-12-28", grupos: [GrupoDelMaestro(grupoId: "g", nombre: "3o A", materias: [], alumnos: alumnos)])
        XCTAssertEqual(PortadaDelMaestro.sinEntrar(j), 2)
        XCTAssertEqual(PortadaDelMaestro.entraron(j) + PortadaDelMaestro.sinEntrar(j), PortadaDelMaestro.totalDeAlumnos(j))
        XCTAssertEqual(PortadaDelMaestro.filtrar(alumnos, .sinEntrar).map { $0.nombre }, ["Ana", "Beto"])
    }

    func testCadaFiltroDejaSoloLoSuyoYRespetaElOrden() {
        let alumnos = jornada().grupos[0].alumnos
        XCTAssertEqual(PortadaDelMaestro.filtrar(alumnos, .todos), alumnos)
        XCTAssertEqual(PortadaDelMaestro.filtrar(alumnos, .sinEntrar).map { $0.nombre }, ["Ana", "Dani"])
        XCTAssertEqual(PortadaDelMaestro.filtrar(alumnos, .conRetardo).map { $0.nombre }, ["Caro"])
        XCTAssertTrue(PortadaDelMaestro.filtrar([], .sinEntrar).isEmpty)
    }

    func testElAvanceDeUnGrupoEsLaFraccionConEntradaYUnGrupoVacioEsCero() {
        // Beto y Caro entraron; Dani está descartado y Ana falta: 2 de 4.
        XCTAssertEqual(PortadaDelMaestro.avance(jornada().grupos[0]), 0.5, accuracy: 0.0001)
        XCTAssertEqual(PortadaDelMaestro.avance(GrupoDelMaestro(grupoId: "v", nombre: "vacío", materias: [], alumnos: [])), 0)
    }

    func testElSubtituloDeUnGrupoDiceCuantosEntraronYLosRetardosSinMaterias() {
        let g = jornada().grupos[0]
        // 2 de 4 con entrada y Caro llegó tarde; la materia del grupo no aparece.
        XCTAssertEqual(PortadaDelMaestro.subtituloDelGrupo(g), "2 de 4 con entrada · 1 con retardo")
        let sinTarde = GrupoDelMaestro(grupoId: "g", nombre: "2-B", materias: ["Mate"], alumnos: g.alumnos.filter { $0.estado != .retardo })
        XCTAssertEqual(PortadaDelMaestro.subtituloDelGrupo(sinTarde), "1 de 3 con entrada")
        XCTAssertEqual(PortadaDelMaestro.subtituloDelGrupo(GrupoDelMaestro(grupoId: "v", nombre: "vacío", materias: ["Mate"], alumnos: [])), "0 de 0 con entrada")
    }
}
