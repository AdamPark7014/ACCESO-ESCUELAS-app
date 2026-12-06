import SwiftUI

/// «Mi boleta» del alumno con cuenta propia, de cualquier nivel (decisión de Adam, tarjeta del 05-12-2026
/// 19:59 UTC). Espejo de `PantallaBoleta.kt` y de `apps/web/app/boletas/_piezas/boleta-alumno.tsx`; la regla de
/// qué versión toca vive en `BoletaDelAlumno` (dominio, con pruebas por nivel y grado).
///
///  · `.visual` (preescolar y primaria de 1.º a 3.º): un cuadro de color por materia, una carita por resultado,
///    letra grande y casi nada de texto. La cifra va chica: es la misma de siempre.
///  · `.conColor` (primaria de 4.º a 6.º): la calificación de cada materia, grande y en el color de su resultado.
///  · `.completa` (secundaria en adelante): todos los renglones, con el promedio y lo que escribió el maestro.
///
/// El resultado nunca va solo en color: cada uno trae su carita y su palabra, y la carita nunca es triste.
///
/// Se escribió sin poder compilar en este equipo (no hay Xcode): el flujo de macOS la compila y corre
/// `BoletaDelAlumnoTests`. Solo usa SwiftUI de iOS 16.

/// Los colores de módulo del sistema de diseño (`packages/diseno/src/modulos.ts`), para pintar las materias.
private func colorDeTono(_ tono: String) -> Color {
    func hex(_ v: UInt32) -> Color {
        Color(red: Double((v >> 16) & 0xFF) / 255.0, green: Double((v >> 8) & 0xFF) / 255.0, blue: Double(v & 0xFF) / 255.0)
    }
    switch tono {
    case "panel": return hex(0x2457D6)
    case "alumnos": return hex(0x2563EB)
    case "familias": return hex(0xDB2777)
    case "asistencia": return hex(0x0E9384)
    case "conducta": return hex(0xE04F16)
    case "horario": return hex(0x7A5AF8)
    case "aula": return hex(0x4F46E5)
    case "dinero": return hex(0x079455)
    case "avisos": return hex(0x0086C9)
    case "calendario": return hex(0xDD2590)
    case "ajustes": return hex(0x8A5A32)
    default: return hex(0x2457D6)
    }
}

private func colorDeResultado(_ r: ResultadoDeMateria) -> Color {
    switch r {
    case .excelente: return Acceso.permitido
    case .muyBien: return Marca.azul
    case .bien: return Acceso.retardo
    case .aReforzar: return Acceso.denegado
    }
}

private extension View {
    func tarjetaDeBoleta() -> some View {
        self.padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Marca.superficie)
            .cornerRadius(12)
    }
}

/// Lo que se pinta en «Notas» cuando el alumno elige su boleta.
struct ContenidoDeBoleta: View {
    @ObservedObject var modelo: ModeloPortal

    var body: some View {
        let estado = modelo.estado
        VStack(alignment: .leading, spacing: 12) {
            if estado.boletas == nil && estado.cargandoBoletas {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
            }
            if let error = estado.errorBoletas {
                VStack(alignment: .leading, spacing: 8) {
                    Text(error).foregroundColor(Acceso.denegado)
                    Button("Reintentar") { modelo.cargarBoletas() }.frame(minHeight: 44)
                }
                .tarjetaDeBoleta()
            }
            if let boletas = estado.boletas {
                if let abierta = BoletaDelAlumno.queSeAbre(boletas, elegida: estado.boletaElegida) {
                    if boletas.count > 1 { periodos(boletas, abierta: abierta.id) }
                    BoletaAbierta(boleta: abierta)
                } else {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Todavía no hay boleta publicada").fontWeight(.semibold).foregroundColor(Marca.tinta)
                        Text("Tu colegio la publica al cerrar cada periodo. Cuando esté lista, la vas a ver aquí y te va a llegar un aviso.")
                            .font(.subheadline).foregroundColor(Marca.tinta)
                    }
                    .tarjetaDeBoleta()
                }
            }
        }
    }

    /// Un botón de 48 pt por boleta publicada, la más nueva primero.
    private func periodos(_ boletas: [BoletaPropia], abierta: String) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(BoletaDelAlumno.delMasNuevoAlMasViejo(boletas)) { b in
                    let actual = b.id == abierta
                    let rotulo = Text(b.periodo).fontWeight(.semibold).frame(minHeight: 48).padding(.horizontal, 8)
                    if actual {
                        Button { modelo.elegirBoleta(b.id) } label: { rotulo }
                            .buttonStyle(.borderedProminent).tint(Marca.azul)
                            .accessibilityAddTraits(.isSelected)
                    } else {
                        Button { modelo.elegirBoleta(b.id) } label: { rotulo }
                            .buttonStyle(.bordered).tint(Marca.azul)
                    }
                }
            }
        }
    }
}

private struct BoletaAbierta: View {
    let boleta: BoletaPropia

    var body: some View {
        let presentacion = boleta.presentacion
        let promedio = BoletaDelAlumno.promedio(boleta)
        let resultado = BoletaDelAlumno.resultado(promedio)
        let materias = BoletaDelAlumno.materiasOrdenadas(boleta)
        let nombre = BoletaDelAlumno.primerNombre(boleta.alumno)
        let periodo = [boleta.periodo, boleta.ciclo.isEmpty ? nil : "ciclo \(boleta.ciclo)"].compactMap { $0 }.joined(separator: " · ")

        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 16) {
                if let r = resultado { Carita(resultado: r, lado: presentacion == .visual ? 72 : 56) }
                VStack(alignment: .leading, spacing: 2) {
                    Text(resultado.map { "\($0.etiqueta), \(nombre)" } ?? nombre)
                        .font(.title2.weight(.bold)).foregroundColor(Marca.tinta)
                    Text(periodo).font(.subheadline).foregroundColor(.secondary)
                }
                Spacer(minLength: 8)
                if let p = promedio, presentacion != .visual {
                    VStack(alignment: .trailing, spacing: 0) {
                        Text(BoletaDelAlumno.cifra(p))
                            .font(.title.weight(.bold)).monospacedDigit()
                            .foregroundColor(resultado.map(colorDeResultado) ?? Marca.tinta)
                        Text("Promedio").font(.caption).foregroundColor(.secondary)
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Promedio \(BoletaDelAlumno.cifra(p))")
                }
            }
            .tarjetaDeBoleta()

            if materias.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Esta boleta todavía no trae materias").fontWeight(.semibold).foregroundColor(Marca.tinta)
                    Text("Tu colegio la publicó sin calificaciones. Pregúntale a tu maestro o a tu maestra.")
                        .font(.subheadline).foregroundColor(Marca.tinta)
                }
                .tarjetaDeBoleta()
            } else {
                switch presentacion {
                case .visual:
                    ForEach(materias) { m in TarjetaVisual(materia: m) }
                case .conColor:
                    ForEach(materias) { m in TarjetaConColor(materia: m) }
                case .completa:
                    VStack(spacing: 0) {
                        ForEach(Array(materias.enumerated()), id: \.element.id) { i, m in
                            if i > 0 { Divider() }
                            RenglonCompleto(materia: m)
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .background(Marca.superficie)
                    .cornerRadius(12)
                }
            }
        }
    }
}

/// Una materia de la versión visual: cuadro grande de su color con la inicial, su nombre y su carita.
private struct TarjetaVisual: View {
    let materia: MateriaDeBoletaPropia

    var body: some View {
        let color = colorDeTono(BoletaDelAlumno.tonoDeMateria(materia.nombre))
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 16) {
                CuadroDeMateria(nombre: materia.nombre, color: color, lado: 64)
                Text(materia.nombre).font(.title2.weight(.bold)).foregroundColor(Marca.tinta)
                Spacer(minLength: 0)
            }
            if let r = materia.resultado {
                HStack(spacing: 12) {
                    Carita(resultado: r, lado: 48)
                    Text(r.etiqueta).font(.title3.weight(.bold)).foregroundColor(colorDeResultado(r))
                    Spacer(minLength: 8)
                    Text(BoletaDelAlumno.cifra(materia.valor)).font(.subheadline).foregroundColor(.secondary)
                }
            }
        }
        .tarjetaDeBoleta()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(BoletaDelAlumno.frase(materia))
    }
}

/// Una materia de la versión con color: la calificación grande en el color de su resultado, y lo que dijo el maestro.
private struct TarjetaConColor: View {
    let materia: MateriaDeBoletaPropia

    var body: some View {
        let resultado = materia.resultado
        let color = resultado.map(colorDeResultado) ?? Marca.tinta
        HStack(alignment: .center, spacing: 16) {
            Text(BoletaDelAlumno.cifra(materia.valor))
                .font(.title.weight(.bold)).monospacedDigit().foregroundColor(color)
                .frame(width: 80, height: 80)
                .background(color.opacity(0.12))
                .cornerRadius(14)
            VStack(alignment: .leading, spacing: 4) {
                Text(materia.nombre).font(.headline).foregroundColor(Marca.tinta)
                if let r = resultado {
                    HStack(spacing: 8) {
                        Carita(resultado: r, lado: 24)
                        Text(r.etiqueta).font(.subheadline.weight(.bold)).foregroundColor(colorDeResultado(r))
                    }
                }
                if let c = materia.comentario {
                    Text(c).font(.subheadline).foregroundColor(.secondary)
                }
            }
            Spacer(minLength: 0)
        }
        .tarjetaDeBoleta()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(BoletaDelAlumno.frase(materia))
    }
}

/// Un renglón de la versión completa: materia, lo que escribió el maestro y la calificación (en rojo si no aprueba).
private struct RenglonCompleto: View {
    let materia: MateriaDeBoletaPropia

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(materia.nombre).fontWeight(.semibold).foregroundColor(Marca.tinta)
                if let c = materia.comentario {
                    Text(c).font(.caption).foregroundColor(.secondary)
                }
            }
            Spacer(minLength: 12)
            Text(BoletaDelAlumno.cifra(materia.valor))
                .font(.title3.weight(.semibold)).monospacedDigit()
                .foregroundColor(materia.resultado == .aReforzar ? Acceso.denegado : Marca.tinta)
        }
        .frame(minHeight: 56)
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(BoletaDelAlumno.frase(materia))
    }
}

/// El cuadro de color de una materia con su inicial. Decoración: el nombre se lee al lado.
private struct CuadroDeMateria: View {
    let nombre: String
    let color: Color
    let lado: CGFloat

    var body: some View {
        Text(BoletaDelAlumno.inicialDeMateria(nombre))
            .font(.title.weight(.bold)).foregroundColor(color)
            .frame(width: lado, height: lado)
            .background(color.opacity(0.16))
            .cornerRadius(14)
            .accessibilityHidden(true)
    }
}

/// La carita de un resultado en un círculo de su color: boca abierta (excelente), sonrisa (muy bien), sonrisa suave
/// (bien) o boca recta (a reforzar). Dibujada, sin recursos. Decoración: el resultado también se lee.
struct Carita: View {
    let resultado: ResultadoDeMateria
    let lado: CGFloat

    /// Un arco de elipse por puntos (de `desde` a `hasta`, en grados, con la «y» hacia abajo como en pantalla):
    /// así no depende de cómo SwiftUI entiende `clockwise`.
    private static func arco(cx: CGFloat, cy: CGFloat, rx: CGFloat, ry: CGFloat, desde: Double, hasta: Double) -> Path {
        var p = Path()
        let pasos = 32
        for i in 0...pasos {
            let a = (desde + (hasta - desde) * Double(i) / Double(pasos)) * Double.pi / 180
            let punto = CGPoint(x: cx + rx * CGFloat(cos(a)), y: cy + ry * CGFloat(sin(a)))
            if i == 0 { p.move(to: punto) } else { p.addLine(to: punto) }
        }
        return p
    }

    var body: some View {
        let color = colorDeResultado(resultado)
        Canvas { contexto, tamano in
            let w = tamano.width
            contexto.fill(Path(ellipseIn: CGRect(origin: .zero, size: tamano)), with: .color(color.opacity(0.14)))
            let radioOjo = w * 0.055
            for x in [0.36, 0.64] {
                let centro = CGPoint(x: w * CGFloat(x), y: w * 0.40)
                contexto.fill(
                    Path(ellipseIn: CGRect(x: centro.x - radioOjo, y: centro.y - radioOjo, width: radioOjo * 2, height: radioOjo * 2)),
                    with: .color(color)
                )
            }
            let trazo = StrokeStyle(lineWidth: w * 0.07, lineCap: .round)
            switch resultado {
            case .excelente:
                var boca = Self.arco(cx: w * 0.50, cy: w * 0.65, rx: w * 0.22, ry: w * 0.15, desde: 0, hasta: 180)
                boca.closeSubpath()
                contexto.fill(boca, with: .color(color))
            case .muyBien:
                contexto.stroke(Self.arco(cx: w * 0.50, cy: w * 0.60, rx: w * 0.23, ry: w * 0.20, desde: 20, hasta: 160), with: .color(color), style: trazo)
            case .bien:
                contexto.stroke(Self.arco(cx: w * 0.50, cy: w * 0.62, rx: w * 0.22, ry: w * 0.16, desde: 35, hasta: 145), with: .color(color), style: trazo)
            case .aReforzar:
                var recta = Path()
                recta.move(to: CGPoint(x: w * 0.36, y: w * 0.68))
                recta.addLine(to: CGPoint(x: w * 0.64, y: w * 0.68))
                contexto.stroke(recta, with: .color(color), style: trazo)
            }
        }
        .frame(width: lado, height: lado)
        .accessibilityHidden(true)
    }
}
