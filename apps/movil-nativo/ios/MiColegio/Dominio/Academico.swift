import Foundation

/// Una calificación tal como llega de `GET /alumnos/:id/calificaciones`.
///
/// Ojo: esa ruta devuelve **todas** las del alumno, de todos los periodos y de
/// todos los ciclos. Así está hecha y para la pantalla de boletas es lo
/// correcto. Aquí es justo el peligro; ver `Academico`.
struct CalificacionDelHijo: Equatable {
    let id: String
    let cursoId: String
    /// El nombre del curso, cuando la relación vino incluida.
    let curso: String?
    /// El `PeriodoEvaluacion.nombre` con el que se guardó.
    let periodo: String
    let valor: Double
    let comentario: String?
}

/// Una materia con lo que lleva el hijo en el periodo que se está mirando.
struct MateriaDelHijo: Equatable {
    let cursoId: String
    let materia: String
    let valor: Double
    /// Lo que escribió el maestro. Cadena vacía = no escribió nada.
    let comentario: String
    let aprobada: Bool
}

/// Las calificaciones del hijo, dichas de forma que signifiquen algo.
///
/// Espejo de `apps/web/app/familia/_piezas/academico.ts`.
///
/// ── El defecto que esto cierra ──
///
/// La portada decía «Promedio 82». Un entero, sin materias, sin periodo y sin
/// decir de dónde salía.
///
/// ── La regla que no se negocia ──
///
/// **Todo promedio que se enseñe al lado de las faltas se acota al mismo
/// tramo.** `Calificacion` guarda todos los periodos y todos los ciclos, y
/// promediarlos enteros produce exactamente el mensaje que ya salió una vez:
/// «3 faltas este bimestre; promedio 82», con el 82 calculado sobre la vida
/// escolar completa. Son dos ventanas distintas pegadas y el papá no tiene cómo
/// notarlo. Por eso `promedioDelTramo` **exige** la clave del periodo y
/// devuelve `nil` cuando no la hay, en vez de caer en «promedia lo que sea».
enum Academico {

    /// Debajo de esto la boleta lo marca como materia a recuperar.
    static let aprobatoria: Double = 60

    /// Cuando la relación con el curso no vino incluida.
    static let materiaSinNombre = "Materia"

    /// Las materias del tramo, de la más baja a la más alta.
    ///
    /// De peor a mejor y no alfabético: lo que un papá abre esto a buscar es qué
    /// materia lleva mal, y ponerla la séptima de la lista es esconderla. Con
    /// empate manda el nombre, para que el orden no baile entre dos visitas.
    ///
    /// `clave` es el `PeriodoEvaluacion.nombre`. Sin ella se devuelve la lista
    /// vacía: es preferible que la pantalla diga «todavía no hay nada de este
    /// periodo» a que mezcle el bimestre de ahora con el de hace dos años.
    static func materiasDelTramo(
        _ calificaciones: [CalificacionDelHijo],
        clave: String?
    ) -> [MateriaDelHijo] {
        guard let clave = clave, !clave.isEmpty else { return [] }

        let delTramo = calificaciones
            .filter { $0.periodo == clave }
            .map { c in
                MateriaDelHijo(
                    cursoId: c.cursoId,
                    materia: c.curso ?? materiaSinNombre,
                    valor: c.valor,
                    comentario: c.comentario ?? "",
                    aprobada: c.valor >= aprobatoria
                )
            }

        return delTramo.sorted { a, b in
            if a.valor != b.valor { return a.valor < b.valor }
            let porNombre = Cotejo.comparar(a.materia, b.materia)
            if porNombre != 0 { return porNombre < 0 }
            // Desempate que el TypeScript no necesita: su `sort` es estable y el
            // de Swift no lo promete.
            return a.cursoId < b.cursoId
        }
    }

    /// El promedio de UN tramo, o `nil`.
    ///
    /// `nil` significa dos cosas distintas y las dos se dicen igual en pantalla
    /// —«todavía no hay calificaciones»—: que no se sabe de qué periodo
    /// hablamos, o que en ese periodo aún no le han capturado ninguna. Las dos
    /// son «no hay número», y ninguna autoriza a enseñar el promedio de otra
    /// cosa.
    static func promedioDelTramo(
        _ calificaciones: [CalificacionDelHijo],
        clave: String?
    ) -> Double? {
        let materias = materiasDelTramo(calificaciones, clave: clave)
        if materias.isEmpty { return nil }
        let suma = materias.reduce(0.0) { $0 + $1.valor }
        return suma / Double(materias.count)
    }

    /// Qué periodos hay en lo capturado, en el orden en que se guardaron.
    ///
    /// El TypeScript hace `[...new Set(...)]`, y el `Set` de JavaScript conserva
    /// el orden de inserción. El de Swift **no**, así que aquí se lleva un
    /// arreglo aparte. Copiar aquella línea con un `Set` de Swift habría dejado
    /// la lista de periodos revuelta en cada arranque.
    static func periodosCapturados(_ calificaciones: [CalificacionDelHijo]) -> [String] {
        var vistos: Set<String> = []
        var salida: [String] = []
        for c in calificaciones {
            if vistos.insert(c.periodo).inserted { salida.append(c.periodo) }
        }
        return salida
    }

    /// El promedio redondeado, como se enseña. Fuera de la vista para poder
    /// probarlo: `Int(x)` trunca y `82.6` saldría como 82.
    static func promedioLegible(_ promedio: Double) -> String {
        "\(Int(promedio.rounded()))"
    }
}
