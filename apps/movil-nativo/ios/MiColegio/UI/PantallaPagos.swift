import SwiftUI

/// Lo que la familia debe (cuota de acceso y colegiaturas). Espejo de `PantallaPagos.kt`.
///
/// - La cuota de acceso lleva su propio botón dentro de la tarjeta del hijo: entra a otra cuenta que la colegiatura y
///   no se puede cobrar junta.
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
    /// Sin medio de pago en línea no hay nada que cobrar desde aquí: la barra solo diría «1 cargo $3,360» sin botón.
    private var conMedios: Bool { !(cuenta?.mediosEnLinea.isEmpty ?? true) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let r = modelo.estado.resultadoPago { bandaResultado(r) }
                    if cuenta == nil && modelo.estado.cargandoCuenta {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }
                    // Con la barra de pago a la vista el error va junto al botón; aquí solo cuando no hay barra.
                    if let error = modelo.estado.errorCuenta, !(hayPendientes && conMedios) {
                        if cuenta == nil {
                            EstadoDeError(texto: error) { modelo.cargarCuenta() }
                        } else {
                            AvisoEnLinea(texto: error, color: Acceso.denegado, alReintentar: { modelo.cargarCuenta() })
                        }
                    }
                    if let cuenta = cuenta {
                        // Lo que antes era una frase suelta debajo: ahora vive dentro del resumen, con su ícono.
                        resumen(
                            cuenta,
                            nota: (cuenta.mediosEnLinea.isEmpty && hayPendientes)
                                ? "El colegio todavía no recibe pagos en línea. Paga en caja." : nil
                        )
                        if cuenta.hijos.isEmpty {
                            EstadoVacio(
                                simbolo: "checkmark.circle", modulo: .pagos,
                                titulo: "No tienes pagos pendientes",
                                texto: "Cuando el colegio te cobre algo, aquí lo verás y lo podrás pagar."
                            )
                        }
                        // Primero quien debe: el cargo que la barra de abajo cobra tiene que verse sin bajar por un historial.
                        ForEach(Colegiaturas.conPendientesPrimero(cuenta.hijos)) { h in tarjeta(h, indice: modelo.estado.indiceDeHijo(h.alumnoId), seleccionable: !cuenta.mediosEnLinea.isEmpty, mediosDeCuota: cuenta.mediosDeCuota) }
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
                if hayPendientes && conMedios, let cuenta = cuenta { barraDePago(cuenta) }
            }
        }
    }

    private func resumen(_ c: CuentaDeLaFamilia, nota: String?) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                IconoDeModulo(simbolo: "doc.text", modulo: .pagos, tamano: 40)
                VStack(alignment: .leading, spacing: 0) {
                    Text("Por pagar").font(.subheadline).foregroundColor(Marca.textoTenue)
                    Text(Colegiaturas.pesos(c.totalHoyCentavos))
                        .font(.title.weight(.bold))
                        .monospacedDigit()
                        .foregroundColor(c.totalHoyCentavos == 0 ? Marca.tinta : Modulo.pagos.color)
                }
                Spacer(minLength: 8)
                if c.totalHoyCentavos == 0 { Pastilla(texto: "Al corriente", tono: .permitido) }
            }
            if c.vencidoCentavos > 0 {
                Text("\(Colegiaturas.pesos(c.vencidoCentavos)) ya vencieron")
                    .font(.subheadline)
                    .foregroundColor(Acceso.denegado)
            }
            if let nota = nota {
                HStack(spacing: 10) {
                    Image(systemName: "info.circle").foregroundColor(Marca.textoTenue).accessibilityHidden(true)
                    Text(nota).font(.subheadline).foregroundColor(Marca.tinta)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 10).padding(.vertical, 8)
                .background(Marca.tonal.opacity(0.6)).cornerRadius(10)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    private func tarjeta(_ h: HijoConCuenta, indice: Int, seleccionable: Bool, mediosDeCuota: [String]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 12) {
                AvatarDelHijo(nombre: h.nombre, tamano: 36, indice: indice)
                VStack(alignment: .leading, spacing: 2) {
                    Text(h.nombre).font(.headline).foregroundColor(Marca.tinta)
                    if let g = h.grupo { Text(g).font(.caption).foregroundColor(Marca.textoTenue) }
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
            if !h.debeAlgo {
                HStack(spacing: 8) {
                    Image(systemName: "checkmark.circle.fill").foregroundColor(Acceso.permitido).accessibilityHidden(true)
                    Text("Sin pagos pendientes").font(.subheadline).foregroundColor(Marca.tinta)
                }
                .padding(.horizontal, 16).padding(.vertical, 8)
            }
            ForEach(h.cuotas) { c in
                Divider()
                renglonCuota(c, medios: mediosDeCuota)
            }
            ForEach(h.pendientes) { c in
                Divider()
                renglon(c, seleccionable: seleccionable)
            }
            if !h.pagados.isEmpty {
                Divider()
                VStack(alignment: .leading, spacing: 6) {
                    Text("Pagado").font(.footnote.weight(.semibold)).foregroundColor(Marca.textoTenue)
                    ForEach(Array(h.pagados.prefix(3))) { p in
                        // Concepto y fecha a la izquierda, monto alineado a la derecha: se lee como un recibo.
                        HStack(alignment: .center, spacing: 12) {
                            VStack(alignment: .leading, spacing: 0) {
                                Text(p.descripcion).font(.subheadline).foregroundColor(Marca.tinta)
                                if let f = p.pagadoEn {
                                    Text("Pagado el \(Colegiaturas.fechaCorta(f))").font(.caption).foregroundColor(Marca.textoTenue)
                                }
                            }
                            Spacer(minLength: 0)
                            Text(Colegiaturas.pesos(p.montoCentavos)).font(.subheadline.weight(.semibold)).monospacedDigit()
                                .foregroundColor(Marca.tinta)
                        }
                    }
                }
                .padding(.horizontal, 16).padding(.vertical, 10)
            }
        }
        .padding(.vertical, 4)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    /// La cuota de acceso de un hijo, con su botón. Sin pasarela no hay botón: se dice dónde se paga.
    private func renglonCuota(_ c: CuotaPorPagar, medios: [String]) -> some View {
        let detalle = medios.isEmpty ? "Se paga en la administración del colegio" : (c.vencido ? "Vencida" : "Pago único del ciclo")
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(c.descripcion).foregroundColor(Marca.tinta)
                    Text(detalle).font(.caption).foregroundColor(c.vencido ? Acceso.denegado : Marca.textoTenue)
                }
                Spacer(minLength: 8)
                Text(Colegiaturas.pesos(c.totalCentavos))
                    .fontWeight(.bold)
                    .monospacedDigit()
                    .foregroundColor(c.vencido ? Acceso.denegado : Marca.tinta)
            }
            .accessibilityElement(children: .combine)
            ForEach(Array(medios.enumerated()), id: \.offset) { i, medio in
                botonDeCuota(c, medio: medio, principal: i == 0)
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
    }

    @ViewBuilder
    private func botonDeCuota(_ c: CuotaPorPagar, medio: String, principal: Bool) -> some View {
        let texto = modelo.estado.pagando ? "Abriendo el pago…" : "Pagar cuota de \(Colegiaturas.pesos(c.totalCentavos)) con \(Colegiaturas.etiquetaMedio(medio))"
        if principal {
            // Relleno suave: el botón lleno de esta pantalla es el de abajo, que cobra lo marcado.
            Button { modelo.pagarCuota(c.id, medio: medio) } label: {
                Text(texto).font(.body.weight(.semibold))
                    .foregroundColor(Marca.sobreContenedor)
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .background(Marca.contenedor)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
            }
                .buttonStyle(.plain)
                .disabled(modelo.estado.pagando)
        } else {
            Button { modelo.pagarCuota(c.id, medio: medio) } label: {
                Text(texto).frame(maxWidth: .infinity).frame(minHeight: 48)
            }
                .buttonStyle(.bordered)
                .disabled(modelo.estado.pagando)
        }
    }

    @ViewBuilder
    private func renglon(_ c: CargoPorPagar, seleccionable: Bool) -> some View {
        let elegido = modelo.estado.elegidos.contains(c.id)
        let detalle: [String] = {
            var d = [c.vencido ? "Venció el \(Colegiaturas.fechaCorta(c.venceEn))" : "Vence el \(Colegiaturas.fechaCorta(c.venceEn))"]
            if c.descuentoCentavos > 0 { d.append("beca −\(Colegiaturas.pesos(c.descuentoCentavos))") }
            if c.recargoCentavos > 0 { d.append("recargo \(Colegiaturas.pesos(c.recargoCentavos))") }
            return d
        }()
        let cuerpo = HStack(spacing: 12) {
            // Sin pago en línea no hay qué marcar: sin casilla.
            if seleccionable {
                Image(systemName: elegido ? "checkmark.square.fill" : "square")
                    .font(.title3)
                    .foregroundColor(elegido ? Marca.azul : Marca.textoTenue)
                    .accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(c.descripcion).foregroundColor(Marca.tinta)
                Detalles(partes: detalle)
                    .font(.caption)
                    .foregroundColor(c.vencido ? Acceso.denegado : Marca.textoTenue)
            }
            Spacer(minLength: 8)
            Text(Colegiaturas.pesos(c.totalCentavos))
                .fontWeight(.bold)
                .monospacedDigit()
                .foregroundColor(c.vencido ? Acceso.denegado : Marca.tinta)
        }
        // Toda la fila es el objetivo táctil (≥ 44 pt), no solo la casilla.
        .frame(minHeight: 56)
        .padding(.horizontal, 16).padding(.vertical, 8)
        .contentShape(Rectangle())
        if seleccionable {
            Button { modelo.alternar(c.id) } label: { cuerpo }
                .buttonStyle(.plain)
                .disabled(modelo.estado.pagando)
                .accessibilityAddTraits(elegido ? .isSelected : [])
        } else {
            cuerpo.accessibilityElement(children: .combine)
        }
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
            // Sin nada marcado, dos botones apagados de «Pagar $0.00» ocupaban media pantalla: se dice qué hacer y ya.
            if n == 0 && !modelo.estado.pagando {
                Text("Marca lo que quieres pagar.").font(.subheadline)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                HStack {
                    // Qué se paga, no solo cuántos: con la cuota aparte, «1 cargo» no decía de quién ni de qué.
                    Text(Colegiaturas.queSePaga(c, modelo.estado.elegidos)).font(.subheadline)
                    Spacer(minLength: 8)
                    Text(Colegiaturas.pesos(total)).fontWeight(.bold).monospacedDigit()
                }
                ForEach(Array(c.mediosEnLinea.enumerated()), id: \.offset) { i, medio in
                    let etiqueta = modelo.estado.pagando ? "Abriendo el pago…"
                        : "Pagar \(Colegiaturas.pesos(total)) con \(Colegiaturas.etiquetaMedio(medio))"
                    if i == 0 {
                        BotonPrincipal(texto: etiqueta, habilitado: activo) { modelo.pagar(medio: medio) }
                    } else {
                        Button { modelo.pagar(medio: medio) } label: {
                            Text(etiqueta).frame(maxWidth: .infinity).frame(minHeight: 48)
                        }
                        .buttonStyle(.bordered)
                        .disabled(!activo)
                    }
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
