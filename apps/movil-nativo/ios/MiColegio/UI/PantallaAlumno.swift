import SwiftUI

/// Inicio del alumno. QuillSlate «solo accesos» (11-12-2026): la API ya no tiene aula, tareas, calificaciones ni
/// horario, y el servidor no le da al alumno su propia asistencia (los pasos del torniquete los ve la familia). Lo único
/// que le queda es su estado de cuenta, y solo si su nivel paga él (universidad). Por eso esta pantalla es corta y
/// honesta: saluda, enseña lo que debe cuando aplica y dice qué hace la app. Espejo de `ui/PantallaAlumno.kt`.
struct PantallaInicioAlumno: View {
    @ObservedObject var modelo: ModeloPortal
    @State private var instante = Date()
    private let reloj = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    private let zona = RelojEscolar.zonaPorOmision
    private var ahora: MomentoEscolar { MomentoEscolar(instante, zona: zona) }
    private var finDeSemana: Bool { ahora.diaIso >= 6 }

    var body: some View {
        let e = modelo.estado
        let deuda = PortadaDeLaFamilia.deuda(e.cuenta)
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(PortadaDelMaestro.fechaLarga(ahora) + " · " + PortadaDelMaestro.saludo(ahora, nombre: e.sesion?.nombre, finDeSemana: finDeSemana))
                        .font(.subheadline).foregroundColor(.secondary)
                    if e.cuenta == nil && e.cargandoCuenta {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }
                    if let error = e.errorCuenta {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(error).foregroundColor(Acceso.denegado)
                            Button("Reintentar") { modelo.cargarCuenta() }.frame(minHeight: 44)
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Marca.superficie)
                        .cornerRadius(12)
                    }
                    if let d = deuda, !e.pagosNoAplican {
                        HStack(alignment: .top, spacing: 8) {
                            Mosaico(
                                cifra: PortadaDeLaFamilia.pesosCortos(d.totalCentavos),
                                etiqueta: PortadaDeLaFamilia.textoDeuda(d),
                                icono: "doc.text", color: Modulo.pagos.color, alTocar: { modelo.irA(.pagos) }
                            )
                        }
                        .fixedSize(horizontal: false, vertical: true)
                    }
                    if !e.cargandoCuenta || e.cuenta != nil || e.pagosNoAplican {
                        nota(conPagos: deuda != nil && !e.pagosNoAplican)
                    }
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Hoy")
            .onReceive(reloj) { instante = $0 }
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
        }
    }

    private func nota(conPagos: Bool) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: "info.circle").foregroundColor(.secondary).accessibilityHidden(true)
            Text(conPagos
                 ? "Tus entradas y salidas del plantel las consulta tu familia desde su cuenta. Aquí ves y pagas tus colegiaturas."
                 : "Tus entradas y salidas del plantel las consulta tu familia desde su cuenta. Los pagos de tu nivel los hace tu familia.")
                .font(.subheadline).foregroundColor(Marca.tinta)
            Spacer(minLength: 0)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .cornerRadius(12)
    }
}
