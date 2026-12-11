import SwiftUI

/// El contenido de «Hoy» de la familia. Arriba cuántos de sus hijos ya entraron y lo que se debe; luego cada hijo con
/// su entrada de hoy y los días sin registro de entrada del periodo. En fin de semana: lo vencido y los hijos en
/// renglones. Espejo de `ui/PantallaFamilia.kt`.
///
/// QuillSlate «solo accesos» (11-12-2026): ya no hay promedio, tareas, ficha médica, reportes ni comunicados; la API
/// de aula salió del producto. Tocar un hijo abre su día (sus pasos por la puerta) y, si todavía no entra, ofrece
/// «Avisar que no va».
struct ContenidoDeHoy: View {
    @ObservedObject var modelo: ModeloPortal

    @State private var instante = Date()
    private let reloj = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    private var zona: TimeZone { modelo.estado.dia?.zona ?? RelojEscolar.zonaPorOmision }
    private var ahora: MomentoEscolar { MomentoEscolar(instante, zona: zona) }
    private var finDeSemana: Bool { ahora.diaIso >= 6 }

    var body: some View {
        let e = modelo.estado
        Group {
            Text("\(PortadaDelMaestro.fechaLarga(ahora)) · \(PortadaDelMaestro.saludo(ahora, nombre: e.sesion?.nombre, finDeSemana: finDeSemana))")
                .font(.subheadline).foregroundColor(.secondary)
                .padding(.bottom, 2)

            if e.dia == nil && e.cargando {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
            }
            if let error = e.error {
                VStack(alignment: .leading, spacing: 8) {
                    Text(error).foregroundColor(Acceso.denegado)
                    Button(Textos.hijosReintentar) { modelo.refrescar() }.frame(minHeight: 44)
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Marca.superficie)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            }
            if let dia = e.dia {
                if dia.hijos.isEmpty {
                    Text(Textos.hijosSinHijos).padding(.top, 24)
                } else {
                    contenido(dia)
                }
            }
        }
        .onReceive(reloj) { instante = $0 }
    }

    @ViewBuilder private func contenido(_ dia: DiaDeLaFamilia) -> some View {
        let acumulados = modelo.estado.acumulados
        let deuda = PortadaDeLaFamilia.deuda(modelo.estado.cuenta)
        let traidoEn = modelo.estado.traidoEn ?? Date()
        let estadosDeHoy = dia.hijos.map { DiaDelHijo.estado(marcajes: $0.marcajes, cierreHhMm: $0.cierre, zona: zona, ahora: traidoEn) }
        let entraron = PortadaDeLaFamilia.entraron(estadosDeHoy)

        HStack(alignment: .top, spacing: 8) {
            // En fin de semana no se espera a nadie: sin «entraron hoy».
            if !finDeSemana {
                Mosaico(cifra: PortadaDeLaFamilia.entraronDeTodos(entraron, dia.hijos.count),
                        etiqueta: dia.hijos.count == 1 ? "hijo entró hoy" : "hijos entraron hoy",
                        icono: "person.2", color: Modulo.entradas.color)
            }
            Mosaico(cifra: deuda.map { PortadaDeLaFamilia.pesosCortos($0.totalCentavos) } ?? "—",
                    etiqueta: deuda.map { PortadaDeLaFamilia.textoDeuda($0) } ?? "por pagar",
                    icono: "doc.text", color: Modulo.pagos.color, alTocar: { modelo.irA(.pagos) })
        }
        .fixedSize(horizontal: false, vertical: true)

        if finDeSemana {
            if let viejo = deuda?.masViejo {
                TarjetaDeVencido(
                    titulo: "\(viejo.descripcion) · \(PortadaDeLaFamilia.pesosCortos(viejo.totalCentavos))",
                    detalle: ["Venció el \(Colegiaturas.fechaCorta(viejo.venceEn, zona: zona))", deuda?.hijoDelMasViejo, "toca para pagar"]
                        .compactMap { $0 }.joined(separator: " · ")
                ) { modelo.irA(.pagos) }
            }
            Encabezado(texto: "Tus hijos")
            VStack(spacing: 0) {
                ForEach(Array(dia.hijos.enumerated()), id: \.element.alumnoId) { i, h in
                    if i > 0 { Divider().padding(.leading, 68) }
                    RenglonDeHijo(hijo: h, acumulado: acumulados?[h.alumnoId], cargando: acumulados == nil) {
                        modelo.abrir(.diaDelHijo(alumnoId: h.alumnoId, fecha: RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: traidoEn)))
                    }
                }
            }
            .background(Marca.superficie).cornerRadius(12)
        } else {
            ForEach(dia.hijos, id: \.alumnoId) { h in
                TarjetaDelHijo(
                    hijo: h, acumulado: acumulados?[h.alumnoId], cargando: acumulados == nil,
                    zona: zona, ahora: traidoEn,
                    alTocar: {
                        modelo.abrir(.diaDelHijo(alumnoId: h.alumnoId, fecha: RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: traidoEn)))
                    },
                    // «Avisar que no va»: solo si todavía no entró y el servidor le deja avisar a esta cuenta.
                    alAvisar: modelo.estado.justificantes.visible
                        ? { modelo.abrir(.nuevoJustificante(alumnoId: h.alumnoId)) }
                        : nil
                )
            }
        }
    }
}

private struct Encabezado: View {
    let texto: String
    var body: some View {
        Text(texto).font(.title3.weight(.bold)).foregroundColor(Marca.tinta)
            .padding(.top, 8).accessibilityAddTraits(.isHeader)
    }
}

private let tonosDeHijo: [Modulo] = [.entradas, .sinEntrar, .avisos, .pagos]

struct AvatarDelHijo: View {
    let nombre: String
    var tamano: CGFloat = 44

    var body: some View {
        // La suma de los escalares y no `hashValue`: el hash de Swift cambia en cada arranque.
        let suma = nombre.unicodeScalars.reduce(0) { $0 &+ Int($1.value) }
        let color = tonosDeHijo[abs(suma) % tonosDeHijo.count].color
        let letras = nombre.split(whereSeparator: { $0.isWhitespace }).prefix(2).compactMap { $0.first }.map { String($0).uppercased() }.joined()
        ZStack {
            Circle().fill(color.opacity(0.16)).frame(width: tamano, height: tamano)
            Text(letras.isEmpty ? "?" : letras).font(.headline).foregroundColor(color)
        }
        .accessibilityHidden(true)
    }
}

struct Pastilla: View {
    let texto: String
    let tono: TonoDeEntrada
    var body: some View {
        let c: Color = {
            switch tono {
            case .permitido: return Acceso.permitido
            case .retardo: return Acceso.retardo
            case .denegado: return Acceso.denegado
            case .neutro: return Acceso.sinJuzgar
            }
        }()
        Text(texto).font(.caption.weight(.semibold)).foregroundColor(c).lineLimit(1)
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(c.opacity(0.12)).clipShape(Capsule())
    }
}

private func nivelLegible(_ nivel: String) -> String? {
    switch nivel {
    case "": return nil
    case "PREESCOLAR": return "Preescolar"
    case "PRIMARIA": return "Primaria"
    case "SECUNDARIA": return "Secundaria"
    case "PREPARATORIA", "BACHILLERATO": return "Preparatoria"
    case "UNIVERSIDAD": return "Universidad"
    default: return nivel.prefix(1).uppercased() + nivel.dropFirst().lowercased()
    }
}

private struct TarjetaDelHijo: View {
    let hijo: HijoConSuDia
    let acumulado: AcumuladoDelHijo?
    let cargando: Bool
    let zona: TimeZone
    let ahora: Date
    let alTocar: () -> Void
    let alAvisar: (() -> Void)?

    var body: some View {
        let estado = DiaDelHijo.estado(marcajes: hijo.marcajes, cierreHhMm: hijo.cierre, zona: zona, ahora: ahora)
        let pastilla = PortadaDeLaFamilia.pastilla(estado)
        let sinEntrada = PortadaDeLaFamilia.diasSinEntrada(acumulado)
        let vacio = cargando ? "…" : "—"
        VStack(alignment: .leading, spacing: 4) {
            // Lo que abre el día del hijo. «Avisar que no va» queda fuera: es otro botón, no uno dentro de este.
            Button(action: alTocar) { cuerpo(estado: estado, pastilla: pastilla, sinEntrada: sinEntrada, vacio: vacio) }
                .buttonStyle(.plain)
                .accessibilityHint("Ver su día")
            if let alAvisar = alAvisar, puedeAvisar(estado) {
                Button("Avisar que no va", action: alAvisar)
                    .font(.subheadline.weight(.semibold))
                    .frame(minHeight: 44, alignment: .leading)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func puedeAvisar(_ e: EstadoDelDia) -> Bool {
        switch e {
        case .entro, .soloSalida: return false
        default: return true
        }
    }

    @ViewBuilder
    private func cuerpo(
        estado: EstadoDelDia, pastilla: (texto: String, tono: TonoDeEntrada)?, sinEntrada: Int?, vacio: String
    ) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                AvatarDelHijo(nombre: hijo.nombre)
                VStack(alignment: .leading, spacing: 2) {
                    Text(PortadaDeLaFamilia.nombreDePila(hijo.nombre)).font(.headline).foregroundColor(Marca.tinta)
                    Text([hijo.grupo, nivelLegible(hijo.nivel)].compactMap { $0 }.joined(separator: " · "))
                        .font(.caption).foregroundColor(.secondary)
                }
                Spacer(minLength: 8)
                if let p = pastilla { Pastilla(texto: p.texto, tono: p.tono) }
            }
            Divider()
            Dato(cifra: sinEntrada.map(String.init) ?? vacio,
                 etiqueta: sinEntrada == 1 ? "día sin entrada en el periodo" : "días sin entrada en el periodo",
                 completa: sinEntrada == 1 ? "día sin registro de entrada en el periodo" : "días sin registro de entrada en el periodo")
            if let linea = PortadaDeLaFamilia.lineaDeEntrada(estado) {
                HStack(spacing: 10) {
                    Image(systemName: "clock").foregroundColor(.secondary).accessibilityHidden(true)
                    Text(linea).font(.subheadline).foregroundColor(Marca.tinta).lineLimit(2)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 10).padding(.vertical, 8)
                .background(Marca.fondo).cornerRadius(10)
            }
        }
    }
}

private struct Dato: View {
    let cifra: String
    let etiqueta: String
    let completa: String
    var body: some View {
        HStack(spacing: 8) {
            Text(cifra).font(.headline).monospacedDigit().foregroundColor(Marca.tinta)
            Text(etiqueta).font(.caption).foregroundColor(.secondary)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(cifra) \(completa)")
    }
}

private struct TarjetaDeVencido: View {
    let titulo: String
    let detalle: String
    let alTocar: () -> Void
    var body: some View {
        let c = Modulo.pagos.color
        Button(action: alTocar) {
            HStack(alignment: .top, spacing: 12) {
                ZStack {
                    RoundedRectangle(cornerRadius: 9).fill(c.opacity(0.14)).frame(width: 36, height: 36)
                    Image(systemName: "doc.text").foregroundColor(c)
                }
                .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo).font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                    Text(detalle).font(.caption).foregroundColor(.secondary)
                }
                Spacer(minLength: 0)
            }
            .padding(14)
            .overlay(alignment: .leading) { Rectangle().fill(c).frame(width: 4) }
            .background(Marca.superficie)
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
    }
}

private struct RenglonDeHijo: View {
    let hijo: HijoConSuDia
    let acumulado: AcumuladoDelHijo?
    let cargando: Bool
    let alTocar: () -> Void

    var body: some View {
        Button(action: alTocar) { contenido }
            .buttonStyle(.plain)
            .accessibilityHint("Ver su día")
    }

    private var contenido: some View {
        HStack(spacing: 12) {
            AvatarDelHijo(nombre: hijo.nombre, tamano: 40)
            VStack(alignment: .leading, spacing: 2) {
                Text([PortadaDeLaFamilia.nombreDePila(hijo.nombre), hijo.grupo].compactMap { $0 }.joined(separator: " · "))
                    .font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                Text((cargando && acumulado == nil) ? "Consultando…" : PortadaDeLaFamilia.renglonCompacto(acumulado))
                    .font(.caption).foregroundColor(.secondary)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundColor(Marca.textoTenue)
                .accessibilityHidden(true)
        }
        .frame(minHeight: 64)
        .padding(.horizontal, 16)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
