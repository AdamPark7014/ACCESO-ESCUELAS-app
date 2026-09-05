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

> **Leído el 5 de septiembre: tres de estos ya no son ciertos.** El motor de
> acceso sí tiene llamador, el retardo sí se guarda y las listas grandes sí
> paginan. Se resolvieron en la segunda ronda, más abajo. La lista se deja tal
> como estaba porque es el estado que se verificó ese día, no una lista viva.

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

---

# Segunda ronda — backend (2026-09-05)

Cuatro agentes en paralelo: jornada y motor de acceso, cuentas de familia y
padrón, cobranza, y la hora del plantel en la web. Mismo criterio: lo de abajo
lo reprodujo el coordinador, no es el reporte del agente.

## 7. El motor de acceso ya clasifica, y la clasificación cuadra

`evaluarAccesoEscolar` pasó de **cero llamadores en producción** a decidir cada
marcaje. Antes, el retardo lo calculaba el navegador con una hora que el
usuario podía mover.

Comprobación cruzada del 2026-09-04 en la base del agente, comparando fila por
fila lo que escribió el motor contra mi propia consulta SQL (hora local del
plantel frente al `entradaHasta` del nivel):

| | Mi cálculo | El motor |
|---|---|---|
| ENTRADA | 116 | 116 |
| RETARDO | 72 | 72 |
| SALIDA | 40 | 40 |

**Cero desacuerdos.**

### Una trampa de SQL que me tragué primero

Mi consulta inicial daba 188 retardos en vez de 72, y el error era mío.
`AsistenciaMarcaje.ocurrioEn` es `timestamp without time zone` con UTC dentro
—así lo mapea Prisma—, así que `ocurrioEn AT TIME ZONE 'America/Mexico_City'`
**no convierte nada**: interpreta el valor como si ya fuera hora de México. Las
entradas salían a las 13:00 en vez de a las 07:00 y todo el mundo llegaba tarde.

La forma correcta es doble: `(ocurrioEn AT TIME ZONE 'UTC') AT TIME ZONE
'America/Mexico_City'`. Queda escrito aquí porque el siguiente que audite estas
cifras va a escribir la consulta mal exactamente igual.

## 8. Un tutor que ya existía puede entrar por fin al portal

231 de 232 adultos no tenían forma de acceder: crear tutor y crear cuenta eran
la misma operación, y no había camino para el que ya estaba dado de alta.

Verificado con una cuenta real (**Adriana Sánchez Hernández**, tres hijos):

| | Lo que ve |
|---|---|
| `resumen` | `alumnos: 3` (no 202) |
| Sus hijos | Mateo 1ºSecA, Citlali 3ºSecB, Maximiliano 5ºPrimA |
| `alumnos` · `familias` · `usuarios` | **403** en los tres |

Y lo que no se escapa: la contraseña llega en el cuerpo, se guarda con bcrypt
—hash de 60 caracteres, prefijo `$2a$`— y **ninguna respuesta la devuelve**. La
selección de usuario es una lista blanca explícita sin `passwordHash`, y el
saneador de bitácora tapa el campo por nombre.

## 9. El cobro ya no se salda solo

Lo que había, reproducido en vivo antes de tocarlo: **ADMIN pidiendo pagar con
tarjeta en un colegio sin llaves de Stripe → HTTP 201 y el cargo de $300 a
PAGADO**, indistinguible de un cobro real. Y eso es el estado de todo colegio
recién instalado.

Los cinco intentos, contra el código nuevo:

| Quién y qué pide | Antes | Ahora |
|---|---|---|
| ADMIN, tarjeta sin llaves | 201 y PAGADO | **503** |
| ADMIN, simulación sin motivo | 201 | **400** |
| ADMIN, simulación con motivo corto | 201 | **400** |
| TUTOR, simulación | 201 y PAGADO | **403** |
| TUTOR, cuerpo vacío | 201 y PAGADO | **503** |

El cargo siguió **PENDIENTE** después de los cinco.

### El hallazgo más fino: OXXO

`checkout.session.completed` se daba por cobrado. Con OXXO —que es como paga
media plaza en México— esa sesión se completa **cuando se imprime el vale**,
con `payment_status: unpaid`. Se estaban saldando cargos contra vales que nadie
había pagado todavía.

También quedaron cerrados: firma de Stripe sin ventana temporal (una firma
capturada servía para siempre), cobro duplicado que pisaba el pago anterior y
hacía desaparecer $300, pago aplicado sobre un cargo ya condonado, y avisos que
no comprobaban el importe (uno de $1 saldaba un cargo de $300).

## 10. El aviso de privacidad, legible por fin

Ver la sección de la primera ronda: el documento existía, se le sellaba la
huella a cada firma y **no había endpoint que lo devolviera**. Ahora:

- Un TUTOR lo lee desde el portal, con versión, fecha y huella.
- Publicar una versión nueva exige confirmación explícita, y sin ella el
  servidor responde con las cifras: **201 menores, 630 firmas**.
- Publicar **no** deja a nadie fuera del torniquete. Comprobado que el paso se
  decide con otro dato.

## Lo que sigue sin verificar

- **Nada contra hardware Hikvision real, ni contra Stripe o Mercado Pago
  reales.** No hay credenciales de ninguno de los tres. El camino de pasarela
  —crear la sesión, devolver el enlace de cobro— no se ha ejecutado nunca.
- **No hay reconciliación de pagos.** Si un aviso de cobro se pierde del todo,
  el cargo se queda pendiente con el dinero ya cobrado y nadie lo nota.
- **El aviso de privacidad sembrado tiene 173 caracteres.** Es un marcador de
  posición, no un aviso.
- El anti-passback lógico queda apagado de fábrica: cableado y probado, pero
  encenderlo cambia las cuentas de presentes y esa decisión es del colegio.
