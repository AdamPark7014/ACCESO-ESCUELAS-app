import SwiftUI

/// Lo que ve el tutor: las pestañas «Hoy», «Avisos», «Pagos» y «Más», y encima de ellas, una pila de pantallas con flecha
/// de regreso (el día de un hijo, justificantes, privacidad, canales). Espejo del `Portal` de `ActividadPrincipal.kt`.
///
/// «Avisos» y «Más» dependen del servidor: un 403 las esconde (nunca una tarjeta de «no tienes permiso»). Mientras llega
/// la primera respuesta se ven. Con una pantalla abierta encima no hay barra de abajo: ahí manda la flecha de regreso y
/// el teclado necesita el espacio.
struct PortalDeLaFamilia: View {
    @ObservedObject var modelo: ModeloPortal

    var body: some View {
        let e = modelo.estado
        let conAvisos = e.avisos.visible
        let conMas = e.justificantes.visible || e.privacidad.visible || e.preferencias.visible
        let pestana = normalizada(e.pestana, conAvisos: conAvisos, conMas: conMas)
        let sinLeer = AvisosDeAcceso.sinLeer(e.avisos.datos ?? [])

        ZStack {
            TabView(selection: Binding(get: { pestana }, set: { modelo.irA($0) })) {
                PantallaHoy(modelo: modelo)
                    .tabItem { Label("Hoy", systemImage: "house") }
                    .tag(Pestana.hoy)
                if conAvisos {
                    PantallaAvisos(modelo: modelo)
                        .tabItem { Label("Avisos", systemImage: "bell") }
                        .badge(sinLeer)
                        .tag(Pestana.avisos)
                }
                PantallaPagos(modelo: modelo)
                    .tabItem { Label("Pagos", systemImage: "doc.text") }
                    .tag(Pestana.pagos)
                if conMas {
                    PantallaMas(modelo: modelo)
                        .tabItem { Label("Más", systemImage: "ellipsis") }
                        .tag(Pestana.mas)
                }
            }
            .accessibilityHidden(!e.ruta.isEmpty)

            if let encima = e.ruta.last {
                PantallaDeLaRuta(modelo: modelo, ruta: encima)
                    .transition(.move(edge: .trailing))
                    .zIndex(1)
            }
        }
        .animation(.easeOut(duration: 0.2), value: e.ruta)
    }

    /// Una pestaña que el servidor escondió no puede quedar elegida: se vuelve a «Hoy».
    private func normalizada(_ p: Pestana, conAvisos: Bool, conMas: Bool) -> Pestana {
        if p == .avisos && !conAvisos { return .hoy }
        if p == .mas && !conMas { return .hoy }
        return p
    }
}

/// La pantalla de arriba de la pila.
private struct PantallaDeLaRuta: View {
    @ObservedObject var modelo: ModeloPortal
    let ruta: Ruta

    var body: some View {
        switch ruta {
        case let .diaDelHijo(alumnoId, fecha):
            PantallaDiaDelHijo(modelo: modelo, alumnoId: alumnoId, fecha: fecha)
        case .justificantes:
            PantallaJustificantes(modelo: modelo)
        case let .nuevoJustificante(alumnoId):
            PantallaNuevoJustificante(modelo: modelo, alumnoId: alumnoId)
        case .privacidad:
            PantallaPrivacidad(modelo: modelo)
        case .canales:
            PantallaCanales(modelo: modelo)
        }
    }
}
