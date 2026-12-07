import XCTest
@testable import MiColegio

/// Pase en un toque en iOS: los mismos casos que `PaseDeClaseTest.kt` y `pase-con-puerta.spec.ts`.
final class PaseDeClaseTests: XCTestCase {
    private func a(_ id: String, _ puerta: EstadoEnPuerta?, estado: EstadoClase? = nil) -> AlumnoDelPaseDeClase {
        AlumnoDelPaseDeClase(
            id: id,
            nombre: id,
            estado: estado,
            puerta: puerta,
            horaEntrada: puerta == .dentro ? "07:18" : nil,
            horaSalida: puerta == .salio ? "09:40" : nil,
            sugerido: puerta == .dentro ? .presente : (puerta == .sinEntrada ? .falta : nil)
        )
    }

    private var grupo: [AlumnoDelPaseDeClase] {
        [a("ana", .dentro), a("diego", .sinEntrada), a("tomas", .salio), a("lu", .sinEntrada), a("x", .incierto)]
    }

    private func pase(_ alumnos: [AlumnoDelPaseDeClase], conPuerta: Bool = true) -> PaseDeClase {
        PaseDeClase(cursoId: "c1", curso: "Matemáticas", fecha: "2026-12-07", enHorario: true, tomado: false, conPuerta: conPuerta, alumnos: alumnos)
    }

    func testCuentaLoQueDiceLaPuerta() {
        XCTAssertEqual(PaseConPuerta.resumen(grupo), ResumenDePuerta(dentro: 1, sinEntrada: 2, salio: 1, inciertos: 1))
        XCTAssertEqual(PaseConPuerta.textoBoton(PaseConPuerta.resumen(grupo)), "Todos presentes menos 2")
        XCTAssertEqual(PaseConPuerta.textoBoton(PaseConPuerta.resumen([a("ana", .dentro)])), "Todos presentes")
    }

    func testRevisaEstosLlevaPrimeroAQuienNoEntro() {
        let (revisa, dentro) = PaseConPuerta.porRevisar(grupo)
        XCTAssertEqual(revisa.map { $0.id }, ["diego", "lu", "tomas", "x"])
        XCTAssertEqual(dentro.map { $0.id }, ["ana"])
        XCTAssertEqual(PaseConPuerta.secciones(pase(grupo)).map { $0.titulo }, ["Revisa estos 4", "Dentro del plantel · 1"])
    }

    func testElBotonMarcaPresenteYFaltaYDejaSinMarcarAQuienSalio() {
        let m = PaseConPuerta.aplicarPuerta(grupo, PaseConPuerta.marcasIniciales(grupo))
        XCTAssertEqual(PaseConPuerta.marca(m, "ana"), .presente)
        XCTAssertEqual(PaseConPuerta.marca(m, "diego"), .falta)
        XCTAssertNil(PaseConPuerta.marca(m, "tomas"))
        XCTAssertEqual(PaseConPuerta.marca(m, "lu"), .falta)
        XCTAssertNil(PaseConPuerta.marca(m, "x"))
        XCTAssertEqual(PaseConPuerta.sinDecidir(grupo, m), 2)
        XCTAssertEqual(PaseConPuerta.textoGuardar(2, guardando: false), "Falta decidir 2")
        XCTAssertEqual(PaseConPuerta.textoGuardar(0, guardando: false), "Guardar pase")
    }

    func testNoPisaUnPaseYaGuardado() {
        let ya = [a("diego", .sinEntrada, estado: .justificada)]
        let m = PaseConPuerta.aplicarPuerta(ya, PaseConPuerta.marcasIniciales(ya))
        XCTAssertEqual(PaseConPuerta.marca(m, "diego"), .justificada)
    }

    func testSinPuertaNoCambiaNada() {
        let sin = [a("ana", nil)]
        let m = PaseConPuerta.aplicarPuerta(sin, ["ana": .presente])
        XCTAssertEqual(PaseConPuerta.marca(m, "ana"), .presente)
        XCTAssertNil(PaseConPuerta.detalle(sin[0]))
        XCTAssertEqual(PaseConPuerta.secciones(pase(sin, conPuerta: false)).map { $0.titulo }, [nil])
    }

    func testTextoBajoElNombre() {
        XCTAssertEqual(PaseConPuerta.detalle(a("ana", .dentro)), "entró 7:18")
        XCTAssertEqual(PaseConPuerta.detalle(a("d", .sinEntrada)), "sin entrada hoy")
        XCTAssertEqual(PaseConPuerta.detalle(a("t", .salio)), "salió 9:40 · decide tú")
        var z = a("z", .dentro)
        z.horaEntrada = "10:05"
        XCTAssertEqual(PaseConPuerta.detalle(z), "entró 10:05")
    }

    func testCuentaAvisoEIniciales() {
        XCTAssertEqual(PaseConPuerta.cuenta([.falta, .presente, nil]), "1 falta · 0 retardos")
        XCTAssertEqual(PaseConPuerta.avisoGuardado([a("ana", nil, estado: .presente)]), "Pase guardado: todos presentes.")
        XCTAssertEqual(PaseConPuerta.avisoGuardado([a("a", nil, estado: .falta), a("b", nil, estado: .falta)]), "Pase guardado: 2 faltas.")
        XCTAssertEqual(PaseConPuerta.iniciales("Diego  Ramírez López"), "DR")
    }
}
