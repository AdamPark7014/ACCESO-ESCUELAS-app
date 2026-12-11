import SwiftUI

/// «Avisos»: quién entró y quién salió, la inasistencia, lo que toca pagar y los permisos. Lo sin leer va en negrita y
/// con un punto; tocar un aviso lo marca leído y, si habla de un hijo, abre su día. Espejo de `PantallaAvisos.kt`.
/// Lista de la web: `apps/web/app/familia/avisos/page.tsx`.
struct PantallaAvisos: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var hijoElegido: String? = nil
    /// La hora de «Hoy / Ayer» se fija cuando llegan datos nuevos: no cambia el texto de una fila mientras se lee.
    @State private var ahora = Date()

    private var zona: TimeZone { modelo.estado.dia?.zona ?? RelojEscolar.zonaPorOmision }

    var body: some View {
        let e = modelo.estado
        let carga = e.avisos
        let hijos = e.dia?.hijos ?? []
        let etiquetados = Avisos.etiquetar(AvisosDeAcceso.delProducto(carga.datos ?? []), hijos: hijos)
        let conteo = Avisos.conteoPorHijo(etiquetados, hijos: hijos).filter { $0.hijoId != nil }
        let filtro: FiltroDeHijo = hijoElegido.map { FiltroDeHijo.hijo($0) } ?? FiltroDeHijo.todos
        let visibles = Avisos.filtrar(etiquetados, de: filtro)
        let renglones = visibles.map { AvisosDeAcceso.renglon($0, zona: zona, ahora: ahora) }

        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if let texto = carga.error {
                        AvisoEnLinea(texto: texto, color: Acceso.denegado, alReintentar: { modelo.cargarAvisos() })
                    }
                    if carga.datos == nil && carga.cargando { IndicadorDeCarga() }
                    if hijos.count > 1 && !conteo.isEmpty && carga.datos != nil {
                        filtros(conteo)
                    }
                    if carga.datos != nil && renglones.isEmpty && carga.error == nil {
                        EstadoVacio(
                            simbolo: "bell", modulo: .avisos,
                            titulo: "Todavía no hay avisos",
                            texto: "Aquí verás cuándo entra y sale tu hijo de la escuela."
                        )
                    }
                    if !renglones.isEmpty {
                        VStack(spacing: 0) {
                            ForEach(Array(renglones.enumerated()), id: \.element.id) { i, r in
                                if i > 0 { Divider().padding(.leading, 74) }
                                RenglonDeAvisoVista(renglon: r, navega: navega(r, e)) { alTocar(r) }
                            }
                        }
                        .background(Marca.superficie)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    }
                    if e.preferencias.visible && carga.datos != nil {
                        Button("Elegir cómo te avisamos") { modelo.abrir(.canales) }
                            .font(.subheadline.weight(.semibold))
                            .frame(minHeight: 44)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 24)
            }
            .background(Marca.fondo)
            .navigationTitle("Avisos")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta(
                        actualizando: carga.cargando,
                        alActualizar: { modelo.cargarAvisos() },
                        alSalir: { modelo.salir() }
                    )
                }
            }
            .refreshable { modelo.cargarAvisos() }
        }
        .onChange(of: carga.datos) { _ in ahora = Date() }
    }

    /// «Todos» y un botón por hijo, con cuántos avisos le faltan por leer.
    private func filtros(_ conteo: [ConteoDeAvisos]) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                FichaElegible(texto: "Todos", elegida: hijoElegido == nil) { hijoElegido = nil }
                ForEach(conteo, id: \.hijoId) { c in
                    FichaElegible(
                        texto: c.sinLeer > 0 ? "\(c.hijo) (\(c.sinLeer))" : c.hijo,
                        elegida: hijoElegido == c.hijoId
                    ) { hijoElegido = c.hijoId }
                }
            }
        }
    }

    private func navega(_ r: RenglonDeAviso, _ e: EstadoPortal) -> Bool {
        switch r.destino {
        case .diaDelHijo, .pagos: return true
        case .privacidad: return e.privacidad.visible
        case .ninguno: return false
        }
    }

    private func alTocar(_ r: RenglonDeAviso) {
        modelo.marcarLeido(r.id)
        switch r.destino {
        case .diaDelHijo:
            if let alumno = r.alumnoId, let fecha = r.fecha { modelo.abrir(.diaDelHijo(alumnoId: alumno, fecha: fecha)) }
        case .pagos:
            modelo.irA(.pagos)
        case .privacidad:
            if modelo.estado.privacidad.visible { modelo.abrir(.privacidad) }
        case .ninguno:
            break
        }
    }
}

/// El ícono y el color de cada tipo de aviso.
private func moduloDeAviso(_ tipo: String) -> (modulo: Modulo, simbolo: String) {
    switch tipo {
    case "ENTRADA", "SALIDA": return (.entradas, "clock")
    case "INASISTENCIA": return (.sinEntrar, "person.2")
    case "COBRO": return (.pagos, "doc.text")
    default: return (.mas, "lock")
    }
}

private struct RenglonDeAvisoVista: View {
    let renglon: RenglonDeAviso
    let navega: Bool
    let alTocar: () -> Void

    var body: some View {
        let info = moduloDeAviso(renglon.tipo)
        let modulo = info.modulo
        let simbolo = info.simbolo
        Button(action: alTocar) {
            HStack(spacing: 10) {
                // El punto de «sin leer»: además de la negrita, para quien no distingue el peso del texto.
                Circle().fill(renglon.leido ? Color.clear : modulo.color).frame(width: 10, height: 10)
                    .accessibilityHidden(true)
                IconoDeModulo(simbolo: simbolo, modulo: modulo, tamano: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(renglon.titulo)
                        .font(.subheadline.weight(renglon.leido ? .regular : .bold))
                        .foregroundColor(Marca.tinta)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                    if let detalle = renglon.detalle {
                        Text(detalle).font(.caption).foregroundColor(Marca.textoTenue).lineLimit(2)
                            .multilineTextAlignment(.leading)
                    }
                    Text(renglon.cuando).font(.caption).foregroundColor(Marca.textoTenue)
                }
                Spacer(minLength: 0)
                if navega {
                    Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundColor(Marca.textoTenue)
                        .accessibilityHidden(true)
                }
            }
            .frame(minHeight: 64)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityValue(renglon.leido ? "Leído" : "Sin leer")
        .accessibilityHint(navega ? "Abrir" : "Marcar como leído")
    }
}
