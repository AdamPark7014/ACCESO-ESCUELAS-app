import Foundation

/// Los avisos de la familia en QuillSlate «solo accesos» (11-12-2026): quién entró, quién salió, la inasistencia, lo que
/// toca pagar y los permisos. Lo demás (tareas, calificaciones, comunicados…) sigue en la base —son filas viejas— pero
/// no se enseña: la app no tiene a dónde llevarlo.
///
/// Todo sale de `GET /familia/notificaciones` (las últimas 100) y de `PATCH /familia/notificaciones/:id/leer`; aquí solo
/// se decide qué se dice. Espejo de `AvisosDeAcceso.kt`.

/// A dónde lleva tocar un aviso.
enum DestinoDeAviso: Equatable {
    /// El día de ese hijo: sus pasos por la puerta.
    case diaDelHijo
    /// La pestaña de pagos.
    case pagos
    /// Privacidad y rostro.
    case privacidad
    /// No lleva a ninguna parte: se lee y ya.
    case ninguno
}

/// Un renglón de la bandeja, ya dicho para una persona.
struct RenglonDeAviso: Equatable {
    let id: String
    /// «Mateo entró», «Mateo salió» o el título que mandó el colegio.
    let titulo: String
    /// La segunda línea: lo que dice el colegio. `nil` en los pasos por la puerta, donde sobra.
    let detalle: String?
    /// «Hoy · 7:42 a.m.».
    let cuando: String
    let leido: Bool
    let tipo: String
    let destino: DestinoDeAviso
    /// El hijo del que habla, si se sabe.
    let alumnoId: String?
    /// El día de calendario del colegio al que abre el aviso («2026-12-08»), cuando abre el día de un hijo.
    let fecha: String?
}

enum AvisosDeAcceso {

    /// Los tipos que el producto enseña.
    static let tipos = ["ENTRADA", "SALIDA", "INASISTENCIA", "COBRO", "CONSENTIMIENTO"]

    /// Los pasos por la puerta.
    static let tiposDePaso: Set<String> = ["ENTRADA", "SALIDA"]

    /// Los avisos del producto, los más nuevos primero. A igual hora conserva el orden en que llegaron.
    static func delProducto(_ avisos: [AvisoDelPortal]) -> [AvisoDelPortal] {
        avisos
            .filter { tipos.contains($0.tipo) }
            .enumerated()
            .sorted { a, b in
                let ta = RelojEscolar.instante(a.element.creadoEn)?.timeIntervalSince1970 ?? 0
                let tb = RelojEscolar.instante(b.element.creadoEn)?.timeIntervalSince1970 ?? 0
                return ta != tb ? ta > tb : a.offset < b.offset
            }
            .map { $0.element }
    }

    /// Cuántos faltan por leer: lo que dice la campana.
    static func sinLeer(_ avisos: [AvisoDelPortal]) -> Int {
        delProducto(avisos).filter { $0.leidaEn == nil }.count
    }

    /// «9+» para que la insignia no se coma la barra.
    static func cuentaParaInsignia(_ n: Int) -> String { n > 9 ? "9+" : String(n) }

    static func destinoDe(_ aviso: AvisoDelPortal, hijoConocido: Bool) -> DestinoDeAviso {
        if tiposDePaso.contains(aviso.tipo) || aviso.tipo == "INASISTENCIA" {
            return hijoConocido && aviso.alumnoId != nil ? .diaDelHijo : .ninguno
        }
        if aviso.tipo == "COBRO" { return .pagos }
        if aviso.tipo == "CONSENTIMIENTO" { return .privacidad }
        return .ninguno
    }

    static func renglon(_ e: AvisoConHijo, zona: TimeZone, ahora: Date) -> RenglonDeAviso {
        let a = e.aviso
        let dia = FechasLegibles.diaEscolar(a.creadoEn, zona: zona)
        // Sin un día que consultar no hay a dónde llevar: se lee y ya.
        let destino = destinoDe(a, hijoConocido: e.hijoId != nil && dia != nil)
        let titulo: String
        if let hijo = e.hijo, a.tipo == "ENTRADA" {
            titulo = "\(hijo) entró"
        } else if let hijo = e.hijo, a.tipo == "SALIDA" {
            titulo = "\(hijo) salió"
        } else {
            titulo = a.titulo
        }
        // En un paso por la puerta el cuerpo repite la hora que ya dice «cuando»; en lo demás es el texto del colegio.
        let detalle: String? = (tiposDePaso.contains(a.tipo) && e.hijo != nil)
            ? nil
            : (a.cuerpo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : a.cuerpo)
        return RenglonDeAviso(
            id: a.id,
            titulo: titulo,
            detalle: detalle,
            cuando: FechasLegibles.cuando(a.creadoEn, zona: zona, ahora: ahora),
            leido: a.leidaEn != nil,
            tipo: a.tipo,
            destino: destino,
            alumnoId: e.hijoId,
            fecha: destino == .diaDelHijo ? dia : nil
        )
    }

    /// La lista con ese aviso ya leído. Idempotente: uno que ya estaba leído conserva su hora.
    static func conLeido(_ avisos: [AvisoDelPortal], id: String, leidaEn: String) -> [AvisoDelPortal] {
        avisos.map { a in
            guard a.id == id, a.leidaEn == nil else { return a }
            var b = a
            b.leidaEn = leidaEn
            return b
        }
    }

    /// La lista con ese aviso otra vez sin leer: cuando el servidor no pudo marcarlo.
    static func conSinLeer(_ avisos: [AvisoDelPortal], id: String) -> [AvisoDelPortal] {
        avisos.map { a in
            guard a.id == id else { return a }
            var b = a
            b.leidaEn = nil
            return b
        }
    }

    /// Cuántos sin leer tiene un hijo en concreto.
    static func sinLeerDe(_ avisos: [AvisoDelPortal], alumnoId: String) -> Int {
        delProducto(avisos).filter { $0.alumnoId == alumnoId && $0.leidaEn == nil }.count
    }
}
