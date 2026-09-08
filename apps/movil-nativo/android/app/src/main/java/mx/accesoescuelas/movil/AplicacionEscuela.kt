package mx.accesoescuelas.movil

import android.app.Application

/**
 * El objeto de aplicación.
 *
 * Está vacío a propósito y conviene que siga estándolo. Aquí es donde se
 * acumulan los inicializadores de terceros —analítica, informes de fallos,
 * mensajería— y cada uno de ellos suma milisegundos al arranque en frío de un
 * teléfono de gama baja, que es el que tiene la mitad de las familias.
 *
 * Nada de sesión, red ni datos se construye aquí: eso vive en
 * `ActividadPrincipal`, se pasa por constructor y así se puede probar.
 */
class AplicacionEscuela : Application()
