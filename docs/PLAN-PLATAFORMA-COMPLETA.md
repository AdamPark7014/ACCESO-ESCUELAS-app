# Plataforma escolar completa — plan

**Fecha:** 2026-09-05 · **Estado del repositorio:** commit `f96b376`

Este documento es el mapa de lo que falta para que esto sea la plataforma
entera de un colegio y no un control de acceso con extras. Está escrito contra
el esquema real, no contra lo que recordamos: cada «ya existe» se comprobó en
`apps/api/prisma/schema.prisma` y en el código.

Regla de lectura: **lo que no está aquí como construido, no está construido.**

---

## 0. Lo que ya está de pie

Conviene tenerlo delante, porque cambia qué es «añadir» y qué es «rehacer».

| Pieza | Estado |
|---|---|
| Multi-inquilino con marca por colegio | Completo, white-label verificado |
| Siete roles y espejo de permisos en la web | Completo |
| Control de acceso Hikvision, eventos, puertas, salud de lectores | Completo salvo hardware real |
| Motor de decisión de acceso + jornada por nivel + clasificación del paso | Completo y cableado |
| Asistencia derivada del torniquete | Completo |
| Familias, tutores, vínculos, portal del padre, acceso al portal | Completo |
| Aula: cursos, tareas, entregas, comentarios, materiales, rúbricas | Base completa |
| Calificaciones y boletas por periodo | Base completa |
| Cobranza por alumno y ciclo, Stripe y Mercado Pago, webhooks endurecidos | Completo |
| Privacidad: ARCO en días hábiles, aviso versionado, re-consentimiento | Completo |
| Bitácora de auditoría con 67 acciones nombradas | Completo |
| Cron (`@nestjs/schedule`) ya montado y en uso | Disponible |
| WhatsApp Cloud API: adaptador y puerto de mensajería | **A medias** |

Y lo que **no existe en absoluto**, que es de lo que va el resto del documento:
cuentas para alumnos, canal de correo, preferencia de canal por familia,
alertas de inasistencia, reuniones, exámenes como cosa distinta de una tarea,
periodos del ciclo, promedios finales y promoción, catálogo de materias,
horario de clases, y alcance por nivel para coordinadores.

---

## 1. Quién tiene cuenta, y qué ve

### 1.1 El modelo de cuentas de familia ya es el que pediste

Un tutor tiene **una cuenta** y ve a **todos sus hijos** del plantel desde ese
perfil. No hay que construirlo: `Usuario.tutorId` apunta al expediente y
`RelacionTutorAlumno` cuelga de él los hijos que sean. Verificado con Adriana
Sánchez Hernández, que entra una vez y ve a sus tres hijos.

Lo que sí falta alrededor:

- **Un tutor con hijos en dos planteles del mismo grupo escolar.** Hoy
  `Usuario.tenantId` es uno solo y `Usuario.email` es único en toda la tabla.
  Una madre con un hijo en primaria y otro en la secundaria hermana necesita
  dos cuentas con dos correos. Decisión de producto pendiente: si los colegios
  hermanos son inquilinos distintos, hace falta un `UsuarioPlantel` de
  muchos-a-muchos; si son el mismo inquilino con dos sedes, hace falta
  `Sede` y alcance por sede.
- **Custodia compartida con visibilidad distinta.** `puedeConsentir` ya
  distingue quién firma, pero no quién *ve*. Un padre sin patria potestad puede
  tener derecho a ver calificaciones y no a autorizar biométricos. Hace falta
  granularidad de lectura en `RelacionTutorAlumno`.

### 1.2 Cuentas de docente: existen, pero no son «a full»

`DOCENTE` es un rol y `Curso.docenteUsuarioId` lo liga a un curso. Lo que falta
para que un maestro trabaje ahí todo el día:

- **Un docente por curso, y sólo uno.** No hay co-titular, ni auxiliar, ni
  maestro de apoyo, ni suplente. Es `String?` en `Curso`. Hace falta
  `DocenteCurso` de muchos-a-muchos con papel (titular / auxiliar / suplente) y
  vigencia, porque el suplente de marzo no debe seguir viendo el grupo en mayo.
- **No hay catálogo de materias.** `Curso` es `grupo + nombre` en texto libre:
  «Matemáticas» de 3.ºA y «Matemáticas» de 3.ºB son dos cadenas sin relación.
  Sin `Materia` no hay forma de decir «promedio de matemáticas del plantel» ni
  de que un maestro vea sus cinco grupos de la misma materia.
- **No hay horario de clases.** No existe `BloqueHorario`. Sin él no hay «mi
  clase de ahora», ni choques de aula, ni pase de lista por sesión.
- **El maestro no pasa lista.** La asistencia sale del torniquete, que dice si
  el niño **entró al plantel**, no si está en el aula tercera hora. Para un
  colegio serio hacen falta las dos y que no se contradigan: la del torniquete
  es la oficial para la SEP y la del aula es la que detecta al que se salta una
  clase estando dentro.

### 1.3 Cuentas de alumno: no existen, y es la decisión más delicada

Hoy `Alumno` no tiene `Usuario`. Un niño no entra a nada.

**Antes de construirlo hay que decidir, y es decisión tuya, no técnica:**

- **¿Desde qué edad?** Un niño de preescolar no tiene cuenta ni debe tenerla.
  La línea razonable en México es **de secundaria en adelante** (12 años), con
  primaria alta (5.º y 6.º) como opción que el colegio activa por grupo.
- **Consentimiento.** Crear una cuenta a un menor y guardar lo que hace dentro
  es tratamiento de datos personales de un menor: entra en el mismo régimen que
  ya se maneja para el rostro. Hace falta un `PropositoConsentimiento` nuevo —
  `CUENTA_ALUMNO`— y el mismo circuito de aviso versionado.
- **Qué ve el tutor de la cuenta de su hijo.** Un adolescente escribiendo en el
  hilo de una tarea tiene una expectativa de privacidad frente a su compañero,
  no frente a su madre. Y la madre paga. La postura defendible: **el tutor ve
  todo lo académico y nada de lo conversacional privado**, y el alumno lo sabe
  desde el primer día, escrito en la pantalla.
- **Recuperación de contraseña sin correo propio.** Muchos alumnos de secundaria
  no tienen correo. La reposición la hace el colegio, como ya se hace con los
  tutores.

**Qué gana el producto con esto:** el alumno entrega tareas él mismo (hoy la
entrega la registra alguien más), ve su calendario y sus calificaciones, y el
colegio deja de necesitar que la mamá sea el intermediario de todo. Es lo que
convierte esto en un LMS de verdad.

### 1.4 Dirección y administrativos «según el caso»

Hoy `DIRECTOR` manda en todo el plantel y `ADMIN` además en usuarios y
bitácora. En un colegio K-12 real eso no alcanza:

- **Coordinador de nivel**: manda en preescolar y no ve secundaria. No existe
  alcance por nivel en ningún rol.
- **Control escolar**: da altas, corrige expedientes, emite constancias. No
  toca dinero ni puertas.
- **Administración / caja**: cobra y condona, no entra al aula.
- **Prefectura / disciplina**: ve asistencia y retardos de todo el plantel,
  levanta reportes. No existe el concepto de reporte de conducta.
- **Enfermería**: ve alergias y contactos de emergencia. **No hay datos de
  salud en el esquema**, y meterlos sube el nivel de sensibilidad de toda la
  base: son datos sensibles del art. 8, como el rostro.

La forma correcta no es multiplicar roles hasta veinte. Es **rol + alcance**:
un `AsignacionDeAlcance` que diga «esta persona, con este papel, sobre estos
niveles o estos grupos». Los siete roles actuales se quedan como perfiles de
capacidades y el alcance se cuelga aparte.

---

## 2. Avisos: plataforma, correo y WhatsApp

Es lo que más pediste y lo que menos hay.

### 2.1 Lo que existe

`Notificacion` con `canal` (INAPP, WHATSAPP, SMS), `tipo` (ENTRADA, SALIDA,
TAREA, COBRO, CONSENTIMIENTO), `enviadaEn` y `error`. Un puerto de mensajería,
un adaptador de WhatsApp Cloud con pruebas, y un stub de SMS.

### 2.2 Lo que falta

- **El correo no es ni un valor del enum.** Hace falta `CORREO` en
  `CanalNotificacion` y un proveedor de verdad (SES, Resend o Postmark) con
  SPF, DKIM y DMARC del dominio del colegio. Sin eso los avisos van a spam y el
  colegio culpa a la plataforma.
- **Nadie elige el canal.** No hay preferencia por familia ni por tipo de
  aviso. Hace falta `PreferenciaDeAviso(tutorId, tipo, canales[])`, porque la
  misma madre quiere WhatsApp para «no llegó» y correo para «boleta lista».
- **No hay reintentos ni cola.** `error` es una columna que nadie reintenta. Un
  aviso de inasistencia que falla es un aviso que no existió.
- **WhatsApp necesita plantillas aprobadas.** La Cloud API de Meta **no deja
  escribir texto libre** fuera de una ventana de 24 horas desde el último
  mensaje del usuario. Todo aviso saliente tiene que ser una plantilla enviada
  a aprobación, con sus variables. Eso es trabajo administrativo de semanas y
  hay que empezarlo antes que el código.
- **Y cuesta dinero por mensaje.** Con 200 familias y un aviso de entrada
  diario son 4,000 mensajes al mes. A precio de utilidad de Meta en México eso
  se come una parte visible de los $300 anuales por niño. **Hay que modelar el
  costo antes de prometer el canal**, y probablemente WhatsApp deba reservarse
  para lo que de verdad urge —inasistencia, emergencia— y el resto ir por
  plataforma y correo.

### 2.3 La alerta de inasistencia, que es la que puede salir muy mal

Esto es lo que pediste y es la funcionalidad con más filo de todo el sistema.

**Cómo debe decidirse.** Un alumno está ausente cuando pasó su
`jornada.entradaHasta` más una tolerancia, no hay marcaje de entrada suyo, es
día hábil del calendario escolar, y no tiene justificación registrada.

**Y aquí está el peligro:** si el lector de la puerta está muerto, *nadie* tiene
marcaje, y el sistema manda «su hijo no llegó» a doscientas familias cuyos
hijos están sentados en el aula. Eso no es un error de software, es una
llamada de doscientas madres asustadas y probablemente el fin del contrato.

**La defensa ya está construida y hay que cablearla:**
`dominio/salud-puertas.ts` infiere el lector mudo comparando puertas del mismo
sitio. **Ninguna alerta de inasistencia puede salir si la salud de las puertas
no está verde.** Además:

- Un tope duro: si el porcentaje de ausentes de un grupo supera un umbral
  (digamos 40 %), no se manda nada y se avisa a dirección. Un grupo entero
  ausente es un fallo del sistema o un puente, no cuarenta faltas.
- Un solo aviso por alumno y día, idempotente por `(alumnoId, fecha)`.
- Nunca antes de la hora: la tolerancia se cuenta desde el límite del **nivel**
  del alumno, no desde una hora global — es el mismo fallo que ya corregimos en
  el portal, donde el 76 % de los avisos de preescolar eran falsos.
- **Justificantes.** No existe el modelo. Sin él, una madre que ya avisó de que
  su hijo está enfermo recibe la alerta igual, tres días seguidos.

**Lo que hace falta construir:** `TipoNotificacion.INASISTENCIA`,
`Justificante`, el trabajo programado que evalúa por nivel, el candado de salud
de puertas, y la pantalla donde dirección ve qué se mandó y a quién.

### 2.4 Otros avisos que un colegio espera

Entrada y salida en vivo, tarea nueva y tarea por vencer, calificación
publicada, boleta lista, cargo emitido y por vencer, pase de visita, reunión
convocada y recordatorio, cita confirmada, suspensión de clases, y emergencia
del plantel. Todos con la misma tubería: **un solo `ServicioDeAvisos` con
preferencia, plantilla, cola y reintento.** Si cada funcionalidad se escribe su
propio envío, en seis meses hay ocho formas de mandar un mensaje y ninguna
tiene reintentos.

---

## 3. El aula de verdad

### 3.1 Periodos del ciclo

`CicloEscolar` tiene `inicia` y `termina`, y `Boleta.periodo` es una cadena
libre. Eso no aguanta: los promedios, los cierres y las boletas cuelgan del
periodo. Hace falta `PeriodoEvaluacion(cicloId, nombre, inicia, termina,
peso)`, con el peso, porque hay colegios donde el tercer bimestre vale más.

### 3.2 Exámenes y ponderación

`Tarea` es genérica. Un colegio necesita distinguir tarea, proyecto,
participación, examen parcial y examen final, **y cuánto pesa cada tipo**. Sin
ponderación, `Calificacion` es un número suelto y el promedio lo calcula
alguien en una hoja aparte — que es exactamente lo que la plataforma viene a
eliminar.

Hace falta `TipoEvaluacion` con peso por materia y periodo, y que la boleta
derive el promedio en vez de recibirlo.

### 3.3 Calificación final y promoción

No existe cierre de ciclo. Falta: promedio final por materia, promedio general,
criterio de aprobación (en México la escala es 5 a 10, con 6 de mínima
aprobatoria), materias a recuperar, extraordinarios, y la decisión de
promoción de grado. Y detrás, **el paso al siguiente ciclo**: reinscripción,
alumnos que se van, grupos nuevos, y el re-enrolamiento del rostro que el
ADR-0006 ya exige cada ciclo.

### 3.4 Reuniones

No existe nada. Un colegio convoca juntas de padres por grupo, cita
individuales maestro-tutor, y consejos técnicos. Hace falta `Reunion` con
convocatoria, confirmación de asistencia, y —lo que de verdad usa un
maestro— **agenda de citas con horarios disponibles**, para que la junta de
entrega de boletas no se arme por WhatsApp.

### 3.5 Calendario escolar completo

`EventoCalendario` existe y sirve para eventos sueltos. Falta el calendario
**oficial**: el ciclo de la SEP con sus días no laborables, suspensiones,
consejos técnicos, puentes y periodos vacacionales. Importa más de lo que
parece: **el calendario decide qué día cuenta como falta**. Sin él, el sistema
manda alertas de inasistencia un día de consejo técnico.

---

## 4. Dinero

El cobro por alumno y ciclo ya está y funciona. Lo que un colegio pedirá:

- **Descuento por hermano.** Tres hijos son $900 al año hoy. Es la primera
  objeción que va a poner un director.
- **Colegiatura**, que es otra cosa que la cuota de plataforma: mensual, con
  recargo por pago tardío, y con **CFDI con complemento IEDU** para que la
  familia lo deduzca. Eso es facturación mexicana de verdad, no un recibo.
- **Becas y convenios** con porcentaje, no solo la condonación completa que
  existe hoy.
- **Estado de cuenta y recordatorios** escalonados antes del vencimiento.
- **Conciliación**, que ya está anotada como riesgo vivo: si un webhook se
  pierde, el cargo queda pendiente con el dinero cobrado y nadie lo nota.

---

## 5. Orden de construcción

No por tamaño: por lo que desbloquea a lo demás y por lo que puede hacer daño.

**Primero, los cimientos que todo lo demás necesita** — periodos del ciclo,
catálogo de materias, docentes de muchos-a-muchos con su papel, calendario
oficial con días no laborables, y el `ServicioDeAvisos` único con canal, cola y
reintento, incluido el correo. Sin esto, cada funcionalidad posterior se
inventa su propia versión y no hay forma de juntarlas después.

**Segundo, la alerta de inasistencia**, con el candado de salud de puertas y
los justificantes. Es lo que más valor tiene para una familia y lo que más daño
hace si se hace mal.

**Tercero, el aula completa** — tipos de evaluación con peso, exámenes,
promedio derivado, boleta que se calcula sola, y horario de clases con pase de
lista por sesión.

**Cuarto, las cuentas de alumno**, con su consentimiento propio y la decisión
de edad tomada. Va aquí y no antes porque necesita el aula terminada para que
el alumno tenga algo que hacer al entrar.

**Quinto, rol más alcance** para coordinadores y administrativos, y las
reuniones con agenda de citas.

**Sexto, el dinero fino** — hermanos, colegiatura, CFDI con IEDU, becas y
conciliación.

Y en paralelo a todo, lo que no es código: **las plantillas de WhatsApp a
aprobación de Meta desde hoy**, el dominio de correo con SPF y DKIM, y el
modelo de costo por mensaje.

---

## 6. Lo que este plan no resuelve, y hay que decirlo

- **Nada de esto se ha probado contra hardware Hikvision real.** Sin AK/SK de
  producción, todo el camino a HCT sigue siendo teórico, y con él la asistencia
  entera.
- **La prueba con niños reales sigue pendiente** (ADR-0006): nadie ha medido la
  tasa de acierto del rostro en preescolar.
- **La zona horaria está fija en CDMX.** Un plantel de Tijuana vería mal la
  hora en toda la plataforma. Con calendario escolar y alertas por hora, eso
  deja de ser cosmético.
- **La plataforma no afirma cumplimiento de la LFPDPPP** y este plan no lo
  cambia. Añadir cuentas de alumnos y datos de salud **sube** el riesgo, no lo
  baja: cada uno necesita su propósito de consentimiento y su entrada en el
  aviso.
- **El aviso de privacidad sembrado tiene 173 caracteres.** Es un marcador. Un
  colegio real publica el suyo antes de recabar una sola firma.
