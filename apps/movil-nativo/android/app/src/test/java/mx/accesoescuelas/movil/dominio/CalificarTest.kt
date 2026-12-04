package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneId

/** Calificar desde el teléfono: orden, nota, qué se manda y quién sigue. */
class CalificarTest {

    private fun fila(
        id: String,
        nombre: String = id,
        entrego: Boolean = true,
        nota: Double? = null,
        borrador: Double? = null,
        obs: String? = null,
        obsBorrador: String? = null,
        devuelta: Boolean = false,
        enElGrupo: Boolean = true,
        enviadaEn: String? = if (entrego) "2026-12-03T18:00:00Z" else null,
        conIntentos: Boolean = false,
    ) = FilaParaCalificar(
        alumnoId = id, nombre = nombre, enElGrupo = enElGrupo, entregaId = if (entrego) "e-$id" else null,
        entrego = entrego, enviadaEn = enviadaEn, fueraDePlazo = false, calificacion = nota,
        calificacionBorrador = borrador, observacion = obs, observacionBorrador = obsBorrador,
        conIntentos = conIntentos, devuelta = devuelta,
    )

    // ── estados y orden ──────────────────────────────────────────────

    @Test
    fun `quien entrego y no tiene nota esta por calificar, y el borrador cuenta como calificado`() {
        assertEquals(EstadoDeFila.POR_CALIFICAR, Calificar.estado(fila("a")))
        assertEquals(EstadoDeFila.CALIFICADA, Calificar.estado(fila("a", nota = 80.0)))
        // Una nota de 0 es una nota: no es «sin calificar».
        assertEquals(EstadoDeFila.CALIFICADA, Calificar.estado(fila("a", nota = 0.0)))
        assertEquals(EstadoDeFila.CALIFICADA, Calificar.estado(fila("a", borrador = 70.0)))
        assertEquals(EstadoDeFila.DEVUELTA, Calificar.estado(fila("a", devuelta = true)))
        assertEquals(EstadoDeFila.SIN_ENTREGAR, Calificar.estado(fila("a", entrego = false)))
        // Una retroalimentación sin nota sigue sin calificar (igual que el conteo del servidor).
        assertEquals(EstadoDeFila.POR_CALIFICAR, Calificar.estado(fila("a", obs = "Falta el paso 3")))
    }

    @Test
    fun `primero lo que hay que calificar, luego lo calificado, la correccion y quien no entrego`() {
        val filas = listOf(
            fila("s1", "Zoe", entrego = false),
            fila("c1", "Ana", nota = 90.0),
            fila("p2", "Óscar"),
            fila("d1", "Beto", devuelta = true),
            fila("p1", "Álvaro"),
            fila("s0", "Carla", entrego = false),
        )
        assertEquals(
            listOf("p1", "p2", "c1", "d1", "s0", "s1"),
            Calificar.ordenadas(filas).map { it.alumnoId },
        )
    }

    @Test
    fun `las secciones dicen cuantos hay y no inventan las vacias`() {
        val filas = listOf(fila("a"), fila("b"), fila("c", nota = 70.0), fila("d", entrego = false))
        val s = Calificar.secciones(filas)
        assertEquals(listOf("Por calificar · 2", "Calificadas · 1", "Sin entregar · 1"), s.map { it.titulo })
        assertEquals(listOf("a", "b"), s[0].filas.map { it.alumnoId })
    }

    @Test
    fun `el resumen del encabezado`() {
        val filas = listOf(fila("a"), fila("b"), fila("c", nota = 70.0), fila("d", entrego = false), fila("e", entrego = false))
        assertEquals("2 por calificar · 2 sin entregar", Calificar.resumen(filas))
        assertEquals("Todo calificado", Calificar.resumen(listOf(fila("c", nota = 70.0))))
        assertEquals("1 por calificar", Calificar.resumen(listOf(fila("a"))))
        // Quien ya no está en el grupo no cuenta como «sin entregar».
        assertEquals("Todo calificado", Calificar.resumen(listOf(fila("c", nota = 70.0), fila("x", entrego = false, enElGrupo = false))))
    }

    // ── la nota ──────────────────────────────────────────────────────

    @Test
    fun `la nota acepta coma o punto y se redondea a un decimal`() {
        assertEquals(85.0, (Calificar.leerNota("85") as LecturaDeNota.Valida).valor, 0.0)
        assertEquals(92.5, (Calificar.leerNota("92,5") as LecturaDeNota.Valida).valor, 0.0)
        assertEquals(92.5, (Calificar.leerNota(" 92.5 ") as LecturaDeNota.Valida).valor, 0.0)
        assertEquals(92.5, (Calificar.leerNota("92.46") as LecturaDeNota.Valida).valor, 0.0)
        assertEquals(0.0, (Calificar.leerNota("0") as LecturaDeNota.Valida).valor, 0.0)
        assertEquals(100.0, (Calificar.leerNota("100") as LecturaDeNota.Valida).valor, 0.0)
        assertEquals(0.5, (Calificar.leerNota(".5") as LecturaDeNota.Valida).valor, 0.0)
        assertEquals(85.0, (Calificar.leerNota("85.") as LecturaDeNota.Valida).valor, 0.0)
    }

    @Test
    fun `una nota vacia no es un cero`() {
        assertTrue(Calificar.leerNota("") is LecturaDeNota.Vacia)
        assertTrue(Calificar.leerNota("   ") is LecturaDeNota.Vacia)
    }

    @Test
    fun `lo que no es un numero o esta fuera de la escala se rechaza con el texto del servidor`() {
        for (malo in listOf("abc", "8,5,5", "-3", "1e2", "0x10", "85%", "--", ".")) {
            assertTrue("«$malo» debía rechazarse", Calificar.leerNota(malo) is LecturaDeNota.Invalida)
        }
        val fuera = Calificar.leerNota("101") as LecturaDeNota.Invalida
        assertEquals("Fuera de la escala del colegio, que va de 0 a 100.", fuera.mensaje)
        assertTrue(Calificar.leerNota("100.1") is LecturaDeNota.Invalida)
    }

    @Test
    fun `la nota se escribe con punto y sin decimales de mas`() {
        assertEquals("85", Calificar.notaLegible(85.0))
        assertEquals("92.5", Calificar.notaLegible(92.5))
        assertEquals("0", Calificar.notaLegible(0.0))
    }

    // ── qué se manda ─────────────────────────────────────────────────

    @Test
    fun `sin tocar nada no hay nada que guardar`() {
        assertTrue(Calificar.revisar(fila("a"), "", "") is Revision.SinCambios)
        assertTrue(Calificar.revisar(fila("a", nota = 80.0, obs = "Bien"), "80", "Bien") is Revision.SinCambios)
        // Espacios al final no son un cambio.
        assertTrue(Calificar.revisar(fila("a", obs = "Bien"), "", "  Bien ") is Revision.SinCambios)
    }

    @Test
    fun `solo se manda lo que cambio`() {
        val soloNota = Calificar.revisar(fila("a", obs = "Bien"), "90", "Bien") as Revision.Listo
        assertEquals(90.0, soloNota.porGuardar.calificacion!!, 0.0)
        assertNull(soloNota.porGuardar.observacion)

        val soloTexto = Calificar.revisar(fila("a", nota = 80.0), "80", "Revisa el paso 3") as Revision.Listo
        assertNull(soloTexto.porGuardar.calificacion)
        assertEquals("Revisa el paso 3", soloTexto.porGuardar.observacion)

        val ambas = Calificar.revisar(fila("a"), "7,5", " Muy bien ") as Revision.Listo
        assertEquals(7.5, ambas.porGuardar.calificacion!!, 0.0)
        assertEquals("Muy bien", ambas.porGuardar.observacion)
    }

    @Test
    fun `borrar la retroalimentacion manda cadena vacia y vaciar la nota no la borra`() {
        val borra = Calificar.revisar(fila("a", nota = 80.0, obs = "Bien"), "80", "") as Revision.Listo
        assertEquals("", borra.porGuardar.observacion)
        assertNull(borra.porGuardar.calificacion)
        // Con la nota vacía y la misma retroalimentación no se toca nada: una nota nunca se manda en blanco.
        assertTrue(Calificar.revisar(fila("a", nota = 80.0, obs = "Bien"), "", "Bien") is Revision.SinCambios)
    }

    @Test
    fun `un borrador se compara contra el borrador y una nota mala avisa antes de mandar`() {
        // La tarea guarda las notas sin publicar: lo que hay en pantalla es el borrador.
        val f = fila("a", nota = 60.0, borrador = 75.0, obsBorrador = "Casi")
        assertTrue(Calificar.revisar(f, "75", "Casi") is Revision.SinCambios)
        assertTrue(Calificar.revisar(f, "76", "Casi") is Revision.Listo)
        assertTrue(Calificar.revisar(fila("a"), "250", "") is Revision.Mal)
        assertTrue(Calificar.revisar(fila("a"), "", "x".repeat(1001)) is Revision.Mal)
    }

    // ── quién sigue ──────────────────────────────────────────────────

    @Test
    fun `despues de guardar sigue el siguiente por calificar, con vuelta al principio`() {
        val filas = listOf(fila("a", "Ana"), fila("b", "Beto", nota = 80.0), fila("c", "Carla"), fila("d", "Dani"))
        assertEquals("c", Calificar.siguiente(filas, "a"))
        assertEquals("d", Calificar.siguiente(filas, "c"))
        // Al llegar al final da la vuelta y salta a los ya calificados.
        assertEquals("a", Calificar.siguiente(filas, "d"))
    }

    @Test
    fun `si no queda nadie por calificar no hay siguiente`() {
        assertNull(Calificar.siguiente(listOf(fila("a", "Ana", nota = 70.0), fila("b", "Beto", entrego = false)), "a"))
        // Quien se acaba de guardar no se ofrece a sí mismo aunque siga sin nota (solo retroalimentación).
        assertNull(Calificar.siguiente(listOf(fila("a", "Ana")), "a"))
        // Un alumno que ya no está en la lista no rompe nada.
        assertEquals("a", Calificar.siguiente(listOf(fila("a", "Ana")), "nadie"))
    }

    @Test
    fun `el siguiente se decide por nombre y no por la posicion en pantalla`() {
        // «Ana» se guardó y ya salió de «por calificar»; sigue «Beto», no el primero de la lista.
        val antes = listOf(fila("a", "Ana"), fila("b", "Beto"), fila("c", "Carla"))
        val despues = Calificar.aplicarGuardado(antes, "b", CalificacionGuardada(80.0, null, null, null))
        assertEquals("c", Calificar.siguiente(despues, "b"))
    }

    // ── lo que confirma el servidor ──────────────────────────────────

    @Test
    fun `al guardar la fila toma lo que el servidor confirmo`() {
        val filas = listOf(fila("a"), fila("b"))
        val g = CalificacionGuardada(calificacion = 88.0, calificacionBorrador = null, observacion = "Bien", observacionBorrador = null)
        val nuevas = Calificar.aplicarGuardado(filas, "a", g)
        assertEquals(88.0, nuevas[0].calificacion!!, 0.0)
        assertEquals("Bien", nuevas[0].observacion)
        assertEquals(EstadoDeFila.CALIFICADA, Calificar.estado(nuevas[0]))
        assertEquals(EstadoDeFila.POR_CALIFICAR, Calificar.estado(nuevas[1]))
        assertEquals(1, Calificar.porCalificar(nuevas))
    }

    @Test
    fun `una nota en borrador se dice como borrador`() {
        val g = CalificacionGuardada(calificacion = null, calificacionBorrador = 90.0, observacion = null, observacionBorrador = null)
        assertTrue(Calificar.textoDeGuardado("Ana Ruiz", g).startsWith("Borrador guardado: Ana Ruiz · 90"))
        assertEquals("Guardada: Ana Ruiz · 90", Calificar.textoDeGuardado("Ana Ruiz", CalificacionGuardada(90.0, null, null, null)))
        assertEquals("Retroalimentación guardada: Ana Ruiz", Calificar.textoDeGuardado("Ana Ruiz", CalificacionGuardada(null, null, "Bien", null)))
        val filas = Calificar.aplicarGuardado(listOf(fila("a")), "a", g)
        assertTrue(Calificar.hayBorrador(filas))
        assertEquals(EstadoDeFila.CALIFICADA, Calificar.estado(filas[0]))
        assertFalse(Calificar.hayBorrador(listOf(fila("a", nota = 90.0))))
    }

    // ── el renglón ───────────────────────────────────────────────────

    @Test
    fun `la fecha de entrega es el dia del colegio y no el del telefono`() {
        // 05:30 UTC del 4 de diciembre son las 23:30 del 3 en la Ciudad de México.
        val iso = "2026-12-04T05:30:00Z"
        assertEquals("3 dic", Calificar.diaYMes(iso, ZoneId.of("America/Mexico_City")))
        assertEquals("4 dic", Calificar.diaYMes(iso, ZoneId.of("UTC")))
        assertNull(Calificar.diaYMes("no es fecha", ZoneId.of("UTC")))
    }

    @Test
    fun `el renglon dice que paso con cada uno`() {
        val mx = ZoneId.of("America/Mexico_City")
        assertEquals("Entregó 3 dic", Calificar.textoDeEntrega(fila("a", enviadaEn = "2026-12-03T18:00:00Z"), mx))
        assertEquals("Entregó", Calificar.textoDeEntrega(fila("a", enviadaEn = null), mx))
        assertEquals("Sin entregar", Calificar.textoDeEntrega(fila("a", entrego = false), mx))
        assertEquals("Devuelta: espera la corrección", Calificar.textoDeEntrega(fila("a", devuelta = true), mx))
        // Quien ya no está en el grupo lo dice aparte, no pegado a la fecha.
        assertEquals("Entregó 3 dic", Calificar.textoDeEntrega(fila("a", enElGrupo = false, enviadaEn = "2026-12-03T18:00:00Z"), mx))
        assertEquals("Ya no está en el grupo", Calificar.avisoDeGrupo(fila("a", enElGrupo = false)))
        assertNull(Calificar.avisoDeGrupo(fila("a")))
    }

    @Test
    fun `solo se puede calificar a quien entrego y no esta en correccion`() {
        assertTrue(Calificar.sePuedeCalificar(fila("a")))
        assertTrue(Calificar.sePuedeCalificar(fila("a", nota = 90.0)))
        assertFalse(Calificar.sePuedeCalificar(fila("a", entrego = false)))
        assertFalse(Calificar.sePuedeCalificar(fila("a", devuelta = true)))
    }

    // ── a dónde va la nota ───────────────────────────────────────────

    @Test
    fun `lo entregado por la plataforma se califica en el ultimo intento y lo demas en la entrega`() {
        assertEquals(DestinoDeNota.ULTIMO_INTENTO, Calificar.destino(fila("a", conIntentos = true)))
        assertEquals(DestinoDeNota.ENTREGA, Calificar.destino(fila("a")))
        assertEquals(DestinoDeNota.NINGUNO, Calificar.destino(fila("a", entrego = false)))
        assertEquals("i3", Calificar.ultimoIntento(listOf("i1" to 1, "i3" to 3, "i2" to 2)))
        assertNull(Calificar.ultimoIntento(emptyList()))
    }
}
