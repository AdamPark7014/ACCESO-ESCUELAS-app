import Foundation

/// La cuota de acceso: lo que la familia paga por la plataforma, un cargo por hijo y por ciclo escolar.
///
/// Se junta con las colegiaturas en un solo estado de cuenta, porque para un papá es una sola pregunta: «¿cuánto
/// debo?». Leer solo las colegiaturas decía «Al corriente» a quien debía la cuota. Lo que no se junta es el cobro: cada
/// una entra a una cuenta distinta, así que la cuota lleva su propio botón y nunca se suma a los cargos elegidos.
///
/// Espejo de `dominio/CuotaDeAcceso.kt` (Android). En la web: `cargosDeCuota` en `familia/_piezas/cargos.ts`.

/// Una cuota sin pagar. No tiene fecha de vencimiento: el servidor solo dice si ya venció.
struct CuotaPorPagar: Equatable, Identifiable {
    let id: String
    let descripcion: String
    let totalCentavos: Int64
    let vencido: Bool
}

/// Una cuota tal como llega del servidor, pagada o no.
struct CuotaDelHijo: Equatable {
    let id: String
    let alumnoId: String
    let alumno: String
    let descripcion: String
    let montoCentavos: Int64
    /// `PENDIENTE`, `VENCIDO` o `PAGADO`.
    let estado: String
    let pagadoEn: String?
}

enum CuotaDeAcceso {

    private static let pendientes: Set<String> = ["PENDIENTE", "VENCIDO"]

    /// El estado de cuenta con la cuota de cada hijo. Un hijo que solo tiene cuota también sale.
    static func unir(_ cuenta: CuentaDeLaFamilia, cuotas: [CuotaDelHijo], medios: [String]) -> CuentaDeLaFamilia {
        var hijos = cuenta.hijos
        for c in cuotas where !hijos.contains(where: { $0.alumnoId == c.alumnoId }) {
            hijos.append(HijoConCuenta(alumnoId: c.alumnoId, nombre: c.alumno, grupo: nil, pendientes: [], pagados: []))
        }
        let porPagar = cuotas.filter { pendientes.contains($0.estado) }
        let vencidas = porPagar.filter { $0.estado == "VENCIDO" }
        let conCuota: [HijoConCuenta] = hijos.map { h in
            var hijo = h
            hijo.cuotas = porPagar.filter { $0.alumnoId == h.alumnoId }.map {
                CuotaPorPagar(id: $0.id, descripcion: $0.descripcion, totalCentavos: $0.montoCentavos, vencido: $0.estado == "VENCIDO")
            }
            let pagadas = cuotas.filter { $0.alumnoId == h.alumnoId && $0.estado == "PAGADO" }.map {
                PagoHecho(id: $0.id, descripcion: $0.descripcion, pagadoEn: $0.pagadoEn, montoCentavos: $0.montoCentavos)
            }
            // Lo pagado va junto, lo más reciente arriba: la pantalla solo enseña los últimos.
            hijo.pagados = (h.pagados + pagadas).sorted { ($0.pagadoEn ?? "") > ($1.pagadoEn ?? "") }
            return hijo
        }
        return CuentaDeLaFamilia(
            hijos: conCuota,
            totalHoyCentavos: cuenta.totalHoyCentavos + porPagar.reduce(Int64(0)) { $0 + $1.montoCentavos },
            vencidoCentavos: cuenta.vencidoCentavos + vencidas.reduce(Int64(0)) { $0 + $1.montoCentavos },
            mediosEnLinea: cuenta.mediosEnLinea,
            mediosDeCuota: medios
        )
    }

    static func buscar(_ cuenta: CuentaDeLaFamilia, id: String) -> CuotaPorPagar? {
        cuenta.hijos.flatMap { $0.cuotas }.first { $0.id == id }
    }
}
