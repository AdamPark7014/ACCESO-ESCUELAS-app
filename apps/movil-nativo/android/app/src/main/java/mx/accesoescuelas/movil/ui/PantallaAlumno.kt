package mx.accesoescuelas.movil.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import mx.accesoescuelas.movil.R
import mx.accesoescuelas.movil.dominio.PortadaDeLaFamilia
import mx.accesoescuelas.movil.dominio.PortadaDelMaestro
import mx.accesoescuelas.movil.dominio.RelojEscolar
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDateTime

/**
 * Inicio del alumno. QuillSlate «solo accesos» (11-12-2026): la API ya no tiene aula, tareas, calificaciones ni
 * horario, y el servidor no le da al alumno su propia asistencia (los pasos del torniquete los ve la familia). Lo único
 * que le queda es su estado de cuenta, y solo si su nivel paga él (universidad). Por eso esta pantalla es corta y
 * honesta: saluda, enseña lo que debe cuando aplica y dice qué hace la app. Espejo en iOS: `UI/PantallaAlumno.swift`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaInicioAlumno(estado: EstadoPortal, modelo: ModeloPortal) {
    val instante by produceState(Instant.now()) {
        while (true) {
            delay(60_000)
            value = Instant.now()
        }
    }
    val ahora = LocalDateTime.ofInstant(instante, RelojEscolar.zonaOSuplente(null))
    val hoy = ahora.toLocalDate()
    val finDeSemana = hoy.dayOfWeek == DayOfWeek.SATURDAY || hoy.dayOfWeek == DayOfWeek.SUNDAY
    val nombre = estado.sesion?.nombre
    val deuda = PortadaDeLaFamilia.deuda(estado.cuenta)
    val conPagos = deuda != null && !estado.pagosNoAplican

    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = {
                    Box(
                        Modifier
                            .padding(start = 12.dp, end = 4.dp)
                            .size(40.dp)
                            .background(MaterialTheme.colorScheme.primary, CircleShape)
                            .clearAndSetSemantics { },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(iniciales(nombre), color = MaterialTheme.colorScheme.onPrimary, fontWeight = FontWeight.Bold)
                    }
                },
                title = {
                    Column {
                        Text(
                            PortadaDelMaestro.fechaLarga(hoy),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            PortadaDelMaestro.saludo(ahora, nombre, finDeSemana),
                            style = MaterialTheme.typography.titleLarge,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                },
                actions = { AccionesDeCuenta(estado.cargandoCuenta, { modelo.cargarCuenta() }, { modelo.salir() }) },
            )
        },
    ) { relleno ->
        ZonaDeslizable(estado.cargandoCuenta, { modelo.cargarCuenta() }, Modifier.padding(relleno)) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Spacer(Modifier.height(0.dp))
                if (estado.cuenta == null && estado.cargandoCuenta) {
                    Box(Modifier.fillMaxWidth().padding(top = 48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                }
                estado.errorCuenta?.let { Aviso(it, MaterialTheme.colorScheme.error, alReintentar = { modelo.cargarCuenta() }) }
                if (deuda != null && !estado.pagosNoAplican) {
                    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Mosaico(
                            cifra = PortadaDeLaFamilia.pesosCortos(deuda.totalCentavos),
                            etiqueta = PortadaDeLaFamilia.textoDeuda(deuda),
                            icono = R.drawable.ic_pagos,
                            modulo = Modulo.PAGOS,
                            modifier = Modifier.weight(1f),
                        ) { modelo.irA(Pestana.PAGOS) }
                    }
                }
                if (!estado.cargandoCuenta || estado.cuenta != null || estado.pagosNoAplican) {
                    Card(Modifier.fillMaxWidth()) {
                        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.Top) {
                            Icon(
                                painterResource(R.drawable.ic_info),
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(22.dp),
                            )
                            Spacer(Modifier.width(12.dp))
                            Text(
                                if (conPagos) {
                                    "Tus entradas y salidas del plantel las consulta tu familia desde su cuenta. Aquí ves y pagas tus colegiaturas."
                                } else {
                                    "Tus entradas y salidas del plantel las consulta tu familia desde su cuenta. Los pagos de tu nivel los hace tu familia."
                                },
                                style = MaterialTheme.typography.bodyMedium,
                            )
                        }
                    }
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}
