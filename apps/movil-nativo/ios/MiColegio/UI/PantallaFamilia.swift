import SwiftUI

/// El contenido de «Hoy» de la familia (boceto aprobado por Adam el 06-12-2026,
/// `docs/bocetos/app-hoy-familia.png`). Arriba lo que la familia tiene que hacer;
/// luego cada hijo con su entrada, promedio, tareas y días sin entrada, y lo
/// siguiente que le toca. En fin de semana: lo vencido, lo atrasado, la semana
/// que viene y los hijos en renglones. Cada número abre su lista exacta.
/// Espejo de `ui/PantallaFamilia.kt`.
struct ContenidoDeHoy: View {
    @ObservedObject var modelo: ModeloPortal
    let comunicadosSinLeer: Int
    var comunicadosPorConfirmar: Int = 0
    let alComunicados: () -> Void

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
        let resumen = modelo.estado.resumenHijos
        let deuda = PortadaDeLaFamilia.deuda(modelo.estado.cuenta)
        let entregables = resumen.map { PortadaDeLaFamilia.entregables(dia.hijos, $0, zona: zona) }
        let total = PortadaDeLaFamilia.totalPorEntregar(dia.hijos, resumen)
        let hoy = MomentoEscolar(anio: ahora.anio, mes: ahora.mes, dia: ahora.dia, hora: 0, minuto: 0)

        HStack(alignment: .top, spacing: 8) {
            // Un permiso que espera tu «Enterado» pesa más que uno sin leer: es lo que se pone arriba.
            Mosaico(cifra: comunicadosPorConfirmar > 0 ? "\(comunicadosPorConfirmar)" : "\(comunicadosSinLeer)",
                    etiqueta: comunicadosPorConfirmar > 0
                        ? (comunicadosPorConfirmar == 1 ? "aviso por confirmar" : "avisos por confirmar")
                        : (comunicadosSinLeer == 1 ? "aviso sin leer" : "avisos sin leer"),
                    icono: "megaphone", color: Modulo.avisos.color, alTocar: alComunicados)
            Mosaico(cifra: deuda.map { PortadaDeLaFamilia.pesosCortos($0.totalCentavos) } ?? "—",
                    etiqueta: deuda.map { PortadaDeLaFamilia.textoDeuda($0) } ?? "por pagar",
                    icono: "doc.text", color: Modulo.pagos.color) { modelo.irA(.pagos) }
            Mosaico(cifra: total.map(String.init) ?? "—", etiqueta: total == 1 ? "tarea por entregar" : "tareas por entregar",
                    icono: "doc.plaintext", color: Modulo.notas.color) {
                let id = entregables?.first?.alumnoId ?? dia.hijos[0].alumnoId
                if let h = dia.hijos.first(where: { $0.alumnoId == id }) { modelo.abrirHijo(alumnoId: h.alumnoId, nombre: h.nombre) }
            }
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
            let todo = entregables ?? []
            let atrasadas = todo.filter { $0.tarea.grupo == .vencida }
            let semana = todo.filter { en in
                guard en.tarea.grupo != .vencida, let d = en.dia else { return false }
                let n = hoy.diasHasta(d)
                return n >= 0 && n <= PortadaDeLaFamilia.diasDeLaSemana
            }
            if !atrasadas.isEmpty {
                Encabezado(texto: "Atrasadas que aún se aceptan")
                ListaDeEntregables(lista: Array(atrasadas.prefix(3)), hoy: hoy, atrasadas: true) { abrir($0, dia) }
            }
            Encabezado(texto: "La semana que viene")
            if semana.isEmpty {
                HStack(spacing: 12) {
                    if resumen == nil {
                        ProgressView()
                        Text("Revisando las tareas de tus hijos…")
                    } else {
                        Image(systemName: "checkmark").foregroundColor(Modulo.notas.color).accessibilityHidden(true)
                        Text("Nada por entregar en los próximos siete días.")
                    }
                    Spacer(minLength: 0)
                }
                .font(.subheadline)
                .padding(16).background(Marca.superficie).cornerRadius(12)
            } else {
                ListaDeEntregables(lista: Array(semana.prefix(5)), hoy: hoy, atrasadas: false) { abrir($0, dia) }
            }
            Encabezado(texto: "Tus hijos")
            VStack(spacing: 0) {
                ForEach(Array(dia.hijos.enumerated()), id: \.element.alumnoId) { i, h in
                    if i > 0 { Divider().padding(.leading, 68) }
                    RenglonDeHijo(hijo: h, resumen: resumen?[h.alumnoId], cargando: resumen == nil,
                                  alFicha: { modelo.abrirFicha(h.alumnoId) },
                                  alTocar: { if h.nivel != "UNIVERSIDAD" { abrir(h.alumnoId, dia) } })
                }
            }
            .background(Marca.superficie).cornerRadius(12)
        } else {
            ForEach(dia.hijos, id: \.alumnoId) { h in
                TarjetaDelHijo(
                    hijo: h, resumen: resumen?[h.alumnoId], cargando: resumen == nil, zona: zona,
                    ahora: modelo.estado.traidoEn ?? Date(), hoy: hoy,
                    alAbrir: { abrir(h.alumnoId, dia) }, alFicha: { modelo.abrirFicha(h.alumnoId) }
                )
            }
        }

        FilaQueAbre(icono: "megaphone.fill", color: Modulo.avisos.color, titulo: "Reportes de la escuela",
                    detalle: "Los de conducta que la escuela te compartió", alTocar: { modelo.abrirReportes() })
    }

    private func abrir(_ id: String, _ dia: DiaDeLaFamilia) {
        if let h = dia.hijos.first(where: { $0.alumnoId == id }) { modelo.abrirHijo(alumnoId: h.alumnoId, nombre: h.nombre) }
    }
}

private struct Encabezado: View {
    let texto: String
    var body: some View {
        Text(texto).font(.title3.weight(.bold)).foregroundColor(Marca.tinta)
            .padding(.top, 8).accessibilityAddTraits(.isHeader)
    }
}

private let tonosDeHijo: [Modulo] = [.clases, .notas, .horario, .mensajes, .pagos]

private struct AvatarDelHijo: View {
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

private struct Pastilla: View {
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
    let resumen: ResumenDelHijo?
    let cargando: Bool
    let zona: TimeZone
    let ahora: Date
    let hoy: MomentoEscolar
    let alAbrir: () -> Void
    let alFicha: () -> Void

    private var universidad: Bool { hijo.nivel == "UNIVERSIDAD" }

    var body: some View {
        let estado = DiaDelHijo.estado(marcajes: hijo.marcajes, cierreHhMm: hijo.cierre, zona: zona, ahora: ahora)
        let pastilla = PortadaDeLaFamilia.pastilla(estado)
        VStack(alignment: .leading, spacing: 10) {
            Button(action: alAbrir) {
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
                    if universidad {
                        Text("En universidad tu hijo decide quién ve sus tareas y calificaciones.")
                            .font(.caption).foregroundColor(.secondary)
                    } else {
                        Divider()
                        datos
                        if let linea = PortadaDeLaFamilia.lineaDeEntrada(estado) {
                            HStack(spacing: 10) {
                                Image(systemName: "clock").foregroundColor(.secondary).accessibilityHidden(true)
                                Text(linea).font(.subheadline).foregroundColor(Marca.tinta).lineLimit(2)
                                Spacer(minLength: 0)
                            }
                            .padding(.horizontal, 10).padding(.vertical, 8)
                            .background(Marca.fondo).cornerRadius(10)
                        } else if let s = PortadaDeLaFamilia.loSiguiente(resumen?.clases, hoy: hoy, zona: zona) {
                            HStack(spacing: 10) {
                                Image(systemName: "doc.plaintext").foregroundColor(Modulo.notas.color).accessibilityHidden(true)
                                Text("\(s.cuando): \(s.que)").font(.subheadline).foregroundColor(Marca.tinta).lineLimit(2)
                                Spacer(minLength: 0)
                            }
                            .padding(.horizontal, 10).padding(.vertical, 8)
                            .background(Marca.fondo).cornerRadius(10)
                        }
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(universidad)

            HStack {
                if !universidad {
                    Button("Tareas y calificaciones", action: alAbrir).frame(minHeight: 44)
                }
                Spacer()
                Button("Ficha médica", action: alFicha).frame(minHeight: 44)
            }
            .font(.subheadline.weight(.semibold))
        }
        .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private var datos: some View {
        let vacio = cargando ? "…" : "—"
        let promedio = PortadaDeLaFamilia.promedio(resumen?.clases)
        let tareas = PortadaDeLaFamilia.porEntregar(resumen?.clases)?.count
        let sinEntrada = PortadaDeLaFamilia.diasSinEntrada(resumen?.acumulado)
        return HStack(alignment: .top, spacing: 0) {
            Dato(cifra: promedio.map { PortadaDeLaFamilia.numero($0) } ?? vacio, etiqueta: "promedio", completa: "promedio del periodo")
            Divider().padding(.horizontal, 10)
            Dato(cifra: tareas.map(String.init) ?? vacio, etiqueta: "por entregar",
                 completa: tareas == 1 ? "tarea por entregar" : "tareas por entregar")
            Divider().padding(.horizontal, 10)
            Dato(cifra: sinEntrada.map(String.init) ?? vacio, etiqueta: "sin entrada",
                 completa: sinEntrada == 1 ? "día sin registro de entrada en el periodo" : "días sin registro de entrada en el periodo")
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}

private struct Dato: View {
    let cifra: String
    let etiqueta: String
    let completa: String
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(cifra).font(.headline).monospacedDigit().foregroundColor(Marca.tinta)
            Text(etiqueta).font(.caption).foregroundColor(.secondary)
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

private struct ListaDeEntregables: View {
    let lista: [Entregable]
    let hoy: MomentoEscolar
    let atrasadas: Bool
    let alAbrir: (String) -> Void

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(lista.enumerated()), id: \.element.id) { i, e in
                if i > 0 { Divider().padding(.leading, 72) }
                Button { alAbrir(e.alumnoId) } label: {
                    HStack(spacing: 12) {
                        Text(e.dia.map { atrasadas ? PortadaDeLaFamilia.fechaCorta($0) : PortadaDeLaFamilia.diaCorto($0) } ?? "—")
                            .font(.subheadline.weight(.semibold)).foregroundColor(.secondary)
                            .frame(width: 52, alignment: .leading)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(PortadaDeLaFamilia.tituloSinMateria(e.tarea.titulo, curso: e.tarea.curso))
                                .foregroundColor(Marca.tinta).lineLimit(2)
                            Text([e.hijo, e.tarea.curso,
                                  atrasadas ? nil : e.dia.map { PortadaDeLaFamilia.cuandoEs($0, hoy: hoy).lowercased() },
                                  e.tarea.enPapel ? "se entrega en clase" : nil].compactMap { $0 }.joined(separator: " · "))
                                .font(.caption).foregroundColor(.secondary).lineLimit(1)
                        }
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundColor(Color(.tertiaryLabel))
                            .accessibilityHidden(true)
                    }
                    .frame(minHeight: 60)
                    .padding(.horizontal, 16)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint("Ver las tareas de \(e.hijo)")
            }
        }
        .background(Marca.superficie).cornerRadius(12)
    }
}

private struct RenglonDeHijo: View {
    let hijo: HijoConSuDia
    let resumen: ResumenDelHijo?
    let cargando: Bool
    let alFicha: () -> Void
    let alTocar: () -> Void

    var body: some View {
        let universidad = hijo.nivel == "UNIVERSIDAD"
        HStack(spacing: 12) {
            Button(action: alTocar) {
                HStack(spacing: 12) {
                    AvatarDelHijo(nombre: hijo.nombre, tamano: 40)
                    VStack(alignment: .leading, spacing: 2) {
                        Text([PortadaDeLaFamilia.nombreDePila(hijo.nombre), hijo.grupo].compactMap { $0 }.joined(separator: " · "))
                            .font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                        Text(universidad ? "En universidad decide quién ve sus datos"
                             : (cargando && resumen == nil) ? "Consultando…" : PortadaDeLaFamilia.renglonCompacto(resumen))
                            .font(.caption).foregroundColor(.secondary)
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(universidad)
            // La ficha médica también el fin de semana: es lo que se busca en una urgencia.
            Button("Ficha", action: alFicha).font(.subheadline.weight(.semibold)).frame(minWidth: 44, minHeight: 44)
        }
        .frame(minHeight: 64)
        .padding(.horizontal, 16)
    }
}
