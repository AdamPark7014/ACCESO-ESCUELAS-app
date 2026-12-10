package mx.accesoescuelas.movil.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import mx.accesoescuelas.movil.datos.FuenteDeInscripcion
import mx.accesoescuelas.movil.datos.MensajeDelServidor
import mx.accesoescuelas.movil.dominio.AvisoDeInscripcion
import mx.accesoescuelas.movil.dominio.DeshacerBaja
import mx.accesoescuelas.movil.dominio.Inscripcion
import mx.accesoescuelas.movil.dominio.MiInscripcion

data class EstadoInscripcion(
    val datos: MiInscripcion? = null,
    val cargando: Boolean = false,
    val error: String? = null,
    /** El alumno no es universitario (403) o la API no tiene la ruta: el horario no enseña la fila. */
    val noAplica: Boolean = false,
    /** Id de la sección o curso que se está moviendo: su botón espera y los demás no se pueden pulsar. */
    val ocupado: String? = null,
    /** Aviso de una sola vez (te inscribiste, diste de baja con «Deshacer», o el porqué del rechazo). */
    val aviso: AvisoDeInscripcion? = null,
    /**
     * La pantalla está abierta. Vive aquí y no en el horario para que la actividad la ponga a pantalla completa, sin la
     * barra de abajo (rediseño aprobado por Adam, 09-12-2026).
     */
    val abierta: Boolean = false,
)

/**
 * La inscripción del universitario. Cada alta y cada baja vuelve a pedir la proyección: los lugares, los choques y el
 * costo los calcula la API, nunca el teléfono. Un toque a la vez (doble toque o sin señal no inscribe dos veces).
 */
class ModeloInscripcion(private val fuente: FuenteDeInscripcion) : ViewModel() {
    private val _estado = MutableStateFlow(EstadoInscripcion())
    val estado: StateFlow<EstadoInscripcion> = _estado
    private var tenant = ""

    fun cargar(tenantId: String, forzar: Boolean = false) {
        val e = _estado.value
        if (!forzar && tenant == tenantId && (e.datos != null || e.cargando || e.noAplica)) return
        // Otra escuela u otra sesión: la pantalla no se queda abierta de la vez anterior.
        val mismaEscuela = tenant == tenantId
        tenant = tenantId
        _estado.value = e.copy(cargando = true, error = null, abierta = e.abierta && mismaEscuela)
        viewModelScope.launch {
            runCatching { fuente.ver(tenantId) }
                .onSuccess { d -> _estado.value = _estado.value.copy(datos = d, cargando = false, noAplica = false) }
                .onFailure { err ->
                    val codigo = MensajeDelServidor.estado(err)
                    _estado.value = if (codigo == 403 || codigo == 404) {
                        _estado.value.copy(cargando = false, noAplica = true)
                    } else {
                        _estado.value.copy(cargando = false, error = MensajeDelServidor.de(err, "No pudimos traer tu inscripción. Revisa tu conexión."))
                    }
                }
        }
    }

    fun inscribir(seccionId: String, materia: String, nrc: String?) = alta(seccionId, materia, nrc, deshecho = false)

    private fun alta(seccionId: String, materia: String, nrc: String?, deshecho: Boolean) =
        mover(seccionId, { fuente.inscribir(tenant, seccionId) }) { _, nuevo ->
            val p = (nuevo as? MiInscripcion.ConPeriodo)?.p
            AvisoDeInscripcion(if (deshecho) Inscripcion.avisoDeshecho(materia, p) else Inscripcion.avisoInscrita(materia, p))
        }

    /** La baja avisa cuántos créditos quedan y ofrece «Deshacer», que vuelve a pedir la misma sección. */
    fun baja(cursoId: String, materia: String, nrc: String?) =
        mover(cursoId, { fuente.baja(tenant, cursoId) }) { _, nuevo ->
            val p = (nuevo as? MiInscripcion.ConPeriodo)?.p
            AvisoDeInscripcion(
                Inscripcion.avisoBaja(materia, p),
                DeshacerBaja(cursoId, materia, nrc).takeIf { Inscripcion.sePuedeDeshacer(p) },
            )
        }

    /** «Deshacer» de la barra de aviso: si alguien tomó el lugar mientras tanto, la API lo dice con su texto. */
    fun deshacer(d: DeshacerBaja) = alta(d.cursoId, d.materia, d.nrc, deshecho = true)

    private fun mover(id: String, accion: suspend () -> Long?, aviso: (Long?, MiInscripcion?) -> AvisoDeInscripcion) {
        if (_estado.value.ocupado != null || tenant.isEmpty()) return
        _estado.value = _estado.value.copy(ocupado = id, aviso = null)
        viewModelScope.launch {
            val resultado = runCatching { accion() }
            // Pase lo que pase, la verdad vuelve de la API (otro alumno pudo tomar el último lugar).
            val nuevo = runCatching { fuente.ver(tenant) }.getOrNull()
            val texto = resultado.fold(
                { aviso(it, nuevo) },
                { AvisoDeInscripcion(MensajeDelServidor.de(it, "No se pudo completar. Revisa tu conexión e inténtalo otra vez.")) },
            )
            _estado.value = _estado.value.copy(ocupado = null, aviso = texto, datos = nuevo ?: _estado.value.datos)
        }
    }

    fun abrir() {
        _estado.value = _estado.value.copy(abierta = true)
    }

    /** No se cierra mientras un alta o una baja está en camino: el horario se pediría antes de tiempo. */
    fun cerrar(): Boolean {
        if (_estado.value.ocupado != null) return false
        _estado.value = _estado.value.copy(abierta = false)
        return true
    }

    fun avisoVisto() {
        _estado.value = _estado.value.copy(aviso = null)
    }

    class Fabrica(private val fuente: FuenteDeInscripcion) : ViewModelProvider.Factory {
        override fun <T : ViewModel> create(modelClass: Class<T>): T = modelClass.cast(ModeloInscripcion(fuente))
    }
}
