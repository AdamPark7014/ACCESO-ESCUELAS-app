import SwiftUI

/// «Más»: lo que la familia usa de vez en cuando —avisar que un hijo no vendrá, los permisos de privacidad y por dónde
/// quiere que le avise el colegio— y salir de la cuenta. Cada fila solo existe si el servidor se la da a esta cuenta:
/// un 403 la esconde, no la explica. Espejo de `PantallaMas.kt`.
struct PantallaMas: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var confirmarSalida = false

    var body: some View {
        let e = modelo.estado
        let porRevisar = (e.justificantes.datos ?? []).filter { $0.estado == "PENDIENTE" }.count
        let hijos = (e.dia?.hijos ?? []).map { PortadaDeLaFamilia.nombreDePila($0.nombre) }

        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    // El perfil dice a quién pertenece la cuenta y de quiénes es tutor, no solo un correo crudo.
                    HStack(spacing: 16) {
                        ZStack {
                            Circle().fill(Marca.azul).frame(width: 56, height: 56)
                            Text(inicialesDe(e.sesion?.nombre)).font(.title2.weight(.bold)).foregroundColor(.white)
                        }
                        .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(e.sesion?.nombre ?? "").font(.headline).foregroundColor(Marca.tinta).lineLimit(2)
                            if !hijos.isEmpty {
                                Text("Tutor de " + unidos(hijos)).font(.subheadline).foregroundColor(Marca.textoTenue).lineLimit(2)
                            }
                            Text(e.sesion?.correo ?? "").font(.caption).foregroundColor(Marca.textoTenue).lineLimit(1)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Marca.superficie)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                    .accessibilityElement(children: .combine)

                    let hayFilas = e.justificantes.visible || e.privacidad.visible || e.preferencias.visible
                    if hayFilas {
                        VStack(spacing: 0) {
                            if e.justificantes.visible {
                                FilaNavegable(
                                    simbolo: "calendar", modulo: .sinEntrar,
                                    titulo: "Justificantes",
                                    detalle: porRevisar > 0 ? "\(porRevisar) por revisar" : "Avisa que tu hijo no vendrá"
                                ) { modelo.abrir(.justificantes) }
                            }
                            if e.privacidad.visible {
                                if e.justificantes.visible { Divider().padding(.leading, 68) }
                                FilaNavegable(
                                    simbolo: "faceid", modulo: .entradas,
                                    titulo: "Privacidad y rostro",
                                    detalle: "Entrar con la cara y aviso de privacidad"
                                ) { modelo.abrir(.privacidad) }
                            }
                            if e.preferencias.visible {
                                if e.justificantes.visible || e.privacidad.visible { Divider().padding(.leading, 68) }
                                FilaNavegable(
                                    simbolo: "slider.horizontal.3", modulo: .avisos,
                                    titulo: "Cómo te avisamos",
                                    detalle: "Por dónde te llegan los avisos"
                                ) { modelo.abrir(.canales) }
                            }
                        }
                        .background(Marca.superficie)
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                    }

                    // Salir es raro y destructivo: una fila tranquila al final, no un botón grande que compita con lo de uso diario.
                    Button { confirmarSalida = true } label: {
                        HStack(spacing: 16) {
                            Image(systemName: "rectangle.portrait.and.arrow.right").font(.title3).accessibilityHidden(true)
                            Text("Cerrar sesión").font(.subheadline.weight(.semibold))
                            Spacer(minLength: 0)
                        }
                        .foregroundColor(Acceso.denegado)
                        .frame(minHeight: 56)
                        .padding(.horizontal, 16)
                        .background(Marca.superficie)
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 24)
            }
            .background(Marca.fondo)
            .navigationTitle("Más")
            .hojaDeConfirmacion(
                presentada: $confirmarSalida,
                titulo: "¿Cerrar sesión?",
                texto: "Tendrás que volver a escribir tu correo y contraseña.",
                confirmar: "Cerrar sesión",
                cancelar: "Cancelar",
                destructivo: true
            ) { modelo.salir() }
        }
    }

    /// «Diego, Héctor y Rafael»: los nombres con coma y una «y» antes del último.
    private func unidos(_ nombres: [String]) -> String {
        if nombres.count <= 1 { return nombres.first ?? "" }
        return nombres.dropLast().joined(separator: ", ") + " y " + (nombres.last ?? "")
    }
}
