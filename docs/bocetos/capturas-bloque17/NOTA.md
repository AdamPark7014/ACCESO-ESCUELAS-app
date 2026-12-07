# Apps: bloque 17 (07-12-2026)

Lo pidió el coordinador del proyecto: calificar en serie y filtros, colores de materia sin verde, miniaturas, recibo
tardío, material con icono, tarjeta del maestro en el color de la materia, hora de entrada en la tarjeta del hijo y la
variante «Autorizo / No autorizo» solo como boceto. Nada se desplegó.

Capturas: `android/` del emulador contra la API local de simulación; `ios/` del simulador de GitHub Actions
(`ios-capturas.yml`, corrida 47797702676). El reloj marca UTC, así que las 10:00 son las 4 a. m. en México. Por eso
dice «Buenas noches». La foto pixelada es la cámara virtual del emulador.

## Lo hecho

| Cambio | Android | iOS | Commit |
|---|---|---|---|
| Colores de materia sin verde: Cálculo pasa de teal a café; el verde azulado y el magenta que estaban al límite se cambiaron | hecho | hecho | 87560ca |
| Material con icono de enlace y nombre, en vez del mosaico «LINK» | hecho | hecho | 87560ca |
| Miniatura de la foto en la hoja de entrega, en el recibo y en el rescate de foto; «Descartar» pide confirmación | hecho | hecho (hoja y recibo) | 87560ca |
| Recibo con la hora: «A tiempo, a las…» o «Llegó tarde, a las…» en ámbar, con la lista de lo que se mandó | hecho | hecho | 87560ca, ade43ff (quitó «a. m..») |
| Tarjeta de la clase del maestro en el color de la materia | hecho | hecho | 87560ca |
| Filtros por grupo en la bandeja «Calificar» | hecho | hecho | 758cc0d |
| Tarjeta del hijo: «Su entrada es a las 8:45 a.m.» mientras no ha entrado. La hora sale de la jornada del nivel, que ya estaba en la API | hecho | hecho | 474697f |
| Boceto de la variante «Autorizo / No autorizo» con el nombre del hijo (piezas 7 a 9 de `app-permisos-privacidad`) | boceto | boceto | 54bd047 |

«Guardar y siguiente» al calificar **ya existía** como «Guardar y seguir», en `PantallaCalificar.kt` y
`PantallaCalificar.swift`. En la nota del bloque 16 se pidió como si faltara; fue un error del revisor.

En el boceto de la hoja «Hoy», cuando el hijo no ha entrado, el renglón con la hora de entrada ocupa el lugar de la
tarea siguiente. La tarea sigue contada en «por entregar».

Pruebas: Android `testDebugUnitTest assembleDebug` en verde en cada commit. `ios-pruebas.yml` en verde en 87560ca
(47794298778), 758cc0d (47795672906), 474697f (47796528747) y ade43ff (47797697895).

## Revisión fría (otro revisor, solo con las capturas): lo que queda

25 observaciones. Las que importan:

1. **La paleta de materias choca con la de módulos.** Cálculo (café #5D4037) casi igual a Pagos (#6D4C41). Ciencias
   Naturales (#01579B) casi igual al azul de la marca, así que la tarjeta del maestro no parece «color de materia».
   Lenguaje, Literatura, Ética y Psicología caen en lilas y magentas parecidos. Sin verde, ámbar ni rojo quedan pocos
   tonos. Arreglarlo es rediseñar la paleta de materias de la web y de las apps: **pide decisión de Adam**.
2. Ámbar para «entrega tardía» (recibo) y «Fuera de plazo» (maestro). El coordinador lo aprobó. El revisor avisa que el
   ámbar también es «retardo» en la puerta, y que lo tardío se pinta de tres formas: píldora negra «Atrasada», texto
   ámbar y chip ámbar. Conviene unificarlo.
3. El número rojo de pendientes tapa casi todo el lápiz de «Calificar» y el hombro de la campana. Ya estaba así antes.
4. La fila de filtros se corta en seco, sin pista de que se desliza. El filtro elegido es azul pálido y sin palomita.
5. En la tarjeta del hijo, «Aún no entra» es una pastilla gris plana y el renglón de la hora es gris. Hay tres frases
   sobre la entrada: «sin entrada», «Aún no entra» y «Su entrada es».
6. Recibo: el código va sin botón de copiar. La hora sale como «a. m.» en el recibo y como «a.m.» en la familia.

## Nota honesta

| Perfil | Android | iOS | Por qué no es 10 |
|---|---|---|---|
| Familia | 7 | 7 | La tarjeta del hijo ya dice a qué hora entra. Siguen la pastilla gris y el permiso con «Enterado»; la variante está en boceto. |
| Alumno | 7.5 | 7.5 | Miniaturas, recibo con hora y material con icono. El café de Cálculo se lee apagado y choca con Pagos. |
| Maestro | 7 | 7 | Filtros por grupo y tarjeta en el color de la materia. Ciencias Naturales sale casi en el azul de la marca. El número rojo tapa el icono. |

Con menos de 10 no va nada a tiendas ni a producción.

## No se pudo ver

- iOS no tiene captura de la tarea ni del recibo. Al probar en Android entregué las dos tareas de Iker en la base
  local, así que el simulador ya lo muestra «al día». El recibo y la miniatura de iOS solo están probados con
  `ios-pruebas.yml`.
- Filtro elegido en iOS: la captura muestra la fila de filtros, no un grupo elegido.

## Notado, no tocado

- `capataz.config.json`: el grupo «asistente» no está en ningún commit, rama ni stash. Lo tiene que reponer el hilo
  que lo escribió. Los tres grupos de consola quedaron en 43c5c30.
