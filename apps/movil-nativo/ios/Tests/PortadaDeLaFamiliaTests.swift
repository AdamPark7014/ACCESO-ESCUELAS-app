import XCTest
@testable import MiColegio

/// La portada «Hoy» de la familia: los mismos casos que `PortadaDeLaFamiliaTest.kt`.
final class PortadaDeLaFamiliaTests: XCTestCase {
    private func acumulado(_ faltas: Int) -> AcumuladoDelHijo {
        AcumuladoDelHijo(alumnoId: "a", periodoNombre: "Bimestre 2", faltas: faltas, faltasJustificadas: 0, retardos: 0)
    }

    func testCuentaCuantosHijosYaEntraronSinContarAQuienSoloTieneSalida() {
        let estados: [EstadoDelDia] = [
            .entro(hora: "7:42 a.m.", puntualidad: .puntual, horaObservada: true, salida: nil),
            .entro(hora: "8:10 a.m.", puntualidad: .retardo, horaObservada: true, salida: "1:30 p.m."),
            .soloSalida(hora: "1:30 p.m."),
            .esperando(cierraALas: "8:00 a.m."),
            .sinEntrada,
        ]
        XCTAssertEqual(PortadaDeLaFamilia.entraron(estados), 2)
        XCTAssertEqual(PortadaDeLaFamilia.entraron([]), 0)
        XCTAssertEqual(PortadaDeLaFamilia.entraronDeTodos(2, 5), "2 de 5")
    }

    func testLosDiasSinEntradaNoInventanCerosYElRenglonCompactoLosDice() {
        XCTAssertNil(PortadaDeLaFamilia.diasSinEntrada(nil))
        XCTAssertEqual(PortadaDeLaFamilia.renglonCompacto(nil), "Sin datos del periodo todavía")
        XCTAssertEqual(PortadaDeLaFamilia.renglonCompacto(acumulado(0)), "Entró todos los días")
        XCTAssertEqual(PortadaDeLaFamilia.renglonCompacto(acumulado(1)), "1 día sin entrada")
        XCTAssertEqual(PortadaDeLaFamilia.renglonCompacto(acumulado(3)), "3 días sin entrada")
    }

    func testLaPastillaSoloHablaDelTorniquete() {
        XCTAssertNil(PortadaDeLaFamilia.pastilla(.finDeSemana))
        XCTAssertEqual(PortadaDeLaFamilia.pastilla(.esperando(cierraALas: "8:00 a.m."))?.texto, "Aún no entra")
        XCTAssertEqual(PortadaDeLaFamilia.pastilla(.sinEntrada)?.tono, .denegado)
        let entro = PortadaDeLaFamilia.pastilla(.entro(hora: "7:42 a.m.", puntualidad: .puntual, horaObservada: true, salida: nil))
        XCTAssertEqual(entro?.texto, "Entró 7:42 a.m.")
        XCTAssertEqual(entro?.tono, .permitido)
        // El retardo va con palabras, no solo en ámbar.
        let tarde = PortadaDeLaFamilia.pastilla(.entro(hora: "8:12 a.m.", puntualidad: .retardo, horaObservada: true, salida: nil))
        XCTAssertEqual(tarde?.texto, "Entró tarde 8:12 a.m.")
        // A mano no se imprime la hora: nadie la observó.
        let aMano = PortadaDeLaFamilia.pastilla(.entro(hora: "10:35 a.m.", puntualidad: .sinJuzgar, horaObservada: false, salida: nil))
        XCTAssertEqual(aMano?.texto, "Entró")
        XCTAssertEqual(aMano?.tono, .neutro)
    }

    func testLaDeudaDiceCuantoYCuantosVencidos() {
        func cargo(_ id: String, _ vence: String, _ total: Int64, _ vencido: Bool) -> CargoPorPagar {
            CargoPorPagar(id: id, descripcion: "Colegiatura \(id)", venceEn: vence, moneda: "MXN", baseCentavos: total,
                          descuentoCentavos: 0, recargoCentavos: 0, totalCentavos: total, vencido: vencido)
        }
        let cuenta = CuentaDeLaFamilia(
            hijos: [HijoConCuenta(alumnoId: "a", nombre: "Mateo Flores", grupo: "3o A",
                                  pendientes: [cargo("dic", "2026-12-05", 488_000, true), cargo("ene", "2027-01-05", 488_000, false)], pagados: [])],
            totalHoyCentavos: 976_000, vencidoCentavos: 488_000, mediosEnLinea: []
        )
        let d = PortadaDeLaFamilia.deuda(cuenta)!
        XCTAssertEqual(d.vencidos, 1)
        XCTAssertEqual(d.masViejo?.id, "dic")
        XCTAssertEqual(d.hijoDelMasViejo, "Mateo")
        XCTAssertEqual(PortadaDeLaFamilia.pesosCortos(d.totalCentavos), "$9,760")
        XCTAssertEqual(PortadaDeLaFamilia.textoDeuda(d), "por pagar · 1 vencido")
        XCTAssertNil(PortadaDeLaFamilia.deuda(nil))
    }

    func testMientrasNoEntraDiceAQueHoraEsSuEntrada() {
        XCTAssertEqual(PortadaDeLaFamilia.lineaDeEntrada(.esperando(cierraALas: "8:00 a.m.")), "Su entrada es a las 8:00 a.m.")
        XCTAssertNil(PortadaDeLaFamilia.lineaDeEntrada(.esperando(cierraALas: nil)))
        XCTAssertNil(PortadaDeLaFamilia.lineaDeEntrada(.sinEntrada))
    }
}
