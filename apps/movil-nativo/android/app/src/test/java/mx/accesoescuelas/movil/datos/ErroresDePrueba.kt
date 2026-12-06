package mx.accesoescuelas.movil.datos

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import retrofit2.HttpException
import retrofit2.Response

/** Un error HTTP como el que lanza Retrofit, con el cuerpo que manda Nest (`{"message": "…"}`). */
fun errorHttp(codigo: Int, mensaje: String): HttpException =
    HttpException(Response.error<Any>(codigo, """{"message":"$mensaje"}""".toResponseBody("application/json".toMediaType())))
