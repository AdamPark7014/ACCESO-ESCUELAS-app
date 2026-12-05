import SwiftUI

/// «Mis calificaciones» del alumno: cada tarea de cada materia con lo que el
/// maestro ya publicó y el promedio al día (A-03). Espejo de `PantallaNotas.kt` y
/// de `apps/web/app/mi-aula/calificaciones/page.tsx`.
///
/// Es el promedio en vivo, no la calificación de la boleta (la captura el
/// maestro por periodo y puede ser otra cifra): se dice en pantalla. La nota y el
/// comentario en borrador no salen del servidor.
struct PantallaNotas: View {
    @ObservedObject var modelo: ModeloPortal

    private var notas: MisCalificaciones? { modelo.estado.notas }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if notas == nil && modelo.estado.cargandoNotas {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 48)
                    }
                    if let error = modelo.estado.errorNotas {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(error).foregroundColor(Acceso.denegado)
                            Button("Reintentar") { modelo.cargarNotas() }.frame(minHeight: 44)
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Marca.superficie)
                        .cornerRadius(12)
                    }
                    if let notas = notas {
                        encabezado(notas)
                        if notas.materias.isEmpty {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Todavía no hay calificaciones").fontWeight(.semibold).foregroundColor(Marca.tinta)
                                Text("Cuando tus maestros publiquen tareas y calificaciones, las verás aquí por materia.")
                                    .font(.subheadline).foregroundColor(Marca.tinta)
                            }
                            .padding(16)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Marca.superficie)
                            .cornerRadius(12)
                        }
                        ForEach(notas.materias) { m in materia(m) }
                    }
                }
                .padding(16)
            }
            .background(Marca.fondo)
            .navigationTitle("Mis calificaciones")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    MenuDeCuenta { modelo.salir() }
                }
            }
            .refreshable { modelo.cargarNotas() }
        }
    }

    private func encabezado(_ notas: MisCalificaciones) -> some View {
        let cuenta = Notas.contar(notas.materias)
        let titulo = [notas.periodo, Notas.promedioGeneral(notas.materias).map { "promedio \(MisClases.numero($0))" }]
            .compactMap { $0 }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 6) {
            Text(titulo.isEmpty ? "Tus tareas y tu promedio al día" : titulo)
                .font(.headline).foregroundColor(Marca.tinta)
            Text("Es tu promedio en vivo: se actualiza con cada nota que tu maestro publica. "
                 + "La calificación de la boleta la captura tu maestro al cerrar el periodo y puede ser distinta.")
                .font(.caption).foregroundColor(.secondary)
            Text("\(cuenta[.calificada] ?? 0) calificadas · \(Notas.porCalificar(cuenta)) por calificar · \(cuenta[.sinEntregar] ?? 0) sin entregar")
                .font(.subheadline).foregroundColor(Marca.tinta)
        }
    }

    private func materia(_ m: MateriaConNotas) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(m.curso).font(.headline).foregroundColor(Marca.tinta).padding(.top, 8)
            VStack(spacing: 0) {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Promedio en vivo de la materia").font(.caption).foregroundColor(.secondary)
                        ProgressView(value: min(max((m.total ?? 0) / 100, 0), 1))
                            .accessibilityLabel("Promedio de \(m.curso)")
                    }
                    Text(m.total.map { MisClases.numero($0) } ?? "—")
                        .font(.title2.weight(.semibold)).monospacedDigit().foregroundColor(Marca.tinta)
                        .frame(minWidth: 56, alignment: .trailing)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                if m.tareas.isEmpty {
                    Text("Esta materia todavía no tiene tareas en el periodo.")
                        .font(.caption).foregroundColor(.secondary)
                        .padding(.horizontal, 16).padding(.bottom, 12)
                }
                ForEach(m.tareas) { t in
                    Divider()
                    renglon(t)
                }
            }
            .frame(maxWidth: .infinity)
            .background(Marca.superficie)
            .cornerRadius(12)
        }
    }

    private func renglon(_ t: TareaConNota) -> some View {
        let color: Color = Notas.pideAtencion(t.estado) ? Acceso.retardo : (t.estado == .calificada ? Acceso.permitido : Acceso.sinJuzgar)
        var partes: [String] = []
        if let categoria = t.categoria { partes.append(categoria) }
        partes.append(t.venceEn.map { "vence \(Colegiaturas.fechaCorta($0))" } ?? "sin fecha")
        if let puntos = t.puntos, puntos > 0 { partes.append("vale \(MisClases.numero(puntos)) puntos") }
        let detalle = partes.joined(separator: " · ")
        return HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(t.titulo).fontWeight(.semibold).foregroundColor(Marca.tinta)
                Text(detalle).font(.caption).foregroundColor(.secondary)
                if let o = t.observacion {
                    Text("«\(o)»").italic().font(.subheadline).foregroundColor(Marca.tinta)
                }
                Text(Notas.etiqueta(t.estado)).font(.caption.weight(.medium)).foregroundColor(color)
            }
            Spacer(minLength: 12)
            Text(t.calificacion.map { MisClases.numero($0) } ?? "—")
                .font(.title3.weight(.semibold)).monospacedDigit().foregroundColor(Marca.tinta)
                .frame(minWidth: 44, alignment: .trailing)
                .accessibilityLabel(t.calificacion.map { "Calificación \(MisClases.numero($0))" } ?? "Sin calificación")
        }
        .frame(minHeight: 56)
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
    }
}
