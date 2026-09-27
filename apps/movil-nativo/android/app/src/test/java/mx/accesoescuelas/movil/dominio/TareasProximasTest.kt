package mx.accesoescuelas.movil.dominio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/**
 * «¿Qué tiene que entregar mi hijo?», comprobado.
 *
 * Los casos salen de `apps/web/app/familia/_piezas/tareas.spec.ts`, que ya los
 * tiene destilados. Cada prueba se nombra por lo que le pasaría a una familia si
 * fallara, no por la función que ejercita.
 */
class TareasProximasTest {

    /** Martes 8 de septiembre de 2026, 12:00 UTC. */
    private val ahora: Instant = Instant.parse("2026-09-08T12:00:00Z")

    private fun enDias(dias: Double): String =
        Instant.ofEpochMilli(ahora.toEpochMilli() + (dias * 86_400_000).toLong()).toString()

    private fun hijo(
        id: String,
        nombre: String,
        grupoId: String?,
        nivel: String = "PRIMARIA",
        grupo: String? = grupoId,
    ) = HijoDelPortal(id, nombre, nivel, grupoId, grupo)

    private fun curso(
        id: String,
        nombre: String,
        grupoId: String,
        tareas: List<TareaDeCurso>,
        grupoNombre: String? = null,
    ) = CursoConTareas(id, nombre, grupoId, grupoNombre, tareas)

    private val ana = hijo("a1", "Ana Ruiz", "g1")
    private val luis = hijo("a2", "Luis Ruiz", "g2", nivel = "SECUNDARIA")

    // ── La ventana ────────────────────────────────────────────────────────

    @Test
    fun `sin cursos el papa ve una lista vacia y no un error`() {
        assertEquals(emptyList<TareaProxima>(), Tareas.proximas(emptyList(), listOf(ana), ahora))
    }

    @Test
    fun `una tarea sin fecha de entrega no se cuela como si venciera hoy`() {
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Sin fecha", null)))
        assertEquals(0, Tareas.proximas(listOf(c), listOf(ana), ahora).size)
    }

    @Test
    fun `una tarea que vencio ayer ya no es lo que viene`() {
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Ayer", enDias(-1.0))))
        assertEquals(0, Tareas.proximas(listOf(c), listOf(ana), ahora).size)
    }

    @Test
    fun `la excursion de dentro de un mes no llena la lista de esta semana`() {
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Lejana", enDias(30.0))))
        assertEquals(0, Tareas.proximas(listOf(c), listOf(ana), ahora).size)
    }

    @Test
    fun `la tarea que vence justo el ultimo dia de la ventana si entra`() {
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Justa", enDias(21.0))))
        assertEquals(1, Tareas.proximas(listOf(c), listOf(ana), ahora).size)
    }

    @Test
    fun `la tarea que vence un minuto despues de la ventana se queda fuera`() {
        val fuera = Instant.ofEpochMilli(ahora.toEpochMilli() + 21 * 86_400_000L + 60_000).toString()
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Fuera", fuera)))
        assertEquals(0, Tareas.proximas(listOf(c), listOf(ana), ahora).size)
    }

    @Test
    fun `la tarea que vence en este mismo instante todavia cuenta como pendiente`() {
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Ahora", ahora.toString())))
        assertEquals(1, Tareas.proximas(listOf(c), listOf(ana), ahora).size)
    }

    @Test
    fun `lo que vence antes se enseña antes, aunque llegue de otro curso`() {
        val c1 = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Tarde", enDias(5.0))))
        val c2 = curso("c2", "Historia", "g1", listOf(TareaDeCurso("t2", "Pronto", enDias(1.0))))
        val r = Tareas.proximas(listOf(c1, c2), listOf(ana), ahora)
        assertEquals(listOf("t2", "t1"), r.map { it.id })
    }

    // ── De quién es cada tarea ────────────────────────────────────────────

    @Test
    fun `con dos hijos en distintos grupos, cada tarea dice de quien es`() {
        val c1 = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "De Ana", enDias(1.0))))
        val c2 = curso("c2", "Física", "g2", listOf(TareaDeCurso("t2", "De Luis", enDias(2.0))))
        val r = Tareas.proximas(listOf(c1, c2), listOf(ana, luis), ahora)
        assertEquals(listOf("Ana Ruiz", "Luis Ruiz"), r.map { it.hijo })
        assertEquals(listOf("a1", "a2"), r.map { it.hijoId })
    }

    @Test
    fun `si el grupo no es de ninguno de los hijos, se nombra el grupo y no se inventa un niño`() {
        val c = curso("c9", "Taller", "g9", listOf(TareaDeCurso("t9", "Ajena", enDias(1.0))), "3-B")
        val r = Tareas.proximas(listOf(c), listOf(ana), ahora)
        assertEquals("3-B", r.single().hijo)
        assertNull(r.single().hijoId)
    }

    @Test
    fun `sin hijos ni nombre de grupo, la tarea se atribuye a tu hijo y no a nulo`() {
        val c = curso("c9", "Taller", "g9", listOf(TareaDeCurso("t9", "Ajena", enDias(1.0))))
        assertEquals("tu hijo", Tareas.proximas(listOf(c), emptyList(), ahora).single().hijo)
    }

    @Test
    fun `con gemelos en el mismo grupo la tarea sale en el renglon de cada uno`() {
        // Una sola fila obligaría a elegir a cuál de los dos mentirle: una puede
        // haber entregado y el otro no.
        val gemela = hijo("a3", "Sofía Ruiz", "g1")
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Ensayo", enDias(1.0))))
        val r = Tareas.proximas(listOf(c), listOf(ana, gemela), ahora)
        assertEquals(2, r.size)
        assertEquals(listOf("a1", "a3"), r.map { it.hijoId })
    }

    @Test
    fun `un hijo sin grupo asignado no rompe la lista de los demas`() {
        val recienLlegado = hijo("a4", "Nuevo Ruiz", null, grupo = null)
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Ensayo", enDias(1.0))))
        val r = Tareas.proximas(listOf(c), listOf(ana, recienLlegado), ahora)
        assertEquals(listOf("a1"), r.map { it.hijoId })
    }

    // ── El tercer valor: «no lo sé» ───────────────────────────────────────

    @Test
    fun `sin haber abierto ningun curso no se afirma nada sobre la entrega`() {
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Ensayo", enDias(1.0))))
        assertNull(Tareas.proximas(listOf(c), listOf(ana), ahora).single().entregada)
    }

    @Test
    fun `con el curso abierto, la entrega del hijo se dice y la del compañero no cuenta`() {
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Ensayo", enDias(1.0))))
        val sabidas = EntregasSabidas(setOf("c1"), setOf("a1:t1", "OTRO_NIÑO:t1"))
        val r = Tareas.proximas(listOf(c), listOf(ana, luis), ahora, entregas = sabidas)
        assertEquals(true, r.single { it.hijoId == "a1" }.entregada)
    }

    @Test
    fun `un curso que no se pudo abrir deja sus tareas en no lo se, nunca en no entregada`() {
        // Un `false` inventado aquí es una madre regañando a un niño que sí
        // entregó.
        val c1 = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Abierta", enDias(1.0))))
        val c2 = curso("c2", "Historia", "g1", listOf(TareaDeCurso("t2", "Caída", enDias(2.0))))
        val sabidas = EntregasSabidas(setOf("c1"), emptySet())
        val r = Tareas.proximas(listOf(c1, c2), listOf(ana), ahora, entregas = sabidas)
        assertEquals(false, r.single { it.cursoId == "c1" }.entregada)
        assertNull(r.single { it.cursoId == "c2" }.entregada)
    }

    @Test
    fun `una tarea de un grupo ajeno no puede tener veredicto de entrega`() {
        val c = curso("c9", "Taller", "g9", listOf(TareaDeCurso("t9", "Ajena", enDias(1.0))), "3-B")
        val sabidas = EntregasSabidas(setOf("c9"), setOf("a1:t9"))
        assertNull(Tareas.proximas(listOf(c), listOf(ana), ahora, entregas = sabidas).single().entregada)
    }

    // ── El recorte por hijo ───────────────────────────────────────────────

    @Test
    fun `con tres hijos, el de secundaria ya no se come la lista de los otros dos`() {
        val sofia = hijo("a3", "Sofía Ruiz", "g3", nivel = "PREESCOLAR")
        val deLuis = curso(
            "cL", "Física", "g2",
            (1..8).map { TareaDeCurso("l$it", "Trabajo $it", enDias(it.toDouble())) },
        )
        val deAna = curso("cA", "Mate", "g1", listOf(TareaDeCurso("a1t", "Ensayo", enDias(9.0))))
        val deSofia = curso("cS", "Arte", "g3", listOf(TareaDeCurso("s1t", "Dibujo", enDias(10.0))))

        val porHijo = Tareas.porHijo(listOf(deLuis, deAna, deSofia), listOf(ana, luis, sofia), ahora)
        assertEquals(listOf("a1", "a2", "a3"), porHijo.map { it.hijoId })
        // Cada hijo conserva las suyas: el mayor no borra a los pequeños.
        assertEquals(1, porHijo.single { it.hijoId == "a1" }.visibles.size)
        assertEquals(1, porHijo.single { it.hijoId == "a3" }.visibles.size)
    }

    @Test
    fun `lo que no cabe se cuenta, porque un recorte callado es el mismo fallo`() {
        val c = curso(
            "cL", "Física", "g2",
            (1..8).map { TareaDeCurso("l$it", "Trabajo $it", enDias(it.toDouble())) },
        )
        val fila = Tareas.porHijo(listOf(c), listOf(luis), ahora).single()
        assertEquals(4, fila.visibles.size)
        assertEquals(4, fila.ocultas)
        assertEquals(8, fila.total)
    }

    @Test
    fun `el hijo que no tiene nada que entregar aparece igual, con su lista vacia`() {
        // «Sofía no tiene nada esta semana» es lo que el papá vino a saber.
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Ensayo", enDias(1.0))))
        val porHijo = Tareas.porHijo(listOf(c), listOf(ana, luis), ahora)
        val deLuis = porHijo.single { it.hijoId == "a2" }
        assertTrue(deLuis.visibles.isEmpty())
        assertEquals(0, deLuis.total)
    }

    @Test
    fun `los hijos salen en el orden que se les da, no en el de la tarea mas urgente`() {
        val deLuis = curso("cL", "Física", "g2", listOf(TareaDeCurso("l1", "Ya", enDias(0.5))))
        val deAna = curso("cA", "Mate", "g1", listOf(TareaDeCurso("a1t", "Luego", enDias(9.0))))
        val porHijo = Tareas.porHijo(listOf(deLuis, deAna), listOf(ana, luis), ahora)
        assertEquals(listOf("a1", "a2"), porHijo.map { it.hijoId })
    }

    @Test
    fun `las pendientes solo cuentan lo que consta sin entregar, nunca los no lo se`() {
        val c1 = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Abierta", enDias(1.0))))
        val c2 = curso("c2", "Historia", "g1", listOf(TareaDeCurso("t2", "Caída", enDias(2.0))))
        val sabidas = EntregasSabidas(setOf("c1"), emptySet())
        val fila = Tareas.porHijo(listOf(c1, c2), listOf(ana), ahora, entregas = sabidas).single()
        assertEquals(1, fila.pendientes)
    }

    @Test
    fun `las tareas de un grupo que no es de ningun hijo van a su propio renglon, al final`() {
        val mia = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Mía", enDias(1.0))))
        val ajena = curso("c9", "Taller", "g9", listOf(TareaDeCurso("t9", "Ajena", enDias(2.0))), "3-B")
        val porHijo = Tareas.porHijo(listOf(mia, ajena), listOf(ana), ahora)
        assertEquals(listOf("a1", null), porHijo.map { it.hijoId })
        assertEquals("3-B", porHijo.last().hijo)
    }

    // ── Qué cursos se abren, y cuántos ────────────────────────────────────

    @Test
    fun `solo se abren los cursos de lo que vence esta semana, no los de dentro de tres`() {
        val pronto = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Pronto", enDias(2.0))))
        val lejos = curso("c2", "Historia", "g1", listOf(TareaDeCurso("t2", "Lejos", enDias(18.0))))
        val tareas = Tareas.proximas(listOf(pronto, lejos), listOf(ana), ahora)
        assertEquals(listOf("c1"), Tareas.cursosPorConsultar(tareas, ahora))
    }

    @Test
    fun `un curso con dos tareas esta semana se abre una sola vez`() {
        val c = curso(
            "c1", "Mate", "g1",
            listOf(TareaDeCurso("t1", "Una", enDias(1.0)), TareaDeCurso("t2", "Otra", enDias(2.0))),
        )
        val tareas = Tareas.proximas(listOf(c), listOf(ana), ahora)
        assertEquals(listOf("c1"), Tareas.cursosPorConsultar(tareas, ahora))
    }

    @Test
    fun `con gemelos, el curso compartido tampoco se abre dos veces`() {
        val gemela = hijo("a3", "Sofía Ruiz", "g1")
        val c = curso("c1", "Mate", "g1", listOf(TareaDeCurso("t1", "Ensayo", enDias(1.0))))
        val tareas = Tareas.proximas(listOf(c), listOf(ana, gemela), ahora)
        assertEquals(2, tareas.size)
        assertEquals(listOf("c1"), Tareas.cursosPorConsultar(tareas, ahora))
    }

    @Test
    fun `sin nada que venza pronto no se abre ningun curso`() {
        val lejos = curso("c2", "Historia", "g1", listOf(TareaDeCurso("t2", "Lejos", enDias(18.0))))
        val tareas = Tareas.proximas(listOf(lejos), listOf(ana), ahora)
        assertEquals(emptyList<String>(), Tareas.cursosPorConsultar(tareas, ahora))
    }
}
