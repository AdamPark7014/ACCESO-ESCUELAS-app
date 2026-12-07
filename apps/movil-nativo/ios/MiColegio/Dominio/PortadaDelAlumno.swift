import Foundation

/// «Hoy» del alumno (boceto aprobado por Adam el 06-12-2026,
/// `docs/bocetos/app-portada-alumno.png`): su clase de ahora o la siguiente, lo
/// que tiene que entregar ordenado por fecha y sus calificaciones nuevas. En fin
/// de semana: lo del primer día de clases, la semana, su promedio y cómo va en
/// cada materia. Puro. Espejo de `dominio/PortadaDelAlumno.kt`.
struct PromedioDeMateria: Equatable {
    let curso: String
    let promedio: Double
}

enum PortadaDelAlumno {
    static let primerasPorEntregar = 3
    static let notasNuevas = 3

    private static let nombres = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]

    /// Lo que tiene que entregar, lo más urgente primero (el servidor ya lo manda así).
    static func porEntregar(_ c: ClasesDelAlumno?) -> [TareaQueSigue]? { PortadaDeLaFamilia.porEntregar(c) }

    /// La pastilla de la tarea: «Atrasada», «Hoy», «Mañana», «Jue», «14 dic».
    static func pastilla(_ t: TareaQueSigue, hoy: MomentoEscolar, zona: TimeZone) -> String {
        if t.grupo == .vencida { return "Atrasada" }
        guard let dia = PortadaDeLaFamilia.diaEnZona(t.venceEn, zona: zona) else { return "Sin fecha" }
        let n = hoy.diasHasta(dia)
        if n <= 0 { return "Hoy" }
        if n == 1 { return "Mañana" }
        if n < 7 { return PortadaDeLaFamilia.diaCorto(dia) }
        return PortadaDeLaFamilia.fechaCorta(dia)
    }

    /// Debajo del título, cuándo vence: «hoy 23:59», «mañana 8:00», «jueves», «el 15 dic» o «venció el 3 dic».
    static func cuandoVence(_ t: TareaQueSigue, hoy: MomentoEscolar, zona: TimeZone) -> String? {
        guard let dia = PortadaDeLaFamilia.diaEnZona(t.venceEn, zona: zona) else { return nil }
        if t.grupo == .vencida { return "venció el \(PortadaDeLaFamilia.fechaCorta(dia))" }
        let hora = momento(t.venceEn, zona: zona).map { String(format: "%d:%02d", $0.hora, $0.minuto) }
        let n = hoy.diasHasta(dia)
        if n <= 0 { return ["hoy", hora].compactMap { $0 }.joined(separator: " ") }
        if n == 1 { return ["mañana", hora].compactMap { $0 }.joined(separator: " ") }
        if n < 7 { return nombres[dia.diaIso - 1].lowercased() }
        return "el \(PortadaDeLaFamilia.fechaCorta(dia))"
    }

    /// La hora de un instante ISO en la zona del colegio; `nil` si es solo una fecha.
    private static func momento(_ iso: String?, zona: TimeZone) -> MomentoEscolar? {
        guard let iso = iso, iso.count > 10, iso[iso.index(iso.startIndex, offsetBy: 10)] == "T" else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let g = ISO8601DateFormatter()
        g.formatOptions = [.withInternetDateTime]
        guard let fecha = f.date(from: iso) ?? g.date(from: iso) else { return nil }
        return MomentoEscolar(fecha, zona: zona)
    }

    /// ¿Pide atención ya? (atrasada o de hoy). Se marca con el color de Notas, no con rojo.
    static func urgente(_ t: TareaQueSigue) -> Bool { t.grupo == .vencida || t.grupo == .hoy }

    /// El siguiente día con clases a partir de mañana (el lunes, visto desde el sábado).
    static func primerDiaDeClases(_ hoy: MomentoEscolar) -> MomentoEscolar {
        var d = hoy.masDias(1)
        while d.diaIso >= 6 { d = d.masDias(1) }
        return d
    }

    /// Lo que vence de hoy a ese día (sin lo atrasado: eso va en su propia lista).
    static func paraElDia(_ c: ClasesDelAlumno?, dia: MomentoEscolar, zona: TimeZone) -> [TareaQueSigue]? {
        porEntregar(c)?.filter { t in
            if t.grupo == .vencida { return false }
            guard let d = PortadaDeLaFamilia.diaEnZona(t.venceEn, zona: zona) else { return false }
            return d.diasHasta(dia) >= 0
        }
    }

    /// Lo que ya venció pero el maestro todavía acepta.
    static func atrasadas(_ c: ClasesDelAlumno?) -> [TareaQueSigue]? { porEntregar(c)?.filter { $0.grupo == .vencida } }

    /// Cuántos colores de materia hay (`ColoresDeMateria` en Tema.swift y Tema.kt).
    static let coloresDeMateria = 8

    /// El color de identidad de la materia, el mismo en las dos apps: suma de las unidades UTF-16 del nombre, módulo 8.
    static func indiceDeMateria(_ curso: String) -> Int { curso.utf16.reduce(0) { $0 + Int($1) } % coloresDeMateria }

    /// Lo que vence de hoy a siete días.
    static func enLaSemana(_ c: ClasesDelAlumno?, hoy: MomentoEscolar, zona: TimeZone) -> Int? {
        porEntregar(c)?.filter { t in
            guard let d = PortadaDeLaFamilia.diaEnZona(t.venceEn, zona: zona) else { return false }
            let n = hoy.diasHasta(d)
            return n >= 0 && n <= 7
        }.count
    }

    /// Cómo va por materia, de la más baja a la más alta: arriba, dónde echarle ganas.
    static func comoVas(_ c: ClasesDelAlumno?) -> [PromedioDeMateria]? {
        c?.promedios.compactMap { p in p.total.map { PromedioDeMateria(curso: p.curso, promedio: $0) } }
            .sorted { $0.promedio < $1.promedio }
    }

    /// «Lunes 7»: el título de la sección del fin de semana.
    static func nombreDelDia(_ dia: MomentoEscolar) -> String { "\(nombres[dia.diaIso - 1]) \(dia.dia)" }

    /// La línea de debajo de la clase: maestro, o cuántas tiene ese día.
    static func detalleDeClase(_ c: ClaseClave, horario: [BloqueHorario]) -> String {
        var partes: [String] = []
        if let d = c.bloque.docentes.first { partes.append(d) }
        if !c.ahora {
            let ese = horario.filter { $0.dia == c.fecha.diaIso }.count
            partes.append(ese <= 1 ? "tu única clase de ese día" : c.enDias == 0 ? "\(ese) clases hoy" : "la primera de \(ese) clases")
        }
        return partes.joined(separator: " · ")
    }
}
