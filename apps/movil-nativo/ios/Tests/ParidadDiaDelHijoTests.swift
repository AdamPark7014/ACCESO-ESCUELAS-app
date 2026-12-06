import XCTest
@testable import MiColegio

/// La misma respuesta que la web y que Android, caso por caso.
///
/// Lee la tabla neutra `scripts/paridad/casos-dia-del-hijo.json` —la misma que
/// ejecuta `npm run paridad:movil` contra la web y la misma que carga
/// `ParidadDiaDelHijoTest.kt`—.
///
/// ── Por qué esta prueba es la más importante del espejo de iOS ──
///
/// En NEXARA, el iOS tiene 180 archivos, ~45 000 líneas y **cero pruebas**,
/// frente a 93 en Android. Unas 1 170 de esas líneas son política de acceso
/// copiada a mano desde Kotlin, y su verificador de paridad **ni siquiera mira
/// iOS**. Su propia auditoría lo marca como riesgo vivo: el mismo defecto que
/// arreglaron en Android puede seguir en iOS ahora mismo y nadie lo sabría.
///
/// Este archivo es el que impide que aquí pase lo mismo.
///
/// ── De dónde se lee la tabla ──
///
/// Del repositorio, no de un recurso empaquetado. Copiarla al paquete sería
/// duplicarla, que es el error que se está evitando un nivel más abajo. La ruta
/// sale de `#filePath`, que apunta a este archivo en el árbol.
final class ParidadDiaDelHijoTests: XCTestCase {

    private struct Tabla: Decodable {
        let casos: [Caso]
    }

    private struct Caso: Decodable {
        let id: String
        let porQueImporta: String
        let entrada: Entrada
        let esperado: Esperado
    }

    private struct Entrada: Decodable {
        let marcajes: [MarcajeJson]
        let cierreHhMm: String?
        let zona: String
        let ahora: String
    }

    private struct MarcajeJson: Decodable {
        let alumnoId: String
        let ocurrioEn: String
        let sentido: String
        let clasificacion: String?
        let origen: String?
    }

    private struct Esperado: Decodable {
        let estado: String
        let puntualidad: String?
        let muestraHora: Bool?
    }

    /// `<repo>/apps/movil-nativo/ios/Tests/este.swift` → cuatro saltos arriba.
    private var rutaDeLaTabla: URL {
        URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()   // Tests
            .deletingLastPathComponent()   // ios
            .deletingLastPathComponent()   // movil-nativo
            .deletingLastPathComponent()   // apps
            .deletingLastPathComponent()   // <repo>
            .appendingPathComponent("scripts/paridad/casos-dia-del-hijo.json")
    }

    func testLosCasosDeLaTablaDanLoMismoEnSwift() throws {
        let url = rutaDeLaTabla
        // Si la tabla no está, la prueba FALLA. Saltársela en silencio cuando
        // no encuentra sus datos es cómo un verificador deja de verificar sin
        // que nadie se entere.
        guard FileManager.default.fileExists(atPath: url.path) else {
            return XCTFail(
                "No encuentro la tabla de paridad en \(url.path). Si se movió, hay que "
                + "corregir esta ruta, la del verificador de Node y la de Kotlin."
            )
        }

        let tabla = try JSONDecoder().decode(Tabla.self, from: Data(contentsOf: url))
        XCTAssertFalse(tabla.casos.isEmpty, "La tabla de paridad está vacía.")

        var separados: [String] = []

        for caso in tabla.casos {
            let marcajes = caso.entrada.marcajes.map {
                MarcajeDelDia(
                    alumnoId: $0.alumnoId,
                    ocurrioEn: $0.ocurrioEn,
                    sentido: $0.sentido,
                    clasificacion: $0.clasificacion,
                    origen: $0.origen,
                )
            }
            guard let ahora = RelojEscolar.instante(caso.entrada.ahora) else {
                separados.append("\(caso.id): no pude leer el instante \(caso.entrada.ahora)")
                continue
            }

            let obtenido = DiaDelHijo.estado(
                marcajes: marcajes,
                cierreHhMm: caso.entrada.cierreHhMm,
                zona: RelojEscolar.zonaOSuplente(caso.entrada.zona),
                ahora: ahora,
            )

            let nombre = Self.nombreDe(obtenido)
            guard nombre == caso.esperado.estado else {
                separados.append(
                    "\(caso.id): la tabla dice \(caso.esperado.estado) y Swift dice \(nombre)"
                )
                continue
            }

            if case let .entro(hora, puntualidad, horaObservada, _) = obtenido {
                if let esperada = caso.esperado.puntualidad {
                    let obtenida = Self.nombreDe(puntualidad)
                    if obtenida != esperada {
                        separados.append(
                            "\(caso.id): la tabla dice \(esperada) y Swift dice \(obtenida)"
                        )
                    }
                }
                if let muestraEsperado = caso.esperado.muestraHora {
                    let muestraObtenido = horaObservada && hora != nil
                    if muestraObtenido != muestraEsperado {
                        separados.append(
                            "\(caso.id): la tabla dice muestraHora=\(muestraEsperado) y Swift "
                            + "dice \(muestraObtenido)"
                        )
                    }
                }
            }
        }

        XCTAssertTrue(
            separados.isEmpty,
            "Swift se separó de la tabla de paridad:\n  " + separados.joined(separator: "\n  ")
        )
    }

    /// El nombre que usa la tabla para cada estado.
    private static func nombreDe(_ e: EstadoDelDia) -> String {
        switch e {
        case .entro: return "ENTRO"
        case .soloSalida: return "SOLO_SALIDA"
        case .esperando: return "ESPERANDO"
        case .sinEntrada: return "SIN_ENTRADA"
        case .finDeSemana: return "FIN_DE_SEMANA"
        }
    }

    private static func nombreDe(_ p: Puntualidad) -> String {
        switch p {
        case .puntual: return "PUNTUAL"
        case .retardo: return "RETARDO"
        case .sinJuzgar: return "SIN_JUZGAR"
        }
    }
}
