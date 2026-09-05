# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-05 (la web consume la API, y cuatro fallos de exactitud / claude-code)

## Hecho en este turno

Cuatro agentes de interfaz consumiendo lo que la API ya publicaba y nadie
usaba, más correcciones mías de exactitud. Cada agente con **su base y su API**
levantada por mí desde una compilación aislada: los agentes no tocaron
`apps/api`, así que no hubo recompilaciones cruzadas.

### Lo que entregaron los agentes

- **Jornada y asistencia.** La pantalla dejó de calcular el retardo en el
  navegador: lee `clasificacion` del marcaje. Pantalla nueva en
  `/asistencia/jornada` para ver y cambiar el horario por nivel, con
  reclasificación del histórico (contar → confirmar → deshacer). Regla que
  descubrió probando: **solo el motor puede decir que un paso no cuenta**;
  `null` (nunca juzgado) y `NINGUNA` (juzgado y descartado) no son lo mismo.
- **Familias y padrón.** Acceso al portal para los 231 tutores sin cuenta, con
  vista «por adulto», corrección y desvinculación con confirmaciones que dicen
  qué sobrevive, y paginación real en las dos pantallas. La contraseña se
  dicta: es sugerida legible por teléfono, se tapa sola a los 90 s y **no** va
  a una URL ni a un `mailto:` — esta plataforma no manda correo y decirlo es
  parte del flujo.
- **Cobranza.** Indicadores desde `totales` del servidor, no de sumar la página.
  El pago simulado se ve: «Cobrado» pasa a ámbar y aparece **«En caja de
  verdad»** con la resta hecha, solo si hay simulaciones.
- **Privacidad.** Publicar una versión nueva del aviso, en tres pasos, usando
  el **409 del servidor como segundo paso** en vez de como error. El impacto va
  en dos mitades: «201 menores tendrán que volver a autorizar» y «ningún alumno
  se queda fuera del torniquete».

### Lo que corregí yo

- **El reloj ARCO arrancaba un día tarde.** `soloFecha()` tomaba la fecha UTC:
  una solicitud presentada a las 19:30 de México se registraba como recibida al
  día siguiente y los veinte días hábiles empezaban tarde. Comprobado: del 1 de
  septiembre a las 19:30 vencía el 30 en vez del 29. **El error va en la
  dirección peligrosa** — la escuela cree que le queda un día más. Cuatro
  pruebas de regresión.
- **El portal le mentía al papá sobre la puntualidad de su hijo.** Comparaba
  contra las 8:00 para los cuatro niveles. Medido sobre los 23,187 marcajes:
  **1,868 de 2,440 entradas de preescolar mal reportadas (76.6 %)**, 404 de
  prepa y 412 de secundaria en la dirección contraria. Primaria salía bien por
  casualidad. Ahora lee la clasificación del servidor.
- **Una trampa que el typecheck no ve**: al pasar `retardo` de booleano a tres
  estados quedaban tres `retardo ? ámbar : verde`. Con una cadena, «puntual»
  también es verdadera y **todos** los niños habrían salido con retardo.
- **El buscador del padrón fallaba para el 82 % de los alumnos.** `contains` +
  `insensitive` ignora mayúsculas pero no acentos: `?q=martinez` daba 0 y
  `?q=Martínez` daba 20, con **165 de 202 alumnos con acento o eñe**. Resuelto
  con `translate` en SQL (no `unaccent`: es extensión y pide privilegios) y el
  comodín del usuario escapado, que antes traía el padrón entero.
- **El espejo del consentimiento biométrico mentía en las dos direcciones.**
  Revocar lo apagaba aunque quedara otra firma viva; desvincular al único tutor
  con facultad no lo tocaba. Ahora se deriva, con una regla **distinta** de la
  de enrolar: aquí no se mira el hash del aviso, porque si se mirara, publicar
  una versión nueva dejaría al plantel entero fuera del torniquete.
- **Pago simulado en la fila**: `pagoSimulado`, `motivoPago`, `registradoPorId`,
  espejo de los tres de condonación. Migración
  `20260905195442_pago_simulado_en_la_fila`. Y cuadré el total con la fila:
  decidían con reglas distintas.

- Pruebas: **364** (línea base del turno 346). Typecheck limpio en los siete
  espacios.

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
- **El buscador del padrón pliega acentos con `translate` en SQL crudo**, no
  con `contains`. Prisma no sabe hacerlo. Si tocas el mapa de
  `dominio/busqueda.ts`, los dos lados tienen que medir lo mismo o `translate`
  **borra** el carácter sobrante y «Peña» se vuelve «pea».
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso, y es a
  propósito.** Unificarla con `puedeEnrolarRostro` deja a todos los niños fuera
  del torniquete el día que la escuela publique un aviso nuevo. Hay prueba.
- **Al auditar horas con SQL**: `ocurrioEn` es `timestamp without time zone` con
  UTC dentro. `AT TIME ZONE 'America/Mexico_City'` a secas **no convierte
  nada**. La forma correcta es doble: `(x AT TIME ZONE 'UTC') AT TIME ZONE
  'America/Mexico_City'`. Con la mala, todo el mundo llega tarde.
