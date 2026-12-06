package mx.accesoescuelas.movil.datos

import com.squareup.moshi.Moshi
import mx.accesoescuelas.movil.dominio.DestinoDeComunicacion
import mx.accesoescuelas.movil.dominio.Mensajes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Lo que de verdad manda la API (la forma de cada `return` de `apps/api/src/escuela/comunicacion`), leído con los
 * adaptadores generados de la app y llevado al dominio. Un campo nuevo no tumba la pantalla; uno que falta tampoco.
 */
class ComunicacionJsonTest {

    private val moshi = Moshi.Builder().build()

    private inline fun <reified T> leer(json: String): T = moshi.adapter(T::class.java).fromJson(json)!!

    @Test
    fun `la lista de conversaciones`() {
        val dto = leer<ListaDeConversacionesDto>(
            """
            {"totalNoLeidos":3,"total":2,"pagina":1,"porPagina":50,"items":[
              {"id":"c1","contraparte":{"id":"u1","nombre":"Madre de Ana","detalle":"Madre de Ana López"},
               "ultimo":{"extracto":"Gracias","creadoEn":"2026-12-05T15:15:00.000Z","mio":false,"visto":false},"noLeidos":3,"campoNuevo":true},
              {"id":"c2","contraparte":{"id":"u2","nombre":"Mtro. Luis","detalle":"Docente"},"ultimo":null,"noLeidos":0}
            ]}
            """,
        )
        val p = dto.aDominio()
        assertEquals(3, p.totalNoLeidos)
        assertEquals(2, p.total)
        assertEquals("Madre de Ana López", p.items[0].contraparte.detalle)
        assertEquals("Gracias", p.items[0].ultimo!!.extracto)
        assertEquals(3, p.items[0].noLeidos)
        assertNull("una conversación sin mensajes visibles no trae último", p.items[1].ultimo)
    }

    @Test
    fun `una lista casi vacia no tumba nada`() {
        val p = leer<ListaDeConversacionesDto>("""{"items":[{"id":"c1"}]}""").aDominio()
        assertEquals(1, p.items.size)
        assertEquals("Sin nombre", p.items[0].contraparte.nombre)
        assertEquals(0, p.items[0].noLeidos)
    }

    @Test
    fun `el resumen y los contactos`() {
        assertEquals(7, leer<ResumenDeMensajesDto>("""{"noLeidos":7}""").noLeidos)
        val c = leer<ContactosDeMensajesDto>(
            """{"contactos":[{"id":"u1","nombre":"María López","detalle":"Madre de Ana","conversacionId":"c1"},{"id":"u2","nombre":"José","detalle":"","conversacionId":null}],"sinCuenta":2}""",
        ).aDominio()
        assertEquals(2, c.sinCuenta)
        assertEquals("c1", c.contactos[0].conversacionId)
        assertNull(c.contactos[1].conversacionId)
    }

    @Test
    fun `una conversacion abierta llega ordenada y con el aviso fijo`() {
        val p = leer<ConversacionAbiertaDto>(
            """
            {"conversacion":{"id":"c1","contraparte":{"id":"u1","nombre":"Madre de Ana","detalle":"Madre de Ana López"},
              "puedeEscribir":false,"motivoBloqueo":"Ya no atiendes a esta familia.","avisoEscuela":"La escuela conserva esta conversación."},
             "mensajes":[
               {"id":"m2","mio":true,"cuerpo":"b","creadoEn":"2026-12-05T16:00:00.000Z","leidoEn":null},
               {"id":"m1","mio":false,"cuerpo":"a","creadoEn":"2026-12-05T15:00:00.000Z","leidoEn":"2026-12-05T15:30:00.000Z"}],
             "hayMas":true}
            """,
        ).aDominio()
        assertFalse(p.cabecera.puedeEscribir)
        assertEquals("Ya no atiendes a esta familia.", p.cabecera.motivoBloqueo)
        assertEquals("La escuela conserva esta conversación.", p.cabecera.avisoEscuela)
        assertEquals(listOf("m1", "m2"), p.mensajes.map { it.id })
        assertTrue(p.hayMas)
    }

    @Test
    fun `si el servidor no manda el aviso fijo se pone el de la escuela`() {
        val p = leer<ConversacionAbiertaDto>("""{"conversacion":{"id":"c1","puedeEscribir":true},"mensajes":[]}""").aDominio()
        assertEquals(Mensajes.AVISO_POR_OMISION, p.cabecera.avisoEscuela)
        assertTrue(p.cabecera.puedeEscribir)
        assertTrue(p.mensajes.isEmpty())
        assertFalse(p.hayMas)
    }

    @Test
    fun `el primer mensaje devuelve la conversacion que abrio`() {
        val r = leer<RespuestaIniciarConversacion>(
            """{"conversacionId":"c9","mensaje":{"id":"m1","mio":true,"cuerpo":"Hola","creadoEn":"2026-12-05T15:00:00.000Z","leidoEn":null}}""",
        ).aDominio()
        assertEquals("c9", r.conversacionId)
        assertEquals("Hola", r.mensaje.cuerpo)
    }

    @Test
    fun `el reporte avisa si ya estaba reportada`() {
        assertTrue(leer<RespuestaReporteDto>("""{"id":"r1","creadoEn":"2026-12-05T15:00:00.000Z","yaReportada":true}""").yaReportada)
        assertFalse(leer<RespuestaReporteDto>("""{"id":"r1","creadoEn":"2026-12-05T15:00:00.000Z"}""").yaReportada)
    }

    @Test
    fun `lo que se manda al enviar lleva el id de cliente que hace idempotente el reintento`() {
        val json = moshi.adapter(PeticionMensaje::class.java).toJson(PeticionMensaje("Hola", "uuid-1"))
        assertTrue(json, json.contains("\"clienteId\":\"uuid-1\"") && json.contains("\"cuerpo\":\"Hola\""))
        val nuevo = moshi.adapter(PeticionIniciarConversacion::class.java).toJson(PeticionIniciarConversacion("u1", "Hola", "uuid-2"))
        assertTrue(nuevo, nuevo.contains("\"contraparteId\":\"u1\"") && nuevo.contains("\"clienteId\":\"uuid-2\""))
        assertEquals("""{"descripcion":"algo pasó"}""", moshi.adapter(PeticionReporte::class.java).toJson(PeticionReporte("algo pasó")))
    }

    @Test
    fun `la bandeja de comunicados`() {
        val b = leer<BandejaDeComunicadosDto>(
            """
            {"total":2,"sinLeer":1,"pagina":1,"porPagina":50,"items":[
              {"id":"k1","titulo":"Reunión","extracto":"El viernes…","autor":{"nombre":"Mtra. Ana Ruiz","etiquetaRol":"Dirección"},
               "creadoEn":"2026-12-05T18:00:00.000Z","pideConfirmacion":true,"leidoEn":null,"enteradoEn":null,"adjuntos":2},
              {"id":"k2","titulo":"Vacaciones","extracto":"","autor":{"nombre":"","etiquetaRol":""},
               "creadoEn":"2026-12-01T18:00:00.000Z","pideConfirmacion":false,"leidoEn":"2026-12-02T10:00:00.000Z","enteradoEn":null,"adjuntos":0}
            ]}
            """,
        ).aDominio()
        assertEquals(1, b.sinLeer)
        assertEquals(2, b.items[0].adjuntos)
        assertTrue(b.items[0].pideConfirmacion)
        assertEquals("Dirección", b.items[0].autor.etiquetaRol)
        assertNotNull(b.items[1].leidoEn)
    }

    @Test
    fun `un comunicado con adjuntos`() {
        val c = leer<ComunicadoDto>(
            """
            {"id":"k1","titulo":"Reunión","cuerpo":"Línea 1\nLínea 2","autor":{"nombre":"Mtra. Ana Ruiz","etiquetaRol":"Dirección"},
             "creadoEn":"2026-12-05T18:00:00.000Z","pideConfirmacion":true,"destinos":["Grupo 3.º A","Primaria"],
             "adjuntos":[{"id":"a1","nombre":"Circular.pdf","tipo":"application/pdf","bytes":348160}],
             "leidoEn":null,"enteradoEn":null}
            """,
        ).aDominio()
        assertEquals(listOf("Grupo 3.º A", "Primaria"), c.destinos)
        assertEquals(348160L, c.adjuntos.single().bytes)
        assertEquals("Línea 1\nLínea 2", c.cuerpo)
        assertTrue(c.pideConfirmacion)
        assertNull(c.enteradoEn)
    }

    @Test
    fun `los acuses de leido y de enterado`() {
        val a = leer<AcuseDto>("""{"leidoEn":"2026-12-05T18:00:00.000Z","enteradoEn":"2026-12-05T18:01:00.000Z"}""").aDominio()
        assertEquals("2026-12-05T18:01:00.000Z", a.enteradoEn)
        assertNull(leer<AcuseDto>("""{"leidoEn":"2026-12-05T18:00:00.000Z"}""").aDominio().enteradoEn)
    }

    /* ── Los avisos que llevan a un registro ── */

    private fun aviso(destino: String) = leer<AvisoDelAlumnoDto>(
        """{"id":"n1","tipo":"COMUNICADO","titulo":"t","cuerpo":"c","canal":"INAPP","leidaEn":null,"creadoEn":"2026-12-05T18:00:00.000Z"$destino}""",
    ).aDominio()

    @Test
    fun `un aviso de comunicado trae el id exacto`() {
        val a = aviso(""","destino":{"tipo":"COMUNICADO","comunicadoId":"k1"}""")
        assertEquals("COMUNICADO", a.destinoTipo)
        assertEquals("k1", a.destinoId)
        assertEquals(DestinoDeComunicacion.Comunicado("k1"), DestinoDeComunicacion.deAviso(a))
    }

    @Test
    fun `un aviso de mensaje trae la conversacion exacta`() {
        val a = aviso(""","destino":{"tipo":"CONVERSACION","conversacionId":"c7"}""")
        assertEquals(DestinoDeComunicacion.Conversacion("c7"), DestinoDeComunicacion.deAviso(a))
    }

    @Test
    fun `los avisos de tareas y los que no llevan a ninguna parte siguen igual`() {
        val tarea = aviso(""","destino":{"tipo":"TAREA","cursoId":"cu1","tareaId":"t1","mensaje":false}""")
        assertEquals("TAREA", tarea.destinoTipo)
        assertNull(tarea.destinoId)
        assertNull(DestinoDeComunicacion.deAviso(tarea))
        val sin = aviso("")
        assertNull(sin.destinoTipo)
        assertNull(sin.destinoId)
        assertNull(DestinoDeComunicacion.deAviso(sin))
    }
}
