import Foundation

/// Un cargo tal como llega de `GET /cobranza/cargos`.
///
/// `montoCentavos` es **entero de centavos** y se suma en centavos. Pasarlo a
/// pesos antes de sumar es cómo aparecen los descuadres de un peso; por eso no
/// hay un solo `Double` en todo este archivo.
struct CargoDeLaFamilia: Equatable {
    let id: String
    /// `nil` = el servidor no lo atribuyó a ningún alumno.
    let alumnoId: String?
    let montoCentavos: Int
    /// `PENDIENTE`, `PAGADO`, `CONDONADO` o `VENCIDO`.
    let estado: String
    /// El nombre del ciclo. Es lo que identifica un cargo para la familia:
    /// `CargoPlataforma` no tiene campo de concepto.
    let ciclo: String?
}

/// Un cargo sin pagar, con lo poco que la pantalla necesita.
struct CargoPendiente: Equatable {
    let id: String
    let montoCentavos: Int
    let vencido: Bool
    let ciclo: String?
}

struct DeudaDelHijo: Equatable {
    /// `nil` = cargos que no se pudieron atribuir a ninguno de sus hijos.
    let hijoId: String?
    let hijo: String
    let totalCentavos: Int
    /// Los que caben en pantalla, de más caro a más barato.
    let visibles: [CargoPendiente]
    let ocultos: Int
    let cuantos: Int
    /// Alguno está vencido. Es lo que decide el color del renglón.
    let hayVencido: Bool
}

struct DeudaDeLaFamilia: Equatable {
    let totalCentavos: Int
    let cuantos: Int
    let porHijo: [DeudaDelHijo]
}

/// Lo que se debe, repartido **por hijo**.
///
/// Espejo de `apps/web/app/familia/_piezas/cargos.ts`.
///
/// ── Qué arregla ──
///
/// La portada enseñaba el total y luego los cuatro primeros cargos. Con un hijo
/// eso es el desglose entero. Con tres y dos conceptos cada uno son doce, y el
/// papá veía cuatro renglones y un «y 8 cargos más» que no le decía de quién
/// eran ni cuánto sumaban. El total sí era el total —eso nunca estuvo mal— pero
/// el reparto es lo que se necesita para saber a quién le falta pagar la
/// excursión.
///
/// ── Dos cosas que no se tocan ──
///
/// 1. **El total es la suma de TODOS los pendientes**, quepan o no en el
///    desglose. El día que el desglose y el total no cuadren, manda el total:
///    es lo que el colegio va a cobrar.
/// 2. Centavos enteros, siempre.
enum Cargos {

    /// La etiqueta del renglón de cargos sin hijo identificado.
    static let etiquetaSinHijo = "Otros cargos del expediente"

    /// Solo cuentan los que el colegio todavía espera cobrar.
    static let estadosPendientes: Set<String> = ["PENDIENTE", "VENCIDO"]

    /// Lo que la familia debe, por hijo y en total.
    ///
    /// `limite` recorta el detalle **de cada hijo**, no el de la familia. El
    /// orden de los hijos es el que se le pase —la pantalla ya los ordenó de
    /// forma estable— y el renglón sin hijo identificado va al final.
    ///
    /// Un hijo que no debe nada **no sale**: al revés que en las tareas, aquí el
    /// silencio no esconde nada. «Ana: $0» es una línea que no le hace falta a
    /// nadie, y el caso feliz —no deber nada— ya lo dice la pantalla entera con
    /// una sola frase.
    ///
    /// ── Por qué esto no usa un diccionario ──
    ///
    /// El TypeScript agrupa en un `Map` y luego ordena por la posición del hijo.
    /// Un `Dictionary` de Swift no conserva el orden de inserción, así que aquí
    /// los cubos se construyen ya en el orden de `hijos` y el residual se añade
    /// al final. Es la misma salida, y no depende de nada que Swift no prometa.
    static func deudaPorHijo(
        _ cargos: [CargoDeLaFamilia],
        hijos: [HijoConSuDia],
        limite: Int = 3
    ) -> DeudaDeLaFamilia {
        let pendientes = cargos.filter { estadosPendientes.contains($0.estado) }

        var posicion: [String: Int] = [:]
        for (i, h) in hijos.enumerated() { posicion[h.alumnoId] = i }

        var cubos: [[CargoPendiente]] = Array(repeating: [], count: hijos.count)
        var residual: [CargoPendiente] = []

        for c in pendientes {
            let fila = CargoPendiente(
                id: c.id,
                montoCentavos: c.montoCentavos,
                vencido: c.estado == "VENCIDO",
                ciclo: c.ciclo
            )
            // Se agrupa por el `alumnoId`, que es el dato firme; el nombre sale
            // de los hijos que ya tenemos, porque la relación `alumno.persona`
            // puede no venir incluida en la fila del cargo.
            if let id = c.alumnoId, let i = posicion[id] {
                cubos[i].append(fila)
            } else {
                residual.append(fila)
            }
        }

        var porHijo: [DeudaDelHijo] = []
        for (i, h) in hijos.enumerated() where !cubos[i].isEmpty {
            porHijo.append(fila(hijoId: h.alumnoId, nombre: h.nombre, lista: cubos[i], limite: limite))
        }
        if !residual.isEmpty {
            porHijo.append(fila(hijoId: nil, nombre: etiquetaSinHijo, lista: residual, limite: limite))
        }

        return DeudaDeLaFamilia(
            // El total sale de la lista entera y no de la suma de los cubos,
            // para que no pueda desviarse si algún día el reparto se complica.
            totalCentavos: pendientes.reduce(0) { $0 + $1.montoCentavos },
            cuantos: pendientes.count,
            porHijo: porHijo
        )
    }

    // MARK: - Cocina interna

    private static func fila(
        hijoId: String?,
        nombre: String,
        lista: [CargoPendiente],
        limite: Int
    ) -> DeudaDelHijo {
        // De más caro a más barato: si solo caben tres, que sean los tres que
        // más pesan en la cuenta.
        //
        // El desempate por `id` no está en el TypeScript y aquí hace falta: el
        // `sort` de JavaScript es estable y el `sorted` de Swift no promete
        // serlo, así que dos cargos del mismo importe podrían salir en distinto
        // orden en dos arranques de la misma app. Con el desempate, no.
        let ordenados = lista.sorted { a, b in
            a.montoCentavos != b.montoCentavos
                ? a.montoCentavos > b.montoCentavos
                : a.id < b.id
        }
        let visibles = limite >= 0 ? Array(ordenados.prefix(limite)) : ordenados
        return DeudaDelHijo(
            hijoId: hijoId,
            hijo: nombre,
            totalCentavos: ordenados.reduce(0) { $0 + $1.montoCentavos },
            visibles: visibles,
            ocultos: max(0, ordenados.count - visibles.count),
            cuantos: ordenados.count,
            hayVencido: ordenados.contains { $0.vencido }
        )
    }
}

/// Centavos enteros a pesos, escrito a mano.
///
/// `NumberFormatter` con estilo de moneda depende de la configuración regional
/// del aparato: el mismo importe sale «$1,234.50», «1.234,50 $» o «MX$1,234.50»
/// según el idioma del teléfono y la versión de iOS. Es la misma razón por la
/// que `RelojEscolar` escribe las horas a mano.
///
/// La división por 100 vive **solo aquí**. En el resto del código el dinero son
/// centavos enteros y no se convierte nunca antes de sumar.
enum Dinero {

    /// 123456 → «$1,234.56». Los negativos llevan el signo delante del peso.
    static func pesos(_ centavos: Int) -> String {
        let signo = centavos < 0 ? "-" : ""
        let absoluto = centavos.magnitude
        let enteros = absoluto / 100
        let decimales = absoluto % 100
        return signo + "$" + conMiles(enteros) + "." + dosDigitos(Int(decimales))
    }

    private static func conMiles(_ n: UInt) -> String {
        let texto = "\(n)"
        guard texto.count > 3 else { return texto }
        var salida = ""
        var contados = 0
        for caracter in texto.reversed() {
            if contados > 0 && contados % 3 == 0 { salida.append(",") }
            salida.append(caracter)
            contados += 1
        }
        return String(salida.reversed())
    }

    private static func dosDigitos(_ n: Int) -> String {
        n < 10 && n >= 0 ? "0\(n)" : "\(n)"
    }
}
