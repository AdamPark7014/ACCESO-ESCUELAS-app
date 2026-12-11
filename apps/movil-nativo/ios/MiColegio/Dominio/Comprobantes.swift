import Foundation

/// El comprobante opcional de un justificante (nota del médico, receta): una foto o un PDF.
///
/// El servidor es quien manda: mira el tipo real del archivo, su tamaño y un antivirus (`archivos/verificar.ts`). Aquí
/// solo se evita subir 25 MB para enterarse de que no sirve. Espejo de `Comprobantes.kt`.
enum Comprobantes {

    /// El tope del servidor (`MAX_BYTES_ARCHIVO`).
    static let maxBytes: Int64 = 25 * 1024 * 1024

    private static let conocidos: [String: String] = [
        "pdf": "application/pdf",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "png": "image/png",
        "webp": "image/webp",
        "heic": "image/heic",
        "gif": "image/gif",
    ]

    /// El tipo con el que se manda: el que dio el sistema si es útil; si no, el que dice la extensión.
    static func tipoDeContenido(nombre: String, tipoDelSistema: String?) -> String {
        let dado = tipoDelSistema?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
        if !dado.isEmpty && dado != "application/octet-stream" { return dado }
        var extensionDelNombre = ""
        if let punto = nombre.range(of: ".", options: .backwards) {
            extensionDelNombre = String(nombre[punto.upperBound...]).lowercased()
        }
        return conocidos[extensionDelNombre] ?? "application/octet-stream"
    }

    /// Qué tiene de malo el archivo, dicho para una madre; `nil` = sirve.
    static func revisar(nombre: String, tipo: String, bytes: Int64) -> String? {
        if bytes <= 0 { return "Ese archivo está vacío." }
        if bytes > maxBytes { return "«\(nombre)» pesa más de 25 MB. Elige una foto más ligera o un PDF más corto." }
        if !(tipo.hasPrefix("image/") || tipo == "application/pdf") { return "Solo se aceptan fotos y PDF." }
        return nil
    }

    /// El nombre que se muestra y se manda: sin rutas ni espacios de más; con uno de respaldo si viene vacío.
    static func nombreLimpio(_ nombre: String?, tipo: String) -> String {
        var limpio = nombre ?? ""
        if let barra = limpio.range(of: "/", options: .backwards) { limpio = String(limpio[barra.upperBound...]) }
        limpio = limpio.trimmingCharacters(in: .whitespacesAndNewlines)
        if !limpio.isEmpty { return limpio }
        return tipo == "application/pdf" ? "comprobante.pdf" : "comprobante.jpg"
    }

    /// «1.2 MB» o «340 KB».
    static func tamanoLegible(_ bytes: Int64) -> String {
        if bytes >= 1024 * 1024 { return String(format: "%.1f MB", Double(bytes) / (1024.0 * 1024.0)) }
        if bytes >= 1024 { return "\(bytes / 1024) KB" }
        return "\(bytes) B"
    }
}
