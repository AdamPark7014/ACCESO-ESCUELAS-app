import SwiftUI
import UserNotifications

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
                    NotificacionesApagadas()
                    if let texto = e.errorDeAccion {
                        AvisoEnLinea(texto: texto, color: Acceso.denegado, alCerrar: { modelo.cerrarErrorDeAccion() })
                    }
                    if let texto = carga.error {
                        if carga.datos == nil {
                            EstadoDeError(texto: texto) { modelo.cargarPreferencias() }
                        } else {
                            AvisoEnLinea(texto: texto, color: Acceso.denegado, alReintentar: { modelo.cargarPreferencias() })
                        }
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

/// «Notificación al celular» encendido aquí no suena si iOS tiene apagadas las notificaciones de la app: se dice y se lleva a los
/// ajustes. Al volver de ellos se mira otra vez.
private struct NotificacionesApagadas: View {
    @Environment(\.openURL) private var abrir
    @Environment(\.scenePhase) private var fase
    @State private var apagadas = false

    var body: some View {
        Group {
            if apagadas {
                AvisoEnLinea(
                    texto: "Este teléfono tiene apagadas las notificaciones de QuillSlate.",
                    color: Marca.azul,
                    alActivar: { if let url = URL(string: UIApplication.openSettingsURLString) { abrir(url) } }
                )
            }
        }
        .task(id: fase) {
            let ajustes = await UNUserNotificationCenter.current().notificationSettings()
            apagadas = ajustes.authorizationStatus == .denied
        }
    }
}

private struct TarjetaDeCanal: View {
    let p: PreferenciaDeAviso
    let ocupado: Bool
    let modelo: ModeloPortal

    var body: some View {
        let recibe = !p.bajaVoluntaria
        let info = moduloDeAviso(p.tipo)
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 12) {
                IconoDeModulo(simbolo: info.simbolo, modulo: info.modulo, tamano: 40)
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
            .padding(.vertical, 8)
            .frame(minHeight: 68)

            // Los canales como fichas en un par de líneas, no cinco renglones de casillas por cada tipo de aviso.
            if recibe && !p.permitidos.isEmpty {
                FlujoDeFichas(separacion: 8) {
                    ForEach(p.permitidos, id: \.self) { canal in
                        let encendido = p.canales.contains(canal)
                        FichaElegible(
                            texto: Preferencias.nombreDelCanal(canal),
                            elegida: encendido,
                            conPalomita: true,
                            habilitada: !ocupado
                        ) { modelo.alternarCanal(p.tipo, canal: canal, encendido: !encendido) }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 12)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}
