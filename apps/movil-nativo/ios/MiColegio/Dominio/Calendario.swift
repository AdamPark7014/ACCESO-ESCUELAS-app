import Foundation

/// Un evento del calendario del colegio, ya recortado por el servidor.
///
/// `GET /calendario` está abierto al TUTOR y le llega filtrado: los eventos sin
/// curso son del plantel y los ve todo el mundo; los de un curso, solo si es de
/// un grupo de sus hijos. **El recorte lo hace el servidor**; aquí no se vuelve
/// a decidir quién ve qué.
struct EventoDelCalendario: Equatable {
    let id: String
    let titulo: String
    /// ISO con hora.
    let inicia: String
    /// El nombre del curso, o `nil` cuando el evento es del plantel entero.
    let curso: String?
}

struct EventoProximo: Equatable {
    let id: String
    let titulo: String
    let inicia: String
    let curso: String?
}

/// Un día en que el plantel no abre. `nivel` a `nil` = todo el colegio.
struct DiaSinClases: Equatable {
    let id: String
    /// «YYYY-MM-DD», día de calendario del colegio.
    let fecha: String
    let motivo: String
    let nivel: String?
}

struct DiaSinClasesProximo: Equatable {
    let id: String
    let fecha: String
    let motivo: String
    let nivel: String?
    /// 0 = hoy, 1 = mañana.
    let enDias: Int
}

/// Lo que viene en el calendario del colegio.
///
/// Espejo de `apps/web/app/familia/_piezas/calendario.ts`. Dos preguntas
/// distintas y dos rutas distintas:
///
/// 1. **¿Qué hay?** `GET /calendario`.
/// 2. **¿Mañana hay clases?** `GET /inasistencia/calendario`, que también
///    admite al TUTOR y devuelve los días no laborables. Es la pregunta de
///    todos los domingos por la noche.
///
/// ── El día de un evento es su día LOCAL ──
///
/// `inicia` es ISO con hora. Un examen guardado como `2026-09-21T00:00:00Z` cae
/// el **20** de septiembre en el horario del centro de México. Aquí no se hace
/// aritmética de fechas a mano: se compara contra el día escolar que
/// `RelojEscolar` calcula en la zona del plantel.
enum Calendario {

    /// Los eventos que aún no han pasado, del más cercano al más lejano.
    ///
    /// Se compara contra el instante actual y no contra el principio del día: un
    /// examen de esta mañana a las nueve, a las once ya no es «lo que viene».
    /// La ventana existe para que la lista no se llene con la excursión de junio.
    static func eventosProximos(
        _ eventos: [EventoDelCalendario],
        dias: Int = 30,
        ahora: Date,
        limite: Int = 4
    ) -> [EventoProximo] {
        let hasta = ahora.addingTimeInterval(Double(dias) * 86_400)

        let dentro = eventos.filter { e in
            guard let cuando = RelojEscolar.instante(e.inicia) else { return false }
            return cuando >= ahora && cuando <= hasta
        }

        let ordenados = dentro.sorted { a, b in
            if a.inicia != b.inicia { return a.inicia < b.inicia }
            return a.id < b.id
        }

        return ordenados.prefix(max(0, limite)).map { e in
            EventoProximo(id: e.id, titulo: e.titulo, inicia: e.inicia, curso: e.curso)
        }
    }

    /// Los próximos días en que el plantel no abre, para los niveles que le tocan.
    ///
    /// `nivel` a `nil` en la fila significa «todo el colegio» y le sirve a
    /// cualquier familia. Con nivel, solo se le enseña a quien tenga un hijo en
    /// ese nivel: a la madre de un niño de preescolar no le importa que
    /// secundaria tenga consejo técnico, y decírselo la hace dudar de si mañana
    /// lleva al suyo o no.
    ///
    /// Las fechas se comparan como cadenas «YYYY-MM-DD», que es como llegan del
    /// servidor y como `RelojEscolar.fechaEscolarDeHoy` devuelve el día del
    /// colegio. Es deliberado: convertirlas a fecha para compararlas es cómo se
    /// cuela el fallo de la zona horaria.
    static func diasSinClasesProximos(
        _ dias: [DiaSinClases],
        nivelesDeLaFamilia: [String],
        hoy: String,
        limite: Int = 3
    ) -> [DiaSinClasesProximo] {
        let mios = Set(nivelesDeLaFamilia)

        let suyos = dias.filter { d in
            guard d.fecha >= hoy else { return false }
            guard let nivel = d.nivel else { return true }
            return mios.contains(nivel)
        }

        let ordenados = suyos.sorted { a, b in
            if a.fecha != b.fecha { return a.fecha < b.fecha }
            return a.id < b.id
        }

        return ordenados.prefix(max(0, limite)).map { d in
            DiaSinClasesProximo(
                id: d.id,
                fecha: d.fecha,
                motivo: d.motivo,
                nivel: d.nivel,
                enDias: diferenciaEnDias(desde: hoy, hasta: d.fecha)
            )
        }
    }

    /// Cuántos días de calendario hay entre dos «YYYY-MM-DD».
    ///
    /// Se hace a mediodía UTC a propósito: sumar 86 400 segundos sobre
    /// medianoche cruza mal los cambios de horario, y a mediodía sobra margen
    /// para que ninguna hora de verano mueva el día.
    static func diferenciaEnDias(desde: String, hasta: String) -> Int {
        guard let a = RelojEscolar.instante("\(desde)T12:00:00.000Z"),
              let b = RelojEscolar.instante("\(hasta)T12:00:00.000Z") else { return 0 }
        return Int((b.timeIntervalSince(a) / 86_400).rounded())
    }

    /// «hoy» / «mañana» / `nil`. Lo demás lo pone la pantalla con la fecha.
    static func cuandoEnPalabras(_ enDias: Int) -> String? {
        if enDias == 0 { return "hoy" }
        if enDias == 1 { return "mañana" }
        return nil
    }

    /// «2026-09-08» → «8 de septiembre».
    ///
    /// Escrito a mano y no con `DateFormatter`, por lo mismo que las horas de
    /// `RelojEscolar`: un formateador de fechas depende de la configuración
    /// regional del aparato, y el mismo día saldría «8 de septiembre»,
    /// «September 8» o «8 sept» según el idioma del teléfono. Aquí la app habla
    /// español y punto.
    static func fechaLegible(_ fecha: String) -> String {
        let partes = fecha.split(separator: "-", omittingEmptySubsequences: false)
        guard partes.count == 3,
              let mes = Int(partes[1]),
              let dia = Int(partes[2]),
              mes >= 1, mes <= 12 else { return fecha }
        return "\(dia) de \(mesesEnEspanol[mes - 1])"
    }

    private static let mesesEnEspanol = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    ]
}
