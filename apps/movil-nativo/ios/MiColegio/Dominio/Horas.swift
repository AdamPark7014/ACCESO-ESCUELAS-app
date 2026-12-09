import Foundation

/// La única forma de escribir una hora y un rango de horas: 24 h, sin cero inicial y con raya («8:00–9:30»). Copia de
/// `packages/dominio/src/horas.ts`, con las mismas pruebas; la web, Android e iOS escriben igual (capataz, 07-12-2026).
enum Horas {
    /// «08:05» → «8:05».
    static func sinCero(_ hhmm: String) -> String {
        // Igual que la expresión `^0(\d)` de la web y Android: solo un cero seguido de otro dígito.
        let chars = Array(hhmm)
        return chars.count >= 2 && chars[0] == "0" && chars[1].isASCII && chars[1].isNumber ? String(hhmm.dropFirst()) : hhmm
    }

    /// «08:00», «09:30» → «8:00–9:30».
    static func rango(_ inicio: String, _ fin: String) -> String {
        "\(sinCero(inicio))–\(sinCero(fin))"
    }
}
