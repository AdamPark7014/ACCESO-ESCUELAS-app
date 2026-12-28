package mx.accesoescuelas.movil.dominio

/**
 * Por dónde quiere la familia que le avise el colegio.
 *
 * Espejo de `apps/web/app/familia/preferencias/page.tsx`.
 *
 * ── Vaciar todos NO es lo mismo que no haber elegido ──
 *
 * Son dos estados distintos y el servidor los distingue: `origen: 'omision'` es
 * «el colegio decide por mí», y `bajaVoluntaria` es «no me mandes esto». Un
 * cliente que los confunda apagaría en silencio los avisos de una familia que
 * nunca pidió nada, o —peor— volvería a mandarle avisos a quien pidió que no.
 *
 * La app **no** deduce `bajaVoluntaria` de que la lista esté vacía: lo dice el
 * servidor en cada respuesta y aquí solo se repite.
 */
data class PreferenciaDeAviso(
    /** `ENTRADA`, `COBRO`, `DIGEST_SEMANAL`… El catálogo de `TipoNotificacion`. */
    val tipo: String,
    /** Los canales encendidos ahora mismo. */
    val canales: List<String>,
    /** `preferencia` = lo eligió la familia; `omision` = lo decide el colegio. */
    val origen: String,
    /** Lo dice el servidor. No se deduce de `canales.isEmpty()`. */
    val bajaVoluntaria: Boolean,
    /** Los canales que este plantel tiene habilitados para este tipo. */
    val permitidos: List<String>,
)

object Preferencias {

    /**
     * La lista de canales que hay que mandar al servidor tras tocar una casilla.
     *
     * Sin repetidos y respetando el orden del catálogo del plantel: el servidor
     * guarda lo que se le mande, y devolver el mismo conjunto en otro orden hace
     * que la pantalla parpadee sin motivo entre dos lecturas.
     */
    fun alternar(pref: PreferenciaDeAviso, canal: String, encendido: Boolean): List<String> {
        val elegidos = pref.canales.toMutableSet()
        if (encendido) elegidos.add(canal) else elegidos.remove(canal)
        return pref.permitidos.filter { it in elegidos }
    }

    /** Qué se le dice a la familia sobre de dónde sale esta elección. */
    fun procedencia(pref: PreferenciaDeAviso): String = when {
        pref.bajaVoluntaria -> "No te llegará nada de esto"
        pref.origen == "omision" -> "Como lo dejó el colegio"
        else -> "Tu elección"
    }

    /**
     * Cómo se nombra cada tipo de aviso.
     *
     * En español y en el habla de una familia, no con el nombre del enum de
     * Prisma. Un tipo desconocido —el día que el servidor añada uno— se enseña
     * tal cual en vez de desaparecer de la lista.
     */
    fun nombreDelTipo(tipo: String): String = when (tipo) {
        "ENTRADA" -> "Entrada al plantel"
        "SALIDA" -> "Salida del plantel"
        "INASISTENCIA" -> "Inasistencia"
        "TAREA" -> "Tarea"
        "CALIFICACION" -> "Calificación"
        "BOLETA" -> "Boleta"
        "REUNION" -> "Reunión"
        "COBRO" -> "Pagos"
        "CONSENTIMIENTO" -> "Permisos y privacidad"
        "DIGEST_SEMANAL" -> "Resumen semanal"
        "CONDUCTA" -> "Reportes de conducta"
        "COMUNICADO" -> "Comunicados de la escuela"
        "MENSAJE" -> "Mensajes de los maestros"
        "FALTA_A_CLASE" -> "Entró pero no está en clase"
        "RESUMEN_DIARIO" -> "Resumen del día (7 pm)"
        else -> tipo
    }

    /**
     * Cómo se nombra cada canal.
     *
     * «Notificación al celular» y no «Push»: una madre no tiene por qué saber esa
     * palabra. En el teléfono, el aviso que se lee entrando a la app es «En la app»
     * (no «en el portal»: eso es la página web). La distinción que importa para
     * quien elige es dónde le va a sonar.
     */
    fun nombreDelCanal(canal: String): String = when (canal) {
        "INAPP" -> "En la app"
        "WHATSAPP" -> "WhatsApp"
        "SMS" -> "SMS"
        "CORREO" -> "Correo"
        "PUSH" -> "Notificación al celular"
        else -> canal
    }
}
