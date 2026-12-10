package mx.accesoescuelas.movil.ui

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import mx.accesoescuelas.movil.datos.FuenteDeInscripcion
import mx.accesoescuelas.movil.datos.errorHttp
import mx.accesoescuelas.movil.dominio.DeshacerBaja
import mx.accesoescuelas.movil.dominio.MiInscripcion
import mx.accesoescuelas.movil.dominio.ProyeccionDeInscripcion
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
        val inscritas = mutableListOf<String>()
        val bajas = mutableListOf<String>()
        var fallaVer: Throwable? = null
        var fallaAlta: Throwable? = null
        /** Lo que contesta `ver`; por omisión, sin periodo. */
        var proyeccion: ProyeccionDeInscripcion? = null
        override suspend fun ver(tenantId: String): MiInscripcion {
            vistas++
            fallaVer?.let { throw it }
            return proyeccion?.let { MiInscripcion.ConPeriodo(it) } ?: MiInscripcion.SinPeriodo("v$vistas")
        }
        override suspend fun inscribir(tenantId: String, cursoId: String): Long? {
            altas++
            inscritas += cursoId
            fallaAlta?.let { throw it }
            return 760000
        }
        override suspend fun baja(tenantId: String, cursoId: String): Long? {
            bajas += cursoId
            return 0
        }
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
    fun `inscribir avisa con los creditos y vuelve a pedir la proyeccion`() {
        modelo.cargar("t1")
        servidor.proyeccion = proyeccion(abierta = true)
        modelo.inscribir("s1", "Álgebra", "1004")
        assertEquals(1, servidor.altas)
        assertEquals(2, servidor.vistas)
        assertEquals("Ya llevas Álgebra · 2 de 20 créditos", modelo.estado.value.aviso?.texto)
        assertNull(modelo.estado.value.aviso?.deshacer)
        assertNull(modelo.estado.value.ocupado)
    }

    @Test
    fun `un rechazo del servidor se dice con su texto`() {
        modelo.cargar("t1")
        servidor.fallaAlta = errorHttp(409, "Ya no hay lugares en esta sección.")
        modelo.inscribir("s1", "Álgebra", "1004")
        assertEquals("Ya no hay lugares en esta sección.", modelo.estado.value.aviso?.texto)
    }

    @Test
    fun `la baja ofrece deshacer, y deshacer vuelve a pedir la misma seccion`() {
        servidor.proyeccion = proyeccion(abierta = true)
        modelo.cargar("t1")
        modelo.baja("c1", "Álgebra", "1004")
        assertEquals(listOf("c1"), servidor.bajas)
        val aviso = modelo.estado.value.aviso!!
        assertEquals("Baja de Álgebra · 2 de 20 créditos", aviso.texto)
        assertEquals(DeshacerBaja("c1", "Álgebra", "1004"), aviso.deshacer)
        modelo.avisoVisto()
        modelo.deshacer(aviso.deshacer!!)
        assertEquals(listOf("c1"), servidor.inscritas)
        assertNull(modelo.estado.value.aviso?.deshacer)
        assertEquals("Volvió Álgebra · 2 de 20 créditos", modelo.estado.value.aviso?.texto)
    }

    @Test
    fun `sin inscripcion abierta la baja no ofrece deshacer`() {
        servidor.proyeccion = proyeccion(abierta = false)
        modelo.cargar("t1")
        modelo.baja("c1", "Álgebra", "1004")
        assertEquals("Baja de Álgebra · 2 de 20 créditos", modelo.estado.value.aviso?.texto)
        assertNull(modelo.estado.value.aviso?.deshacer)
    }

    @Test
    fun `la pantalla se abre y se cierra, y otra escuela no la hereda abierta`() {
        modelo.cargar("t1")
        modelo.abrir()
        assertTrue(modelo.estado.value.abierta)
        assertTrue(modelo.cerrar())
        assertFalse(modelo.estado.value.abierta)
        modelo.abrir()
        modelo.cargar("t2")
        assertFalse(modelo.estado.value.abierta)
    }

    private fun proyeccion(abierta: Boolean) = ProyeccionDeInscripcion(
        "Primavera 2027", "2026-12-12T19:05:52Z", "2026-12-17T19:05:52Z", 20, null, null,
        abierta, null, true, emptyList(), emptyList(), 2, 95000, 190000, emptyList(),
    )
}
