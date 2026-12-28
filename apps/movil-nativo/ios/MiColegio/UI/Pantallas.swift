import SwiftUI

/// La pantalla de acceso.
///
/// Espejo de `PantallaAcceso` del Compose. Los campos son `@State` locales y
/// no viven en el modelo a propósito: una contraseña a medio teclear no es
/// estado de la aplicación, es estado de una vista, y meterla en el modelo la
/// hace sobrevivir a cosas a las que no debería sobrevivir.
struct PantallaAcceso: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var correo = ""
    @State private var contrasena = ""
    @State private var verContrasena = false

    var body: some View {
        ZStack {
            Marca.fondo.ignoresSafeArea()
            Group {
                if modelo.estado.desafio != nil {
                    SegundoPasoDeEntrada(modelo: modelo)
                } else if modelo.estado.recuperando {
                    RecuperarContrasena(modelo: modelo, correo: $correo)
                } else {
                    entrada
                }
            }
            .padding(24)
        }
    }

    private var entrada: some View {
        VStack(spacing: 0) {
            // La promesa del producto en una línea, antes de pedir nada. Espejo de `acceso_valor` de Android.
            Image("Logo").resizable().frame(width: 72, height: 72)
                .clipShape(RoundedRectangle(cornerRadius: 18)).padding(.bottom, 12).accessibilityHidden(true)
            Text("QuillSlate").font(.headline).foregroundColor(Marca.azul)
            Text(Textos.accesoValor)
                .font(.subheadline)
                .foregroundColor(Marca.textoTenue)
                .multilineTextAlignment(.center)
                .padding(.top, 4)
                .padding(.bottom, 28)
            Text(Textos.accesoTitulo)
                .font(.title2.weight(.semibold))
            Text(Textos.accesoSubtitulo)
                .font(.subheadline)
                .foregroundColor(Marca.tinta.opacity(0.7))
                .multilineTextAlignment(.center)
                .padding(.top, 4)

            TextField(Textos.accesoCorreo, text: $correo, prompt: pista(Textos.accesoCorreo))
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled(true)
                .modifier(CampoDeAcceso())
                .padding(.top, 24)

            HStack(spacing: 0) {
                if verContrasena {
                    TextField(Textos.accesoContrasena, text: $contrasena, prompt: pista(Textos.accesoContrasena))
                        .textContentType(.password)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled(true)
                } else {
                    SecureField(Textos.accesoContrasena, text: $contrasena, prompt: pista(Textos.accesoContrasena))
                        .textContentType(.password)
                }
                // El ojo: quien teclea con una mano en el camión necesita ver lo que escribió. 44 pt de toque.
                Button { verContrasena.toggle() } label: {
                    Image(systemName: verContrasena ? "eye.slash" : "eye")
                        .foregroundColor(Marca.textoTenue)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel(verContrasena ? "Ocultar contraseña" : "Mostrar contraseña")
            }
            .modifier(CampoDeAcceso())
            .padding(.top, 12)

            TextoDeErrorDeEntrada(error: modelo.estado.error)

            BotonDeEntrada(
                texto: modelo.estado.cargando ? Textos.accesoEntrando : Textos.accesoEntrar,
                habilitado: !modelo.estado.cargando
            ) {
                modelo.entrar(correo: correo, contrasena: contrasena)
            }
            .padding(.top, 20)

            // Antes no había salida: quien olvidaba la contraseña tenía que buscar el portal en la computadora.
            Button(Textos.accesoOlvide) { modelo.abrirRecuperacion(true) }
                .frame(minHeight: 44)
                .padding(.top, 8)
        }
    }
}

/// Segundo paso: el código de la aplicación o uno de respaldo. Mismo armado que la entrada, sin pantalla nueva.
private struct SegundoPasoDeEntrada: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var codigo = ""
    @State private var conRespaldo = false

    var body: some View {
        VStack(spacing: 0) {
            Text(conRespaldo ? Textos.accesoRespaldoTitulo : Textos.accesoCodigoTitulo)
                .font(.title2.weight(.semibold))
                .multilineTextAlignment(.center)
            Text(conRespaldo ? Textos.accesoRespaldoSubtitulo : Textos.accesoCodigoSubtitulo)
                .font(.subheadline)
                .foregroundColor(Marca.tinta.opacity(0.7))
                .multilineTextAlignment(.center)
                .padding(.top, 4)

            TextField(conRespaldo ? Textos.accesoRespaldoCampo : Textos.accesoCodigoCampo, text: $codigo)
                // iOS ofrece el código que sepa el gestor de contraseñas.
                .textContentType(.oneTimeCode)
                .keyboardType(conRespaldo ? .asciiCapable : .numberPad)
                .textInputAutocapitalization(.characters)
                .autocorrectionDisabled(true)
                // Letra grande y separada: hay que poder ver lo que se escribió.
                .font(.title2.monospacedDigit().weight(.semibold))
                .multilineTextAlignment(.center)
                .modifier(CampoDeAcceso())
                .onChange(of: codigo) { nuevo in
                    let limpio = conRespaldo ? SegundoPaso.formaDeRespaldo(nuevo) : SegundoPaso.soloSeisNumeros(nuevo)
                    if limpio != nuevo { codigo = limpio }
                }
                .padding(.top, 24)

            TextoDeErrorDeEntrada(error: modelo.estado.error)

            BotonDeEntrada(
                texto: modelo.estado.cargando ? Textos.accesoComprobando : Textos.accesoEntrar,
                habilitado: !modelo.estado.cargando
                    && (conRespaldo ? SegundoPaso.respaldoCompleto(codigo) : SegundoPaso.codigoCompleto(codigo))
            ) {
                modelo.verificarCodigo(codigo, esRespaldo: conRespaldo)
            }
            .padding(.top, 20)

            Button(conRespaldo ? Textos.accesoUsarAplicacion : Textos.accesoUsarRespaldo) {
                conRespaldo.toggle()
                codigo = ""
                modelo.limpiarError()
            }
            .frame(minHeight: 44)
            .padding(.top, 8)
            Button(Textos.accesoVolverContrasena) { modelo.cancelarSegundoPaso() }
                .frame(minHeight: 44)
        }
    }
}

/// «¿Olvidaste tu contraseña?»: el mismo `POST /auth/recuperar` que la web.
private struct RecuperarContrasena: View {
    @ObservedObject var modelo: ModeloPortal
    @Binding var correo: String

    var body: some View {
        VStack(spacing: 0) {
            Text(Textos.accesoRecuperarTitulo)
                .font(.title2.weight(.semibold))
                .multilineTextAlignment(.center)
            Text(Textos.accesoRecuperarSubtitulo)
                .font(.subheadline)
                .foregroundColor(Marca.tinta.opacity(0.7))
                .multilineTextAlignment(.center)
                .padding(.top, 4)

            if modelo.estado.enlaceEnviado {
                Text(Textos.accesoRecuperarListo)
                    .multilineTextAlignment(.center)
                    .padding(.top, 24)
                BotonDeEntrada(texto: Textos.accesoVolverEntrar, habilitado: true) { modelo.abrirRecuperacion(false) }
                    .padding(.top, 20)
            } else {
                TextField(Textos.accesoCorreo, text: $correo, prompt: pista(Textos.accesoCorreo))
                    .textContentType(.emailAddress)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled(true)
                    .modifier(CampoDeAcceso())
                    .padding(.top, 24)

                TextoDeErrorDeEntrada(error: modelo.estado.error)

                BotonDeEntrada(
                    texto: modelo.estado.cargando ? Textos.accesoRecuperarEnviando : Textos.accesoRecuperarEnviar,
                    habilitado: !modelo.estado.cargando
                ) {
                    modelo.recuperar(correo: correo)
                }
                .padding(.top, 20)

                Button(Textos.accesoVolverEntrar) { modelo.abrirRecuperacion(false) }
                    .frame(minHeight: 44)
                    .padding(.top, 8)
            }
        }
    }
}

/// El texto de un campo vacío: es su única etiqueta y el gris del sistema daba 1.7:1.
private func pista(_ texto: String) -> Text { Text(texto).foregroundColor(Marca.textoTenue) }

private struct TextoDeErrorDeEntrada: View {
    let error: String?

    var body: some View {
        if let error = error {
            Text(error)
                .font(.footnote)
                .foregroundColor(Acceso.denegado)
                .multilineTextAlignment(.center)
                .padding(.top, 12)
        }
    }
}

private struct BotonDeEntrada: View {
    let texto: String
    let habilitado: Bool
    let alTocar: () -> Void

    var body: some View {
        // 52 puntos: por encima del mínimo táctil de Apple (44). Esta pantalla se usa de pie, con una mano.
        BotonPrincipal(texto: texto, habilitado: habilitado, alTocar: alTocar)
    }
}

/// «Hoy» de la familia. Las piezas viven en `PantallaFamilia.swift`.
struct PantallaHoy: View {
    @ObservedObject var modelo: ModeloPortal
    /// La hora del colegio, al minuto: el saludo cambia solo de «Buenos días» a «Buenas tardes».
    @State private var instante = Date()
    private let reloj = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    var body: some View {
        let zona = modelo.estado.dia?.zona ?? RelojEscolar.zonaPorOmision
        let ahora = MomentoEscolar(instante, zona: zona)
        let nombre = modelo.estado.sesion?.nombre
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    ContenidoDeHoy(modelo: modelo)
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 32)
            }
            .background(Marca.fondo)
            .navigationTitle(Textos.hijosTitulo)
            .encabezadoDePortada(
                fecha: PortadaDelMaestro.fechaLarga(ahora),
                // Sin campana: la pestaña «Avisos» de abajo ya lleva la cuenta de lo no leído (antes salía dos veces).
                saludo: PortadaDelMaestro.saludo(ahora, nombre: nombre, finDeSemana: ahora.diaIso >= 6),
                nombre: nombre
            )
            .onReceive(reloj) { instante = $0 }
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta(
                        actualizando: modelo.estado.cargando,
                        alActualizar: { modelo.refrescar() },
                        alSalir: { modelo.salir() }
                    )
                }
            }
            .refreshable { modelo.refrescar() }
        }
    }
}

/// La frase que contesta la pregunta, y su color.
///
/// Está fuera de la vista para que la elección —qué se dice y de qué color— se
/// pueda probar sin dibujar nada. Es la misma decisión que en el Compose, donde
/// vive en `Renglon`.
enum Renglon {
    struct Resultado: Equatable {
        let texto: String
        let color: Color
    }

    static func de(_ estado: EstadoDelDia) -> Resultado {
        switch estado {
        case .finDeSemana:
            return Resultado(texto: Textos.diaFinDeSemana, color: Acceso.sinJuzgar)

        case let .esperando(cierraALas):
            let t = cierraALas.map { Textos.diaEsperando($0) } ?? Textos.diaEsperandoSinHora
            return Resultado(texto: t, color: Acceso.sinJuzgar)

        case .sinEntrada:
            return Resultado(texto: Textos.diaSinEntrada, color: Acceso.denegado)

        case let .soloSalida(hora):
            return Resultado(texto: Textos.diaSoloSalida(hora), color: Acceso.sinJuzgar)

        case let .entro(hora, puntualidad, horaObservada, salida):
            // El semáforo NO se pinta con la marca del colegio. Ver `Tema.swift`.
            let base: String
            let color: Color
            switch puntualidad {
            case .puntual:
                base = Textos.diaEntro(hora ?? "")
                color = Acceso.permitido
            case .retardo:
                base = Textos.diaEntroTarde(hora ?? "")
                color = Acceso.retardo
            case .sinJuzgar:
                // Sin hora cuando la puso una persona: decir «entró a las 10:35»
                // sobre un marcaje a mano es afirmar lo que nadie observó.
                base = (horaObservada && hora != nil) ? Textos.diaEntro(hora ?? "") : Textos.diaEntradaAMano
                color = Acceso.sinJuzgar
            }
            let frase = Textos.cerrada(base)
            let texto = salida.map { Textos.cerrada(frase + " " + Textos.diaSalio($0)) } ?? frase
            return Resultado(texto: texto, color: color)
        }
    }
}

/// El círculo con las iniciales.
///
/// No hay fotografía y no es una carencia: esta plataforma **nunca** guarda la
/// cara de un menor (ADR-0005). La foto del enrolamiento viaja al proveedor y se
/// descarta; aquí no hay nada que pintar.
private struct Iniciales: View {
    let nombre: String

    var body: some View {
        ZStack {
            Circle().fill(tono).frame(width: 48, height: 48)
            Text(letras).foregroundColor(.white).font(.headline)
        }
    }

    private var letras: String {
        let partes = nombre
            .split(whereSeparator: { $0.isWhitespace })
            .prefix(2)
            .compactMap { $0.first }
            .map { String($0).uppercased() }
        let unidas = partes.joined()
        return unidas.isEmpty ? "?" : unidas
    }

    /// Color derivado del nombre: estable entre arranques y entre hermanos.
    ///
    /// La suma de los valores escalares y no `hashValue`: en Swift el hash
    /// lleva una semilla aleatoria por proceso, así que el color del mismo niño
    /// cambiaría en cada arranque de la app.
    private var tono: Color {
        let suma = nombre.unicodeScalars.reduce(0) { $0 &+ Int($1.value) }
        return PaletaIniciales.tonos[abs(suma) % PaletaIniciales.tonos.count]
    }
}

/// Campo de la pantalla de acceso: 50 pt de alto y borde visible. El `.roundedBorder` del sistema medía 34 pt
/// (bajo el mínimo de 44) y su borde casi no se veía sobre el fondo crema. Espejo del campo de 56 dp de Android.
struct CampoDeAcceso: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(.horizontal, 14)
            .frame(minHeight: 50)
            .background(Marca.superficie)
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(Marca.tinta.opacity(0.35), lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 10))
    }
}
