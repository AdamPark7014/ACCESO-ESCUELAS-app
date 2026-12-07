# Capataz §2g de las apps: bloque 16 (07-12-2026)

Pantallas nuevas revisadas en Android (emulador, API local de simulación) y en iOS (simulador de GitHub Actions con
`scripts/capturas-ios/respuestas.json`). El reloj marca UTC: 9:30 son las 3:30 a. m. en México, así que «Buenas noches»
y «Siguiente · Hoy · 8:20» son correctos. Los títulos «[RECORRIDO-A]» y «Actividad 1» repetidos vienen de la base de
prueba, no del código.

Capturas: `android/` (emulador, con todos los arreglos) e `ios/` (simulador, corrida de ad71dff: ya dice «Atrás» y
no alarma antes de clase; el orden de grupos de 04780d0 llegó después y solo se probó con las pruebas de iOS).
Nada se desplegó.

## Lo que se tachó y se corrigió en este bloque

| Tachón | Dónde | Commit |
|---|---|---|
| Mensajes con el maestro fallaban en silencio | Tarea, Android e iOS | 2bf24fe |
| El material descargado se quedaba para siempre en Android | Tarea, Android | 2bf24fe |
| Foto perdida si Android cerraba la app con la cámara abierta | Hoja de entrega, Android | 2bf24fe |
| «Sin registro» en rojo y aviso de «lector caído» antes de la primera clase | Mi jornada, Android e iOS | cd9f747 |
| iOS ponía «Back» en inglés en un teléfono en inglés | Toda la app iOS | ad71dff |
| El pase de lista abría con otro grupo que el de la tarjeta «Pasar lista» | Mi jornada, Android e iOS | 04780d0 |

## Nota honesta por perfil

| Perfil | Android | iOS | Por qué no es 10 |
|---|---|---|---|
| Familia | 6.5 | 6.5 | El permiso por un toque desde «Hoy» funciona. El permiso es un acuse («Enterado»), no Autorizo / No autorizo. No dice de qué hijo es. Sin la hora de entrada, la tarjeta del hijo dice poco. |
| Alumno | 7 | 7 | La entrega a pantalla completa con recibo es lo mejor de la app. Faltan miniaturas de las fotos en la hoja y en el recibo. El mosaico «LINK» del material parece de relleno. El recibo de una entrega tardía no se distingue de una a tiempo. |
| Maestro | 6.5 | 6.5 | Corregidos el pase antes de clase y el orden de los grupos. Calificar sigue siendo alumno por alumno, sin «siguiente». La lista no tiene filtros ni progreso. La tarjeta de la clase va en azul genérico en vez del color de la materia. |

Con menos de 10, nada va a tiendas ni a producción.

## Lo que pide decisión o boceto de Adam (no se tocó)

1. **Permiso con respuesta.** Hoy se confirma con «Enterado». ¿Pasa a Autorizo / No autorizo con el nombre del hijo y
   una constancia? Cambia la API, la web y las dos apps.
2. **Color de Cálculo.** El teal #00796B se lee verde, y la regla dice «nunca verde» para materias. Moverlo cambia la
   paleta de materias de la web y de las apps.
3. **Calificar en serie.** Agregar «Guardar y siguiente» en la hoja de calificar: 4 entregas pasarían de unos 12
   toques a 5. Es un cambio visible y necesita boceto.
4. **Miniaturas** de las fotos en la hoja de entrega, en el recibo y en el rescate de foto, con una confirmación antes
   de «Descartar».
5. **Recibo tardío** en ámbar con la hora de entrega y la lista de archivos.
6. **Tarjeta de la clase del maestro** con el color de la materia, como la del alumno.

## Notado, no tocado

- La pastilla «Aún no entra» sigue sin hora de corte porque el colegio de simulación no tiene configurada la hora de
  cierre de entrada. Con la hora configurada, después del corte dice «Sin entrada».
- Revisor frío: 29 observaciones. Las de diseño están arriba. Las demás (alturas de mosaicos, saludo que no se pliega,
  orden de los alumnos por apellido) quedan para la ronda de diseño de las apps.
