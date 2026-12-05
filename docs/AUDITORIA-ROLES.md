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

## Auditoría por módulo y perfil (04-12-2026, método de la skill `modulo-completo`)

Cinco informes de solo lectura sobre `1fa38c8`, con la tabla `# | módulo | perfil | plataforma | brecha | evidencia |
impacto 1-5 | esfuerzo | decide | ¿cambia lo visual?` y comparación con Blackboard, Canvas, PowerSchool, Schoology y
Brightwheel. Viven fuera del repo (traen conteos de la base simulada):
`C:\dev\datos\proyectos-claude\sistema-escolar\modulos-2026-12\` → `acceso-asistencia.md` (49 brechas),
`academico.md` (40), `dinero.md` (41), `comunidad.md` (47), `gobierno.md` (39). Encargo común: `ENCARGO-AUDITORIA.md`.

### Impacto 1 (datos, dinero o menores expuestos)

| # | Módulo | Brecha | Estado |
|---|---|---|---|
| C1 | Aula/LMS | Dirección podía escribir en cursos de otro colegio con su id (`puedeConCurso` no miraba el plantel) | **Corregido** en este turno, con prueba |
| C2 | Familias | OPERADOR (caseta) puede crear adultos con cuenta, reponer contraseñas de tutores y vincularlos a cualquier niño | Decide Adam: ¿operación es caseta o secretaría? |
| C3 | Alumnos/Familias | `GET alumnos` y `GET familias` mandan CURP del menor, `hctPersonId`, correo y teléfono de tutores a 10 de 13 roles | Arreglo de API (selección por capacidad) |
| C4 | Estado de cuenta | La portada de familia dice «No debes nada» leyendo la cuota de plataforma ($300), no las colegiaturas (100 cargos vencidos en 73 alumnos) | Arreglo de fuente |
| C5 | Expediente | «Su colegiatura» suma la cuota de plataforma; un alumno con 5 mensualidades vencidas sale «sin nada pendiente» | Arreglo de fuente |
| C6 | Pagos en línea | Sin devoluciones ni disputas; reembolsos hechos en Stripe/MP no se reflejan | Entra en el paso B (sandbox) |
| C7 | Acceso | Baja de un alumno o revocación del consentimiento facial no lo quitan de Hik-Connect: cara y puertas siguen | Arreglo de API + sincronía |
| C8 | Acceso | Una sola cuenta de Hik-Connect para todos los colegios (ADR-0009 pide una por colegio) | Latente hasta el 2.º colegio con HCT |
| C9 | Retención | La purga anual borra `AsistenciaMarcaje`, el único registro de asistencia diaria, sin exporte | Decide Adam: plazo y archivo |
| C10 | Entrega y recogida | No existe «persona autorizada a recoger» (preescolar y guardería) | Módulo nuevo con muestra |

### Lo que falta para «guardería a universidad»
- `NivelEscolar` tiene 5 valores copiados en ~30 sitios; guardería y maternal no caben sin tocarlos todos, y `Alumno`
  no tiene fecha de nacimiento para salas por edad. Módulo nuevo: bitácora diaria del bebé, fotos, recogida autorizada.
- Ciclos, grupos y periodos solo nacen en la alta del colegio o el sembrador; la escala 0–100 es una sola para todos.

### Lo más visible para cada perfil (resumen; el detalle está en cada informe)
- **Familia:** no recibe avisos académicos (TAREA, CALIFICACION, BOLETA no tienen productor), no hay mensajes ni citas, la
  app no usa avisos, calendario, permisos ni ausencias aunque el código existe.
- **Alumno:** no ve su boleta; el menor no tiene cuenta ni modo visual; la familia del menor no puede entregar con archivo.
- **Docente:** sin mensajes con familias, rúbrica por niveles y prórroga sin pantalla, «Por calificar» cuenta exentas.
- **Caja:** no hay corte, lista de pagos, reimpresión ni anulación; no hay CFDI ni RFC.
- **Direcciones:** ven el plantel entero; el recorte por nivel o carrera no existe (15 listas de roles en 11 servicios).
- **Administración:** un colegio nuevo no puede arrancar solo (sin alta de ciclos/grupos, sin `/bienvenida` ni
  `/restablecer`, 2FA exigido sin pantallas, Usuarios da de alta 5 de 11 roles).
- **Recepción:** registra justificantes sin poder elegir alumno; el personal abre en las apps una pantalla de familia.

## Recorrido del día real por rol (05-12-2026, contra Blackboard Ultra, Canvas, Schoology, Classroom, PowerSchool y Brightwheel)

Se abrió una pestaña por rol con sesión en la escuela simulada y se hizo el trabajo de un día (no solo mirar): el
docente creó tareas con rúbrica y un cuestionario, calificó, pasó lista y escribió a la familia; el alumno entregó con
archivo; la familia revisó a cada hijo, intentó pagar y justificó; caja cobró; recepción registró un justificante;
control escolar cambió de grupo a un alumno; dirección intentó publicar boletas. 123 pantallas en 13 papeles.
Informes completos (traen conteos de la base simulada, por eso viven fuera del repo):
`C:\dev\datos\proyectos-claude\sistema-escolar\recorrido-2026-12-05\` → `A-aula-familia.md` (38 brechas: docente,
alumno, familia) y `B-gestion.md` (41 brechas: administración, rectoría, direcciones, control, caja, prefectura,
orientación, recepción), con capturas y guiones.

### Ya cerradas (probadas el 05-12)
C1 (cursos de otro colegio), C3 (CURP y `hctPersonId` fuera de las listas), C4/C5 (colegiaturas reales en la portada
y el expediente), C2 (operación ya no gestiona familias ni cobranza: 403 en 5 rutas), recepción busca al alumno para
el justificante, 0 pantallas con 403 sueltos, baja con cola de retiros en Hik-Connect (sin lectores reales).

### Por impacto (lo que separa a QuillSlate de Blackboard/Canvas/PowerSchool)

**Decidió Adam el 05-12-2026 (tarjeta de las 05:04 UTC) — decididas e implementadas** (cada una en su commit; el detalle
de lo que hace y lo que NO hace está en el cuerpo del commit y en `.ai/RELEVO.md`):
1. **Hecho (a).** Cada dirección ve solo su nivel o carrera; rectoría y administración, todo. Se lee de
   `AsignacionDeAlcance` (`COORDINADOR_NIVEL` / `COORDINADOR_PROGRAMA`); sin asignación **falla cerrado** (403 «pide a
   administración que te asigne un nivel o carrera», nunca «todo el plantel»). Solo se recorta a la cuenta con rol
   DIRECTOR; rectoría, administración y los papeles que entran «como» dirección (control escolar, dirección académica,
   prefectura, orientación, caja) no. Cubre expediente, ficha médica, padrón, familias, incidencias, justificantes,
   calificaciones y boletas, horario, ARCO, inasistencia, panel, aula, y (tras la revisión fría) las escrituras de
   familias y adultos (tomar la cuenta de un tutor exige que TODOS sus hijos estén dentro), la cuenta del alumno, el QR y
   los niveles de acceso, los eventos de puerta (`accesos/eventos`), el alta de alumno y la hora de entrada por nivel.
   Solo administración y rectoría fijan el alcance de una dirección (pantalla en Usuarios; control escolar y dirección
   académica ya no). Corregir o dar de alta un alumno revisa también el destino (nivel, grupo y familia), las reglas de
   acceso son del plantel entero y los avisos de una familia (`?tutorId=`) solo los configura quien gestiona familias.
   **Dinero (Adam, 05-12-2026, 17:04 UTC):** en **Cobranza** la dirección con nivel o carrera ve SOLO los adeudos y la
   morosidad de los alumnos de su recorte, en lectura: la lista de cargos (`GET cobranza/cargos`, paginada o no) y el
   resumen (`GET cobranza/resumen`) se recortan por `alumno: dondeAlumno(alcance)`, y los totales y KPIs (`groupBy`,
   `aggregate`, `count`) se calculan sobre ese mismo recorte; el buscador se suma al recorte, no lo sustituye, y la
   respuesta no lleva los intentos de pago de la pasarela. Cobrar, condonar, emitir cargos, conciliar, comprobantes,
   **todo Colegiaturas** (reporte, cargos, caja, becas) y el digest semanal le dan 403: `PlantelEnteroGuard` niega toda
   ruta de dinero a esa dirección salvo las marcadas `@LecturaRecortada()` (por omisión una ruta nueva nace cerrada). Sin
   nivel ni carrera asignados no lee ni cargos (403 «pide tu nivel»). El menú, los atajos, la portada y
   `GET /me/navegacion` ya no le ofrecen lo que se le niega: sin Colegiaturas, sin Cobrar, Condonar ni Emitir
   (`dineroDeDireccion` y `navegacionDeDireccion` en `@escuela/dominio`; `/auth/yo` lleva `direccionAlcance`). Colegiaturas
   (cargos y reporte por nivel, que mezclan escrituras de caja) queda como siguiente paso si Adam lo pide.
   **Periodos del ciclo, invitaciones y promedio de materia (05-12-2026, tercera pasada):**
   - *Periodos.* Un periodo no tiene nivel (el ciclo es uno para primaria, secundaria, prepa y universidad), así que
     cerrarlo, reabrirlo, pesarlo, migrarlo o darlo de alta mueve las boletas de todos y no se puede recortar. La dirección
     con nivel o carrera **consulta** los periodos (`GET ciclos/:id/periodos`; su cuenta de `boletas` cuenta solo las de sus
     alumnos) y cada escritura, incluida la vista previa de la migración (que cuenta boletas y calificaciones de todo el
     plantel), le da 403 «los periodos son del ciclo de todo el plantel». Sin nivel ni carrera, el 403 de siempre. Los
     cambian administración, rectoría y quien ve todo el plantel. Académico no le ofrece los botones
     (`puedeCambiarPeriodosDelCiclo`). *Decisión abierta para Adam:* si una dirección de nivel debe poder cerrar «su»
     periodo, hace falta un periodo por nivel en el modelo (hoy `PeriodoEvaluacion` solo cuelga del ciclo).
   - *Reenviar invitaciones.* `POST usuarios/:id/invitacion` de una dirección con nivel o carrera solo llega a las cuentas
     de su recorte: la familia cuyos hijos están TODOS dentro (el adulto los ve a todos), el alumno de su recorte y el
     maestro con clases vigentes en sus grupos (`DocenteCurso` o titular del curso). El resto del personal (rectoría,
     caja, prefectura, orientación, control escolar, otras direcciones) es de todo el plantel y lo invita administración
     o rectoría; sin nivel ni carrera, 403. El reenvío en lote ya era solo de administración.
   - *Promedio por materia.* `GET materias/:id/promedio` de una dirección con nivel o carrera se calcula con los cursos de
     sus grupos (`recortado: true`); sin cursos suyos responde cero, sin decir si otros niveles la dan; sin nivel ni
     carrera, 403.
   - *Notado, no tocado:* el catálogo de materias (alta, edición, derivar de cursos y su deshacer) es configuración de
     todo el plantel y una dirección con nivel o carrera aún lo escribe; enlazar un curso y asignar docentes sí revisan
     el grupo del curso.
   **Antes de desplegar cualquier versión que incluya (a) hay que correr `npm run alcance:verificar --workspace=apps/api`
   (`apps/api/src/scripts/verificar-alcance-direcciones.ts`) contra la base de esa escuela.** Es de solo lectura: lista
   las cuentas DIRECTOR activas sin nivel ni carrera vigentes y sale con código 1 si hay alguna (0 si todas tienen; 2 si no
   pudo leer la base); imprime a qué base se conectó, sin credenciales. Las direcciones reales en producción no tienen
   fila: con (a) quedarían bloqueadas (403 «pide tu nivel»), así que administración o rectoría les asigna su nivel o
   carrera (Usuarios → «Alcance» o `POST tenants/:id/alcances`) y se vuelve a correr hasta que salga limpio. No lo corren
   los agentes de desarrollo contra producción, y `/root/desplegar-quillslate.sh` no lo llama: es un paso manual de quien
   despliega.
2. **Hecho (b).** Caja ve teléfono y correo del tutor; prefectura solo el teléfono; ninguna de las dos ve el estado
   facial/biométrico (columna, cifra, filtro, ficha y rutas de consentimiento, re-enrolamiento y retiros). Capacidades
   `puedeVerCorreoDeTutores`, `puedeVerTelefonoDeTutores` y `puedeVerEstadoBiometrico`.
3. **Hecho (c).** Orientación abre y sigue sus propios casos (incidencias y seguimientos) y no cierra los de disciplina
   (conducta, acoso y daño material); cierra los suyos de orientación (académica, salud, otra). Avisar a la familia sigue
   siendo de prefectura y dirección.
4. **Hecho (d).** Los comentarios de una tarea son privados entre el maestro, ese alumno y su familia; se cerró el hilo
   público (la familia y el alumno reciben 403; nadie escribe ya ahí). Lo escrito antes se conserva y solo lo ve el
   personal.
5. **Hecho (e).** Justificante con comprobante opcional (cifrado) que vale solo cuando prefectura o control escolar lo
   aprueba: pendiente / aprobado / rechazado; hasta la aprobación no justifica la falta ni cancela el aviso «no llegó».
   Aprobar liga la aprobación a la versión del comprobante que se tuvo a la vista (409 si cambió). El aviso «no llegó»
   que se descarta al aprobar y ya salió en ese instante queda ENVIADO (hueco aceptado, documentado en el despachador).
   **Motivo por categoría (05-12-2026):** el motivo ya no es texto libre. Se elige `ENFERMEDAD`, `CITA_MEDICA` u `OTRO`
   (`Justificante.categoria`; `motivo` guarda solo la etiqueta, que es lo que ven avisos, expediente y CSV) y, aparte,
   una `notaReservada` opcional de 300 caracteres —obligatoria con `OTRO`— que leen quien revisa y la familia. La nota no
   entra en avisos ni en la bitácora (`notareservada` está en `PROHIBIDOS` y, en `POST …/justificantes`, también el
   `motivo` libre de un cliente viejo, vía `cuerpoParaBitacora`). Migración `20261205160000_justificante_categoria`:
   aditiva; los motivos que ya existían pasan a `OTRO` con su texto como nota reservada. Un cliente viejo que manda
   `motivo` sigue funcionando (categoría `OTRO`, su texto como nota); si llegan las dos cosas, manda la categoría.
   Web (ventanilla y familia) con el mismo `SelectorDeMotivo`; Android con el modelo y la regla (`Ausencias.kt`); iOS no
   aplica (la app nativa de iOS no trae este flujo todavía).
   **Quién recibe la categoría y la nota (pedido de la coordinación, 05-12-2026; no es decisión directa de Adam):**
   son dato de salud de un menor, así que solo las traen **prefectura, control escolar, administración (dueña del
   dato), el tutor de la familia del alumno y el propio alumno** (con cuenta y suyo). Todos los demás roles que abren la
   lista (dirección y sus papeles rectoría, orientación, dirección académica y caja «como» dirección; recepción;
   docente; operador; superadministrador) reciben el justificante con fechas y estado, y `motivo`, `categoria` y
   `notaReservada` en `null`. Se decide en el serializador de la API (`JustificantesService.aSalida`, con la regla
   `puedeVerMotivoDeJustificante` del dominio, que mira el rol REAL de la cuenta, no el «como»), de modo que cubre la lista,
   el alta, aprobar, rechazar, el comprobante y quitar. También en el expediente (`asistencia.justificantes[].motivo`) y en el
   informe de la detección de inasistencia, que ya no repite la etiqueta («Justificante aprobado»). La web no pinta hueco:
   sin motivo, la tarjeta no trae la línea, los diálogos no llevan comillas vacías y el CSV no trae la columna «Motivo».
   **El comprobante, con la misma regla (pedido de la coordinación, 05-12-2026):** `GET …/comprobante` —puede ser una nota
   médica— solo lo descargan prefectura, control escolar, administración y la familia del alumno (y el propio alumno, que no
   tiene ruta de justificantes). Dirección y los papeles que entran «como» dirección, superadministrador, recepción
   (lo sube pero no lo lee), docente y los demás reciben 403: el `@Roles` de la ruta ya no los lista, y el servicio vuelve a
   decidirlo con `puedeVerMotivoDeJustificante` porque SUPER_ADMIN pasa el guard; el 403 va antes de buscar el justificante
   (no hay oráculo de existencia). A quien no puede descargarlo, la lista le manda el comprobante como `Con comprobante`, sin
   nombre, tipo, tamaño ni huella (el nombre de un archivo ya cuenta lo que dice), y la web le pinta una etiqueta, no un botón.
   Cada descarga queda en la bitácora (`justificante.comprobante.leer`: quién con su rol real, qué justificante, cuándo; el
   intento negado queda como fallo 403) sin la nota. **Notado, no tocado:** `motivoRechazo` sigue visible para quien abre la
   lista (es texto de la revisión, no de la categoría).

**Comunicación (lo que más se nota frente a Canvas/Brightwheel):**
6. Ningún aviso académico llega (tarea, calificación, boleta, mensaje del maestro) — **en construcción (rebanada 7)**.
7. Sin mensajería ni bandeja; sin comunicados con acuse de lectura; el calendario no pinta entregas ni tiene audiencia
   (A-02, A-10, A-13, B-6, B-29).
8. Las apps de familia y alumno no traen avisos, calificaciones, tareas ni mensajes; sin push (A-04). Sin app de
   gestión para prefectura (B-34).
9. Sin citas con maestros, orientación o prefectura (A-09, B-28).

**Aula (LMS):**
10. El alumno no ve su entrega, nota, retroalimentación ni rúbrica; no ve su boleta (A-03, A-17).
11. Calificar no es SpeedGrader; la rúbrica no tiene niveles; libro y boleta dan dos promedios distintos (A-06–A-08).
12. Sin módulos/unidades ni planeación; no se corrige ni borra una tarea publicada (A-14, A-15).
13. Cuestionarios de 4 tipos sin banco de preguntas; tardanza sin penalización; prórroga sin pantalla (A-23–A-25).
14. Sin cuentas de alumno de preescolar a secundaria, sin modo niño, sin guardería ni maternal (A-11, A-18).

**Gestión escolar (SIS):**
15. No se abre ciclo ni se crean grupos desde la web (`POST /ciclos`, `POST /grupos` 404); sin inscripción,
    reinscripción, importación de padrón ni admisiones (B-3, B-4, B-18).
16. Sin constancias, kárdex, documentos SEP ni estadística 911; el modelo no guarda matrícula, nacimiento, CCT ni RVOE (B-5).
17. Sin «olvidé mi contraseña», invitación ni 2FA en la web; 390 de 404 cuentas nunca entraron (B-7, B-8).
18. Usuarios da de alta 5 de 13 roles (B-9, B-35).
19. Caja: sin corte, lista de pagos, reimpresión ni anulación; «Imprimir» imprime toda la pantalla; sin CFDI
    (B-10, B-11, B-22, B-24, B-40).
20. Rectoría sin tablero institucional; ningún indicador tiene tendencia (no hay librería de gráficas) (B-14, B-32).
21. Dirección publica boletas de todo el plantel sin vista previa ni «docentes sin calificar» (B-15).
22. Límite de 120 peticiones por minuto por IP: una escuela detrás de una sola red lo rompe (B-16).
23. Recepción no registra visitante sin puertas de Hik-Connect (B-12).

**Arreglos chicos (sin decisión):** números del panel del docente y de dirección académica (A-21, B-21), «Alumnos 300»
cuenta bajas (B-20), «Por calificar» cuenta exentas (A-20), atajo «Académico» de control escolar (B-38), jerga del
servidor en `/inasistencia` (B-41), validación de nivel al cambiar de grupo y de CURP (B-17).

### Orden de construcción
Rebanadas pequeñas en `main`, pruebas en verde y capataz 10 en lo visible, sin desplegar: (a) avisos académicos;
(b) arreglos chicos; (c) caja completa (corte, pagos, reimpresión, impresión); (d) lo que ve el alumno de su trabajo y
su boleta; (e) ciclos y grupos, usuarios de todos los roles, invitación y contraseña olvidada; (f) bandeja de mensajes
y comunicados con acuse; (g) calendario con entregas; (h) rúbrica con niveles y calificación tipo SpeedGrader; luego
tablero de rectoría con tendencias, citas, módulos de aula y lo que Adam decida de la lista de arriba.
