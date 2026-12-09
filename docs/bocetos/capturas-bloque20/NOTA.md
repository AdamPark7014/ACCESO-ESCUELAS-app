# Apps: bloque 20, pulido de la inscripción universitaria (08-12-2026)

El coordinador del proyecto lo pidió después del capataz del bloque 19 (6/10) y del commit 399d5dc. No se desplegó nada.

- **Datos:** corrí `npm run sembrar:universidad` contra la base desechable local (`127.0.0.1:55495/alta_escuelas`,
  nunca producción). Quedan 13 secciones; Cálculo I, Programación I, Álgebra, Contabilidad I y Ética tienen dos
  secciones cada una, y hay un segundo docente. Entré como `alumno@universidad-demo.test`, inscrito en Cálculo I
  (NRC 1001). La contraseña solo existe en esa base.
- **Capturas:** están en `android/` y salen del emulador (1080×2400, aquí a la mitad) contra la API local. Las
  `antes-*` son de rondas anteriores. **No hay capturas de iOS**: no se puede compilar en Windows y GitHub Actions
  sigue sin minutos. El código de iOS lo revisó un revisor frío en tres rondas, contra las firmas y contra Android.

## Qué se pidió y dónde se ve

| Pedido | Resultado | Captura |
|---|---|---|
| Un solo botón lleno por pantalla | Solo va lleno «Inscribirme» de la primera sección que se puede tomar, en el orden del plan. Los demás son tonales | 02, 10 |
| Barra fija abajo con créditos y costo | Muestra «8 de 20 créditos» con su avance y «Costo estimado $7,600.00 · $950.00 por crédito», con una línea arriba que la separa | 01, 02 |
| Si choca, otra sección que no choque | La sección que cabe va primero, con su botón. En la que choca: «Choca con Cálculo I (NRC 1001).» y «Arriba está la NRC 1006 (Mar y Jue 8:00–9:30), que sí cabe en tu semana.» | 02 |
| Quitar la etiqueta repetida | En el plan, la materia inscrita solo lleva «Tu sección: NRC 1001» | 01 |
| Baja con «Deshacer» y créditos | El diálogo dice: «Pasas de 8 a 0 créditos y tu costo estimado baja de $7,600.00 a $0.00…». El aviso dice «Diste de baja Cálculo I. Ahora llevas 0 de 20 créditos.» con **Deshacer**, que vuelve a inscribir | 05, 06, 03, 04 |
| Una sola forma de hora | «8:00–9:30» en web, Android e iOS con `rangoDeHoras` / `Horas.rango` (commit 1bb00ec) | todas |
| Varias secciones por materia en la semilla | Commit 34bf69d | 02 |

«Deshacer» solo se ofrece si se puede volver a inscribir: la inscripción está abierta y no hay bloqueos.

## Rondas del capataz (§2g)

1. **Ronda 1.** Encontró tres cosas, y las tres se corrigieron:
   - la tarjeta de estado no llenaba el ancho;
   - dos botones juntos llevaban a la misma sección;
   - la materia inscrita se repetía completa en el plan.
2. **Ronda 2.** Se corrigió:
   - la alternativa pasó a ser texto, no un segundo botón;
   - las secciones que se pueden tomar van primero;
   - la materia inscrita se ve compacta.
3. **Revisor visual frío: 7/10.** Lo que encontró y cómo quedó:
   - «Te quedan 0 de 20» engañaba: ahora dice «Ahora llevas».
   - La alternativa parecía un enlace: ahora va en gris y dice que la sección está «Arriba».
   - Los títulos de sección eran tan grandes como el de la pantalla: ahora son titleMedium.
   - La barra no tenía separación y su riel no se veía: ahora tiene línea arriba, el riel visible y sin el punto final.
   - «Inscribiendo…» se veía todo en gris: el botón que espera conserva su color.
   - A la baja le faltaba el costo: ahora lo dice.
   - Las filas empezaban con el NRC: ahora empiezan con días y horas.
   - En el tema oscuro las tarjetas eran planas: ahora tienen orilla.
4. **Ronda 4: 7.5/10**, según un segundo revisor visual distinto del primero (las capturas de esta carpeta). Los 6 pedidos
   cumplen y no queda ningún defecto alto. **No llega a 10**, y lo que falta ya es rediseño, no pulido. Lo decide Adam:
   - **Filas compactas:** la hora y el cupo a la izquierda, «Inscribirme» tonal a la derecha, en lugar de un botón de ancho
     completo por sección.
   - **Barra inferior:** quitarla en esta pantalla, que se abre con flecha atrás, y dejar solo la barra de totales.
   - **Lo de arriba:** el banner en una línea y la materia inscrita plegada, para que la primera acción quepa al abrir.
   - **Títulos:** los revisores se contradicen. El primero pidió bajarlos y el segundo, subirlos.

   Me detuve aquí por el tope de 3 rondas de revisión. Los dos revisores coinciden en que no sale a producción hasta
   resolver esos puntos.

**Toques:** inscribirse cuesta 3 (Horario, Abrir, Inscribirme), darse de baja 4 y deshacer 1.

## Notado, no tocado

- **Lo decide Adam:**
  - el rojo y el estilo del botón «Dar de baja», que es delineado y en cada tema sale con un rojo distinto;
  - los colores de las pastillas de aviso (en el tema oscuro la de choque se ve rojiza);
  - los íconos de la barra inferior, que son de toda la app.
- **Fuera de este pedido:**
  - la materia inscrita aparece en dos sitios, «Mis materias inscritas» y el plan;
  - un cambio de sección atómico («Cambiarme a la NRC 1006») necesitaría un endpoint nuevo en la API.
