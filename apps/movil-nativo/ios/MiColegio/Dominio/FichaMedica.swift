import Foundation

/// La ficha médica del hijo en el teléfono. Pura; mismas frases que la web
/// (`app/alumnos/_piezas/ficha-medica.ts`) y que `FichaMedica.kt`.
struct AlergiaDelHijo: Equatable { let sustancia: String; let reaccion: String; let gravedad: String }
struct MedicamentoDelHijo: Equatable { let nombre: String; let dosis: String; let horario: String }
struct ContactoDeEmergencia: Equatable {
    let nombre: String
    let parentesco: String
    let telefono: String
    let puedeRecoger: Bool
}

struct FichaDelHijo: Equatable {
    let alumnoId: String
    let tipoSangre: String?
    let alergias: [AlergiaDelHijo]
    let padecimientos: String
    let medicamentos: [MedicamentoDelHijo]
    let indicaciones: String
    let contactos: [ContactoDeEmergencia]
    let seguroAseguradora: String?
    let seguroPoliza: String?
    let medicoNombre: String?
    let medicoTelefono: String?
    let actualizadaEn: String?
}

enum FichaMedica {
    static func gravedadLegible(_ g: String) -> String {
        switch g {
        case "GRAVE": return "grave"
        case "MODERADA": return "moderada"
        default: return "leve"
        }
    }

    /// «Alergia grave a Penicilina y tiene un padecimiento.» o `nil`.
    static func fraseDeAlerta(_ f: FichaDelHijo) -> String? {
        let graves = f.alergias.filter { $0.gravedad == "GRAVE" }.map { $0.sustancia }
        var partes: [String] = []
        if graves.count == 1 { partes.append("Alergia grave a \(graves[0])") }
        else if graves.count > 1 { partes.append("Alergias graves a \(unir(graves))") }
        if !f.padecimientos.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            partes.append(graves.isEmpty ? "Tiene un padecimiento" : "tiene un padecimiento")
        }
        return partes.isEmpty ? nil : partes.joined(separator: " y ") + "."
    }

    private static func unir(_ xs: [String]) -> String {
        guard xs.count > 1, let ultimo = xs.last else { return xs.first ?? "" }
        return xs.dropLast().joined(separator: ", ") + " y " + ultimo
    }

    /// «222 123 4567»; con lada internacional, «+52 222 123 4567».
    static func telefonoLegible(_ t: String) -> String {
        let d = t.filter { $0.isNumber }
        guard d.count >= 10 else { return t }
        let local = Array(d.suffix(10))
        let base = String(local[0..<3]) + " " + String(local[3..<6]) + " " + String(local[6...])
        return d.count > 10 ? "+\(d.prefix(d.count - 10)) \(base)" : base
    }

    static func estaVacia(_ f: FichaDelHijo) -> Bool {
        (f.tipoSangre ?? "").isEmpty && f.alergias.isEmpty && f.padecimientos.trimmingCharacters(in: .whitespaces).isEmpty
            && f.medicamentos.isEmpty && f.indicaciones.trimmingCharacters(in: .whitespaces).isEmpty
            && f.contactos.isEmpty && (f.seguroAseguradora ?? "").isEmpty && (f.medicoNombre ?? "").isEmpty
    }
}
