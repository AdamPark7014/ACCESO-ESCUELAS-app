# Apps: bloque 18 (07-12-2026)

Lo pidió el coordinador del proyecto. Tres cosas que no necesitaban a Adam:

- pintar lo tardío con un solo estilo ámbar;
- que el número de pendientes no tape el icono;
- regenerar datos en la base desechable para capturar en iOS la tarea y el recibo.

Además, un boceto de la paleta de materias para que Adam decida. Nada se desplegó.

Capturas: `android/`, tomadas del emulador contra la API local de simulación. El reloj marca UTC: por eso dice
«Buenas noches». La foto pixelada es la cámara virtual del emulador. **No hay capturas de iOS:** GitHub Actions no
arranca los trabajos («recent account payments have failed or your spending limit needs to be increased»). Es la
facturación de la cuenta de Adam, no el código.

## Lo hecho

| Cambio | Android | iOS | Commit |
|---|---|---|---|
| Lo tardío es una sola pastilla ámbar con palabra (`MarcaDeTarde`): «Atrasada» en Hoy, «Fuera de plazo» en Calificar y en la hoja de entrega, «Llegó tarde» en el recibo y «Venció el…» en la cabecera de la tarea. Se acabaron la píldora negra, la frase entera en ámbar y el chip gris | hecho | hecho, sin compilar en CI | 0c8b39f + este bloque |
| Pastilla menos pálida: fondo ámbar al 20 % sobre opaco. El texto da unos 4.6:1 | hecho | hecho | este bloque |
| Número de pendientes de la campana: el recorte circular del `IconButton` lo mordía y lo encimaba sobre la campana. Ahora va en la esquina del botón, redondo y sin tocar el icono | hecho | no aplica (insignia del sistema) | este bloque |
| Número de «Calificar» en la barra: a la derecha del lápiz, sin taparlo | hecho | no aplica (insignia del sistema) | 0c8b39f |
| Prueba de capturas de iOS: escribir la respuesta, entregar, recibo (`alumno-6b`, `alumno-7`) y un grupo elegido en Calificar (`maestro-2b`); `respuestas.json` regrabado | — | listo, sin correr | 0c8b39f |
| Boceto: paleta de materias contra los colores de módulo, 2 opciones para web y apps (`docs/bocetos/app-paleta-materias.png`) | boceto | boceto | 723b12a |

Pruebas: Android `testDebugUnitTest assembleDebug` en verde. `ios-pruebas.yml` no pudo correr por la facturación.

## Revisión fría (otro revisor, solo con las capturas)

Encontró 20 puntos. Las pastillas tardías ya se ven iguales en todas las pantallas. Sobre los demás:

1. **Corregido en este bloque:**
   - el número seguía mordiendo la campana;
   - «Venció el 19 nov» seguía en el chip gris de la cabecera;
   - la pastilla era casi beige.
2. **No es un defecto:** «Hoy» y «Tarea» seguían pidiendo «Entregar tarde» después del recibo. Esas capturas son de
   después de que borré mis entregas de prueba en la base local. La app sí pone la lista al día al entregar
   (`ModeloPortal.entregar`).
3. **Queda, y necesita a Adam o un bloque propio:**
   - Los números de pendientes son rojo de Material (#B3261E). Si el rojo es solo de la puerta, hay que decidir otro
     color para los conteos.
   - Lo tardío se nombra de cinco maneras: «Atrasada», «Fuera de plazo», «Llegó tarde», «Venció…» y «Entregar tarde».
     En la hoja de entrega se dice tres veces seguidas.
   - En las filas de «Calificadas», la pastilla las hace más altas que las demás. Además, la lista no va en orden.
   - Hay huecos grandes en Hoy y en Tarea cuando hay poco contenido.
   - El «·» queda huérfano en «cerró hace 18 días» de Mi jornada.
   - El chip «1 por calificar · 5 sin entregar» parece botón.
   - En la barra, unos iconos son rellenos y otros de contorno.
   - El recibo no tiene botón para copiar el código.
   - Datos de prueba visibles: «[RECORRIDO-A]».

## Después de la pausa por la inscripción por sección (07-12, ~08:05 México)

- **Comprobado:** la migración se aplicó a la base local (1,904 inscripciones) y las pruebas pasan: API, dominio, web y
  Android. En el emulador, el maestro, la familia y el alumno siguen viendo sus cursos y tareas.
- **Corregido** (Android e iOS; iOS sin compilar mientras siga cerrado GitHub Actions):
  - en «Calificadas», la pastilla va junto al nombre y los renglones quedan parejos (`maestro-tarea.png`);
  - «1 por calificar · 5 sin entregar» queda como texto, sin caja que parezca botón;
  - el «·» ya no empieza renglón en «Por calificar»; va pegado con espacio duro (`maestro-jornada.png`);
  - en «Mis clases» lo atrasado lleva la pastilla «Atrasada». La frase «venció; todavía se acepta» deja el ámbar de la
    puerta (`Acceso.Retardo`) y va en gris (`alumno-clases.png`);
  - el recibo trae «Copiar», que cambia a «Copiado» (`alumno-recibo-copiar.png`).
- **No es un defecto:** la lista sí va en orden. Dentro de cada sección es alfabética por nombre, como la lista en papel
  (`Calificar.ordenadas`).
- **Después del bloque 5 (07-12, ~15:10 México):** en Android, los iconos de la barra quedan todos de contorno y con el
  mismo trazo. Clases (libro) y Avisos de la familia (megáfono) eran rellenos y ahora son dibujos propios de contorno.
  iOS usa los símbolos del sistema, que ya son parejos. Ya no queda pendiente lo de los iconos mezclados.
- **Sigue pendiente:**
  - con decisión de Adam: el color de los números, un solo nombre para lo tardío, la paleta y «Autorizo»;
  - sin decisión de Adam: los huecos con poco contenido, los iconos rellenos y de contorno mezclados en la barra, y
    «[RECORRIDO-A]». Esto último es dato de la siembra local, no de la app.

## Nota honesta

| Perfil | Android | iOS | Por qué no es 10 |
|---|---|---|---|
| Alumno | 7.5 | sin ver | Lo tardío es uniforme en todas las pantallas, la campana está limpia y el recibo se copia. Faltan los nombres de lo tardío, los huecos y los iconos de la barra. |
| Maestro | 7.5 | sin ver | Lápiz libre, renglones parejos, resumen sin caja y «·» en su lugar. Faltan el rojo de los números y los iconos de la barra. |

Con menos de 10 no va nada a tiendas ni a producción. Paleta de materias y «Autorizo / No autorizo»: esperan a Adam.
