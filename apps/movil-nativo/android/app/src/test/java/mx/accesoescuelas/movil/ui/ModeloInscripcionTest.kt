package mx.accesoescuelas.movil.ui

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import mx.accesoescuelas.movil.datos.FuenteDeInscripcion
import mx.accesoescuelas.movil.datos.errorHttp
import mx.accesoescuelas.movil.dominio.MiInscripcion
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** El modelo de la inscripción sin red: un toque a la vez y la verdad siempre vuelve de la API. */
@OptIn(ExperimentalCoroutinesApi::class)
class ModeloInscripcionTest {
    private class Servidor : FuenteDeInscripcion {
        var vistas = 0
        var altas = 0
        var fallaVer: Throwable? = null
        var fallaAlta: Throwable? = null
        override suspend fun ver(tenantId: String): MiInscripcion {
            vistas++
            fallaVer?.let { throw it }
            return MiInscripcion.SinPeriodo("v$vistas")
        }
        override suspend fun inscribir(tenantId: String, cursoId: String): Long? {
            altas++
            fallaAlta?.let { throw it }
            return 760000
        }
        override suspend fun baja(tenantId: String, cursoId: String): Long? = 0
    }

    private val servidor = Servidor()
    private lateinit var modelo: ModeloInscripcion

    @Before
    fun preparar() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        modelo = ModeloInscripcion(servidor)
    }

    @After
    fun limpiar() = Dispatchers.resetMain()

    @Test
    fun `un alumno de K-12 (403) no ve la fila y no es un error`() {
        servidor.fallaVer = errorHttp(403, "No te toca")
        modelo.cargar("t1")
        assertTrue(modelo.estado.value.noAplica)
        assertNull(modelo.estado.value.error)
    }

    @Test
    fun `cargar no repite la peticion si ya hay datos`() {
        modelo.cargar("t1")
        modelo.cargar("t1")
        assertEquals(1, servidor.vistas)
    }

    @Test
    fun `inscribir avisa con el costo y vuelve a pedir la proyeccion`() {
        modelo.cargar("t1")
        modelo.inscribir("s1", "Álgebra", "1004")
        assertEquals(1, servidor.altas)
        assertEquals(2, servidor.vistas)
        assertEquals("Quedaste en Álgebra (NRC 1004). Tu costo de inscripción va en \$7,600.00.", modelo.estado.value.aviso)
        assertNull(modelo.estado.value.ocupado)
    }

    @Test
    fun `un rechazo del servidor se dice con su texto`() {
        modelo.cargar("t1")
        servidor.fallaAlta = errorHttp(409, "Ya no hay lugares en esta sección.")
        modelo.inscribir("s1", "Álgebra", "1004")
        assertEquals("Ya no hay lugares en esta sección.", modelo.estado.value.aviso)
    }
}
