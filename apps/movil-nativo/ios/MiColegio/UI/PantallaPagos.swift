import SwiftUI

/// Pagos de colegiaturas, para la familia. Espejo de `PantallaPagos.kt`.
///
/// - Lo vencido viene marcado; lo que no vence todavía, no.
/// - El botón de pago va fijo abajo con el total: es la acción a la que vino.
/// - El cobro se hace en la pasarela (navegador); al volver se recarga solo.
/// - Sin red, lo que ya estaba en pantalla se queda con un aviso.
struct PantallaPagos: View {
    @ObservedObject var modelo: ModeloPortal

    private var cuenta: CuentaDeLaFamilia? { modelo.estado.cuenta }
    private var total: Int64 {
        cuenta.map { Colegiaturas.totalElegido($0, modelo.estado.elegidos) } ?? 0
    }
    private var hayPendientes: Bool {
        cuenta?.hijos.contains { !$0.pendientes.isEmpty } ?? false
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let r = modelo.estado.resultadoPago { bandaResultado(r) }
                    if cuenta == nil && modelo.estado.cargandoCuenta {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }
                    // Con la barra de pago a la vista el error va junto al botón.
                    if let error = modelo.estado.errorCuenta, !hayPendientes {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(error).foregroundColor(Acceso.denegado)
                            Button("Reintentar") { modelo.cargarCuenta() }
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Marca.superficie)
                        .cornerRadius(12)
                    }
                    if let cuenta = cuenta {
                        resumen(cuenta)
                        if cuenta.hijos.isEmpty {
                            Text("No hay alumnos con colegiaturas en tu cuenta.")
                        }
                        if cuenta.mediosEnLinea.isEmpty && hayPendientes {
                            Text("El colegio todavía no recibe pagos en línea: paga en caja.")
                                .font(.subheadline)
                        }
                        ForEach(cuenta.hijos) { h in tarjeta(h) }
                    }
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Pagos")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta(
                        actualizando: modelo.estado.cargandoCuenta,
                        alActualizar: { modelo.cargarCuenta() },
                        alSalir: { modelo.salir() }
                    )
                }
            }
            .refreshable { modelo.cargarCuenta() }
            .safeAreaInset(edge: .bottom) {
                if hayPendientes, let cuenta = cuenta { barraDePago(cuenta) }
            }
        }
    }

    private func resumen(_ c: CuentaDeLaFamilia) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Por pagar hoy").font(.subheadline).foregroundColor(Marca.tinta)
            Text(Colegiaturas.pesos(c.totalHoyCentavos))
                .font(.title.weight(.semibold))
                .monospacedDigit()
                .foregroundColor(Marca.tinta)
            if c.vencidoCentavos > 0 {
                Text("\(Colegiaturas.pesos(c.vencidoCentavos)) ya vencieron")
                    .font(.subheadline)
                    .foregroundColor(Acceso.denegado)
            } else if c.totalHoyCentavos == 0 {
                Text("Estás al corriente.").font(.subheadline).foregroundColor(Marca.tinta)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .cornerRadius(12)
    }

    private func tarjeta(_ h: HijoConCuenta) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 2) {
                Text(h.nombre).font(.headline).foregroundColor(Marca.tinta)
                if let g = h.grupo { Text(g).font(.caption).foregroundColor(.secondary) }
            }
            .padding(16)
            if h.pendientes.isEmpty {
                Text("Sin pagos pendientes.")
                    .font(.subheadline)
                    .foregroundColor(Marca.tinta)
                    .padding([.horizontal, .bottom], 16)
            }
            ForEach(h.pendientes) { c in
                Divider()
                renglon(c)
            }
            if !h.pagados.isEmpty {
                Divider()
                VStack(alignment: .leading, spacing: 2) {
                    Text("Pagado").font(.caption.weight(.semibold)).foregroundColor(Marca.tinta)
                    ForEach(Array(h.pagados.prefix(3))) { p in
                        Text("\(p.descripcion) · \(Colegiaturas.pesos(p.montoCentavos))"
                             + (p.pagadoEn.map { " · \(Colegiaturas.fechaCorta($0))" } ?? ""))
                            .font(.caption)
                            .foregroundColor(.secondary)
                    }
                }
                .padding(16)
            }
        }
        .background(Marca.superficie)
        .cornerRadius(12)
    }

    private func renglon(_ c: CargoPorPagar) -> some View {
        let elegido = modelo.estado.elegidos.contains(c.id)
        var detalle = [c.vencido ? "Venció el \(Colegiaturas.fechaCorta(c.venceEn))" : "Vence el \(Colegiaturas.fechaCorta(c.venceEn))"]
        if c.descuentoCentavos > 0 { detalle.append("beca −\(Colegiaturas.pesos(c.descuentoCentavos))") }
        if c.recargoCentavos > 0 { detalle.append("recargo \(Colegiaturas.pesos(c.recargoCentavos))") }
        return Button {
            modelo.alternar(c.id)
        } label: {
            HStack(spacing: 12) {
                Image(systemName: elegido ? "checkmark.square.fill" : "square")
                    .font(.title3)
                    .foregroundColor(elegido ? Marca.azul : .secondary)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(c.descripcion).foregroundColor(Marca.tinta)
                    Text(detalle.joined(separator: " · "))
                        .font(.caption)
                        .foregroundColor(c.vencido ? Acceso.denegado : .secondary)
                }
                Spacer(minLength: 8)
                Text(Colegiaturas.pesos(c.totalCentavos))
                    .fontWeight(.semibold)
                    .monospacedDigit()
                    .foregroundColor(Marca.tinta)
            }
            // Toda la fila es el objetivo táctil (≥ 44 pt), no solo la casilla.
            .frame(minHeight: 56)
            .padding(.horizontal, 16)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(modelo.estado.pagando)
        .accessibilityAddTraits(elegido ? .isSelected : [])
    }

    private func barraDePago(_ c: CuentaDeLaFamilia) -> some View {
        let n = modelo.estado.elegidos.count
        let activo = !modelo.estado.pagando && n > 0
        return VStack(spacing: 8) {
            if let error = modelo.estado.errorCuenta {
                Text(error)
                    .font(.subheadline)
                    .foregroundColor(Acceso.denegado)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            HStack {
                Text(n == 1 ? "1 cargo" : "\(n) cargos").font(.subheadline)
                Spacer()
                Text(Colegiaturas.pesos(total)).fontWeight(.bold).monospacedDigit()
            }
            ForEach(Array(c.mediosEnLinea.enumerated()), id: \.offset) { i, medio in
                let etiqueta = modelo.estado.pagando ? "Abriendo el pago…"
                    : "Pagar \(Colegiaturas.pesos(total)) con \(Colegiaturas.etiquetaMedio(medio))"
                if i == 0 {
                    Button { modelo.pagar(medio: medio) } label: {
                        Text(etiqueta).frame(maxWidth: .infinity).frame(minHeight: 48)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Marca.azul)
                    .disabled(!activo)
                } else {
                    Button { modelo.pagar(medio: medio) } label: {
                        Text(etiqueta).frame(maxWidth: .infinity).frame(minHeight: 48)
                    }
                    .buttonStyle(.bordered)
                    .disabled(!activo)
                }
            }
        }
        .padding(16)
        .background(.regularMaterial)
    }

    private func bandaResultado(_ r: ResultadoPago) -> some View {
        let (texto, color): (String, Color) = {
            switch r {
            case .confirmando: return ("Confirmando tu pago con el colegio…", Marca.tinta)
            case .pagado: return ("Pago recibido. Ya se ve en tu estado de cuenta.", Acceso.permitido)
            case .enProceso: return ("Tu pago está en proceso. Si pagaste en efectivo puede tardar hasta un día.", Acceso.retardo)
            case .sinCobro: return ("No se cobró nada. Puedes intentarlo de nuevo.", Acceso.sinJuzgar)
            }
        }()
        return HStack {
            Text(texto).fontWeight(.semibold).foregroundColor(color)
            Spacer(minLength: 8)
            if r != .confirmando {
                Button("Cerrar") { modelo.cerrarResultado() }.frame(minHeight: 44)
            }
        }
        .padding(16)
        .background(Marca.superficie)
        .cornerRadius(12)
        .accessibilityElement(children: .combine)
    }
}
