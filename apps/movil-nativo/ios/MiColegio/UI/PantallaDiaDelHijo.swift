import SwiftUI

/// El día de un hijo: cómo quedó su entrada y, uno por uno, sus pasos por la puerta con la hora del colegio. Se llega
/// tocando su tarjeta en «Hoy» o un aviso de entrada o salida. Espejo de `PantallaDiaDelHijo.kt`.
struct PantallaDiaDelHijo: View {
    @ObservedObject var modelo: ModeloPortal
    let alumnoId: String
    let fecha: String
    /// Se fija cuando llegan los pasos: no cambia el texto de la pantalla mientras se lee.
    @State private var ahora = Date()

    var body: some View {
        let e = modelo.estado
        let dia = e.dia
        let hijo = dia?.hijos.first(where: { $0.alumnoId == alumnoId })
        let zona = dia?.zona ?? RelojEscolar.zonaPorOmision
        let hoy = RelojEscolar.fechaEscolarDeHoy(zona: zona, ahora: ahora)
        let carga = e.diaAbierto
        let nombre = hijo.map { PortadaDeLaFamilia.nombreDePila($0.nombre) } ?? "Tu hijo"
        let cuando = FechasLegibles.diaEnPalabras(fecha, hoy: hoy)

        PantallaDeRuta(titulo: "Entradas y salidas", alVolver: { modelo.volver() }) {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    // «‹ Hoy · viernes 11 de diciembre ›»: ayer y mañana a un toque, sin salir de la pantalla del hijo.
                    SelectorDeDia(
                        etiqueta: cuando,
                        fecha: DiaConsultado.fechaLarga(fecha),
                        anterior: DiaConsultado.vecino(fecha, delta: -1, hoy: hoy),
                        siguiente: DiaConsultado.vecino(fecha, delta: 1, hoy: hoy),
                        alElegir: { modelo.cambiarDia($0) }
                    )
                    if let texto = carga.error {
                        if carga.datos == nil {
                            EstadoDeError(texto: texto) { modelo.reintentarDia() }
                        } else {
                            AvisoEnLinea(texto: texto, color: Acceso.denegado, alReintentar: { modelo.reintentarDia() })
                        }
                    }
                    if carga.datos == nil && carga.cargando { IndicadorDeCarga() }
                    if let pasos = carga.datos {
                        if let hijo = hijo {
                            contenido(hijo: hijo, pasos: pasos, zona: zona, hoy: hoy, nombre: nombre, hayJustificantes: e.justificantes.visible)
                        } else {
                            Text("Ese hijo ya no aparece en tu cuenta.").font(.subheadline).foregroundColor(Marca.tinta)
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .padding(.bottom, 16)
            }
            .refreshable { modelo.reintentarDia() }
        }
        .onChange(of: carga.datos) { _ in ahora = Date() }
        // Un 403 aquí no se explica: la pantalla se cierra y la entrada no se enseña.
        .onChange(of: carga.noDisponible) { sinAcceso in if sinAcceso { modelo.volver() } }
    }

    @ViewBuilder
    private func contenido(
        hijo: HijoConSuDia, pasos: [MarcajeDelDia], zona: TimeZone, hoy: String, nombre: String, hayJustificantes: Bool
    ) -> some View {
        let estadoDelDia = DiaConsultado.estado(
            marcajes: pasos.filter { $0.alumnoId == hijo.alumnoId },
            cierreHhMm: hijo.cierre, zona: zona, fecha: fecha, ahora: ahora
        )
        let pastilla = PortadaDeLaFamilia.pastilla(estadoDelDia)
        let lista = DiaConsultado.pasos(pasos, alumnoId: hijo.alumnoId, zona: zona)
        let esHoy = fecha == hoy

        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                AvatarDelHijo(nombre: hijo.nombre, indice: modelo.estado.indiceDeHijo(hijo.alumnoId))
                VStack(alignment: .leading, spacing: 2) {
                    Text(nombre).font(.headline).foregroundColor(Marca.tinta).lineLimit(1)
                    Text(hijo.grupo ?? "Sin grupo").font(.caption).foregroundColor(Marca.textoTenue)
                }
                Spacer(minLength: 8)
                if let p = pastilla { Pastilla(texto: p.texto, tono: p.tono) }
            }
            // Con pasos, la línea de tiempo de abajo ya lo dice todo: la frase solo explica un día sin pasos.
            if lista.isEmpty {
                HStack(spacing: 12) {
                    IconoDeModulo(simbolo: "clock", modulo: .entradas, tamano: 36)
                    Text(resumenDelDia(estadoDelDia, esHoy: esHoy)).font(.body).foregroundColor(Marca.tinta)
                    Spacer(minLength: 0)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 16))

        if !lista.isEmpty {
            VStack(spacing: 0) {
                ForEach(Array(lista.enumerated()), id: \.offset) { i, p in
                    if i > 0 { Divider().padding(.leading, 72) }
                    HStack(spacing: 14) {
                        IconoDeModulo(
                            simbolo: p.esEntrada ? "arrow.right.to.line" : "rectangle.portrait.and.arrow.right",
                            modulo: p.esEntrada ? .entradas : .sinEntrar,
                            tamano: 40
                        )
                        VStack(alignment: .leading, spacing: 2) {
                            Text(p.etiqueta).font(.subheadline.weight(.semibold)).foregroundColor(Marca.tinta)
                            if let nota = p.nota { Text(nota).font(.caption).foregroundColor(Marca.textoTenue) }
                        }
                        Spacer(minLength: 0)
                        Text(p.hora ?? "—").font(.headline).monospacedDigit().foregroundColor(Marca.tinta)
                    }
                    .frame(minHeight: 64)
                    .padding(.horizontal, 16)
                    .accessibilityElement(children: .combine)
                }
            }
            .background(Marca.superficie)
            .clipShape(RoundedRectangle(cornerRadius: 16))
        }

        if esHoy && hayJustificantes && !esEntro(estadoDelDia) {
            BotonPrincipal(texto: "Avisar que \(nombre) no va") {
                modelo.abrir(.nuevoJustificante(alumnoId: hijo.alumnoId))
            }
        }
    }

    private func esEntro(_ e: EstadoDelDia) -> Bool {
        if case .entro = e { return true }
        return false
    }

    /// Una frase que contesta «¿entró?» sin tener que leer la pastilla.
    private func resumenDelDia(_ e: EstadoDelDia, esHoy: Bool) -> String {
        switch e {
        case .finDeSemana:
            return "Fin de semana: no se espera a nadie en la escuela."
        case let .esperando(cierraALas):
            return cierraALas.map { Textos.cerrada("Todavía no entra. Su entrada es a las \($0)") } ?? "Todavía no entra."
        case .sinEntrada:
            return esHoy ? "Todavía no registra entrada hoy." : "No hay registro de entrada ese día."
        case let .soloSalida(hora):
            return hora.map { Textos.cerrada("Hay registro de salida a las \($0), pero no de entrada") }
                ?? "Hay registro de salida, pero no de entrada."
        case let .entro(hora, _, horaObservada, salida):
            var texto = (horaObservada && hora != nil)
                ? Textos.cerrada("Entró a las \(hora ?? "")")
                : "Entró (lo registró el colegio)."
            if let s = salida { texto += " " + Textos.cerrada("Salió a las \(s)") }
            return texto
        }
    }
}

/// Las flechas de ayer y mañana con el día en medio. Una flecha sin día al que ir se apaga, no desaparece. Espejo de
/// `SelectorDeDia`.
private struct SelectorDeDia: View {
    let etiqueta: String
    let fecha: String
    let anterior: String?
    let siguiente: String?
    let alElegir: (String) -> Void

    var body: some View {
        HStack {
            // Una flecha de regreso ya está arriba a la izquierda: aquí, chevrones, para no confundir «atrás» con «ayer».
            Button { if let a = anterior { alElegir(a) } } label: {
                Image(systemName: "chevron.left").font(.body.weight(.semibold)).frame(width: 48, height: 48).contentShape(Rectangle())
            }
            .foregroundColor(anterior == nil ? Marca.orillaSuave : Marca.azul)
            .disabled(anterior == nil)
            .accessibilityLabel("Día anterior")
            Spacer(minLength: 0)
            VStack(spacing: 2) {
                Text(etiqueta).font(.headline).foregroundColor(Marca.tinta)
                Text(fecha).font(.caption).foregroundColor(Marca.textoTenue)
            }
            .accessibilityElement(children: .combine)
            Spacer(minLength: 0)
            Button { if let s = siguiente { alElegir(s) } } label: {
                Image(systemName: "chevron.right").font(.body.weight(.semibold)).frame(width: 48, height: 48).contentShape(Rectangle())
            }
            .foregroundColor(siguiente == nil ? Marca.orillaSuave : Marca.azul)
            .disabled(siguiente == nil)
            .accessibilityLabel("Día siguiente")
        }
    }
}
