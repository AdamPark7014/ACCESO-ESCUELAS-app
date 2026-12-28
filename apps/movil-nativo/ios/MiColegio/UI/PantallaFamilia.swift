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
            if e.dia == nil && e.cargando {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
            }
            if let error = e.error {
                if e.dia == nil {
                    EstadoDeError(texto: error) { modelo.refrescar() }
                } else {
                    AvisoEnLinea(texto: error, color: Acceso.denegado, alReintentar: { modelo.refrescar() })
                }
            }
            if let dia = e.dia {
                if dia.hijos.isEmpty {
                    EstadoVacio(simbolo: "person.2", modulo: .entradas, titulo: Textos.hijosSinHijosTitulo, texto: Textos.hijosSinHijos)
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

        // En fin de semana no se espera a nadie: sin «entraron hoy».
        ResumenDeHoy(
            entraron: entraron, total: dia.hijos.count, mostrarEntradas: !finDeSemana, deuda: deuda,
            alPagar: { modelo.irA(.pagos) }
        )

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
                    RenglonDeHijo(hijo: h, indice: i, acumulado: acumulados?[h.alumnoId], cargando: acumulados == nil) {
                        modelo.abrir(.diaDelHijo(alumnoId: h.alumnoId, fecha: RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: traidoEn)))
                    }
                }
            }
            .background(Marca.superficie).cornerRadius(12)
        } else {
            ForEach(Array(dia.hijos.enumerated()), id: \.element.alumnoId) { i, h in
                TarjetaDelHijo(
                    hijo: h, indice: i, acumulado: acumulados?[h.alumnoId], cargando: acumulados == nil,
                    zona: zona, ahora: traidoEn,
                    alTocar: {
                        modelo.abrir(.diaDelHijo(alumnoId: h.alumnoId, fecha: RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: traidoEn)))
                    },
                    // «Avisar que no va»: solo si todavía no entró y el servidor le deja avisar a esta cuenta.
                    alAvisar: modelo.estado.justificantes.visible
                        ? { modelo.abrir(.nuevoJustificante(alumnoId: h.alumnoId)) }
                        : nil,
                    // Los días sin entrada llevan a donde se justifican, no a ninguna parte.
                    alVerJustificantes: modelo.estado.justificantes.visible
                        ? { modelo.abrir(.justificantes) }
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

// Sin el café de Pagos: el dinero tiene su color y un hijo no debe parecer un cobro. Espejo de `TONOS_DE_HIJO`.
private let tonosDeHijo: [Modulo] = [.entradas, .hoy, .avisos, .sinEntrar, .mas]

/// La inicial del hijo sobre su color. Con `indice` (su lugar en la lista de hijos) dos hermanos nunca comparten color;
/// sin él, el color sale del nombre.
struct AvatarDelHijo: View {
    let nombre: String
    var tamano: CGFloat = 44
    var indice: Int = -1

    var body: some View {
        // La suma de los escalares y no `hashValue`: el hash de Swift cambia en cada arranque.
        let suma = nombre.unicodeScalars.reduce(0) { $0 &+ Int($1.value) }
        let lugar = indice >= 0 ? indice : abs(suma)
        let color = tonosDeHijo[lugar % tonosDeHijo.count].color
        ZStack {
            Circle().fill(color.opacity(0.16)).frame(width: tamano, height: tamano)
            Text(inicialesDe(nombre)).font(.headline).foregroundColor(color)
        }
        .accessibilityHidden(true)
    }
}

extension EstadoPortal {
    /// El lugar de un hijo en la lista de la cuenta: con él, cada hijo tiene el mismo color en Hoy, Pagos,
    /// Justificantes y Privacidad. Espejo de `EstadoPortal.indiceDeHijo`.
    func indiceDeHijo(_ alumnoId: String?) -> Int {
        dia?.hijos.firstIndex(where: { $0.alumnoId == alumnoId }) ?? -1
    }
}

struct Pastilla: View {
    let texto: String
    let tono: TonoDeEntrada
    @Environment(\.dynamicTypeSize) private var letra

    var body: some View {
        let c: Color = {
            switch tono {
            case .permitido: return Acceso.permitido
            case .retardo: return Acceso.retardo
            case .denegado: return Acceso.denegado
            case .neutro: return Acceso.sinJuzgar
            }
        }()
        // Sin variante oscura: iOS fuerza el tema claro (`MiColegioApp`), así que el aclarado del texto que lleva
        // Android en oscuro no aplica aquí.
        Text(texto).font(.caption.weight(.semibold)).foregroundColor(c)
            // La hora es el dato que se busca: la pastilla nunca se corta, cede el texto de al lado. Con letra muy
            // grande baja de renglón.
            .lineLimit(letra.isAccessibilitySize ? nil : 1)
            .fixedSize(horizontal: !letra.isAccessibilitySize, vertical: true)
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
    let indice: Int
    let acumulado: AcumuladoDelHijo?
    let cargando: Bool
    let zona: TimeZone
    let ahora: Date
    let alTocar: () -> Void
    let alAvisar: (() -> Void)?
    let alVerJustificantes: (() -> Void)?

    var body: some View {
        let estado = DiaDelHijo.estado(marcajes: hijo.marcajes, cierreHhMm: hijo.cierre, zona: zona, ahora: ahora)
        let pastilla = PortadaDeLaFamilia.pastilla(estado)
        let sinEntrada = PortadaDeLaFamilia.diasSinEntrada(acumulado) ?? 0
        VStack(alignment: .leading, spacing: 12) {
            // Lo que abre el día del hijo. Lo demás son botones aparte, no uno dentro de este.
            Button(action: alTocar) { cuerpo(estado: estado, pastilla: pastilla) }
                .buttonStyle(.plain)
                .accessibilityHint("Ver su día")
            // Solo si hay algo que decir: «0 días sin entrada» en cada tarjeta era ruido. Con días, lleva a justificarlos.
            if sinEntrada > 0 { DiasSinEntrada(dias: sinEntrada, alTocar: alVerJustificantes) }
            if let alAvisar = alAvisar, puedeAvisar(estado) {
                Button(action: alAvisar) {
                    Text("Avisar que no va")
                        .font(.body.weight(.semibold))
                        .foregroundColor(Marca.sobreContenedor)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(Marca.contenedor)
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    private func puedeAvisar(_ e: EstadoDelDia) -> Bool {
        switch e {
        case .entro, .soloSalida: return false
        default: return true
        }
    }

    @ViewBuilder
    private func cuerpo(estado: EstadoDelDia, pastilla: (texto: String, tono: TonoDeEntrada)?) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                AvatarDelHijo(nombre: hijo.nombre, indice: indice)
                VStack(alignment: .leading, spacing: 2) {
                    Text(PortadaDeLaFamilia.nombreDePila(hijo.nombre)).font(.headline).foregroundColor(Marca.tinta).lineLimit(1)
                    let grupo = [hijo.grupo, nivelLegible(hijo.nivel)].compactMap { $0 }.joined(separator: "\u{00A0}· ")
                    Text(grupo.isEmpty ? "Sin grupo" : grupo)
                        .font(.caption).foregroundColor(Marca.textoTenue)
                }
                Spacer(minLength: 8)
                if let p = pastilla { Pastilla(texto: p.texto, tono: p.tono) }
            }
            if let linea = PortadaDeLaFamilia.lineaDeEntrada(estado) {
                HStack(spacing: 10) {
                    Image(systemName: "clock").foregroundColor(Marca.textoTenue).accessibilityHidden(true)
                    Text(linea).font(.subheadline).foregroundColor(Marca.tinta).lineLimit(2)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 10).padding(.vertical, 8)
                .background(Marca.tonal.opacity(0.6)).cornerRadius(10)
            }
        }
    }
}

/// «3 días sin entrada este periodo · Justificar ›»: se toca para ver y justificar. Sin justificantes en la cuenta, es
/// solo el dato. Espejo de `DiasSinEntrada`.
private struct DiasSinEntrada: View {
    let dias: Int
    let alTocar: (() -> Void)?

    var body: some View {
        let texto = dias == 1 ? "1 día sin entrada este periodo" : "\(dias) días sin entrada este periodo"
        if let alTocar = alTocar {
            Button(action: alTocar) { fila(texto, conAccion: true) }
                .buttonStyle(.plain)
                .accessibilityHint("Ver justificantes")
        } else {
            fila(texto, conAccion: false)
        }
    }

    private func fila(_ texto: String, conAccion: Bool) -> some View {
        HStack(spacing: 4) {
            Text(texto).font(.subheadline).foregroundColor(Marca.tinta).frame(maxWidth: .infinity, alignment: .leading)
            if conAccion {
                Text("Justificar").font(.subheadline.weight(.semibold)).foregroundColor(Marca.azul)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundColor(Marca.azul)
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 8)
        .frame(minHeight: 48)
        .background(Acceso.retardo.opacity(0.10))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .contentShape(Rectangle())
    }
}

/// Lo primero que contesta «Hoy»: cuántos de mis hijos ya entraron y cuánto debo, en un solo bloque bajo (antes eran
/// dos mosaicos altos). Lo de pagar se toca y lleva a Pagos; lo de las entradas es un dato, no un botón. Espejo de
/// `ResumenDeHoy`.
private struct ResumenDeHoy: View {
    let entraron: Int
    let total: Int
    let mostrarEntradas: Bool
    let deuda: Deuda?
    let alPagar: () -> Void

    var body: some View {
        let hayDeuda = (deuda?.totalCentavos ?? 0) > 0
        if mostrarEntradas || hayDeuda {
            VStack(spacing: 0) {
                if mostrarEntradas { entradas }
                if mostrarEntradas && hayDeuda { Divider().padding(.leading, 70) }
                if hayDeuda, let d = deuda {
                    FilaNavegable(
                        simbolo: "doc.text", modulo: .pagos,
                        titulo: "\(PortadaDeLaFamilia.pesosCortos(d.totalCentavos)) \(PortadaDeLaFamilia.textoDeuda(d))",
                        detalle: "Toca para pagar", alTocar: alPagar
                    )
                }
            }
            .background(Marca.superficie)
            .clipShape(RoundedRectangle(cornerRadius: 16))
        }
    }

    private var entradas: some View {
        let todos = entraron == total && total > 0
        let frase = PortadaDeLaFamilia.entraronDeTodos(entraron, total) + (total == 1 ? " hijo ya entró" : " hijos ya entraron")
        return HStack(spacing: 14) {
            IconoDeModulo(simbolo: todos ? "checkmark.circle" : "person.2", modulo: .entradas, tamano: 40)
            VStack(alignment: .leading, spacing: 2) {
                Text(frase).font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                Text(todos ? "Todos llegaron a la escuela" : (total - entraron == 1 ? "Falta 1 por entrar" : "Faltan \(total - entraron) por entrar"))
                    .font(.caption).foregroundColor(Marca.textoTenue)
            }
            Spacer(minLength: 0)
        }
        .frame(minHeight: 64)
        .padding(.horizontal, 16).padding(.vertical, 10)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(frase)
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
                    Text(detalle).font(.caption).foregroundColor(Marca.textoTenue)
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
    let indice: Int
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
            AvatarDelHijo(nombre: hijo.nombre, tamano: 40, indice: indice)
            VStack(alignment: .leading, spacing: 2) {
                Text([PortadaDeLaFamilia.nombreDePila(hijo.nombre), hijo.grupo].compactMap { $0 }.joined(separator: " · "))
                    .font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                Text((cargando && acumulado == nil) ? "Consultando…" : PortadaDeLaFamilia.renglonCompacto(acumulado))
                    .font(.caption).foregroundColor(Marca.textoTenue)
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
