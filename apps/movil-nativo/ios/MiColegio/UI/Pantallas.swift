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
            Text(Textos.accesoTitulo)
                .font(.title2.weight(.semibold))
            Text(Textos.accesoSubtitulo)
                .font(.subheadline)
                .foregroundColor(Marca.tinta.opacity(0.7))
                .multilineTextAlignment(.center)
                .padding(.top, 4)

            TextField(Textos.accesoCorreo, text: $correo)
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled(true)
                .modifier(CampoDeAcceso())
                .padding(.top, 24)

            SecureField(Textos.accesoContrasena, text: $contrasena)
                .textContentType(.password)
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
                TextField(Textos.accesoCorreo, text: $correo)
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
        Button(action: alTocar) {
            Text(texto)
                .frame(maxWidth: .infinity)
                // 52 puntos: por encima del mínimo táctil de Apple (44).
                // Esta pantalla se usa de pie, con una mano.
                .frame(height: 52)
        }
        .buttonStyle(.borderedProminent)
        .tint(Marca.azul)
        .disabled(!habilitado)
    }
}

/// El día de los hijos.
struct PantallaHoy: View {
    @ObservedObject var modelo: ModeloPortal

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if modelo.estado.dia == nil && modelo.estado.cargando {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }

                    if let error = modelo.estado.error {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(error).foregroundColor(Acceso.denegado)
                            Button(Textos.hijosReintentar) { modelo.refrescar() }
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Marca.superficie)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    }

                    if let dia = modelo.estado.dia {
                        if dia.hijos.isEmpty {
                            Text(Textos.hijosSinHijos).padding(.top, 24)
                        }
                        ForEach(dia.hijos, id: \.alumnoId) { hijo in
                            TarjetaHijo(
                                hijo: hijo,
                                zona: dia.zona,
                                ahora: modelo.estado.traidoEn ?? Date(),
                                abrirEscolar: { modelo.abrirHijo(alumnoId: hijo.alumnoId, nombre: hijo.nombre) },
                                abrirFicha: { modelo.abrirFicha(hijo.alumnoId) }
                            )
                        }
                        // Debajo de los hijos, como renglón de lista y no como enlace suelto arriba.
                        if !dia.hijos.isEmpty {
                            FilaQueAbre(
                                icono: "megaphone.fill",
                                color: Modulo.avisos.color,
                                titulo: "Reportes de la escuela",
                                detalle: "Los de conducta que la escuela te compartió",
                                alTocar: { modelo.abrirReportes() }
                            )
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 32)
            }
            .background(Marca.fondo)
            .navigationTitle(Textos.hijosTitulo)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    MenuDeCuenta(
                        actualizando: modelo.estado.cargando,
                        alActualizar: { modelo.refrescar() },
                        alSalir: { modelo.salir() }
                    )
                }
            }
            .refreshable { modelo.refrescar() }
            // Tareas, calificaciones y boleta de un hijo: pantalla completa con su «Atrás» a Hoy.
            .fullScreenCover(isPresented: Binding(
                get: { modelo.estado.hijoAbierto != nil },
                set: { if !$0 { modelo.cerrarHijo() } }
            )) {
                PantallaDelHijo(modelo: modelo)
            }
            .sheet(isPresented: Binding(
                get: { modelo.estado.reportesAbiertos },
                set: { if !$0 { modelo.cerrarReportes() } }
            )) {
                HojaReportes(modelo: modelo)
            }
            .sheet(isPresented: Binding(
                get: { modelo.estado.fichaAbierta != nil },
                set: { if !$0 { modelo.cerrarFicha() } }
            )) {
                let abierta = modelo.estado.fichaAbierta
                let nombre = modelo.estado.dia?.hijos.first { $0.alumnoId == abierta }?.nombre
                    .split(separator: " ").first.map(String.init) ?? "tu hijo"
                HojaFichaMedica(
                    nombre: nombre,
                    ficha: modelo.estado.ficha,
                    cargando: modelo.estado.cargandoFicha,
                    error: modelo.estado.errorFicha,
                    reintentar: { if let a = abierta { modelo.abrirFicha(a) } },
                    cerrar: { modelo.cerrarFicha() }
                )
            }
        }
    }
}

private struct TarjetaHijo: View {
    let hijo: HijoConSuDia
    let zona: TimeZone
    let ahora: Date
    var abrirEscolar: (() -> Void)? = nil
    let abrirFicha: () -> Void

    var body: some View {
        let estado = DiaDelHijo.estado(
            marcajes: hijo.marcajes,
            cierreHhMm: hijo.cierre,
            zona: zona,
            ahora: ahora,
        )
        let renglon = Renglon.de(estado)

        // Como Android: arriba las iniciales con el nombre y el grupo; debajo, a todo el ancho de la tarjeta, la frase
        // del día y los botones. Metidos en la columna del nombre, los dos botones no cabían juntos en un iPhone de
        // 393 pt e iban uno bajo el otro.
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 14) {
                Iniciales(nombre: hijo.nombre)
                VStack(alignment: .leading, spacing: 2) {
                    Text(hijo.nombre).font(.headline)
                    Text(hijo.grupo ?? Textos.hijosSinGrupo)
                        .font(.caption)
                        .foregroundColor(Marca.tinta.opacity(0.6))
                }
                Spacer(minLength: 0)
            }
            Text(renglon.texto)
                .font(Tipografia.respuesta)
                .foregroundColor(renglon.color)
                .padding(.top, 12)
            // En un iPhone angosto (o con letra grande) los dos botones no caben juntos: van uno bajo el otro.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 20) { botones }
                VStack(alignment: .leading, spacing: 0) { botones }
            }
            .padding(.top, 4)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    @ViewBuilder private var botones: some View {
        // En universidad el alumno decide quién ve sus datos: el servidor no se los da a la familia.
        if hijo.nivel != "UNIVERSIDAD", let abrir = abrirEscolar {
            Button("Tareas y calificaciones", action: abrir)
                .fixedSize()
                .frame(minHeight: 44)
        }
        Button("Ficha médica", action: abrirFicha)
            .fixedSize()
            .frame(minHeight: 44)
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
