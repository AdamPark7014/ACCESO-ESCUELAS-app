import Foundation
import UniformTypeIdentifiers

/// Lo que salió de leer el archivo que se eligió: el archivo listo, o por qué no sirve (ya dicho para una madre).
struct LecturaDeArchivo {
    let archivo: ArchivoPorSubir?
    let error: String?
}

/// El comprobante de un justificante: una foto o un PDF del selector de archivos. Espejo de `ui/Archivos.kt`.
///
/// Sin permisos: el selector de archivos de iOS entrega solo lo que la persona eligió. Los tipos, el tope de 25 MB y
/// los textos son los de `Comprobantes` (dominio); aquí solo se lee el archivo del disco.
enum ArchivosDeComprobante {

    /// Lo que se ofrece en el selector.
    static let tipos: [UTType] = [.image, .pdf]

    /// Lee el archivo elegido fuera del hilo principal: una foto de 20 MB no congela la pantalla.
    static func leer(_ url: URL) async -> LecturaDeArchivo {
        await Task.detached(priority: .userInitiated) { leerAhora(url) }.value
    }

    private static func leerAhora(_ url: URL) -> LecturaDeArchivo {
        // El archivo elegido vive fuera de la app: se pide acceso mientras se lee.
        let conAcceso = url.startAccessingSecurityScopedResource()
        defer { if conAcceso { url.stopAccessingSecurityScopedResource() } }

        let crudo = url.lastPathComponent
        let valores = try? url.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey])
        let tipo = Comprobantes.tipoDeContenido(nombre: crudo, tipoDelSistema: valores?.contentType?.preferredMIMEType)
        let nombre = Comprobantes.nombreLimpio(crudo, tipo: tipo)

        // El tamaño primero: no se carga en memoria un archivo enorme para enterarse de que no sirve.
        if let tamano = valores?.fileSize, let falla = Comprobantes.revisar(nombre: nombre, tipo: tipo, bytes: Int64(tamano)) {
            return LecturaDeArchivo(archivo: nil, error: falla)
        }
        guard let datos = try? Data(contentsOf: url) else {
            return LecturaDeArchivo(archivo: nil, error: "No pudimos leer ese archivo. Elige otro.")
        }
        if let falla = Comprobantes.revisar(nombre: nombre, tipo: tipo, bytes: Int64(datos.count)) {
            return LecturaDeArchivo(archivo: nil, error: falla)
        }
        return LecturaDeArchivo(archivo: ArchivoPorSubir(nombre: nombre, tipo: tipo, datos: datos), error: nil)
    }
}
