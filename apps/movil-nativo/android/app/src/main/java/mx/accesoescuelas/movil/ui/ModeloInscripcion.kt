package mx.accesoescuelas.movil.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import mx.accesoescuelas.movil.datos.FuenteDeInscripcion
import mx.accesoescuelas.movil.datos.MensajeDelServidor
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
    /** Aviso de una sola vez (quedaste inscrito, diste de baja o el porqué del rechazo). */
    val aviso: String? = null,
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
        tenant = tenantId
        _estado.value = e.copy(cargando = true, error = null)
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

    fun inscribir(seccionId: String, materia: String, nrc: String?) =
        mover(seccionId) { fuente.inscribir(tenant, seccionId).let { Inscripcion.avisoInscrita(materia, nrc, it) } }

    fun baja(cursoId: String, materia: String) =
        mover(cursoId) { fuente.baja(tenant, cursoId); Inscripcion.avisoBaja(materia) }

    private fun mover(id: String, accion: suspend () -> String) {
        if (_estado.value.ocupado != null || tenant.isEmpty()) return
        _estado.value = _estado.value.copy(ocupado = id, aviso = null)
        viewModelScope.launch {
            val aviso = runCatching { accion() }
                .getOrElse { MensajeDelServidor.de(it, "No se pudo completar. Revisa tu conexión e inténtalo otra vez.") }
            // Pase lo que pase, la verdad vuelve de la API (otro alumno pudo tomar el último lugar).
            val nuevo = runCatching { fuente.ver(tenant) }.getOrNull()
            _estado.value = _estado.value.copy(ocupado = null, aviso = aviso, datos = nuevo ?: _estado.value.datos)
        }
    }

    fun avisoVisto() {
        _estado.value = _estado.value.copy(aviso = null)
    }

    class Fabrica(private val fuente: FuenteDeInscripcion) : ViewModelProvider.Factory {
        override fun <T : ViewModel> create(modelClass: Class<T>): T = modelClass.cast(ModeloInscripcion(fuente))
    }
}
