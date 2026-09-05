# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-05 (oleada de backend / claude-code)

## Hecho en este turno

Cuatro agentes en paralelo sobre la API y la web, con **una base de datos por
agente** para que las migraciones no se pisaran, más el trabajo de coordinación
y verificación.

### Lo que construyeron los agentes

**El motor de acceso ya tiene llamador.** `evaluarAccesoEscolar` estaba probado
y no lo invocaba nadie: entrada contra retardo, anti-passback y caducidad del
rostro eran código muerto. Ahora `AsistenciaProyeccionService` lo llama por cada
paso. Modelo `JornadaEscolar` (por tenant y nivel, no por ciclo — razonado en el
propio modelo) y `AsistenciaMarcaje.clasificacion` nullable, donde `NULL` («nunca
pasó por el motor») no es lo mismo que `NINGUNA` («clasificado y no cuenta»).
Migración **`20260905065639_jornada_escolar_y_clasificacion_de_paso`**, aditiva.

**Un tutor que ya existía puede entrar al portal.** Era el hueco más caro:
231 de 232 adultos sin acceso, y crear tutor y crear cuenta eran la misma
operación. Ocho endpoints nuevos en `familias.controller` y `escuela.controller`:
abrir, reponer y revocar portal; corregir familia, tutor, alumno y la relación;
desvincular. Bajas lógicas salvo la relación tutor–alumno, que sí se borra
porque es la autorización viva que se consulta en cada petición. Paginación
opcional en `/alumnos` y `/familias`, compatible hacia atrás.

**El cobro dejó de saldarse solo.** Ayer cerré la puerta del tutor; quedaba la
del personal y era la grave. Reproducido en vivo: **ADMIN pidiendo tarjeta en un
colegio sin llaves de Stripe → 201 y el cargo a PAGADO**, indistinguible de un
cobro real, en el estado en que está todo colegio recién instalado. Ahora es 503
para todos; la simulación se pide por su nombre, la enciende `PAGOS_SIMULACION`,
no existe en producción, exige motivo de 8 caracteres y deja rastro propio.
Cuatro fallos más de webhook, entre ellos el mejor hallazgo del turno: **con OXXO
la sesión de Stripe se completa al imprimir el vale**, con `payment_status:
unpaid`, y se estaban dando por cobrados cargos que nadie había pagado.

**La hora del plantel en las nueve pantallas de gestión.** Formateaban con la
zona del navegador. Nueve formateadores propios borrados; `grep` de `toLocale*`
en esas nueve: cero. De paso, tres fallos de exactitud en el conteo de días
(«faltan 1 día» para una tarea que vence esta noche) y eventos de calendario
puestos en la casilla equivocada.

### Lo que hice yo

- **El aviso de privacidad no se podía leer.** Existía en la base, se le sellaba
  la huella a cada firma (ADR-0005) y ningún endpoint lo devolvía: un papá
  firmaba un documento que la plataforma guardaba y no le enseñaba. Tres rutas
  nuevas (`aviso-vigente`, `aviso/impacto`, `POST aviso`) y el enlace en el
  portal, donde se firma. Publicar exige confirmación explícita porque **deja
  sin efecto todas las autorizaciones**: sin ella, 409 con las cifras.
- **Borré `puedeUsarAccesoFacial`**, un alias sin llamadores que prometía
  decidir el acceso y devolvía el veredicto de enrolar. Si alguien lo hubiera
  cableado, publicar un aviso nuevo dejaba a todos los niños en la banqueta.
- **El panel repetía el fallo histórico.** `esHoy()` comparaba «en el reloj de
  quien mira la pantalla». Es la misma pantalla del fallo de las 18:00.
- Espejé en `permisos.ts` las capacidades nuevas: un DOCENTE y una RECEPCION
  veían botones de alta en Familias que el servidor contestaba con 403.
- **15 etiquetas nuevas de bitácora** y tres reglas de gravedad. Las 67 claves
  de la pantalla casan hoy con una acción real de la API, comprobado en los dos
  sentidos.
- Corregí cinco comentarios que describían como vigente un comportamiento ya
  muerto. Es el mismo tipo de trampa que la semana pasada engañó a un agente y
  me reportó un defecto ya corregido.

### Verificado por mí, no por los agentes

Todo en `docs/VERIFICACION-OLEADA-UIUX.md`, segunda ronda. Lo esencial:

- **La clasificación cuadra fila por fila**: 116 entradas / 72 retardos / 40
  salidas, mi SQL contra la columna del motor, **cero desacuerdos**.
- **Adriana Sánchez Hernández**, cuenta de portal nueva: ve sus 3 hijos, 403 en
  padrón, familias y usuarios, y su resumen dice 3 alumnos, no 202. La
  contraseña no sale en ninguna respuesta.
- **Los cinco intentos contra el cobro**: 503, 400, 400, 403, 503. El cargo
  siguió PENDIENTE.
- **La zona horaria, con el entorno de verdad**: el mismo instante visto desde
  México, Madrid, Tokio, Honolulu y Kiritimati. El equipo dice **tres días de
  calendario distintos**; el plantel dice siempre «4 de septiembre, 7:30 p.m.».

- Pruebas: **346** en Jest (38 suites, línea base del turno 215) + 37 diseño +
  23 dominio + 7. Typecheck limpio en los siete espacios.

## A medias - CUIDADO

- **Docker sigue caído.** `Start-Service com.docker.service` desde consola de
  administrador. En la base de Docker faltan **dos** migraciones:
  `20260904140000_marca_colegio` y `20260905065639_jornada_...`. Se aplican con
  `npm run local:setup`.
- Todo se verificó contra un clúster desechable en el **55444**, con una base
  por agente (`acceso_verify`, `acceso_b1`, `acceso_b2`, `acceso_b4`). Se apaga
  al cerrar.
- **`dist-coord/` es mío y está ignorado.** Compilación aislada para tener una
  API estable mientras varios agentes editan el mismo árbol; no se commitea.
- **El aviso de privacidad sembrado tiene 173 caracteres.** Es un marcador, no
  un aviso. Un colegio real publica el suyo, y `POST aviso` exige 200 mínimo.
- **`lib/reloj.ts` fija CDMX para todos.** Un plantel de Tijuana vería la hora
  de la capital en toda la plataforma **menos en la caseta**, que a propósito
  usa el reloj del equipo porque el operador está físicamente en la puerta. La
  contradicción es sana hoy y deja de serlo cuando haya un colegio fuera de
  UTC-6: hace falta que la API publique la zona del inquilino.
- **El anti-passback lógico está apagado de fábrica** (0). Cableado y probado;
  encenderlo cambia las cuentas de presentes y esa decisión es del colegio.
- HCT sin AK/SK reales; `JWT_SECRET` sigue en el valor de ejemplo.

## Siguiente paso

1. **Consumir en la web lo que la API ya publica.** Es el desfase más grande
   ahora mismo: `GET /jornada` (la asistencia puede dejar de calcular el retardo
   en el navegador y quitar el aviso de `pantalla.tsx:753`), los ocho endpoints
   de familia, y la paginación con `totales` en cobranza y padrón.
2. **Falta una columna para el pago simulado.** `CargoPlataforma` no distingue
   un pago simulado de uno real sin unir con `PagoIntento`: hoy es una
   deducción, no un hecho de la fila. Lo mínimo, en paralelo a los tres de
   condonación: `pagoSimulado Boolean @default(false)`, `motivoPago String?`,
   `registradoPorId String?`.
3. **No hay reconciliación de pagos.** Si un aviso de cobro se pierde del todo,
   el cargo se queda pendiente con el dinero ya cobrado y nadie lo nota. Hace
   falta un trabajo periódico que pregunte a Stripe por los intentos viejos.
4. **`cobro-duplicado` y `cargo-condonado` solo dejan un renglón en bitácora.**
   Nadie mira la bitácora sola: falta un aviso de «hay 3 cobros que devolver».
5. **`Persona.consintioBiometricos` se queda obsoleto al desvincular** al único
   tutor con facultad. Hoy no lo lee nadie en la API, pero está exportado y una
   pantalla podría afirmar «consintió» de un menor cuyo tutor ya no lo es.
6. Cuenta HCT México + cotización SYSCOM con el SKU correcto (trípode
   DS-K3G411LXR). Preguntar si la licencia por puerta libera el tope de 100
   personas.

## No tocar

- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010). Ni «para probar».
- Los plazos ARCO son hábiles: no volver a naturales sin leer el art. 2 fr. VIII.
- **El semáforo de acceso no es marca.** Vive en `dominio.css` y no deriva de
  `--marca-*`. Hay prueba con marca hostil que lo vigila.
- **El escudo del colegio se pinta con `<img>`, nunca inyectando el SVG.**
- **Ninguna ruta de cobro puede acabar en DEMO para un TUTOR**, y la simulación
  no existe en producción ni con la variable puesta. Hay pruebas que lo sujetan.
- **No reintroduzcas `puedeUsarAccesoFacial`.** Está explicado en su lugar.
- **La bitácora nombra las acciones de dos maneras y las dos son correctas.**
  Veinticuatro llevan nombre a mano con `@Auditar('...')` —con guiones— y el
  resto las compone el interceptor como `controlador.metodo`, en camello. Un
  agente creyó que los guiones eran un error, los "corrigió" a camello, y la
  acción perdió la etiqueta **y la gravedad**. Antes de tocar una clave:
  `grep -rn "@Auditar('" apps/api`.
- **Al auditar horas con SQL**: `ocurrioEn` es `timestamp without time zone` con
  UTC dentro. `AT TIME ZONE 'America/Mexico_City'` a secas **no convierte
  nada**. La forma correcta es doble: `(x AT TIME ZONE 'UTC') AT TIME ZONE
  'America/Mexico_City'`. Con la mala, todo el mundo llega tarde.
