# Apps: bloque 19, el alumno universitario en Android (07-12-2026)

Lo pidió el coordinador del proyecto: sembrar la universidad de demostración en la base desechable local, entrar como
alumno al emulador y pasarle el capataz riguroso (§2g) a la inscripción. Nada se desplegó.

- **Datos:** `npm run sembrar:universidad` contra la base local (`127.0.0.1:55477/escuelas_e2e`, nunca producción) creó
  «Universidad Demo» con «Primavera 2027», 8 secciones y 24 alumnos con cita. Entré como `alumno@universidad-demo.test`.
  La contraseña la generé solo para esa base y no está en el repo.
- **Capturas:** `android/`, del emulador contra la API local con `main` en 8ceb7f2. Los archivos `antes-*` son de
  antes de los arreglos. **No hay capturas de iOS**, porque GitHub Actions sigue sin arrancar por la facturación de la
  cuenta de Adam.

## Lo que probé en el emulador

| Paso | Resultado | Captura |
|---|---|---|
| Hoy y Horario del alumno sin materias | La fila «Inscripción · Primavera 2027 · Abierta · llevas 0 de 20 créditos» aparece arriba del horario | 01, 02 |
| Abrir la inscripción | Cita, fechas, créditos, costo estimado y las materias del plan por semestre | 03, 04 |
| Prerrequisito sin acreditar (Cálculo II, Programación II) | Pastilla «Antes necesitas acreditar…» y ningún botón | 05 |
| Inscribirme (Cálculo I) | El botón espera («Inscribiendo…»), luego pasa a «Mis materias inscritas»: 8 de 20 créditos y $7,600.00 | 06, 07 |
| Choque de horario (Programación I contra Cálculo I) | El motivo sale en la sección y desaparece el botón | 08 |
| Dar de baja | Pregunta antes, luego vuelve a 0 créditos y avisa | 09, 10 |
| Volver al horario | Muestra la semana real (tras corregirlo, ver abajo) | 11, 12 |

**Toques:** inscribir una materia cuesta 3 (Horario, Abrir, Inscribirme) y darla de baja 4 (Horario, Abrir, Dar de
baja, confirmar).

## Corregido sin cambiar el diseño (Android probado; iOS escrito, sin compilar)

1. **El horario no se ponía al día.** Al volver de inscribirse o de darse de baja, seguía enseñando la semana de antes:
   la materia recién soltada aparecía todavía. Ahora se vuelve a pedir al regresar (`PantallaHorario.kt` y `.swift`).
   Captura 12: tras una alta, la clase aparece al instante.
2. **El vacío le decía al universitario que esperara.** «Cuando la dirección lo arme» es cierto en K-12, pero el
   universitario arma su propia semana. Con inscripción abierta ahora dice «Inscríbete a tus materias y aquí verás tu
   semana» (11). El texto de K-12 no cambia.
3. **«Choca con…» iba en rojo suelto.** El rojo es de la puerta, y además usaba un estilo distinto al del prerrequisito:
   dos maneras de decir «no puedes». Ahora todos los motivos van en la misma pastilla (`Aviso`). Ver `antes-choque-en-rojo`
   y 08.
4. **El maestro se partía en dos renglones** en «Mis materias inscritas»: «Mtra.» quedaba al final de uno y «Carmen
   Ochoa» en el siguiente. Ahora el horario va en un renglón y el maestro en otro, igual que en las secciones del plan.
   Ver `antes-maestro-partido` y 07.

**Comprobado sin cambios:** la primera vez la fila de inscripción no salió. Era la API vieja que yo tenía corriendo; con
la de `main` sale desde el primer ingreso.

## Revisión fría (otro revisor, solo con las capturas): 5/10

Lo que encontró y queda **para decisión de Adam o para el hilo de universidad**, porque cambia el diseño:

- **Colores de la puerta fuera de la puerta:**
  - «Dar de baja» va en rojo, en el botón y en el diálogo;
  - las pastillas de motivo son ámbar (el `tertiary` del tema).
  - Es la misma pregunta abierta que el color de los números de pendientes y de la pastilla de lo tardío. Hace falta un
    color de «aviso» que no sea de la puerta.
- **Cabecera pesada:** la tarjeta de estado mide unos 500 px. Además, los créditos y el costo se pierden al bajar, porque
  no hay una barra fija con el total.
- **Muro de botones «Inscribirme»:** todos son llenos, iguales y de ancho completo, uno por materia. No se puede buscar,
  filtrar ni colapsar, y el semestre 2, bloqueado, aparece desplegado. El canon pide un solo botón lleno por pantalla;
  los demás serían tonales.
- **Bloqueos sin salida:** si hay choque, no se ofrece «otra sección» ni un enlace a la materia que choca. Además, la
  anatomía cambia entre «sin secciones» y «con prerrequisito».
- **Jerarquía plana y repetición:**
  - los títulos de sección son más grandes que los de las tarjetas;
  - la materia inscrita aparece dos veces, con dos chips que dicen lo mismo («Inscrita» y «Tu sección»).
- **Sin respaldo ni «Deshacer»:**
  - «Inscribiendo…» queda gris, sin indicador de progreso;
  - el diálogo de baja no dice cifras («pasas de 8 a 0 créditos»);
  - la barra de aviso no trae «Deshacer».
- **Textos y formatos:**
  - el aviso «Quedaste en Cálculo I» suena raro;
  - el horario se escribe de dos formas: «8:00–9:30» en la inscripción y «9:00 a 10:30» en el horario.
- **Pendiente de producto:** Hoy no avisa que la inscripción cierra en 5 días.
- **No se pudo evaluar:** el selector de varias secciones. La siembra trae una sola sección por materia y una sola
  maestra.

## Nota honesta

| Pantalla | Android | iOS | Por qué no es 10 |
|---|---|---|---|
| Inscripción del universitario | 6 | sin ver | Funciona de punta a punta: alta, choque, prerrequisito y baja con pregunta, y el horario ya se pone al día. Le faltan la barra fija de créditos, un solo botón lleno, bloqueos con salida, un color de aviso que no sea de la puerta y la variante de varias secciones. |

Con menos de 10 no va nada a tiendas ni a producción.

Pruebas: Android `testDebugUnitTest assembleDebug` en verde; `npm run test` completo en verde (Jest 2,282 de 2,282;
node 1,291 de 1,291). `ios-pruebas.yml` no corre por la facturación.
