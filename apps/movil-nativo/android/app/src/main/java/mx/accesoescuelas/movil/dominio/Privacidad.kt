package mx.accesoescuelas.movil.dominio

/**
 * Privacidad y entrar con la cara.
 *
 * Lo que sale de `GET /privacidad/aviso-vigente` y `GET|POST /familia/consentimientos` (y `…/:id/revocar`). La app no
 * guarda ninguna foto: dar de alta la cara ocurre en el equipo del torniquete. Aquí solo se firma —o se retira— el
 * permiso. Espejo en iOS: `Dominio/Privacidad.swift` y la web, `familia/_piezas/consentimientos.tsx`.
 *
 * ── «Autorizado» se dice por quien pregunta ──
 *
 * La lista solo trae los permisos de **este** tutor. Que no aparezca uno no quiere decir que el niño no esté
 * autorizado —otro tutor pudo firmar—, así que el texto dice «no lo has autorizado tú», nunca «no está autorizado».
 */

/** El aviso de privacidad vigente del plantel. `GET /privacidad/aviso-vigente`; 404 = el plantel no ha publicado uno. */
data class AvisoDePrivacidad(
    val version: String,
    val hash: String,
    val cuerpo: String,
    val publicadoEn: String?,
)

/** Un permiso firmado (o retirado) por este tutor. `GET /familia/consentimientos`. */
data class PermisoFirmado(
    val id: String,
    val alumnoId: String,
    /** `FACIAL_BIOMETRICO`… Solo el facial importa en este producto. */
    val proposito: String,
    /** `OTORGADO` o `REVOCADO`. */
    val estado: String,
    /** El hash del aviso que se leyó al firmar. */
    val avisoHash: String?,
    val otorgadoEn: String?,
    val revocadoEn: String?,
)

/** Lo que se sabe de privacidad: el aviso vigente (o `null`, no hay) y los permisos de este tutor. */
data class PrivacidadDeLaFamilia(
    val aviso: AvisoDePrivacidad?,
    val permisos: List<PermisoFirmado>,
)

/** Cómo está la cara de un hijo, para este tutor. */
enum class EstadoDelRostro {
    /** Firmado sobre el aviso vigente. */
    AUTORIZADO,

    /** Firmado, pero sobre una versión anterior del aviso: hay que volver a firmar. */
    VERSION_ANTERIOR,

    /** Lo firmó y lo retiró. */
    RETIRADO,

    /** Este tutor no lo ha firmado. */
    SIN_AUTORIZAR,

    /** Este tutor no puede firmar por él (la abuela que recoge, el tío autorizado). */
    NO_TE_CORRESPONDE,

    /** El plantel no ha publicado su aviso de privacidad: no hay qué firmar todavía. */
    SIN_AVISO,
}

object Privacidad {

    const val PROPOSITO_ROSTRO = "FACIAL_BIOMETRICO"
    const val OTORGADO = "OTORGADO"
    const val REVOCADO = "REVOCADO"

    private fun delRostro(alumnoId: String, permisos: List<PermisoFirmado>) =
        permisos.filter { it.alumnoId == alumnoId && it.proposito == PROPOSITO_ROSTRO }

    fun estadoDelRostro(hijo: HijoDelPortal, permisos: List<PermisoFirmado>, avisoVigenteHash: String?): EstadoDelRostro {
        val suyos = delRostro(hijo.id, permisos)
        val otorgados = suyos.filter { it.estado == OTORGADO }
        return when {
            otorgados.any { avisoVigenteHash != null && it.avisoHash == avisoVigenteHash } -> EstadoDelRostro.AUTORIZADO
            otorgados.isNotEmpty() -> EstadoDelRostro.VERSION_ANTERIOR
            suyos.any { it.estado == REVOCADO } -> when {
                !hijo.puedeConsentir -> EstadoDelRostro.NO_TE_CORRESPONDE
                avisoVigenteHash == null -> EstadoDelRostro.SIN_AVISO
                else -> EstadoDelRostro.RETIRADO
            }
            !hijo.puedeConsentir -> EstadoDelRostro.NO_TE_CORRESPONDE
            avisoVigenteHash == null -> EstadoDelRostro.SIN_AVISO
            else -> EstadoDelRostro.SIN_AUTORIZAR
        }
    }

    /** Si se ofrece «Autorizar»: no hay permiso vigente, o es de una versión vieja del aviso, y este tutor puede firmar. */
    fun puedeAutorizar(estado: EstadoDelRostro): Boolean =
        estado == EstadoDelRostro.SIN_AUTORIZAR || estado == EstadoDelRostro.RETIRADO ||
            estado == EstadoDelRostro.VERSION_ANTERIOR

    /** Si se ofrece «Retirar»: hay algo firmado que retirar. */
    fun puedeRetirar(estado: EstadoDelRostro): Boolean =
        estado == EstadoDelRostro.AUTORIZADO || estado == EstadoDelRostro.VERSION_ANTERIOR

    /**
     * Todos los permisos de cara de ese hijo que siguen en pie. Retirar uno solo no basta: firmar de nuevo crea una
     * fila nueva sin revocar las viejas, y el servidor solo apaga el permiso de cara cuando ya no queda ninguna.
     */
    fun idsPorRetirar(alumnoId: String, permisos: List<PermisoFirmado>): List<String> =
        delRostro(alumnoId, permisos).filter { it.estado == OTORGADO }.map { it.id }

    fun titulo(estado: EstadoDelRostro): String = when (estado) {
        EstadoDelRostro.AUTORIZADO -> "Entra con la cara"
        EstadoDelRostro.VERSION_ANTERIOR -> "Vuelve a autorizar"
        EstadoDelRostro.RETIRADO -> "Retiraste el permiso"
        EstadoDelRostro.SIN_AUTORIZAR -> "No lo has autorizado tú"
        EstadoDelRostro.NO_TE_CORRESPONDE -> "No te corresponde firmar"
        EstadoDelRostro.SIN_AVISO -> "Aún no hay aviso de privacidad"
    }

    fun detalle(estado: EstadoDelRostro, nombre: String): String = when (estado) {
        EstadoDelRostro.AUTORIZADO ->
            "Autorizaste que $nombre entre con la cara. Puedes retirar el permiso cuando quieras."
        EstadoDelRostro.VERSION_ANTERIOR ->
            "Lo autorizaste con una versión anterior del aviso de privacidad. Léelo y vuelve a autorizar."
        EstadoDelRostro.RETIRADO ->
            "$nombre entra con su credencial. Puedes volver a autorizarlo cuando quieras."
        EstadoDelRostro.SIN_AUTORIZAR ->
            "Si lo autorizas, $nombre podrá entrar con la cara. Si otro tutor ya lo firmó, no tienes que hacer nada."
        EstadoDelRostro.NO_TE_CORRESPONDE ->
            "Solo quien firmó la inscripción puede autorizarlo. Habla con el colegio si hace falta."
        EstadoDelRostro.SIN_AVISO ->
            "El colegio todavía no publica su aviso de privacidad, y sin él no se puede autorizar nada."
    }

    fun preguntaDeAutorizar(nombre: String) = "¿Autorizas que $nombre entre con la cara?"

    fun explicacionDeAutorizar(nombre: String) =
        "La cara de $nombre se dará de alta en el equipo del torniquete. En esta app no se guarda ninguna foto suya. " +
            "Puedes retirar este permiso cuando quieras."

    fun preguntaDeRetirar(nombre: String) = "¿Retirar «Entrar con la cara»?"

    fun explicacionDeRetirar(nombre: String) =
        "$nombre dejará de poder entrar con la cara y tendrá que pasar con su credencial. " +
            "Puedes volver a autorizarlo cuando quieras."

    const val NOTA_SIN_FOTOS =
        "El colegio no guarda fotos de tus hijos en esta app. La cara se da de alta en el equipo de la puerta, y solo " +
            "si tú lo autorizas."
}
