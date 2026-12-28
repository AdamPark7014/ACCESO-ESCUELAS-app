import SwiftUI

/// Privacidad y rostro: el aviso de privacidad del colegio y, por cada hijo, el permiso para entrar con la cara. Se
/// puede ver, autorizar y retirar. Autorizar y retirar piden confirmación, y retirar dice qué pasa: el hijo pasa a
/// entrar con su credencial.
///
/// La app no guarda ninguna foto: la cara se da de alta en el equipo del torniquete.
/// Espejo de `PantallaPrivacidad.kt`. Web: `apps/web/app/familia/_piezas/consentimientos.tsx`.
struct PantallaPrivacidad: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var autorizando: String? = nil
    @State private var retirando: String? = nil
    @State private var leyendo = false

    var body: some View {
        let e = modelo.estado
        let carga = e.privacidad
        let hijos = e.dia?.hijos ?? []

        PantallaDeRuta(titulo: "Privacidad y rostro", alVolver: { modelo.volver() }) {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if let texto = e.errorDeAccion {
                        AvisoEnLinea(texto: texto, color: Acceso.denegado, alCerrar: { modelo.cerrarErrorDeAccion() })
                    }
                    if let texto = carga.error {
                        if carga.datos == nil {
                            EstadoDeError(texto: texto) { modelo.cargarPrivacidad() }
                        } else {
                            AvisoEnLinea(texto: texto, color: Acceso.denegado, alReintentar: { modelo.cargarPrivacidad() })
                        }
                    }
                    if carga.datos == nil && carga.cargando { IndicadorDeCarga() }
                    if let datos = carga.datos {
                        tarjetaDelAviso(datos)
                        if hijos.isEmpty { Text("No hay hijos en tu cuenta.").font(.subheadline).foregroundColor(Marca.tinta) }
                        // Sin aviso publicado no se puede autorizar nada: una tarjeta por hijo repetía la misma frase. Sale quien ya
                        // tenga algo firmado, para que pueda retirarlo.
                        let conRostro = Array(hijos.enumerated()).filter { par in
                            Privacidad.estadoDelRostro(
                                alumnoId: par.element.alumnoId, puedeConsentir: par.element.puedeConsentir,
                                permisos: datos.permisos, avisoVigenteHash: datos.aviso?.hash
                            ) != .sinAviso
                        }
                        if !conRostro.isEmpty {
                            Text("Entrar con la cara").font(.headline).foregroundColor(Marca.tinta).padding(.top, 4)
                                .accessibilityAddTraits(.isHeader)
                        }
                        ForEach(conRostro, id: \.element.alumnoId) { i, h in
                            TarjetaDeRostro(
                                hijo: h,
                                indice: i,
                                estado: Privacidad.estadoDelRostro(
                                    alumnoId: h.alumnoId, puedeConsentir: h.puedeConsentir,
                                    permisos: datos.permisos, avisoVigenteHash: datos.aviso?.hash
                                ),
                                ocupado: e.ocupados.contains("rostro:\(h.alumnoId)"),
                                alAutorizar: { autorizando = h.alumnoId },
                                alRetirar: { retirando = h.alumnoId }
                            )
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .padding(.bottom, 16)
            }
            .refreshable { modelo.cargarPrivacidad() }
        }
        .sheet(isPresented: $leyendo) {
            if let aviso = carga.datos?.aviso { TextoDelAviso(aviso: aviso) }
        }
        // Autorizar y retirar suben desde abajo, como hojas, no como alertas al centro.
        .confirmationDialog(
            Privacidad.preguntaDeAutorizar(nombre(autorizando, hijos)),
            isPresented: Binding(get: { autorizando != nil }, set: { if !$0 { autorizando = nil } }),
            titleVisibility: .visible,
            presenting: autorizando
        ) { id in
            Button("Sí, autorizo") { modelo.autorizarRostro(id) }
            if carga.datos?.aviso != nil {
                // La hoja todavía se está cerrando: la del aviso espera un instante para poder abrirse.
                Button("Leer el aviso de privacidad") {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { leyendo = true }
                }
            }
            Button("Ahora no", role: .cancel) {}
        } message: { id in
            Text(Privacidad.explicacionDeAutorizar(nombre(id, hijos)))
        }
        .confirmationDialog(
            Privacidad.preguntaDeRetirar(nombre(retirando, hijos)),
            isPresented: Binding(get: { retirando != nil }, set: { if !$0 { retirando = nil } }),
            titleVisibility: .visible,
            presenting: retirando
        ) { id in
            Button("Retirar permiso", role: .destructive) { modelo.retirarRostro(id) }
            Button("Dejarlo como está", role: .cancel) {}
        } message: { id in
            Text(Privacidad.explicacionDeRetirar(nombre(id, hijos)))
        }
    }

    private func nombre(_ alumnoId: String?, _ hijos: [HijoConSuDia]) -> String {
        guard let id = alumnoId, let h = hijos.first(where: { $0.alumnoId == id }) else { return "tu hijo" }
        return PortadaDeLaFamilia.nombreDePila(h.nombre)
    }

    private func tarjetaDelAviso(_ datos: PrivacidadDeLaFamilia) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if let aviso = datos.aviso {
                FilaNavegable(
                    simbolo: "lock", modulo: .entradas,
                    titulo: "Aviso de privacidad",
                    detalle: aviso.version.isEmpty ? "Toca para leerlo" : "Versión \(aviso.version) · toca para leerlo"
                ) { leyendo = true }
            } else {
                HStack(spacing: 14) {
                    IconoDeModulo(simbolo: "lock", modulo: .entradas, tamano: 40)
                    Text("El colegio todavía no publica su aviso de privacidad. Cuando lo publique, aquí podrás autorizar la entrada con la cara.")
                        .font(.subheadline).foregroundColor(Marca.textoTenue)
                    Spacer(minLength: 0)
                }
                .padding(16)
            }
            Text(Privacidad.notaSinFotos)
                .font(.caption).foregroundColor(Marca.textoTenue)
                .padding(.leading, 70).padding(.trailing, 16).padding(.bottom, 14)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}

/// El texto completo del aviso, para leerlo antes de autorizar.
private struct TextoDelAviso: View {
    let aviso: AvisoDePrivacidad
    @Environment(\.dismiss) private var cerrar

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    if !aviso.version.isEmpty {
                        Text("Versión \(aviso.version)").font(.caption).foregroundColor(Marca.textoTenue)
                    }
                    Text(aviso.cuerpo).font(.subheadline).foregroundColor(Marca.tinta)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Aviso de privacidad")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Cerrar") { cerrar() }.font(.body.weight(.semibold)).frame(minHeight: 44)
                }
            }
        }
    }
}

private struct TarjetaDeRostro: View {
    let hijo: HijoConSuDia
    let indice: Int
    let estado: EstadoDelRostro
    let ocupado: Bool
    let alAutorizar: () -> Void
    let alRetirar: () -> Void

    private var tono: TonoDeEntrada {
        switch estado {
        case .autorizado: return .permitido
        case .versionAnterior: return .retardo
        default: return .neutro
        }
    }

    private var textoDeLaPastilla: String {
        switch estado {
        case .autorizado: return "Autorizado"
        case .versionAnterior: return "Aviso nuevo"
        case .retirado: return "Retirado"
        case .sinAutorizar: return "Sin autorizar"
        case .noTeCorresponde: return "Sin permiso de firma"
        case .sinAviso: return "Sin aviso"
        }
    }

    var body: some View {
        let nombre = PortadaDeLaFamilia.nombreDePila(hijo.nombre)
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                AvatarDelHijo(nombre: hijo.nombre, indice: indice)
                VStack(alignment: .leading, spacing: 2) {
                    Text(nombre).font(.headline).foregroundColor(Marca.tinta).lineLimit(1)
                    Text(hijo.grupo ?? "Sin grupo").font(.caption).foregroundColor(Marca.textoTenue)
                }
                Spacer(minLength: 8)
                Pastilla(texto: textoDeLaPastilla, tono: tono)
            }
            // Una sola frase: la pastilla ya dice el estado y el botón dice qué hacer; el título repetía las dos cosas.
            Text(Privacidad.detalle(estado, nombre: nombre)).font(.subheadline).foregroundColor(Marca.textoTenue)
            if ocupado {
                HStack(spacing: 10) {
                    ProgressView()
                    Text("Guardando…").font(.subheadline).foregroundColor(Marca.textoTenue)
                }
                .frame(minHeight: 48)
            } else {
                if Privacidad.puedeAutorizar(estado) {
                    BotonPrincipal(texto: estado == .versionAnterior ? "Volver a autorizar" : "Autorizar", alTocar: alAutorizar)
                }
                // Retirar es raro y serio: un texto tranquilo en rojo, no un botón grande que compita con el principal.
                if Privacidad.puedeRetirar(estado) {
                    Button(action: alRetirar) {
                        Text("Retirar permiso").font(.body.weight(.semibold)).foregroundColor(Acceso.denegado)
                            .frame(minHeight: 48)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}
