package mx.accesoescuelas.movil.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import mx.accesoescuelas.movil.datos.AlmacenSesion
import mx.accesoescuelas.movil.datos.DiaDeLaFamilia
import mx.accesoescuelas.movil.datos.FuenteDelPortal
import mx.accesoescuelas.movil.datos.Sesion
import java.time.Instant

/** Lo que hay en pantalla en cada momento. */
data class EstadoPortal(
    val sesion: Sesion? = null,
    val cargando: Boolean = false,
    val dia: DiaDeLaFamilia? = null,
    /** Ya redactado para una persona, no el mensaje de la excepción. */
    val error: String? = null,
    /** Cuándo se trajo lo que se está viendo. */
    val traidoEn: Instant? = null,
)

/**
 * El estado del portal.
 *
 * **Inyección por constructor**, con su `Factory`. No es ceremonia: es lo que
 * permite que la decisión —qué se le enseña a un padre— tenga pruebas sin
 * levantar Android. En NEXARA los repositorios se construyen dentro del
 * ViewModel desde `getApplication()`, y el resultado son 94 000 líneas sin una
 * sola prueba de estado.
 *
 * El reloj también entra por constructor por el mismo motivo: «¿llegó hoy?»
 * depende del instante, y una prueba que dependa de `Instant.now()` falla a
 * según qué hora se corra.
 */
class ModeloPortal(
    private val fuente: FuenteDelPortal,
    private val almacen: AlmacenSesion,
    private val ahora: () -> Instant = { Instant.now() },
) : ViewModel() {

    private val _estado = MutableStateFlow(EstadoPortal(sesion = almacen.leer()))
    val estado: StateFlow<EstadoPortal> = _estado.asStateFlow()

    fun entrar(correo: String, contrasena: String) {
        if (correo.isBlank() || contrasena.isBlank()) {
            _estado.value = _estado.value.copy(error = "Escribe tu correo y tu contraseña.")
            return
        }
        _estado.value = _estado.value.copy(cargando = true, error = null)
        viewModelScope.launch {
            runCatching { fuente.entrar(correo, contrasena) }
                .onSuccess { s ->
                    _estado.value = _estado.value.copy(sesion = s, cargando = false)
                    refrescar()
                }
                .onFailure {
                    // El servidor devuelve el mismo error para «no existe» y
                    // «contraseña mala», a propósito, para no delatar qué
                    // correos están dados de alta. La pantalla no lo mejora.
                    _estado.value = _estado.value.copy(
                        cargando = false,
                        error = "No pudimos entrar. Revisa tu correo y tu contraseña.",
                    )
                }
        }
    }

    fun refrescar() {
        val s = _estado.value.sesion ?: return
        val tenant = s.tenantId
        if (tenant == null) {
            _estado.value = _estado.value.copy(
                error = "Tu cuenta no está asociada a ningún colegio. Habla con la dirección.",
            )
            return
        }
        _estado.value = _estado.value.copy(cargando = true, error = null)
        viewModelScope.launch {
            runCatching { fuente.diaDeLaFamilia(tenant, ahora()) }
                .onSuccess {
                    _estado.value = _estado.value.copy(
                        dia = it,
                        cargando = false,
                        error = null,
                        traidoEn = ahora(),
                    )
                }
                .onFailure {
                    // Lo que ya estaba en pantalla NO se borra: un papá que
                    // pierde cobertura en el estacionamiento prefiere ver el
                    // dato de hace dos minutos con un aviso que una pantalla
                    // vacía.
                    _estado.value = _estado.value.copy(
                        cargando = false,
                        error = "No pudimos actualizar. Revisa tu conexión.",
                    )
                }
        }
    }

    fun salir() {
        almacen.borrar()
        _estado.value = EstadoPortal()
    }

    /** Lo que llama el aviso global cuando el servidor contesta 401. */
    fun sesionExpirada() {
        almacen.borrar()
        _estado.value = EstadoPortal(error = "Tu sesión terminó. Vuelve a entrar.")
    }

    class Fabrica(
        private val fuente: FuenteDelPortal,
        private val almacen: AlmacenSesion,
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            ModeloPortal(fuente, almacen) as T
    }
}
