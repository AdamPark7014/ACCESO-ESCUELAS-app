import SwiftUI

/// «Mis avisos» del alumno con cuenta propia: tarea nueva, calificación,
/// comentario del maestro, boleta (A-01). Espejo de `PantallaAvisos.kt` y de
/// `apps/web/app/mi-aula/avisos/page.tsx`. Son los de SU cuenta, no los de su
/// familia, y solo se ven en el portal: a un alumno sin cuenta no le llega ninguno.
struct PantallaAvisos: View {
    @ObservedObject var modelo: ModeloPortal

    private var avisos: [AvisoDelPortal]? { modelo.estado.avisos }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if avisos == nil && modelo.estado.cargandoAvisos {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }
                    if let error = modelo.estado.errorAvisos {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(error).foregroundColor(Acceso.denegado)
                            Button("Reintentar") { modelo.cargarAvisos() }.frame(minHeight: 44)
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Marca.superficie)
                        .cornerRadius(12)
                    }
                    if let avisos = avisos {
                        Text(resumen(sinLeer: MisAvisos.sinLeer(avisos)))
                            .font(.headline).foregroundColor(Marca.tinta)
                        if avisos.isEmpty {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Todavía no tienes avisos").fontWeight(.semibold).foregroundColor(Marca.tinta)
                                Text("Aquí te avisamos de una tarea nueva, una calificación o un comentario de tu maestro.")
                                    .font(.subheadline).foregroundColor(Marca.tinta)
                            }
                            .padding(16)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Marca.superficie)
                            .cornerRadius(12)
                        }
                        ForEach(avisos, id: \.id) { a in tarjeta(a) }
                    }
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Mis avisos")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta { modelo.salir() }
                }
            }
            .refreshable { modelo.cargarAvisos() }
        }
    }

    private func resumen(sinLeer: Int) -> String {
        if sinLeer == 0 { return "Estás al día" }
        return sinLeer == 1 ? "Tienes 1 sin leer" : "Tienes \(sinLeer) sin leer"
    }

    private func tarjeta(_ a: AvisoDelPortal) -> some View {
        let sinLeer = a.leidaEn == nil
        let destino = MisAvisos.destino(a)
        return VStack(alignment: .leading, spacing: 4) {
            Text(a.titulo)
                .fontWeight(sinLeer ? .bold : .regular).foregroundColor(Marca.tinta)
            Text("\(a.tipo.capitalized) · \(Colegiaturas.fechaCorta(a.creadoEn))")
                .font(.caption).foregroundColor(.secondary)
            Text(a.cuerpo).font(.subheadline).foregroundColor(Marca.tinta)
            if destino != nil || sinLeer {
                HStack(spacing: 8) {
                    if let destino = destino {
                        Button {
                            if sinLeer { modelo.marcarAvisoLeido(a.id) }
                            modelo.irA(destino == .notas ? .notas : .clases)
                        } label: {
                            Text(destino == .notas ? "Ver mi calificación" : "Ver la tarea").frame(minHeight: 44).padding(.horizontal, 8)
                        }
                        .buttonStyle(.bordered).tint(Marca.azul)
                    }
                    if sinLeer {
                        Button { modelo.marcarAvisoLeido(a.id) } label: {
                            Text("Marcar como leído").frame(minHeight: 44).padding(.horizontal, 8)
                        }
                        .tint(Marca.azul)
                    }
                }
                .padding(.top, 4)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Marca.superficie)
        .cornerRadius(12)
    }
}
