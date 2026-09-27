import Foundation

/// En qué orden se enseñan los hijos.
///
/// Espejo de `apps/web/app/familia/_piezas/orden-hijos.ts`, con su misma razón
/// de ser:
///
/// `GET /familia/hijos` los devuelve con `orderBy: { creadoEn: 'desc' }`
/// —la fecha en que administración capturó el expediente—. Para el papá eso es
/// orden aleatorio, y además **cambia**: el día que la escuela rehace el alta
/// de uno de los tres, ese hijo salta al principio de la pantalla y los otros
/// dos se mueven de sitio. Un papá que abre el portal todas las mañanas y busca
/// a su hija por dónde estaba, la pierde.
///
/// Lo natural sería por edad, y no se puede: `Alumno` no tiene fecha de
/// nacimiento. Lo más cercano es el nivel —de mayor a menor, porque el hijo del
/// que más cosas hay que mirar suele ser el mayor—, después el grupo, después
/// el nombre, y de último recurso el `id`.
///
/// ── Lo que en Swift no se puede copiar del TypeScript ──
///
/// 1. `Array.sort` de JavaScript es **estable** desde ES2019; `sorted(by:)` de
///    Swift **no lo garantiza**. Aquí da igual porque el desempate por `id`
///    hace que la comparación sea un orden total: no hay dos elementos
///    «iguales» que puedan bailar.
/// 2. `Intl.Collator` no existe. El equivalente es `String.compare` con
///    `.caseInsensitive` y `.diacriticInsensitive` —que es lo que quiere decir
///    `sensitivity: 'base'`— y `.numeric`, con la configuración regional de
///    México puesta a mano y nunca la del aparato.
enum OrdenHijos {

    /// Del más grande al más chico. Fuera de la lista, al final.
    ///
    /// Es un diccionario de cadenas y no un `enum` a propósito: el nivel llega
    /// del servidor como texto, y un nivel nuevo en la base no debe tumbar la
    /// pantalla del papá. Lo que no está aquí se va al final, que es la misma
    /// degradación que el `?? 99` del TypeScript.
    static let pesoDelNivel: [String: Int] = [
        "PREPARATORIA": 0,
        "SECUNDARIA": 1,
        "PRIMARIA": 2,
        "PREESCOLAR": 3,
    ]

    /// Los hijos en un orden estable: nivel, grupo, nombre e id.
    ///
    /// No muta lo que recibe: devuelve una copia, igual que el espejo de la web.
    static func ordenar(_ hijos: [HijoConSuDia]) -> [HijoConSuDia] {
        hijos.sorted { comparar($0, $1) < 0 }
    }

    /// Negativo si `a` va antes que `b`. Fuera del `sorted` para poder probarla.
    static func comparar(_ a: HijoConSuDia, _ b: HijoConSuDia) -> Int {
        let nivelA = pesoDelNivel[a.nivel] ?? 99
        let nivelB = pesoDelNivel[b.nivel] ?? 99
        if nivelA != nivelB { return nivelA < nivelB ? -1 : 1 }

        // Un hijo sin grupo asignado va DESPUÉS de los que sí lo tienen: es el
        // caso raro —recién inscrito, o cambiando de salón— y no debe abrir la
        // pantalla.
        let grupoA = a.grupo ?? ""
        let grupoB = b.grupo ?? ""
        if grupoA.isEmpty && !grupoB.isEmpty { return 1 }
        if grupoB.isEmpty && !grupoA.isEmpty { return -1 }
        let grupo = Cotejo.comparar(grupoA, grupoB)
        if grupo != 0 { return grupo }

        let nombre = Cotejo.comparar(a.nombre, b.nombre)
        if nombre != 0 { return nombre }

        // El desempate final, que no es adorno: sin él, dos hermanos del mismo
        // nivel, grupo y nombre de pila —pasa con los nombres compuestos que la
        // escuela captura a medias— quedarían en el orden en que llegaron, que
        // es justo el que se está quitando.
        if a.alumnoId == b.alumnoId { return 0 }
        return a.alumnoId < b.alumnoId ? -1 : 1
    }
}

/// Comparación de texto en español: la «ñ» y los acentos en su sitio.
///
/// Espejo de `new Intl.Collator('es-MX', { sensitivity: 'base', numeric: true })`.
/// La configuración regional se escribe a mano y **no** se toma del aparato: si
/// el teléfono del papá está en inglés, «Ángel» y «Angel» tienen que seguir
/// ordenándose igual que en el portal web.
enum Cotejo {

    private static let mexico = Locale(identifier: "es_MX")

    private static let opciones: String.CompareOptions = [
        // `sensitivity: 'base'` = ni mayúsculas ni acentos distinguen.
        .caseInsensitive,
        .diacriticInsensitive,
        // `numeric: true` = «Grupo 2» antes que «Grupo 10».
        .numeric,
    ]

    /// Negativo, cero o positivo, como el `Intl.Collator` de la web.
    static func comparar(_ a: String, _ b: String) -> Int {
        switch a.compare(b, options: opciones, range: nil, locale: mexico) {
        case .orderedAscending: return -1
        case .orderedDescending: return 1
        case .orderedSame: return 0
        }
    }
}
