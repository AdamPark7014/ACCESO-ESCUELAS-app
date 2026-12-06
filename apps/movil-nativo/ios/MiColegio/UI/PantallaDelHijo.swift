import SwiftUI

/// Lo escolar de un hijo, para su familia: sus tareas, sus calificaciones y su boleta publicada.
///
/// Paridad con la web de la familia (06-12-2026). Usa las mismas piezas que el alumno ve en «Mis clases» y
/// «Notas», en tercera persona y sin botones de entregar: la familia mira, no entrega. Espejo de `PantallaDelHijo.kt`.
struct PantallaDelHijo: View {
    @ObservedObject var modelo: ModeloPortal

    private var estado: EstadoPortal { modelo.estado }
    private var nombre: String {
        guard let n = estado.hijoAbierto?.nombre else { return "" }
        return n.split(separator: " ").first.map(String.init) ?? n
    }
    private var cargando: Bool {
        switch estado.vistaDelHijo {
        case .tareas: return estado.cargandoClases
        case .calificaciones: return estado.cargandoNotas
        case .boleta: return estado.cargandoBoletas
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    // Tres botones de 48 pt, como «Notas»: el segmentado del sistema mide 32 pt, bajo el mínimo de 44.
                    HStack(spacing: 8) {
                        opcion("Tareas", .tareas)
                        opcion("Calificaciones", .calificaciones)
                        opcion("Boleta", .boleta)
                    }
                    contenido
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle(estado.hijoAbierto?.nombre ?? "")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button { modelo.cerrarHijo() } label: {
                        // Como el «‹ Atrás» del sistema: flecha y el nombre de a dónde vuelve. En la barra, un `Label` solo
                        // enseñaba la flecha.
                        HStack(spacing: 4) {
                            Image(systemName: "chevron.left").font(.body.weight(.semibold))
                            Text("Hoy")
                        }
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                    }
                    .accessibilityLabel("Volver a Hoy")
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta(
                        actualizando: cargando,
                        alActualizar: { modelo.recargarHijo() },
                        alSalir: { modelo.salir() }
                    )
                }
            }
            .refreshable { modelo.recargarHijo() }
        }
    }

    @ViewBuilder
    private var contenido: some View {
        switch estado.vistaDelHijo {
        case .tareas:
            carga(primera: estado.clases == nil && estado.cargandoClases, error: estado.errorClases) { modelo.cargarClases() }
            if let c = estado.clases {
                ContenidoDeClases(clases: c, primera: MisClases.principal(c.pendientes), nombre: nombre)
            }
        case .calificaciones:
            carga(primera: estado.notas == nil && estado.cargandoNotas, error: estado.errorNotas) { modelo.cargarNotas() }
            if let n = estado.notas {
                ContenidoDeNotas(notas: n, nombre: nombre)
            }
        case .boleta:
            ContenidoDeBoleta(modelo: modelo)
        }
    }

    /// Una de las tres vistas; la elegida va rellena y el lector de pantalla la anuncia como seleccionada.
    @ViewBuilder
    private func opcion(_ rotulo: String, _ vista: VistaDelHijo) -> some View {
        let texto = Text(rotulo).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7)
            .frame(maxWidth: .infinity, minHeight: 48)
        if estado.vistaDelHijo == vista {
            Button { modelo.verDelHijo(vista) } label: { texto }
                .buttonStyle(.borderedProminent).tint(Marca.azul)
                .accessibilityAddTraits(.isSelected)
        } else {
            Button { modelo.verDelHijo(vista) } label: { texto }
                .buttonStyle(.bordered).tint(Marca.azul)
        }
    }

    /// El círculo de la primera carga o el error con «Reintentar».
    @ViewBuilder
    private func carga(primera: Bool, error: String?, reintentar: @escaping () -> Void) -> some View {
        if primera {
            ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
        }
        if let error = error {
            VStack(alignment: .leading, spacing: 8) {
                Text(error).foregroundColor(Acceso.denegado)
                Button("Reintentar", action: reintentar).frame(minHeight: 44)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Marca.superficie)
            .cornerRadius(12)
        }
    }
}
