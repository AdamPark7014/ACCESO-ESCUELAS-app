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

        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 12) {
                        ZStack {
                            Circle().fill(Marca.azul).frame(width: 44, height: 44)
                            Text(inicialesDe(e.sesion?.nombre)).font(.headline).foregroundColor(.white)
                        }
                        .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(e.sesion?.nombre ?? "").font(.headline).foregroundColor(Marca.tinta).lineLimit(1)
                            Text(e.sesion?.correo ?? "").font(.caption).foregroundColor(Marca.textoTenue).lineLimit(1)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Marca.superficie)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .accessibilityElement(children: .combine)

                    let hayFilas = e.justificantes.visible || e.privacidad.visible || e.preferencias.visible
                    if hayFilas {
                        VStack(spacing: 0) {
                            if e.justificantes.visible {
                                FilaDeMas(
                                    simbolo: "calendar", modulo: .sinEntrar,
                                    titulo: "Justificantes",
                                    detalle: porRevisar > 0 ? "\(porRevisar) por revisar" : "Avisa que tu hijo no vendrá"
                                ) { modelo.abrir(.justificantes) }
                            }
                            if e.privacidad.visible {
                                if e.justificantes.visible { Divider().padding(.leading, 68) }
                                FilaDeMas(
                                    simbolo: "faceid", modulo: .entradas,
                                    titulo: "Privacidad y rostro",
                                    detalle: "Entrar con la cara y aviso de privacidad"
                                ) { modelo.abrir(.privacidad) }
                            }
                            if e.preferencias.visible {
                                if e.justificantes.visible || e.privacidad.visible { Divider().padding(.leading, 68) }
                                FilaDeMas(
                                    simbolo: "slider.horizontal.3", modulo: .avisos,
                                    titulo: "Cómo te avisamos",
                                    detalle: "Por dónde te llegan los avisos"
                                ) { modelo.abrir(.canales) }
                            }
                        }
                        .background(Marca.superficie)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    }

                    Button { confirmarSalida = true } label: {
                        Text("Cerrar sesión")
                            .font(.body.weight(.semibold))
                            .foregroundColor(Acceso.denegado)
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .background(Marca.superficie)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Marca.orillaSuave, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 24)
            }
            .background(Marca.fondo)
            .navigationTitle("Más")
            .confirmationDialog("¿Cerrar sesión?", isPresented: $confirmarSalida, titleVisibility: .visible) {
                Button("Cerrar sesión", role: .destructive) { modelo.salir() }
                Button("Cancelar", role: .cancel) {}
            } message: {
                Text("Tendrás que volver a escribir tu correo y contraseña.")
            }
        }
    }
}

private struct FilaDeMas: View {
    let simbolo: String
    let modulo: Modulo
    let titulo: String
    let detalle: String
    let alTocar: () -> Void

    var body: some View {
        Button(action: alTocar) {
            HStack(spacing: 12) {
                IconoDeModulo(simbolo: simbolo, modulo: modulo, tamano: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo).font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                    Text(detalle).font(.caption).foregroundColor(Marca.textoTenue).multilineTextAlignment(.leading)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundColor(Marca.textoTenue)
                    .accessibilityHidden(true)
            }
            .frame(minHeight: 64)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }
}
