# Verificación de la oleada de interfaz

**Fecha:** 2026-09-04 · **Agente:** claude-code (coordinador)

Este documento existe para que nadie vuelva a comprobar lo que ya está
comprobado, y para que quede claro **qué se verificó contra datos reales** y qué
sigue siendo una afirmación sin respaldo.

Regla que se siguió: *un agente que dice «funciona» no es evidencia.* Todo lo de
abajo lo reprodujo el coordinador por su cuenta, con SQL contra la base o con
peticiones a la API levantada, no leyendo el reporte del agente.

## Entorno de la verificación

Docker seguía caído (`com.docker.service` detenido, arrancarlo pide elevación),
así que se levantó un clúster PostgreSQL 17 desechable en el puerto **55444**,
base `acceso_verify`, con el sembrado completo. No es la base de Docker de Adam:
la migración `20260904140000_marca_colegio` **sigue sin aplicarse allí**.

Contenido del sembrado: 202 alumnos, 194 activos, 10 grupos, 39 cursos,
23,047 eventos de acceso, 228 marcajes de asistencia hoy, 201 cargos,
4 solicitudes ARCO en distintos puntos del reloj.

## 1. La hora de México, comprobada en la ventana donde fallaba

El fallo original: el panel calculaba «hoy» en UTC, así que a partir de las 18:00
de México el sistema ya había cambiado de día y el director veía **cero
marcajes** con la escuela todavía abierta.

La verificación se hizo a las **19:48 hora de México, que ya son las 01:48 del 5
de septiembre en UTC** — exactamente la ventana del fallo:

| | marcajes |
|---|---|
| Hoy en México (4 sep) | **228** |
| Hoy en UTC (5 sep) | **0** |
| Lo que responde `GET /resumen` | **228** ✅ |

El panel coincide con la base al marcaje. Con la lógica anterior habría dicho
cero.

Nota para quien lea el código: `marcajesHoy` cuenta `AsistenciaMarcaje` (228), no
`EventoAcceso` (229 hoy). Son tablas distintas y las dos cifras son correctas; no
es un desajuste.

## 2. El reloj ARCO, verificado expediente por expediente

Los cuatro plazos que sirve `GET /tenants/:id/privacidad/arco`, recalculados a
mano en días hábiles según el art. 2 fr. VIII y el art. 31:

| Tipo | Recibida | Vence | En riesgo | Comprobación |
|---|---|---|---|---|
| ACCESO | 2026-09-02 | 2026-09-30 | no | 20 hábiles desde el miércoles 2 ✅ |
| RECTIFICACIÓN | 2026-08-10 | 2026-09-07 | **sí** | vence en 1 día hábil ✅ |
| OPOSICIÓN | 2026-08-03 | 2026-09-28 | no | con prórroga: 20 + 20 hábiles ✅ |
| CANCELACIÓN | 2026-07-06 | 2026-08-03 | **no** | ejecutada el 05-ago ✅ |

La última fila es la que importa: venció hace un mes y **no** sale en riesgo,
porque `ejecutadaEn` la saca del reloj. Antes de la corrección de este turno,
una solicitud ya cumplida seguía marcada como urgente para siempre y el tablero
del colegio se llenaba de alarmas que nadie tenía que atender.

Se comprobó además que la corrección está **cableada** y no solo declarada:
`privacidad.service.ts:60` pasa `ejecutadaEn` al motor. Un campo añadido al
dominio que el servicio no alimenta no arregla nada.

## 3. El dinero cuadra con la base

`GET /cobranza/cargos` contra `select ... from "CargoPlataforma"`:

| | Cargos | Importe |
|---|---|---|
| Pagado | 76 | $22,800 |
| Pendiente | 77 | $23,100 |
| Vencido | 24 | $7,200 |
| Condonado | 24 | $7,200 |
| **Emitido** | **201** | **$60,300** |

Por cobrar de verdad (pendiente + vencido): **$30,300**. Avance de cobranza
43 %.

Un detalle de criterio que vale la pena conservar: `totalizar()` **deja lo
condonado fuera del denominador** del avance. Contar las becas como fallo de
cobranza castigaría al colegio por darlas, y contarlas como cobrado sería
mentir. Está documentado en `app/cobranza/_piezas/dinero.ts`.

## 4. Los indicadores de acceso salen de la base, no del aire

Los cuatro números de `/acceso`, reproducidos con SQL independiente:

| Indicador | Pantalla | SQL |
|---|---|---|
| Rostro al día | 146 | 146 ✅ |
| Sin autorización del tutor | 30 | 30 ✅ |
| Rostro pendiente de renovar | 18 | 18 ✅ |
| Alumnos activos | 194 | 194 ✅ |

## 5. La N+1 de consentimientos, muerta

El diagnóstico decía que `/acceso` pedía el consentimiento **por alumno**: 202
peticiones contra un techo de 120 por minuto. Contadas en el panel de red del
navegador al cargar la pantalla nueva:

```
GET /alumnos
GET /reenrolamiento-pendiente
GET /niveles-acceso
GET /plataforma/sitios
GET /plataforma/salud-puertas
```

**Cinco.** (En desarrollo se ven duplicadas por el doble montaje de React en
modo estricto; en producción no ocurre.)

Cómo se logró, y por qué es honesto: la lista se pinta con el espejo que el
servidor ya mantiene en `Persona` y que **viene gratis** en `GET /alumnos`. La
pantalla no finge que ese espejo sea el veredicto legal — la columna se titula
«según el registro del colegio», el veredicto de verdad se pide solo para el
alumno que se va a enrolar, y la decisión final la sigue tomando el 403 del
servidor.

## 6. Un papá ve lo de sus hijos y nada más

Fuga identificada en el diagnóstico: `grupos`, `cursos` y `calendario` devolvían
el plantel entero a un tutor. Comprobado con dos sesiones reales:

| Endpoint | TUTOR | DIRECTOR |
|---|---|---|
| `alumnos` | **403** | 202 |
| `cobranza/cargos` | **1** | 201 |
| `grupos` | **2** | 10 |
| `cursos` | **8** | 39 |
| `calendario` | 17 | 22 |
| `privacidad/arco` | 0 | 4 |

Un tutor ve un cargo, dos grupos y ocho cursos: el mundo de sus dos hijos.

## Lo que NO está verificado y no hay que dar por bueno

- **Nada de esto se ha probado contra hardware Hikvision real.** No hay AK/SK de
  producción. Todo el camino a HCT sigue siendo teórico.
- **El motor de acceso no lo llama nadie en producción.**
  `evaluarAccesoEscolar` tiene sus pruebas en verde y cero llamadas fuera de
  ellas. La clasificación entrada/retardo, el anti-passback y la caducidad del
  rostro por ciclo son, hoy, código muerto en el flujo real.
- **El retardo no se guarda en ninguna parte.** `AsistenciaMarcaje` almacena
  cuándo, en qué sentido y si tuvo éxito; no hay columna de clasificación ni
  existe `JornadaEscolar` en el esquema. La pantalla de asistencia lo calcula en
  el navegador con una hora límite editable **y lo dice en pantalla**, que es lo
  correcto mientras el backend no lo resuelva.
- **Casi nada pagina.** `alumnos` devuelve 202 y `cargos` 201 en una sola
  respuesta. Con mil alumnos esto se cae.
- **La prueba con niños reales sigue pendiente** (ADR-0006). Nadie ha medido la
  tasa de acierto en preescolar.
