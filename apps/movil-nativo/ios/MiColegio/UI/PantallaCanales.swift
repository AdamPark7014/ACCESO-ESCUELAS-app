import SwiftUI

/// «Cómo te avisamos»: por cada tipo de aviso de acceso, si lo quieres y por dónde (en el portal, WhatsApp, SMS,
/// correo, en el teléfono). Solo salen los canales que el colegio tiene habilitados para ese tipo.
/// Espejo de `PantallaCanales.kt`. Web: `apps/web/app/familia/preferencias/page.tsx`.
struct PantallaCanales: View {
    @ObservedObject var modelo: ModeloPortal

    var body: some View {
        let e = modelo.estado
        let carga = e.preferencias
        let filas = AvisosDeAcceso.tipos.compactMap { tipo in carga.datos?.first(where: { $0.tipo == tipo }) }

        PantallaDeRuta(titulo: "Cómo te avisamos", alVolver: { modelo.volver() }) {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Elige qué avisos quieres y por dónde te llegan.")
                        .font(.subheadline).foregroundColor(Marca.textoTenue)
                    if let texto = e.errorDeAccion {
                        AvisoEnLinea(texto: texto, color: Acceso.denegado, alCerrar: { modelo.cerrarErrorDeAccion() })
                    }
                    if let texto = carga.error {
                        AvisoEnLinea(texto: texto, color: Acceso.denegado, alReintentar: { modelo.cargarPreferencias() })
                    }
                    if carga.datos == nil && carga.cargando { IndicadorDeCarga() }
                    if carga.datos != nil && filas.isEmpty && carga.error == nil {
                        EstadoVacio(
                            simbolo: "slider.horizontal.3", modulo: .avisos,
                            titulo: "No hay nada que elegir",
                            texto: "El colegio decide por dónde te avisa."
                        )
                    }
                    ForEach(filas, id: \.tipo) { p in
                        TarjetaDeCanal(p: p, ocupado: e.ocupados.contains("canal:\(p.tipo)"), modelo: modelo)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .padding(.bottom, 16)
            }
            .refreshable { modelo.cargarPreferencias() }
        }
    }
}

private struct TarjetaDeCanal: View {
    let p: PreferenciaDeAviso
    let ocupado: Bool
    let modelo: ModeloPortal

    var body: some View {
        let recibe = !p.bajaVoluntaria
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Toggle(isOn: Binding(get: { recibe }, set: { modelo.recibirAviso(p.tipo, recibir: $0) })) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Preferencias.nombreDelTipo(p.tipo)).font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                        Text(Preferencias.procedencia(p)).font(.caption).foregroundColor(Marca.textoTenue)
                    }
                }
                .tint(Marca.azul)
                .disabled(ocupado)
                if ocupado { ProgressView() }
            }
            .padding(.horizontal, 16)
            .frame(minHeight: 56)

            if recibe && !p.permitidos.isEmpty {
                Divider().padding(.horizontal, 16)
                ForEach(p.permitidos, id: \.self) { canal in
                    let encendido = p.canales.contains(canal)
                    Button {
                        modelo.alternarCanal(p.tipo, canal: canal, encendido: !encendido)
                    } label: {
                        HStack(spacing: 12) {
                            Image(systemName: encendido ? "checkmark.square.fill" : "square")
                                .font(.title3)
                                .foregroundColor(encendido ? Marca.azul : Marca.orilla)
                                .accessibilityHidden(true)
                            Text(Preferencias.nombreDelCanal(canal)).font(.body).foregroundColor(Marca.tinta)
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 16)
                        .frame(minHeight: 48)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(ocupado)
                    .accessibilityValue(encendido ? "Activado" : "Desactivado")
                }
            }
        }
        .padding(.vertical, 8)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}
