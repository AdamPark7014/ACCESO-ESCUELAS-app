import Foundation

/// Una tarea del curso, tal como llega en `GET /cursos`.
struct TareaDelCurso: Equatable {
    let id: String
    let titulo: String
    /// ISO. `nil` = sin fecha de entrega, y entonces no es «lo que viene».
    let venceEn: String?
}

/// Un curso con sus tareas. `GET /cursos` ya viene recortado a los grupos de
/// los hijos del tutor, pero devuelve el curso entero con TODAS sus tareas,
/// incluidas las de agosto.
struct CursoConTareas: Equatable {
    let id: String
    let nombre: String
    let grupoId: String
    /// Para poder nombrar al destinatario cuando ningún hijo está en ese grupo.
    let grupoNombre: String?
    let tareas: [TareaDelCurso]
}

/// Una entrega que viene, ya con el hijo al que le toca.
struct TareaProxima: Equatable {
    let id: String
    let titulo: String
    let curso: String
    /// Para poder pedir el detalle del curso y saber si la entregó.
    let cursoId: String
    /// De qué hijo es. Con dos hijos en distintos grupos, sin esto no se entiende.
    let hijo: String
    /// `nil` si la tarea es de un grupo que no es de ninguno de sus hijos.
    let hijoId: String?
    let venceEn: String
    /// `true` entregada, `false` pendiente, **`nil` no se sabe**.
    ///
    /// El tercer valor no es un descuido. **No sale de `_count.entregas`**, que
    /// es el número de entregas del GRUPO: confundirlo sería decirle a una
    /// familia que su hijo entregó cuando entregaron sus compañeros. Sale de
    /// abrir el curso, y `nil` significa que ese curso no se abrió. Un `false`
    /// de más es una madre regañando a un niño que sí entregó.
    let entregada: Bool?
}

/// Lo que se sabe de las entregas tras abrir unos cuantos cursos.
struct EntregasSabidas: Equatable {
    /// Cursos que sí se abrieron. Fuera de aquí no se afirma nada.
    let cursosConsultados: Set<String>
    /// Claves «alumnoId:tareaId». Mismo formato que el digest semanal.
    let entregadas: Set<String>

    /// Cuando no se abrió ninguno. Todo queda en «no lo sé».
    static let ninguna = EntregasSabidas(cursosConsultados: [], entregadas: [])
}

/// Lo que hay que entregar, agrupado por hijo y ya recortado.
struct TareasDelHijo: Equatable {
    /// `nil` en el grupo residual de las tareas sin hijo identificado.
    let hijoId: String?
    let hijo: String
    /// Las que caben en pantalla, de la más urgente a la menos.
    let visibles: [TareaProxima]
    /// Cuántas quedaron fuera del recorte. Cero = se enseñan todas.
    let ocultas: Int
    /// Las que de verdad tiene por delante, quepan o no.
    let total: Int
    /// Cuántas de las visibles constan como no entregadas. Nunca cuenta los «no lo sé».
    let pendientes: Int
}

/// Las tareas que están por vencer, **de cada hijo**.
///
/// Espejo de `apps/web/app/familia/_piezas/tareas.ts` (485 líneas de prueba).
///
/// ── Por qué el recorte es por hijo y no por familia ──
///
/// Antes esto devolvía una lista plana con las cinco más urgentes de TODA la
/// familia. Con un hijo funciona. Con tres —y uno en secundaria, con seis
/// materias que ponen tarea cada semana— el mayor se come la lista entera y los
/// otros dos desaparecen de la pantalla sin que nada lo diga. El papá no ve una
/// lista incompleta: ve una lista donde su hija de primaria no tiene nada que
/// entregar, que es una afirmación falsa que el portal nunca hizo en voz alta.
///
/// Ahora el corte es por hijo y lo que no cabe se cuenta —«y 4 más»—, que es la
/// mitad del arreglo: un recorte silencioso vuelve a ser el mismo fallo.
enum Tareas {

    /// Tres semanas. Un papá quiere ver lo que viene, no el temario.
    static let diasDeVentana = 21

    /// La ventana de «¿la entregó?» es más corta que la de la lista a propósito:
    /// eso solo importa de lo que vence ya, y recortar aquí es lo que hace que
    /// el tope de cursos alcance con tres hijos.
    static let diasParaPreguntarPorLaEntrega = 7

    /// Cuando la tarea es de un grupo donde no hay ningún hijo y el curso ni
    /// siquiera trae nombre de grupo.
    static let etiquetaSinHijo = "tu hijo"

    /// Todas las tareas de la ventana, ordenadas por fecha, **una fila por hijo**.
    ///
    /// Una tarea de un grupo con dos hermanos matriculados sale dos veces, una
    /// en el renglón de cada uno. Eso antes se consideraba un duplicado y se
    /// quitaba; es al revés: Ana puede haber entregado y Luis no, y una sola
    /// fila obliga a elegir a cuál de los dos mentirle.
    ///
    /// Sin límite a propósito. El recorte lo decide `porHijo`, que es quien sabe
    /// cuántas caben en la pantalla de cada uno.
    static func proximas(
        cursos: [CursoConTareas],
        hijos: [HijoConSuDia],
        dias: Int = diasDeVentana,
        ahora: Date,
        entregas: EntregasSabidas = .ninguna
    ) -> [TareaProxima] {
        // Los hijos de cada grupo, en el orden en que vienen los hijos.
        var hijosDeGrupo: [String: [HijoConSuDia]] = [:]
        for h in hijos {
            guard let grupoId = h.grupoId else { continue }
            hijosDeGrupo[grupoId, default: []].append(h)
        }

        let desde = ahora
        let hasta = ahora.addingTimeInterval(Double(dias) * 86_400)

        var salida: [TareaProxima] = []

        for curso in cursos {
            let suyas = curso.tareas.filter { t in
                guard let venceEn = t.venceEn,
                      let cuando = RelojEscolar.instante(venceEn) else { return false }
                return cuando >= desde && cuando <= hasta
            }
            if suyas.isEmpty { continue }

            // Sin ningún hijo en ese grupo se nombra el grupo y no se inventa un
            // niño. No debería pasar —el servidor recorta a los grupos de sus
            // hijos— pero un alumno recién cambiado de salón lo produce.
            //
            // Escrito con un `for` y no con `map` encadenado sobre un opcional:
            // aquí no hay compilador que avise, y una cadena de inferencia con
            // tuplas con nombre es justo donde Swift se atasca.
            var destinatarios: [(id: String?, nombre: String)] = []
            if let deEsteGrupo = hijosDeGrupo[curso.grupoId], !deEsteGrupo.isEmpty {
                for h in deEsteGrupo {
                    destinatarios.append((id: h.alumnoId, nombre: h.nombre))
                }
            } else {
                destinatarios.append((id: nil, nombre: curso.grupoNombre ?? etiquetaSinHijo))
            }

            for t in suyas {
                guard let venceEn = t.venceEn else { continue }
                for d in destinatarios {
                    salida.append(
                        TareaProxima(
                            id: t.id,
                            titulo: t.titulo,
                            curso: curso.nombre,
                            cursoId: curso.id,
                            hijo: d.nombre,
                            hijoId: d.id,
                            venceEn: venceEn,
                            entregada: estadoDeEntrega(
                                cursoId: curso.id,
                                alumnoId: d.id,
                                tareaId: t.id,
                                entregas: entregas
                            )
                        )
                    )
                }
            }
        }

        // Por fecha, y con desempate: el `sort` de JavaScript es estable y el
        // `sorted` de Swift no promete serlo. Sin el desempate, dos tareas que
        // vencen a la misma hora podrían intercambiarse entre dos repintados.
        return salida.sorted { a, b in
            if a.venceEn != b.venceEn { return a.venceEn < b.venceEn }
            if a.id != b.id { return a.id < b.id }
            return (a.hijoId ?? "") < (b.hijoId ?? "")
        }
    }

    /// Las tareas por hijo, en el orden en que vienen los hijos.
    ///
    /// El orden de los grupos es el de `hijos` —que la pantalla ya ordenó de
    /// forma estable— y no el de la tarea más urgente: un papá que abre el
    /// portal dos días seguidos no debería encontrarse a sus hijos cambiados de
    /// sitio porque el de en medio tenga un examen antes.
    ///
    /// Los hijos sin nada que entregar **sí aparecen**, con la lista vacía. Es
    /// información: «Sofía no tiene nada esta semana» es lo que el papá vino a
    /// saber, y esconder al hijo sin tareas es exactamente cómo se degradaba
    /// antes.
    static func porHijo(
        cursos: [CursoConTareas],
        hijos: [HijoConSuDia],
        limite: Int = 4,
        dias: Int = diasDeVentana,
        ahora: Date,
        entregas: EntregasSabidas = .ninguna
    ) -> [TareasDelHijo] {
        let todas = proximas(
            cursos: cursos, hijos: hijos, dias: dias, ahora: ahora, entregas: entregas
        )

        var posicion: [String: Int] = [:]
        for (i, h) in hijos.enumerated() { posicion[h.alumnoId] = i }

        var cubos: [[TareaProxima]] = Array(repeating: [], count: hijos.count)
        var residual: [TareaProxima] = []

        for t in todas {
            if let id = t.hijoId, let i = posicion[id] {
                cubos[i].append(t)
            } else {
                residual.append(t)
            }
        }

        var filas: [TareasDelHijo] = []
        for (i, h) in hijos.enumerated() {
            filas.append(fila(hijoId: h.alumnoId, nombre: h.nombre, lista: cubos[i], limite: limite))
        }
        if !residual.isEmpty {
            let nombre = residual.first?.hijo ?? etiquetaSinHijo
            filas.append(fila(hijoId: nil, nombre: nombre, lista: residual, limite: limite))
        }
        return filas
    }

    /// Los cursos que conviene abrir para saber si las entregó, en orden de
    /// urgencia y sin repetir.
    ///
    /// `tareas` tiene que venir ya ordenada por fecha —que es como sale de
    /// `proximas`—: en cuanto aparece una que vence fuera de la ventana corta,
    /// se corta.
    static func cursosPorConsultar(
        _ tareas: [TareaProxima],
        dias: Int = diasParaPreguntarPorLaEntrega,
        ahora: Date
    ) -> [String] {
        let hasta = ahora.addingTimeInterval(Double(dias) * 86_400)
        var vistos: Set<String> = []
        var salida: [String] = []
        for t in tareas {
            guard let cuando = RelojEscolar.instante(t.venceEn) else { continue }
            if cuando > hasta { break } // vienen ordenadas por fecha
            if vistos.insert(t.cursoId).inserted { salida.append(t.cursoId) }
        }
        return salida
    }

    // MARK: - Cocina interna

    /// `nil` = ese curso no se abrió; no se afirma nada sobre él.
    private static func estadoDeEntrega(
        cursoId: String,
        alumnoId: String?,
        tareaId: String,
        entregas: EntregasSabidas
    ) -> Bool? {
        guard let alumnoId = alumnoId else { return nil }
        guard entregas.cursosConsultados.contains(cursoId) else { return nil }
        return entregas.entregadas.contains("\(alumnoId):\(tareaId)")
    }

    private static func fila(
        hijoId: String?,
        nombre: String,
        lista: [TareaProxima],
        limite: Int
    ) -> TareasDelHijo {
        let visibles = limite >= 0 ? Array(lista.prefix(limite)) : lista
        return TareasDelHijo(
            hijoId: hijoId,
            hijo: nombre,
            visibles: visibles,
            ocultas: max(0, lista.count - visibles.count),
            total: lista.count,
            // Solo los `false`. Un «no lo sé» nunca cuenta como pendiente.
            pendientes: visibles.filter { $0.entregada == false }.count
        )
    }
}
