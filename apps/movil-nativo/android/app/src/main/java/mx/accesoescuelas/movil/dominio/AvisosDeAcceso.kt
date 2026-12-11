package mx.accesoescuelas.movil.dominio

import java.time.Instant
import java.time.ZoneId

/**
 * Los avisos de la familia en QuillSlate «solo accesos» (11-12-2026): quién entró, quién salió, la inasistencia, lo que
 * toca pagar y los permisos. Lo demás (tareas, calificaciones, comunicados…) sigue en la base —son filas viejas— pero
 * no se enseña: la app no tiene a dónde llevarlo.
 *
 * Todo sale de `GET /familia/notificaciones` (las últimas 100) y de `PATCH /familia/notificaciones/:id/leer`; aquí solo
 * se decide qué se dice. Espejo en iOS: `Dominio/AvisosDeAcceso.swift`.
 */

/** A dónde lleva tocar un aviso. */
enum class DestinoDeAviso {
    /** El día de ese hijo: sus pasos por la puerta. */
    DIA_DEL_HIJO,

    /** La pestaña de pagos. */
    PAGOS,

    /** Privacidad y rostro. */
    PRIVACIDAD,

    /** No lleva a ninguna parte: se lee y ya. */
    NINGUNO,
}

/** Un renglón de la bandeja, ya dicho para una persona. */
data class RenglonDeAviso(
    val id: String,
    /** «Mateo entró», «Mateo salió» o el título que mandó el colegio. */
    val titulo: String,
    /** La segunda línea: lo que dice el colegio. `null` en los pasos por la puerta, donde sobra. */
    val detalle: String?,
    /** «Hoy · 7:42 a.m.». */
    val cuando: String,
    val leido: Boolean,
    val tipo: String,
    val destino: DestinoDeAviso,
    /** El hijo del que habla, si se sabe. */
    val alumnoId: String?,
    /** El día de calendario del colegio al que abre el aviso («2026-12-08»), cuando abre el día de un hijo. */
    val fecha: String?,
)

object AvisosDeAcceso {

    /** Los tipos que el producto enseña. */
    val TIPOS = listOf("ENTRADA", "SALIDA", "INASISTENCIA", "COBRO", "CONSENTIMIENTO")

    /** Los pasos por la puerta. */
    val TIPOS_DE_PASO = setOf("ENTRADA", "SALIDA")

    /** Los avisos del producto, los más nuevos primero. */
    fun delProducto(avisos: List<AvisoDelPortal>): List<AvisoDelPortal> =
        avisos
            .filter { it.tipo in TIPOS }
            .sortedByDescending { RelojEscolar.instante(it.creadoEn)?.toEpochMilli() ?: 0L }

    /** Cuántos faltan por leer: lo que dice la campana. */
    fun sinLeer(avisos: List<AvisoDelPortal>): Int = delProducto(avisos).count { it.leidaEn == null }

    /** «9+» para que la insignia no se coma la barra. */
    fun cuentaParaInsignia(n: Int): String = if (n > 9) "9+" else n.toString()

    fun destinoDe(aviso: AvisoDelPortal, hijoConocido: Boolean): DestinoDeAviso = when {
        aviso.tipo in TIPOS_DE_PASO || aviso.tipo == "INASISTENCIA" ->
            if (hijoConocido && aviso.alumnoId != null) DestinoDeAviso.DIA_DEL_HIJO else DestinoDeAviso.NINGUNO
        aviso.tipo == "COBRO" -> DestinoDeAviso.PAGOS
        aviso.tipo == "CONSENTIMIENTO" -> DestinoDeAviso.PRIVACIDAD
        else -> DestinoDeAviso.NINGUNO
    }

    fun renglon(e: AvisoConHijo, zona: ZoneId, ahora: Instant): RenglonDeAviso {
        val a = e.aviso
        val dia = FechasLegibles.diaEscolar(a.creadoEn, zona)
        // Sin un día que consultar no hay a dónde llevar: se lee y ya.
        val destino = destinoDe(a, hijoConocido = e.hijoId != null && dia != null)
        val titulo = when {
            e.hijo != null && a.tipo == "ENTRADA" -> "${e.hijo} entró"
            e.hijo != null && a.tipo == "SALIDA" -> "${e.hijo} salió"
            else -> a.titulo
        }
        return RenglonDeAviso(
            id = a.id,
            titulo = titulo,
            // En un paso por la puerta el cuerpo repite la hora que ya dice «cuando»; en lo demás es el texto del colegio.
            detalle = if (a.tipo in TIPOS_DE_PASO && e.hijo != null) null else a.cuerpo.takeIf { it.isNotBlank() },
            cuando = FechasLegibles.cuando(a.creadoEn, zona, ahora),
            leido = a.leidaEn != null,
            tipo = a.tipo,
            destino = destino,
            alumnoId = e.hijoId,
            fecha = if (destino == DestinoDeAviso.DIA_DEL_HIJO) dia else null,
        )
    }

    /** La lista con ese aviso ya leído. Idempotente: uno que ya estaba leído conserva su hora. */
    fun conLeido(avisos: List<AvisoDelPortal>, id: String, leidaEn: String): List<AvisoDelPortal> =
        avisos.map { if (it.id == id && it.leidaEn == null) it.copy(leidaEn = leidaEn) else it }

    /** La lista con ese aviso otra vez sin leer: cuando el servidor no pudo marcarlo. */
    fun conSinLeer(avisos: List<AvisoDelPortal>, id: String): List<AvisoDelPortal> =
        avisos.map { if (it.id == id) it.copy(leidaEn = null) else it }

    /** Cuántos sin leer tiene un hijo en concreto. */
    fun sinLeerDe(avisos: List<AvisoDelPortal>, alumnoId: String): Int =
        delProducto(avisos).count { it.alumnoId == alumnoId && it.leidaEn == null }
}
