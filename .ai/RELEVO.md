# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (el portal del papá lee la jornada de su nivel / claude-code)

## Hecho en este turno

**El portal del papá dejó de juzgar la hora en el navegador.** Era el último
sitio de la web que lo hacía. El turno anterior (`f96b376`) lo arregló en
`/asistencia` y dejó `app/familia` a medias; esto lo cierra y borra la
constante.

- **La puntualidad ya salía de `clasificacion`** —eso lo dejó hecho el turno
  anterior—, pero `dia-escolar.ts` seguía comparando contra
  `MINUTO_LIMITE_ENTRADA` (8:00 fijo) para decidir si «no ha llegado» era
  normal o era aviso, y `tarjeta-hijo.tsx` escribía «la entrada cierra a las
  8:00 a.m.» a las cuatro familias. Con la jornada real —Preescolar 08:15–08:45,
  Primaria 07:30–08:00, Secundaria y Prepa 06:45–07:15— eso le decía a una madre
  de preescolar que su hijo faltaba a las 8:05, cuando su entrada cierra a las
  8:45, y tranquilizaba a una de secundaria a las 7:20, cuando la suya cerró a
  las 7:15.
- **Ahora cada tarjeta usa la jornada de SU nivel** y la nombra en voz alta:
  «La entrada de Preescolar cierra a las 8:45 a.m.». El nivel se dice a
  propósito — es lo que le enseña a la madre que la hora es la de su hijo.
- **`esperado` pasó de booleano a tres respuestas, y va dentro de un objeto.**
  Si `GET /jornada` no llega, `horario` es `null` y el portal **no alarma ni
  tranquiliza**: no nombra ninguna hora. Va en un objeto y no en tres campos
  sueltos para que el compilador impida escribir «cierra a las null» — es el
  mismo cuidado que el `retardo` de tres estados de ayer, donde un
  `booleano ? ámbar : verde` habría pintado retardo a todo el colegio.
- **`puntualidadDe(undefined)` devolvía `'puntual'`.** Del niño del que solo
  consta la salida no sabemos nada de su entrada. Hoy no se veía —la tarjeta
  escribe otra frase en ese caso— pero era una trampa esperando.
- **Las tres constantes murieron:** `LIMITE_ENTRADA_POR_OMISION`,
  `MINUTO_LIMITE_ENTRADA` y `HORA_LIMITE_ENTRADA` ya no existen en
  `lib/reloj.ts`. En su sitio queda una lápida que explica por qué no deben
  volver.
- **`useJornada` y compañía bajaron a `lib/jornada.ts`.** Vivían en
  `app/asistencia/_piezas/`, y que el portal del papá importara de la carpeta
  de una pantalla que un TUTOR no puede abrir estaba mal. En
  `app/asistencia/_piezas/jornada.ts` se quedó solo lo de **cambiar** la
  jornada: permisos de escritura, rangos de días y tandas de la reclasificación.

Comprobado con `npx tsc --noEmit` desde `apps/web` (limpio) y ejercitando
`estadoDelDia` contra las cuatro jornadas sembradas: diez casos, incluidos los
dos que motivaron el trabajo y los tres que distinguen `null` de puntual.

**Lo que NO pude comprobar:** entrar como `tutor@acceso-escuelas.mx` contra la
API viva. El Postgres del proyecto vive en un contenedor (puerto 55432) y
`com.docker.service` está parado; arrancarlo pide elevación y esta sesión no la
tiene. Queda pendiente abrir el portal con datos reales y mirar una tarjeta de
preescolar.

## Siguiente paso

1. **Abrir el portal como tutor con la base levantada** y mirar una tarjeta de
   preescolar y una de secundaria contra la `clasificacion` guardada. Es lo
   único que le falta al trabajo de este turno: el código está comprobado, el
   ojo humano no. Hace falta Docker arriba (`com.docker.service` pide elevación).
2. **Consumir en la web lo que la API ya publica.** Es el desfase más grande:
   los ocho endpoints de familia y la paginación con `totales` ya tienen
   pantalla, pero `GET /jornada/resumen` y `privacidad/aviso/impacto` siguen
   sin consumidor completo.
3. **No hay reconciliación de pagos.** Si un aviso de cobro se pierde del todo,
   el cargo se queda pendiente con el dinero ya cobrado y nadie lo nota. Hace
   falta un trabajo periódico que pregunte a Stripe por los intentos viejos.
4. **`cobro-duplicado` y `cargo-condonado` solo dejan un renglón en bitácora.**
   Nadie mira la bitácora sola: falta un aviso de «hay 3 cobros que devolver».
5. **Arrancar el plan de plataforma completa** (`docs/PLAN-PLATAFORMA-COMPLETA.md`).
   Los cimientos primero: periodos del ciclo, catálogo de materias, docentes de
   muchos-a-muchos, calendario oficial con días no laborables, y **un solo
   servicio de avisos** con canal, cola y reintento —incluido el correo, que hoy
   ni siquiera es un valor del enum—. Después, la alerta de inasistencia con el
   candado de salud de puertas.
6. Cuenta HCT México + cotización SYSCOM con el SKU correcto (trípode
   DS-K3G411LXR). Preguntar si la licencia por puerta libera el tope de 100
   personas.

## No tocar

- **Ninguna hora límite fija en el navegador. Nunca más.** No hay valor de
  reserva honesto: acierta en un nivel y miente en los otros tres. La hora sale
  de `lib/jornada.ts` (`useJornada` → `porNivel`) y es la del nivel del alumno
  que tengas delante; si no llega, la pantalla se calla. La única comparación de
  horas que queda en la web está en `dia-escolar.ts` y **no juzga puntualidad**:
  compara la hora actual con el cierre de SU nivel para saber si «no ha llegado»
  es normal o es un aviso. Eso está bien y no es lo que se quitó.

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
