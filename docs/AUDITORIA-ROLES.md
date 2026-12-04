# Auditoría por rol — qué ve, qué no debería ver y qué le falta

**Fecha:** 4 de diciembre de 2026 · **Base:** escuela simulada local (300 alumnos, 15 docentes, 258 tutores),
portada y menú de cada rol recorridos con sesión real (capturas en el scratchpad de la sesión, barrido
`scripts/e2e/pantallas.cjs`). **Contra qué se compara:** lo que espera cada puesto en una escuela mexicana
(SEP, control escolar, prefectura, orientación, caja) y lo que traen Blackboard Ultra, Canvas, Google
Classroom y PowerSchool (SIS + portal de familias).

> La matriz del informe del 2 de diciembre vive en una Claude Doc que no se pudo abrir desde esta sesión;
> esta auditoría se rehízo desde el código, el barrido y las capturas. Si difieren, manda el código.

## Resumen

1. **Permisos (corregido el 4-dic, `d0fb787`):** 8 roles veían un 403 o un bloque de «No tienes permiso».
   Hoy, 0 en los 14 papeles. `pantallas.cjs` falla si vuelve a pasar.
2. **La portada es la misma plantilla para casi todos.** Rectoría, dirección de primaria y administración
   ven lo mismo; control escolar, orientación y prefectura ven «Pasos de hoy» y «Alumnos 300» aunque no
   sea su trabajo. Lo que diferencia a cada puesto (su bandeja, sus pendientes) no está arriba.
3. **Los indicadores no dicen si algo va bien o mal.** «Pasos de hoy 0», «Alumnos 300», «Faltaron 0»: sin
   tendencia, sin comparación con ayer o con la semana, sin meta. Blackboard/Canvas/PowerSchool enseñan
   tendencia o lista accionable, no un número suelto.
4. **Lo visual se queda corto:** iconos de MUI en gris sin color por módulo, tarjetas blancas iguales, sin
   gráficas, sin imagen de curso, sin jerarquía entre lo urgente y lo informativo (la alerta de privacidad
   y «Hik-Connect no conectado» tienen el mismo peso). El menú lateral termina a media pantalla (el blanco
   se corta a 900 px en monitores altos).
5. **La infraestructura se cuela en las portadas de quien no la opera:** «Hik-Connect no está conectado»,
   «Abrir una puerta a distancia» y «29 rostros por reenrolar» salen a rectoría y a dirección de primaria.
   Eso es de administración/operación.

## Por rol

Formato: **Ve y no debería** · **Le falta (función o dato)** · **Módulos que no aportan**.

### Administración (ADMIN)
- **Ve y no debería:** nada indebido. La guía de estilo ya salió del menú.
- **Le falta:** tendencia de asistencia (semana/mes) y de cobranza (cobrado vs. esperado del mes, % de
  morosidad, antigüedad de saldos); altas y bajas del ciclo; ocupación por grupo vs. cupo; reporte para la
  SEP (911 / estadística de inicio y fin de ciclo); exportar padrón; avisos enviados vs. leídos.
- **No aportan:** «Pasos de hoy 0» (sin contexto); el bloque de puertas a distancia ocupa media portada
  para algo que se usa pocas veces (mejor como atajo).

### Rectoría (RECTOR)
- **Ve y no debería:** la configuración técnica (Hik-Connect, puertas a distancia, reenrolamiento de
  rostros). Es de administración/operación.
- **Le falta:** tablero institucional: matrícula por nivel y carrera con tendencia, promedio general y
  reprobación por nivel/carrera, deserción, asistencia del mes, cobranza del mes y morosidad, docentes con
  calificaciones sin capturar, incidencias de conducta abiertas. Hoy su portada es la de administración.
- **No aportan:** «Pasos de hoy», «Sin rostro autorizado».

### Dirección de nivel o carrera (DIRECTOR, p. ej. primaria, ISC)
- **Ve y no debería:** el plantel entero (300 alumnos, colegiaturas de todos, privacidad, Hik-Connect). Una
  dirección de primaria debería ver su nivel; una de carrera, su carrera. **No existe recorte por nivel o
  carrera:** es una función que falta en el modelo (alcance de dirección), no solo en la pantalla.
- **Le falta:** su nivel/carrera: grupos con promedio y reprobación, docentes que no han capturado notas,
  boletas por publicar, faltas y conducta de su nivel, horario de su nivel, citas con padres.
- **No aportan:** puertas, privacidad, rostros.

### Docente
- **Ve y no debería:** «Pasos de hoy» (torniquete) no es dato del maestro.
- **Le falta:** «Mi día» arriba: clases de hoy con hora y salón (ya existe en /horario), pase de lista de
  la clase actual, tareas por calificar con número, entregas nuevas, alumnos en riesgo (faltas + promedio),
  avisos de dirección. Planeación didáctica por semana (Blackboard/Canvas tienen módulos/unidades). Libro
  de calificaciones con promedio por alumno a la vista. Mensajes con familias.
- **No aportan:** «Mis grupos 6 / Mis cursos 9 / Tareas abiertas 18» como números sueltos: mejor la lista
  de lo que hay que hacer hoy.

### Familia (TUTOR)
- **Ve y no debería:** «Requiere atención · No hay plazos legales encima»: no es un tema del padre.
- **Le falta:** una tarjeta por hijo con foto/iniciales, promedio y tendencia, faltas del mes, tareas
  pendientes y próximas, último aviso, conducta; boleta descargable; estado de cuenta con «Pagar» a un
  toque; calendario de exámenes; citas con el maestro (PowerSchool y Classroom lo ponen todo por hijo).
- **No aportan:** «Sus pasos de hoy 0» sin hora de entrada/salida.

### Alumno (universidad y K-12)
- **Ve y no debería:** al de K-12 ya no se le enseña «Colegiaturas» (corregido).
- **Le falta:** tarjetas de curso con color o imagen (Canvas/Blackboard), calendario de entregas, avance
  por materia, retroalimentación reciente («te calificaron»), horario de hoy. La portada actual (Mi aula)
  es la más útil de todas; le falta forma visual.
- **No aportan:** nada sobra; hay que darle jerarquía.

### Caja
- **Ve y no debería:** «Alumnos 300 y 258 tutores» es lo único que ve y no es su dato.
- **Le falta:** corte de caja del día (cobrado por medio: efectivo, tarjeta, transferencia), últimos
  recibos, buscar alumno o familia para cobrar, adeudos del alumno buscado, reimprimir recibo, factura
  (CFDI) cuando aplique. Su portada está prácticamente vacía.
- **No aportan:** «Alumnos».

### Prefectura (PREFECTO)
- **Ve y no debería:** «Hik-Connect no está conectado» (configuración) y el reenrolamiento de rostros.
- **Le falta:** retardos de hoy, quién entró tarde y quién no ha llegado por grupo, pases de salida,
  reportes de conducta abiertos de hoy, justificantes por revisar. Es el puesto que más vive en el
  teléfono y la tableta.
- **No aportan:** «Alumnos 300».

### Control escolar
- **Ve y no debería:** «Pasos de hoy» y «Sin rostro autorizado».
- **Le falta:** inscripciones y reinscripciones del ciclo, expedientes incompletos (acta, CURP, certificado
  previo), constancias de estudio por emitir, boletas por publicar por periodo, bajas y cambios de grupo.
- **Detectado:** su «Requiere atención» salía con encabezado y sin contenido; debe desaparecer si no hay
  nada que revisar en sus fuentes.

### Orientación
- **Ve y no debería:** «Pasos de hoy», «Alumnos 300».
- **Le falta:** alumnos en riesgo (faltas acumuladas + promedio bajo + conducta), seguimientos abiertos,
  citas con padres, canalizaciones. Hoy solo tiene atajos.

### Recepción
- **Ve y no debería:** nada indebido tras el arreglo.
- **Le falta:** registrar un justificante en ventanilla necesita buscar al alumno, y recepción no puede ver
  el padrón. Hace falta un buscador mínimo (nombre y grupo) con su propia capacidad, o quitarle el alta de
  justificantes. **Decisión de Adam.**

## Siguiente

1. Dirección visual (2–3 propuestas en HTML con datos de la escuela simulada) y visto bueno de Adam.
2. Con la elegida: tokens e iconos con color por módulo para toda la web; luego portada por rol con lo de
   «Le falta» de arriba, empezando por administración, docente y familia.
3. Recorte por nivel/carrera para direcciones: cambio de modelo, va con spec propia.
