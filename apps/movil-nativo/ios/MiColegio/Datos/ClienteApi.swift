import Foundation
import UIKit

/// Que la sesión se murió.
///
/// En Android es un `MutableSharedFlow` con buffer de uno, para que tres 401
/// simultáneos cierren la sesión una sola vez. Aquí es `NotificationCenter`,
/// que es el mecanismo equivalente de la plataforma y no necesita traer una
/// biblioteca. La diferencia es que **sí** llegan tres avisos, así que la
/// idempotencia se resuelve en el que escucha: `ModeloPortal.sesionExpirada()`
/// no hace nada si la sesión ya está cerrada.
enum AvisosDeSesion {
    static let expirada = Notification.Name("mx.accesoescuelas.movil.sesionExpirada")

    static func expiro() {
        DispatchQueue.main.async {
            NotificationCenter.default.post(name: expirada, object: nil)
        }
    }

    /// 403 `DOS_PASOS_REQUERIDO`: una sesión guardada de antes de que el colegio exigiera la verificación.
    static let pideDosPasos = Notification.Name("mx.accesoescuelas.movil.pideDosPasos")

    static func pidioDosPasos() {
        DispatchQueue.main.async {
            NotificationCenter.default.post(name: pideDosPasos, object: nil)
        }
    }
}

enum ErrorApi: Error {
    /// El paquete salió sin `API_BASE_URL`. Ver `Configuracion`.
    case sinConfigurar
    case url
    case http(Int, String?)
    case transporte(Error)
    case decodificacion(Error)
}

/// El único sitio donde se construye HTTP. Espejo de `datos/ClienteApi.kt`.
///
/// ── El token se lee en CADA petición ──
///
/// `proveedorDeToken` es una función, y el cliente la llama al construir cada
/// `URLRequest`. Si recibiera la cadena, el cliente quedaría construido con el
/// token que hubiera en ese instante y seguiría mandando el viejo después de
/// renovar o de cambiar de cuenta. Es la regla que está escrita en
/// `ClienteApi.kt` y vale igual aquí.
///
/// ── La identidad del aparato va SIEMPRE ──
///
/// También en el acceso, cuando todavía no hay token. En NEXARA no mandarla
/// hizo que el servidor clasificara todos los fichajes del móvil como
/// «Escritorio · PC» y no hubiera forma de auditarlos. Aquí la bitácora guarda
/// `userAgent` en cada entrada, así que sin esto un acceso desde la app y otro
/// desde el navegador serían indistinguibles.
final class ClienteApi {

    private let proveedorDeToken: (() -> String?)?
    private let sesionUrl: URLSession
    private let agente: String
    private let aparato: String

    /// - Parameter proveedorDeToken: `nil` en el cliente del acceso, que todavía
    ///   no tiene sesión que ofrecer.
    init(proveedorDeToken: (() -> String?)? = nil, sesionUrl: URLSession? = nil) {
        self.proveedorDeToken = proveedorDeToken

        if let sesionUrl = sesionUrl {
            self.sesionUrl = sesionUrl
        } else {
            let cfg = URLSessionConfiguration.default
            cfg.timeoutIntervalForRequest = 15
            cfg.timeoutIntervalForResource = 30
            // La respuesta de asistencia tiene que ser la de ahora, no la de
            // hace diez minutos guardada por el sistema.
            cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
            self.sesionUrl = URLSession(configuration: cfg)
        }

        // Se calcula una vez, en el arranque y en el hilo principal: `UIDevice`
        // no está pensado para consultarse desde el fondo, y esto lo leería
        // cada petición.
        let dispositivo = UIDevice.current
        self.aparato = dispositivo.model
        self.agente = "MiColegio/\(Configuracion.version) (iOS \(dispositivo.systemVersion); "
            + "\(dispositivo.model))"
    }

    func obtener(_ ruta: String, consulta: [String: String] = [:]) async throws -> Data {
        var peticion = try construir(ruta: ruta, consulta: consulta, metodo: "GET")
        peticion.setValue("application/json", forHTTPHeaderField: "Accept")
        return try await ejecutar(peticion)
    }

    func publicar<C: Encodable>(_ ruta: String, cuerpo: C) async throws -> Data {
        try await enviarJson("POST", ruta, cuerpo: cuerpo)
    }

    /// `POST` con una sesión explícita (el alta y la baja del teléfono en las notificaciones): la baja se manda cuando
    /// la sesión ya se borró de la app, y un 401 aquí no debe cerrar la de quien entró después.
    func publicarComo<C: Encodable>(_ token: String, _ ruta: String, cuerpo: C) async throws -> Data {
        var peticion = try peticionJson("POST", ruta, cuerpo: cuerpo)
        peticion.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        return try await ejecutar(peticion, vigilarSesion: false)
    }

    /// `PATCH` con cuerpo JSON (calificar). Ausente en el cuerpo es «no lo toques».
    func modificar<C: Encodable>(_ ruta: String, cuerpo: C) async throws -> Data {
        try await enviarJson("PATCH", ruta, cuerpo: cuerpo)
    }

    /// `PUT` con cuerpo JSON (guardar el pase por clase: reemplaza las marcas del día).
    func reemplazar<C: Encodable>(_ ruta: String, cuerpo: C) async throws -> Data {
        try await enviarJson("PUT", ruta, cuerpo: cuerpo)
    }

    /// `DELETE` sin cuerpo (dar de baja una materia inscrita).
    func borrar(_ ruta: String) async throws -> Data {
        var peticion = try construir(ruta: ruta, consulta: [:], metodo: "DELETE")
        peticion.setValue("application/json", forHTTPHeaderField: "Accept")
        return try await ejecutar(peticion)
    }

    private func enviarJson<C: Encodable>(_ metodo: String, _ ruta: String, cuerpo: C) async throws -> Data {
        try await ejecutar(peticionJson(metodo, ruta, cuerpo: cuerpo))
    }

    private func peticionJson<C: Encodable>(_ metodo: String, _ ruta: String, cuerpo: C) throws -> URLRequest {
        var peticion = try construir(ruta: ruta, consulta: [:], metodo: metodo)
        peticion.setValue("application/json", forHTTPHeaderField: "Accept")
        peticion.setValue("application/json", forHTTPHeaderField: "Content-Type")
        do {
            peticion.httpBody = try JSONEncoder().encode(cuerpo)
        } catch {
            throw ErrorApi.decodificacion(error)
        }
        return peticion
    }

    /// Un archivo para subir en `multipart/form-data`.
    struct ParteArchivo {
        let campo: String
        let nombre: String
        let tipo: String
        let datos: Data
    }

    /// `multipart/form-data` con archivos y campos de texto (entregas).
    func publicarFormulario(_ ruta: String, archivos: [ParteArchivo], campos: [String: String]) async throws -> Data {
        var peticion = try construir(ruta: ruta, consulta: [:], metodo: "POST")
        let limite = "Limite-\(UUID().uuidString)"
        peticion.setValue("application/json", forHTTPHeaderField: "Accept")
        peticion.setValue("multipart/form-data; boundary=\(limite)", forHTTPHeaderField: "Content-Type")
        var cuerpo = Data()
        func linea(_ s: String) { cuerpo.append(s.data(using: .utf8)!) }
        for (campo, valor) in campos {
            linea("--\(limite)\r\n")
            linea("Content-Disposition: form-data; name=\"\(campo)\"\r\n\r\n")
            linea("\(valor)\r\n")
        }
        for a in archivos {
            // Ni comillas ni saltos de línea: romperían la cabecera.
            let nombre = a.nombre
                .replacingOccurrences(of: "\"", with: "'")
                .replacingOccurrences(of: "\r", with: " ")
                .replacingOccurrences(of: "\n", with: " ")
            linea("--\(limite)\r\n")
            linea("Content-Disposition: form-data; name=\"\(a.campo)\"; filename=\"\(nombre)\"\r\n")
            linea("Content-Type: \(a.tipo)\r\n\r\n")
            cuerpo.append(a.datos)
            linea("\r\n")
        }
        linea("--\(limite)--\r\n")
        peticion.httpBody = cuerpo
        peticion.timeoutInterval = 180
        // Sesión aparte: la normal corta TODA transferencia a los 30 s
        // (`timeoutIntervalForResource`), y una foto grande con mala señal más el
        // antivirus del servidor pasan de eso. El alumno reintentaba y duplicaba
        // el intento (auditoría 02-12-2026).
        return try await ejecutar(peticion, sesion: ClienteApi.sesionDeSubida)
    }

    private static let sesionDeSubida: URLSession = {
        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 180
        cfg.timeoutIntervalForResource = 900
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: cfg)
    }()

    /// Descarga binaria autenticada (adjuntos de comunicados): el mismo token y la
    /// misma identidad de aparato que el resto. Va por la sesión de las subidas,
    /// porque la normal corta TODA transferencia a los 30 s y un PDF de 25 MB con
    /// mala señal pasa de eso.
    func descargar(_ ruta: String) async throws -> Data {
        var peticion = try construir(ruta: ruta, consulta: [:], metodo: "GET")
        peticion.setValue("*/*", forHTTPHeaderField: "Accept")
        peticion.timeoutInterval = 180
        return try await ejecutar(peticion, sesion: ClienteApi.sesionDeSubida)
    }

    // MARK: - Cocina interna

    private func construir(
        ruta: String,
        consulta: [String: String],
        metodo: String
    ) throws -> URLRequest {
        guard let base = Configuracion.urlBase() else { throw ErrorApi.sinConfigurar }

        let rutaRelativa = ruta.hasPrefix("/") ? String(ruta.dropFirst()) : ruta
        guard var componentes = URLComponents(string: base.absoluteString + rutaRelativa) else {
            throw ErrorApi.url
        }
        if !consulta.isEmpty {
            componentes.queryItems = consulta
                .sorted { $0.key < $1.key }
                .map { URLQueryItem(name: $0.key, value: $0.value) }
        }
        guard let url = componentes.url else { throw ErrorApi.url }

        var peticion = URLRequest(url: url)
        peticion.httpMethod = metodo
        peticion.setValue(agente, forHTTPHeaderField: "User-Agent")
        peticion.setValue(aparato, forHTTPHeaderField: "X-Aparato")

        // Aquí, y no en el constructor: en cada petición se pregunta por el
        // token de ahora.
        if let token = proveedorDeToken?(), !token.isEmpty {
            peticion.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        return peticion
    }

    private func ejecutar(
        _ peticion: URLRequest,
        sesion: URLSession? = nil,
        vigilarSesion: Bool = true
    ) async throws -> Data {
        let datos: Data
        let respuesta: URLResponse
        do {
            (datos, respuesta) = try await (sesion ?? sesionUrl).data(for: peticion)
        } catch {
            throw ErrorApi.transporte(error)
        }

        guard let http = respuesta as? HTTPURLResponse else { return datos }

        if (200...299).contains(http.statusCode) { return datos }

        // 401 con token puesto = la sesión ya no vale. Sin token puesto es el
        // acceso que falló, y eso lo cuenta la pantalla, no un aviso global.
        let llevabaToken = vigilarSesion && peticion.value(forHTTPHeaderField: "Authorization") != nil
        if http.statusCode == 401 && llevabaToken {
            AvisosDeSesion.expiro()
        }
        if http.statusCode == 403 && llevabaToken,
           String(data: datos, encoding: .utf8)?.contains("DOS_PASOS_REQUERIDO") == true {
            AvisosDeSesion.pidioDosPasos()
        }
        throw ErrorApi.http(http.statusCode, String(data: datos, encoding: .utf8))
    }
}
