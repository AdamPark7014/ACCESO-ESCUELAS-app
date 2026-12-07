package mx.accesoescuelas.movil.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import mx.accesoescuelas.movil.datos.FuenteDePaseDeClase
import mx.accesoescuelas.movil.datos.MensajeDelServidor
import mx.accesoescuelas.movil.dominio.EstadoClase
import mx.accesoescuelas.movil.dominio.PaseConPuerta
import mx.accesoescuelas.movil.dominio.PaseDeClase

data class EstadoPaseDeClase(
    val clave: String? = null,
    val pase: PaseDeClase? = null,
    val marcas: Map<String, EstadoClase?> = emptyMap(),
    val usoPuerta: Boolean = false,
    val cargando: Boolean = false,
    val error: String? = null,
    val guardando: Boolean = false,
    val errorAlGuardar: String? = null,
    /** El aviso tras guardar; la pantalla lo enseña y se cierra. */
    val guardado: String? = null,
) {
    val faltan: Int get() = pase?.let { PaseConPuerta.sinDecidir(it.alumnos, marcas) } ?: 0
}

/**
 * El pase por clase de una clase de hoy (Tanda 1). Todos arrancan presentes;
 * la puerta solo sugiere y nada se guarda hasta «Guardar pase».
 */
class ModeloPaseDeClase(private val fuente: FuenteDePaseDeClase) : ViewModel() {
    private val _estado = MutableStateFlow(EstadoPaseDeClase())
    val estado: StateFlow<EstadoPaseDeClase> = _estado

    private var tenant = ""
    private var curso = ""
    private var fecha = ""

    /** Abre (o vuelve a abrir) el pase de un curso y fecha. Si ya está abierto el mismo, no lo pide otra vez. */
    fun abrir(tenantId: String, cursoId: String, fechaIso: String) {
        val clave = "$tenantId|$cursoId|$fechaIso"
        if (_estado.value.clave == clave && (_estado.value.pase != null || _estado.value.cargando)) return
        tenant = tenantId; curso = cursoId; fecha = fechaIso
        _estado.value = EstadoPaseDeClase(clave = clave, cargando = true)
        cargar(clave)
    }

    fun reintentar() {
        val clave = _estado.value.clave ?: return
        _estado.value = _estado.value.copy(cargando = true, error = null)
        cargar(clave)
    }

    private fun cargar(clave: String) {
        viewModelScope.launch {
            runCatching { fuente.pase(tenant, curso, fecha) }
                .onSuccess { p ->
                    if (_estado.value.clave != clave) return@onSuccess
                    _estado.value = _estado.value.copy(pase = p, marcas = PaseConPuerta.marcasIniciales(p.alumnos), cargando = false)
                }
                .onFailure { e ->
                    if (_estado.value.clave != clave) return@onFailure
                    _estado.value = _estado.value.copy(cargando = false, error = MensajeDelServidor.de(e, "No pudimos traer la lista. Revisa tu conexión."))
                }
        }
    }

    /** «Todos presentes menos N». */
    fun usarPuerta() {
        val e = _estado.value
        val p = e.pase ?: return
        _estado.value = e.copy(marcas = PaseConPuerta.aplicarPuerta(p.alumnos, e.marcas), usoPuerta = true)
    }

    fun marcar(alumnoId: String, estado: EstadoClase) {
        val e = _estado.value
        if (e.guardando) return
        _estado.value = e.copy(marcas = e.marcas + (alumnoId to estado))
    }

    fun guardar() {
        val e = _estado.value
        val p = e.pase ?: return
        // Doble toque o alguien sin decidir: no se manda nada.
        if (e.guardando || e.faltan > 0) return
        val clave = e.clave
        _estado.value = e.copy(guardando = true, errorAlGuardar = null)
        viewModelScope.launch {
            runCatching { fuente.guardar(tenant, curso, fecha, PaseConPuerta.marcasParaGuardar(p.alumnos, e.marcas)) }
                .onSuccess { r ->
                    if (_estado.value.clave != clave) return@onSuccess
                    _estado.value = _estado.value.copy(guardando = false, guardado = PaseConPuerta.avisoGuardado(r.alumnos))
                }
                .onFailure { err ->
                    if (_estado.value.clave != clave) return@onFailure
                    _estado.value = _estado.value.copy(guardando = false, errorAlGuardar = MensajeDelServidor.de(err, "No se guardó el pase. Revisa tu conexión e inténtalo otra vez."))
                }
        }
    }

    /** Al cerrar la pantalla: la próxima vez se pide de nuevo. */
    fun cerrar() {
        if (_estado.value.guardando) return
        _estado.value = EstadoPaseDeClase()
    }

    class Fabrica(private val fuente: FuenteDePaseDeClase) : ViewModelProvider.Factory {
        override fun <T : ViewModel> create(modelClass: Class<T>): T = modelClass.cast(ModeloPaseDeClase(fuente))
    }
}
