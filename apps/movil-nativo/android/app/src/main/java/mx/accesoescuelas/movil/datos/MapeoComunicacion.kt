package mx.accesoescuelas.movil.datos

import mx.accesoescuelas.movil.dominio.AcuseDeEnterado
import mx.accesoescuelas.movil.dominio.AdjuntoDeComunicado
import mx.accesoescuelas.movil.dominio.AutorDeComunicado
import mx.accesoescuelas.movil.dominio.BandejaDeComunicados
import mx.accesoescuelas.movil.dominio.CabeceraDeConversacion
import mx.accesoescuelas.movil.dominio.ComunicadoCompleto
import mx.accesoescuelas.movil.dominio.ComunicadoEnLista
import mx.accesoescuelas.movil.dominio.ContactoDeMensajes
import mx.accesoescuelas.movil.dominio.ListaDeContactos
import mx.accesoescuelas.movil.dominio.Contraparte
import mx.accesoescuelas.movil.dominio.ConversacionEnLista
import mx.accesoescuelas.movil.dominio.MensajeDeChat
import mx.accesoescuelas.movil.dominio.MensajeEnviado
import mx.accesoescuelas.movil.dominio.Mensajes
import mx.accesoescuelas.movil.dominio.PaginaDeConversaciones
import mx.accesoescuelas.movil.dominio.PaginaDeMensajes
import mx.accesoescuelas.movil.dominio.UltimoDeConversacion

/** De lo que dice el servidor a lo que pinta la pantalla. Sin reglas: solo forma. */

internal fun ContraparteDto.aDominio() = Contraparte(id = id, nombre = nombre.ifBlank { "Sin nombre" }, detalle = detalle)

internal fun ConversacionEnListaDto.aDominio() = ConversacionEnLista(
    id = id,
    contraparte = contraparte.aDominio(),
    ultimo = ultimo?.let { UltimoDeConversacion(it.extracto, it.creadoEn, it.mio, it.visto) },
    noLeidos = noLeidos,
)

internal fun ListaDeConversacionesDto.aDominio() = PaginaDeConversaciones(
    totalNoLeidos = totalNoLeidos,
    total = total,
    pagina = pagina,
    items = items.map { it.aDominio() },
)

internal fun ContactosDeMensajesDto.aDominio() = ListaDeContactos(
    contactos = contactos.map { ContactoDeMensajes(it.id, it.nombre.ifBlank { "Sin nombre" }, it.detalle, it.conversacionId) },
    sinCuenta = sinCuenta,
)

internal fun MensajeDto.aDominio() = MensajeDeChat(id = id, mio = mio, cuerpo = cuerpo, creadoEn = creadoEn, leidoEn = leidoEn)

internal fun ConversacionAbiertaDto.aDominio() = PaginaDeMensajes(
    cabecera = CabeceraDeConversacion(
        id = conversacion.id,
        contraparte = conversacion.contraparte.aDominio(),
        puedeEscribir = conversacion.puedeEscribir,
        motivoBloqueo = conversacion.motivoBloqueo,
        // El aviso lo manda la API; si no llegara, el mismo texto de la ley de la escuela.
        avisoEscuela = conversacion.avisoEscuela.ifBlank { Mensajes.AVISO_POR_OMISION },
    ),
    mensajes = Mensajes.ordenados(mensajes.map { it.aDominio() }),
    hayMas = hayMas,
)

internal fun RespuestaIniciarConversacion.aDominio() = MensajeEnviado(conversacionId, mensaje.aDominio())

internal fun AutorDto.aDominio() = AutorDeComunicado(nombre = nombre, etiquetaRol = etiquetaRol)

internal fun ComunicadoEnListaDto.aDominio() = ComunicadoEnLista(
    id = id,
    titulo = titulo,
    extracto = extracto,
    autor = autor.aDominio(),
    creadoEn = creadoEn,
    pideConfirmacion = pideConfirmacion,
    leidoEn = leidoEn,
    enteradoEn = enteradoEn,
    adjuntos = adjuntos,
)

internal fun BandejaDeComunicadosDto.aDominio() = BandejaDeComunicados(
    total = total,
    sinLeer = sinLeer,
    porConfirmar = porConfirmar,
    pagina = pagina,
    items = items.map { it.aDominio() },
)

internal fun ComunicadoDto.aDominio() = ComunicadoCompleto(
    id = id,
    titulo = titulo,
    cuerpo = cuerpo,
    autor = autor.aDominio(),
    creadoEn = creadoEn,
    pideConfirmacion = pideConfirmacion,
    destinos = destinos,
    adjuntos = adjuntos.map { AdjuntoDeComunicado(it.id, it.nombre, it.tipo, it.bytes) },
    leidoEn = leidoEn,
    enteradoEn = enteradoEn,
)

internal fun AcuseDto.aDominio() = AcuseDeEnterado(leidoEn = leidoEn, enteradoEn = enteradoEn)
