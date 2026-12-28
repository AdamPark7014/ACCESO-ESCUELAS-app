package mx.accesoescuelas.movil.notificaciones

import mx.accesoescuelas.movil.datos.ClienteApi
import mx.accesoescuelas.movil.datos.PeticionRegistrarTelefono
import mx.accesoescuelas.movil.ui.Pestana
import mx.accesoescuelas.movil.ui.destinoDeNotificacion
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class NotificacionesTest {
    @Test
    fun `una notificacion de pago abre Pagos y las demas Avisos`() {
        assertEquals(Pestana.PAGOS, destinoDeNotificacion("COBRO"))
        listOf("ENTRADA", "SALIDA", "INASISTENCIA", "ALGO_NUEVO").forEach {
            assertEquals(it, Pestana.AVISOS, destinoDeNotificacion(it))
        }
    }

    /** Los nombres que valida `RegistrarDispositivoDto`: con uno de más, el servidor contesta 400. */
    @Test
    fun `el alta del telefono manda lo que el servidor espera`() {
        val json = JSONObject(
            ClienteApi.moshi.adapter(PeticionRegistrarTelefono::class.java)
                .toJson(PeticionRegistrarTelefono("fid-1", "ANDROID", "Moto G", "0.1.0")),
        )
        assertEquals(setOf("token", "plataforma", "modelo", "appVersion"), json.keySet())
    }
}
