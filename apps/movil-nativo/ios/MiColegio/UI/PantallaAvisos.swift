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
                        if carga.datos == nil {
                            EstadoDeError(texto: texto) { modelo.cargarAvisos() }
                        } else {
                            AvisoEnLinea(texto: texto, color: Acceso.denegado, alReintentar: { modelo.cargarAvisos() })
                        }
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
                    // Por día, como una conversación: «Hoy», «Ayer», «5 dic». Dentro, solo la hora.
                    ForEach(porDia(renglones)) { grupo in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(grupo.dia)
                                .font(.subheadline.weight(.semibold))
                                .foregroundColor(Marca.textoTenue)
                                .padding(.leading, 4)
                                .accessibilityAddTraits(.isHeader)
                            VStack(spacing: 0) {
                                ForEach(Array(grupo.renglones.enumerated()), id: \.element.id) { i, r in
                                    if i > 0 { Divider().padding(.leading, 76) }
                                    RenglonDeAvisoVista(renglon: r, navega: navega(r, e)) { alTocar(r) }
                                }
                            }
                            .background(Marca.superficie)
                            .clipShape(RoundedRectangle(cornerRadius: 16))
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 24)
            }
            .background(Marca.fondo)
            .navigationTitle("Avisos")
            .toolbar {
                ToolbarItemGroup(placement: .navigationBarTrailing) {
                    // «Cómo te avisamos» vive en la barra: antes era un enlace suelto debajo de la lista.
                    if e.preferencias.visible {
                        Button { modelo.abrir(.canales) } label: {
                            Image(systemName: "slider.horizontal.3")
                                .foregroundColor(Marca.textoTenue)
                                .frame(minWidth: 44, minHeight: 44)
                        }
                        .accessibilityLabel("Elegir cómo te avisamos")
                    }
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

    /// Los renglones por día, en el orden en que llegan. El día es lo que va antes de « · » en `cuando`.
    private func porDia(_ renglones: [RenglonDeAviso]) -> [GrupoDeDia] {
        var orden: [String] = []
        var mapa: [String: [RenglonDeAviso]] = [:]
        for r in renglones {
            let d = diaDe(r.cuando)
            if mapa[d] == nil { orden.append(d) }
            mapa[d, default: []].append(r)
        }
        return orden.map { GrupoDeDia(dia: $0, renglones: mapa[$0] ?? []) }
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

/// Los avisos de un mismo día.
private struct GrupoDeDia: Identifiable {
    let dia: String
    let renglones: [RenglonDeAviso]
    var id: String { dia }
}

/// «Ayer · 8:05 a.m.» → «Ayer»; sin separador, el texto entero.
private func diaDe(_ cuando: String) -> String { cuando.components(separatedBy: " · ").first ?? cuando }

/// «Ayer · 8:05 a.m.» → «8:05 a.m.»; sin separador, el texto entero.
private func horaDe(_ cuando: String) -> String {
    guard let r = cuando.range(of: " · ") else { return cuando }
    return String(cuando[r.upperBound...])
}

/// El ícono y el color de cada tipo de aviso. Espejo de `moduloDeAviso`.
func moduloDeAviso(_ tipo: String) -> (modulo: Modulo, simbolo: String) {
    switch tipo {
    // La flecha dice el sentido: entrar y salir ya no son el mismo reloj.
    case "ENTRADA": return (.entradas, "arrow.right.to.line")
    case "SALIDA": return (.sinEntrar, "rectangle.portrait.and.arrow.right")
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
                    // El día ya está en el encabezado del grupo: aquí solo la hora.
                    Text(horaDe(renglon.cuando)).font(.caption).foregroundColor(Marca.textoTenue)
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
