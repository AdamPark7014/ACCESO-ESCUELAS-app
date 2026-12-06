package mx.accesoescuelas.movil.dominio

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.time.Instant
import java.time.ZoneId

/**
 * La misma respuesta que la web y que iOS, caso por caso.
 *
 * `DiaDelHijoTest` prueba que este espejo hace lo correcto. Esta prueba es
 * otra cosa: comprueba que hace **lo mismo que los otros dos**, leyendo la
 * tabla neutra `scripts/paridad/casos-dia-del-hijo.json`, que es la misma que
 * ejecuta `npm run paridad:movil` contra la web y la misma que carga el
 * `XCTestCase` de iOS.
 *
 * Sin esto, del espejo de Kotlin solo se comprueba el vocabulario que declara
 * —que existan `PUNTUAL`, `RETARDO`, `SIN_JUZGAR`— y no lo que decide. Es la
 * diferencia entre «parece que dice lo mismo» y «dice lo mismo», y es
 * exactamente el hueco por el que a NEXARA se le separaron sus dos espejos:
 * 1 170 líneas copiadas a mano y nada que las comparase.
 *
 * ── Por qué se lee un archivo y no se copian los casos aquí ──
 *
 * Porque copiarlos sería el mismo error otra vez, un nivel más abajo. La tabla
 * tiene un solo dueño; si alguien añade un caso, las tres plataformas lo
 * heredan o fallan.
 *
 * El directorio de trabajo de una prueba de Gradle es el del módulo
 * (`apps/movil-nativo/android/app`), de ahí los cuatro saltos hacia arriba.
 * Si la tabla no está donde se espera, la prueba **falla** en vez de pasar en
 * silencio: un verificador que se salta a sí mismo cuando no encuentra sus
 * datos es peor que ninguno.
 */
class ParidadDiaDelHijoTest {

    private val tabla: JSONObject by lazy {
        val archivo = File("../../../../scripts/paridad/casos-dia-del-hijo.json")
        check(archivo.exists()) {
            "No encuentro la tabla de paridad en ${archivo.canonicalPath}. " +
                "Si se movió, hay que corregir esta ruta y la del verificador de Node."
        }
        JSONObject(archivo.readText(Charsets.UTF_8))
    }

    @Test
    fun `los dieciseis casos de la tabla dan lo mismo en Kotlin`() {
        val casos = tabla.getJSONArray("casos")
        check(casos.length() > 0) { "La tabla de paridad está vacía." }

        val separados = mutableListOf<String>()

        for (i in 0 until casos.length()) {
            val caso = casos.getJSONObject(i)
            val id = caso.getString("id")
            val entrada = caso.getJSONObject("entrada")
            val esperado = caso.getJSONObject("esperado")

            val marcajes = entrada.getJSONArray("marcajes").let { arr ->
                (0 until arr.length()).map { j ->
                    val m = arr.getJSONObject(j)
                    MarcajeDelDia(
                        alumnoId = m.getString("alumnoId"),
                        ocurrioEn = m.getString("ocurrioEn"),
                        sentido = m.getString("sentido"),
                        clasificacion = m.optString("clasificacion", null),
                        origen = m.optString("origen", null),
                    )
                }
            }

            val obtenido = DiaDelHijo.estado(
                marcajes = marcajes,
                cierreHhMm = entrada.optString("cierreHhMm", null),
                zona = ZoneId.of(entrada.getString("zona")),
                ahora = Instant.parse(entrada.getString("ahora")),
            )

            val estadoObtenido = nombreDe(obtenido)
            val estadoEsperado = esperado.getString("estado")
            if (estadoObtenido != estadoEsperado) {
                separados += "$id: la tabla dice $estadoEsperado y Kotlin dice $estadoObtenido"
                continue
            }

            if (obtenido is EstadoDelDia.Entro) {
                val puntualidadEsperada = esperado.getString("puntualidad")
                if (obtenido.puntualidad.name != puntualidadEsperada) {
                    separados += "$id: la tabla dice $puntualidadEsperada y Kotlin dice " +
                        obtenido.puntualidad.name
                }
                // `muestraHora` es la regla del marcaje a mano: consta que vino,
                // no a qué hora. Se compara aparte porque es la que más veces
                // se ha roto sola.
                val muestraEsperado = esperado.getBoolean("muestraHora")
                val muestraObtenido = obtenido.horaObservada && obtenido.hora != null
                if (muestraObtenido != muestraEsperado) {
                    separados += "$id: la tabla dice muestraHora=$muestraEsperado y Kotlin " +
                        "dice $muestraObtenido"
                }
            }
        }

        assertEquals(
            "Kotlin se separó de la tabla de paridad:\n  " + separados.joinToString("\n  "),
            emptyList<String>(),
            separados,
        )
    }

    /** El nombre que usa la tabla para cada estado. */
    private fun nombreDe(e: EstadoDelDia): String = when (e) {
        is EstadoDelDia.Entro -> "ENTRO"
        is EstadoDelDia.SoloSalida -> "SOLO_SALIDA"
        is EstadoDelDia.Esperando -> "ESPERANDO"
        is EstadoDelDia.SinEntrada -> "SIN_ENTRADA"
        is EstadoDelDia.FinDeSemana -> "FIN_DE_SEMANA"
    }
}
