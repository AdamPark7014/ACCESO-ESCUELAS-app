package mx.accesoescuelas.movil.datos

import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import mx.accesoescuelas.movil.dominio.Ausencias
import mx.accesoescuelas.movil.dominio.Avisos
import mx.accesoescuelas.movil.dominio.EstadoDelRostro
import mx.accesoescuelas.movil.dominio.HijoDelPortal
import mx.accesoescuelas.movil.dominio.Privacidad
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Lo que manda el servidor en las rutas de avisos, justificantes y privacidad (`portal-familia.controller.ts`,
 * `justificantes.controller.ts`, `notificaciones.controller.ts`, `privacidad.controller.ts`), con los campos de más que
 * trae de verdad, y lo que la app saca de ahí.
 */
class AccesosJsonTest {

    private val moshi = Moshi.Builder().build()

    private fun <T> lista(json: String, tipo: Class<T>): List<T> =
        moshi.adapter<List<T>>(Types.newParameterizedType(List::class.java, tipo)).fromJson(json)!!

    @Test
    fun `una notificacion de entrada con todos sus campos`() {
        val n = lista(
            """[{"id":"n1","tutorId":"t1","canal":"INAPP","tipo":"ENTRADA","titulo":"Entrada al plantel",
               "cuerpo":"Tu hijo/a Mateo registró un acceso a las 7:42 a. m.","leidaEn":null,"enviadaEn":null,"error":null,
               "creadoEn":"2026-12-11T13:42:00.000Z","estado":"ENVIADO","intentos":1,"proximoIntentoEn":null,
               "claveUnica":"x","alumnoId":"a1","comunicadoId":null,"conversacionId":null,"destino":null}]""",
            NotificacionDto::class.java,
        ).single().aDominio()
        assertEquals("ENTRADA", n.tipo)
        assertEquals("a1", n.alumnoId)
        assertNull(n.leidaEn)
        assertEquals("2026-12-11T13:42:00.000Z", n.creadoEn)
    }

    @Test
    fun `una notificacion con destino de otro producto no tumba el lector`() {
        val n = lista(
            """[{"id":"n2","tipo":"TAREA","titulo":"t","cuerpo":"c","creadoEn":"2026-12-11T13:42:00.000Z",
               "leidaEn":"2026-12-11T14:00:00.000Z","alumnoId":null,"destino":{"tipo":"TAREA","cursoId":"c1"}}]""",
            NotificacionDto::class.java,
        ).single().aDominio()
        assertEquals("TAREA", n.tipo)
        assertNotNull(n.leidaEn)
    }

    @Test
    fun `los hijos traen el vinculo de este tutor`() {
        val h = lista(
            """[{"id":"a1","nivel":"PRIMARIA","activo":true,"persona":{"id":"p1","nombre":"Mateo Pérez","hctPersonId":"h"},
               "grupo":{"id":"g1","nombre":"3A"},"tutores":[{"parentesco":"madre","puedeConsentir":true}],"credencialAlterna":false}]""",
            HijoDto::class.java,
        ).single()
        assertEquals(true, h.tutores.single().puedeConsentir)
        assertEquals("madre", h.tutores.single().parentesco)
    }

    @Test
    fun `un servidor viejo sin tutores no hace pasar por firmante a quien no se sabe`() {
        val h = lista(
            """[{"id":"a1","nivel":"PRIMARIA","activo":true,"persona":{"id":"p1","nombre":"Mateo"}}]""",
            HijoDto::class.java,
        ).single()
        assertTrue(h.tutores.isEmpty())
        assertFalse(h.tutores.firstOrNull()?.puedeConsentir ?: false)
    }

    @Test
    fun `los consentimientos se leen y se evaluan contra el aviso vigente`() {
        val permisos = lista(
            """[{"id":"c1","tenantId":"t","alumnoId":"a1","tutorId":"tu","avisoId":"av","avisoHash":"hash1",
               "proposito":"FACIAL_BIOMETRICO","estado":"OTORGADO","medio":"PORTAL_TUTOR",
               "otorgadoEn":"2026-12-01T10:00:00.000Z","revocadoEn":null,
               "alumno":{"id":"a1","persona":{"nombre":"Mateo"}},"aviso":{"version":"2","hash":"hash1"}}]""",
            ConsentimientoDto::class.java,
        ).map { it.aDominio() }
        val hijo = HijoDelPortal("a1", "Mateo", "PRIMARIA", null, "3A", puedeConsentir = true)
        assertEquals(EstadoDelRostro.AUTORIZADO, Privacidad.estadoDelRostro(hijo, permisos, "hash1"))
        assertEquals(EstadoDelRostro.VERSION_ANTERIOR, Privacidad.estadoDelRostro(hijo, permisos, "hash2"))
    }

    @Test
    fun `el aviso de privacidad vigente`() {
        val a = moshi.adapter(AvisoDePrivacidadDto::class.java)
            .fromJson("""{"version":"3","hash":"abc","cuerpo":"Texto del aviso","publicadoEn":"2026-11-01T00:00:00.000Z"}""")!!
            .aDominio()
        assertEquals("3", a.version)
        assertEquals("abc", a.hash)
        assertEquals("Texto del aviso", a.cuerpo)
    }

    @Test
    fun `un justificante pendiente sin comprobante`() {
        val j = lista(
            """[{"id":"j1","alumnoId":"a1","alumno":"Mateo Pérez","desde":"2026-12-11","hasta":"2026-12-12","dias":2,
               "motivo":"Enfermedad","categoria":"ENFERMEDAD","notaReservada":"Gripa","registradoPorId":"u1","tutorId":"tu",
               "tutor":"Ana","creadoEn":"2026-12-11T12:00:00.000Z","estado":"PENDIENTE","revisadoEn":null,
               "revisadoPor":null,"motivoRechazo":null,"comprobante":null}]""",
            JustificanteDto::class.java,
        ).single().aDominio()
        assertEquals("PENDIENTE", j.estado)
        assertEquals("ENFERMEDAD", j.categoria)
        assertEquals(2, j.dias)
        assertFalse(j.tieneComprobante)
        assertTrue(Ausencias.puedeQuitar(j, "u1"))
        assertFalse("solo quien lo registró", Ausencias.puedeQuitar(j, "otro"))
    }

    @Test
    fun `un justificante rechazado trae su razon y el comprobante`() {
        val j = lista(
            """[{"id":"j2","alumnoId":"a1","desde":"2026-12-01","hasta":"2026-12-01","dias":1,"motivo":"Otro motivo",
               "categoria":"OTRO","registradoPorId":"u1","creadoEn":"2026-12-01T12:00:00.000Z","estado":"RECHAZADO",
               "motivoRechazo":"La nota no se lee.","comprobante":{"nombre":"nota.pdf","tipo":"application/pdf","bytes":2048,"version":"v1"}}]""",
            JustificanteDto::class.java,
        ).single().aDominio()
        assertEquals("RECHAZADO", j.estado)
        assertEquals("La nota no se lee.", j.motivoRechazo)
        assertTrue(j.tieneComprobante)
        assertEquals("nota.pdf", j.comprobante?.nombre)
        assertTrue("uno rechazado se puede quitar", Ausencias.puedeQuitar(j, "u1"))
    }

    @Test
    fun `uno aprobado no se puede quitar y un servidor viejo sin estado se lee como pendiente`() {
        val aprobado = lista(
            """[{"id":"j3","alumnoId":"a1","desde":"2026-12-01","hasta":"2026-12-01","registradoPorId":"u1","estado":"APROBADO"}]""",
            JustificanteDto::class.java,
        ).single().aDominio()
        assertFalse(Ausencias.puedeQuitar(aprobado, "u1"))
        val sinEstado = lista(
            """[{"id":"j4","alumnoId":"a1","desde":"2026-12-01","hasta":"2026-12-01"}]""",
            JustificanteDto::class.java,
        ).single().aDominio()
        assertEquals("PENDIENTE", sinEstado.estado)
        assertEquals("OTRO", sinEstado.categoria)
    }

    @Test
    fun `las preferencias de canal`() {
        val p = lista(
            """[{"tipo":"ENTRADA","canales":["INAPP","PUSH"],"origen":"preferencia","bajaVoluntaria":false,
               "permitidos":["INAPP","WHATSAPP","SMS","CORREO","PUSH"]},
               {"tipo":"COBRO","canales":[],"origen":"preferencia","bajaVoluntaria":true,"permitidos":["INAPP","CORREO"]}]""",
            PreferenciaDeAvisoDto::class.java,
        ).map { it.aDominio() }
        assertEquals(listOf("INAPP", "PUSH"), p[0].canales)
        assertTrue(p[1].bajaVoluntaria)
    }

    @Test
    fun `lo que se manda al servidor`() {
        val a = moshi.adapter(PeticionConsentimiento::class.java).toJson(PeticionConsentimiento("a1", "FACIAL_BIOMETRICO"))
        assertEquals("""{"alumnoId":"a1","proposito":"FACIAL_BIOMETRICO"}""", a)
        val j = moshi.adapter(PeticionJustificante::class.java)
            .toJson(PeticionJustificante("a1", "2026-12-11", "2026-12-12", "ENFERMEDAD", null))
        assertEquals("""{"alumnoId":"a1","desde":"2026-12-11","hasta":"2026-12-12","categoria":"ENFERMEDAD"}""", j)
        val c = moshi.adapter(PeticionPreferencia::class.java).toJson(PeticionPreferencia(emptyList()))
        assertEquals("""{"canales":[]}""", c)
    }

    @Test
    fun `las etiquetas de la bandeja usan los hijos de la sesion`() {
        val hijos = listOf(HijoDelPortal("a1", "Mateo Pérez", "PRIMARIA", null, "3A"))
        val n = lista(
            """[{"id":"n1","tipo":"ENTRADA","creadoEn":"2026-12-11T13:42:00.000Z","alumnoId":"a1"}]""",
            NotificacionDto::class.java,
        ).map { it.aDominio() }
        assertEquals("Mateo", Avisos.etiquetar(n, hijos).single().hijo)
    }

    @Test
    fun `la respuesta del pase a mano con todos sus campos y la peticion que sale`() {
        val r = moshi.adapter(ResultadoPaseManualDto::class.java).fromJson(
            """{"fecha":"2026-12-11","zona":"America/Mexico_City","sentido":"ENTRADA","origen":"MANUAL","motivo":"El lector no lo registró",
               "registradoPor":{"id":"u1","email":"d@x.mx"},"ocurrioEn":"2026-12-11T19:42:00.000Z","horaEsConvencion":true,
               "creados":1,"marcajes":[{"id":"m1","alumnoId":"a1","alumno":"Ana"}],"familiasAvisadas":2,
               "yaTenianPaso":[{"alumnoId":"a2","alumno":"Beto","origen":"TORNIQUETE","ocurrioEn":"2026-12-11T13:42:00.000Z"}],
               "bajasOmitidas":[],"advertencia":"x"}""",
        )!!
        assertEquals(1, r.creados)
        assertEquals(2, r.familiasAvisadas)
        assertEquals(listOf("a2"), r.yaTenianPaso.map { it.alumnoId })
        // Una respuesta de un servidor sin el campo nuevo no tumba la app: se lee como «no se avisó».
        assertEquals(0, moshi.adapter(ResultadoPaseManualDto::class.java).fromJson("""{"creados":1}""")!!.familiasAvisadas)
        val peticion = moshi.adapter(PeticionPaseManual::class.java).toJson(PeticionPaseManual(listOf("a1"), "lector"))
        assertEquals("""{"alumnoIds":["a1"],"motivo":"lector"}""", peticion)
    }
}
