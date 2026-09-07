# El sistema conectado — plan de la oleada

> Escrito el 2026-09-07 sobre `81bcbb5`, con 672 pruebas en verde y el árbol
> limpio. Todo lo que se afirma aquí se comprobó contra el código o contra la
> base de verificación (`acceso_verify`, puerto 55444: 202 alumnos, 232 tutores,
> 23 188 marcajes, 39 cursos, 1 534 calificaciones, 1 640 entregas).

Continúa `docs/PLAN-PLATAFORMA-COMPLETA.md`, que sigue siendo el mapa de destino.
Esto es el tramo siguiente: **conectar lo que ya está construido**.

---

## 0. El diagnóstico, en una frase

Hay tres módulos completos —docentes, materias y periodos: 25 endpoints, sus
servicios, sus migradores con simulacro y deshacer— **sin una sola pantalla**, y
la tabla de la que dependen está **vacía en toda base sembrada**. El producto no
tiene un problema de funcionalidad que falta. Tiene un problema de cables sueltos.

### 0.1 El defecto que apaga el aula de todos los maestros

Lo encontré midiendo, no leyendo:

```
acceso_verify:  filas_docentecurso        | 0
                cursos                    | 39
                cursos_con_titular_legado | 39
                usuarios_docente          | 7
                periodos                  | 0
                materias                  | 0
```

`DocenteCurso` es la autoridad desde S3-ACADEMICO: `alcanceDe()` en
`apps/api/src/escuela/aula.controller.ts:60-66` resuelve el alcance de un DOCENTE
con `cursoIdsVigentes()` y `grupoIdsVigentes()`, que leen esa tabla. **No hay
respaldo al campo viejo.** Si la tabla está vacía, el servidor le devuelve
`{ grupoIds: [], cursoIds: [] }` a todo maestro: cero grupos, cero cursos, cero
alumnos, cero tareas, cero calificaciones que capturar.

Y está vacía siempre, porque **ningún sembrado la puebla**: ni `seed.ts` ni
`seed-escala.ts` la tocan. Solo se llena por dos caminos, y los dos exigen que
alguien actúe: crear el curso por la API (`lms.service.ts:125-134`) o correr
`POST /docentes/migrar` — que **no tiene botón en ninguna parte**.

Lo mismo con `Materia` (0 filas) y `PeriodoEvaluacion` (0 filas), que tienen sus
propios migradores igual de invisibles.

Nadie lo vio porque el recorte por docente se probó con simulacros, y un
simulacro devuelve las filas que le pides. La base real devuelve cero.

### 0.2 El resto del mapa

| Hueco | Evidencia |
|---|---|
| El cliente vuelve a filtrar por el campo legado | `apps/web/lib/api.ts:1464-1470` (`misCursos`) filtra por `docenteUsuarioId`, que solo admite un titular congelado. Un AUXILIAR o SUPLENTE ve ceros y no puede escribir en su propio curso. El comentario que lo justifica —«el servidor no lo hace»— dejó de ser cierto. |
| Las entregas no se pueden calificar | `Entrega.calificacion` existe (`schema.prisma:711`) y 1 316 de 1 640 vienen puestas del sembrado. **No hay endpoint que las escriba.** El propio código lo confiesa en `lib/api.ts:1350-1354`. |
| No hay pase de lista manual | El único escritor de `AsistenciaMarcaje` en producción es la proyección de eventos del torniquete. Si el lector muere, un maestro no puede marcar presente a nadie ni pedir la reproyección (es ADMIN/DIRECTOR/OPERADOR). |
| No existe el expediente del alumno | Cero rutas dinámicas en toda la web (`/alumnos/[id]` no existe) y ningún `GET /alumnos/:id`. Hay trozos sueltos —calificaciones, boletas, consentimiento, QR, promedios— y nadie los junta. La ficha actual (`alumnos/_piezas/ficha.tsx`) es solo de control de acceso. |
| Las 25 pantallas son islas | 31 enlaces cruzados en todo el árbol, la mitad «volver a /familia». Sin migas de pan, sin búsqueda global, sin atajos. |
| El portal no dice si el hijo entregó | El servidor ya lo calcula para el digest (`digest-semanal.service.ts:181-230`). La portada solo lista qué toca. |
| La boleta del hijo está escrita y escondida | `portalFamilia.boletas` (`lib/api.ts:988-992`) no lo llama nadie. El padre tiene que salir al menú de staff. |
| El promedio del portal es un entero | «Promedio 82». `GET /alumnos/:id/calificaciones` y `/ciclos/:c/alumnos/:a/promedios` desglosan por materia y por periodo, admiten TUTOR, y no se llaman. |
| Con tres hijos el portal se degrada callado | 5 tareas para toda la familia, no 5 por hijo (`_piezas/tareas.ts:31`); avisos sin etiqueta de hijo aunque `Notificacion.alumnoId` existe; 15 filas de consentimiento apiladas; orden por fecha de alta. |
| No hay canal familia→escuela | Cero mensajería en el esquema. Lo más parecido es el comentario de tarea, que es **público** por diseño y exige que exista una tarea. |
| `REUNION` es un aviso que nada puede emitir | `TipoNotificacion.REUNION` y su plantilla de WhatsApp existen; no hay `model Reunion`. |
| La web no tiene una sola prueba | ~4 000 líneas de lógica pura sin cubrir: `dinero.ts` (453), `pase-de-lista.ts` (362), `arco.ts` (297)… La API tiene 672 pruebas. Los últimos defectos reales salieron en la web. |
| 40 endpoints huérfanos | Módulos enteros al 0 % de interfaz: `docentes` (8/8), `materias` (8/8), `periodos` (9/9). |
| El panel no contesta la pregunta de las 8:30 | «¿Quién faltó hoy y a quién se le avisó?». El servidor **ya devuelve la lista nominal** con `avisado` por alumno (`inasistencia.service.ts:378-388`, comentada como «lista corta para que dirección pueda llamar por teléfono»). El tipo del cliente **no declara ese campo** (`lib/api.ts:3484-3503`) y ninguna pantalla lo pinta. |
| El KPI de dinero es un conteo de filas | «Cargos pendientes: 77». El director no sabe si son 23 mil pesos o 770 mil. El importe existe, pero solo dentro de `/cobranza`. |
| Dirección no puede mandar un comunicado | Cero endpoints que acepten un título y un cuerpo escritos por una persona. Hay cola con reintentos, preferencia de canal y plantilla de WhatsApp aprobada — toda la fontanería— y el único envío masivo es un texto fijo de onboarding. |
| Un curso creado por dirección se queda sin docente para siempre | `app/aula/page.tsx:274-280` manda `docenteUsuarioId: undefined` si quien lo crea no es docente, y no hay pantalla para asignarlo después. |
| Las contraseñas se entregan en el pasillo | No hay correo de invitación, ni enlace de un solo uso, ni «olvidé mi contraseña». Con 200 familias son 200 conversaciones. |
| No hay cierre de ciclo ni promoción de grado | Cero endpoints que creen `CicloEscolar` o `GrupoEscolar`. El contrato se firma en junio, que es justo cuando el colegio necesita pasar 200 alumnos de grado y rearmar grupos. |

---

## 1. Lo que esta oleada arregla, y por qué en este orden

El criterio no es el tamaño: es **qué desbloquea a lo demás** y **qué está roto
ahora mismo para un usuario real**.

1. **Los cimientos de datos**, porque hasta que `DocenteCurso` tenga filas, todo
   lo que se construya para el docente se prueba contra un aula vacía.
2. **El bucle de la calificación**, porque cierra al mismo tiempo el trabajo del
   maestro y la pregunta del padre.
3. **El expediente del alumno**, porque es la pieza que convierte 25 pantallas
   sueltas en un producto: todo apunta ahí y desde ahí se llega a todo.
4. **El portal completo**, porque es quien paga.
5. **La intuitividad**, al final, cuando ya hay a dónde ir.

---

## 2. La oleada

Convención de `docs/AGENT_PROMPTS_F1_F3.md`: cada agente es dueño de sus archivos
y **nadie reescribe un archivo compartido**. En `lib/api.ts` cada quien añade en
su propio espacio con comentario de dueño. **Nadie toca Prisma después de la
tanda 0.**

Cada agente trabaja contra su propia base del clúster 55444 (`acceso_b1`,
`acceso_w1`…) y compila a su propio `dist-*`; el `dist/` compartido ya provocó
una colisión y está en el «no tocar».

### Tanda 0 — cimientos (3 agentes, en paralelo, sin solaparse)

| Agente | Dueño de | Entrega |
|---|---|---|
| **T0-DATOS** | `apps/api/prisma/schema.prisma`, `prisma/migrations/**`, `prisma/seed*.ts` | **Único turno con permiso de tocar Prisma.** Siembra el espinazo académico (`DocenteCurso` con papeles y suplencias, `Materia`, `PeriodoEvaluacion` con pesos que suman 1, `DiaNoLaborable`) para que el aula deje de estar vacía. Y añade, de una sola vez, lo que la tanda 1 necesita: calificación de entrega con retroalimentación y autoría; y origen y autor del marcaje de asistencia. Nada más: un modelo sin pantalla es la enfermedad que esta oleada viene a curar. |
| **T0-DOCENTE-ALCANCE** | `apps/web/lib/api.ts` (`misCursos`), `app/page.tsx`, `app/aula/**`, `app/boletas/**`, `app/calendario/**` | Mata el filtro por el campo legado y lo sustituye por `GET /docentes/mis-cursos`, que ya existe y nadie llama. Un suplente deja de ver ceros. Con pruebas: es el defecto que el typecheck no puede ver. |
| **T0-PRUEBAS-WEB** | `apps/web/package.json` (script `test`), `apps/web/app/**/_piezas/*.spec.ts` | Arranca la cobertura de la web por donde más duele: `dinero.ts`, `pase-de-lista.ts`, `arco.ts`, `dia-escolar.ts`. No toca ningún `.tsx`. |

### Tanda 1 — conexión (6 agentes, en paralelo)

| Agente | Dueño de | Entrega |
|---|---|---|
| **T1-EXPEDIENTE** | `apps/api/src/escuela/expediente.*`, `apps/web/app/alumnos/**` | `GET /alumnos/:id/expediente` y la ruta `/alumnos/[id]`: una sola pantalla con quién es, su grupo, su asistencia del periodo, sus calificaciones por materia, sus entregas, su saldo, su familia y sus consentimientos. Enlazable, compartible, con permisos por rol —el tutor solo la de sus hijos, el docente solo la de sus grupos—. |
| **T1-PUESTA-EN-MARCHA** | `apps/web/app/onboarding/**`, `apps/web/app/academico/**` (nueva) | Los tres módulos huérfanos, en la pantalla donde un director monta su colegio: catálogo de **materias**, **periodos con peso** (que la API se niega a promediar si no suman 1, y no hay botón para cuadrarlos) y **asignación de docentes a cursos** con papel y vigencia. Más los tres migradores con su simulacro y su deshacer, que ya existen y nadie expone. Es lo que impide que el colegio 2 repita el §0.1. |
| **T1-DOCENTE** | `apps/web/app/docente/**`, entrada nueva en `navegacion.tsx` | La portada del maestro: mis grupos de hoy, qué vence, qué falta por capturar antes de que cierre el periodo, quién faltó. Y el pase de lista manual, marcado como manual para no contaminar el informe de puntualidad. |
| **T1-CALIFICAR** | `apps/api/src/escuela/lms.*`, `apps/web/app/aula/**` | Cierra el bucle: ver quién entregó (no un contador), calificar la entrega y escribir retroalimentación. Las rúbricas, que llevan cuatro endpoints y un tipo en el cliente esperando pantalla. Y que un curso creado por dirección deje de nacer sin maestro. |
| **T1-PORTAL** | `apps/web/app/familia/**` | Lo que el padre ya pagó y no ve: si entregó, la boleta, la calificación por materia, el calendario del hijo, quién es el maestro. Y que con tres hijos no se degrade: por hijo, no por familia. |
| **T1-DIRECCION** | `apps/web/app/page.tsx`, `apps/web/app/inasistencia/**` | La pregunta de las 8:30 contestada con nombres: quién faltó hoy, a quién ya se le avisó y a quién hay que llamar. El dato ya viaja en la respuesta y el cliente lo descarta. Y el KPI de dinero en pesos, no en número de filas. |

### Tanda 2 — intuitividad (2 agentes, cuando lo anterior esté en disco)

| Agente | Entrega |
|---|---|
| **T2-NAVEGACION** | Búsqueda global —un cuadro que encuentra alumno, familia, grupo o maestro y lleva a su expediente—, migas de pan y enlaces cruzados desde cada lista hacia el expediente. |
| **T2-REVISION** | Recorrido de las tres caras a 375 px y en escritorio, con datos reales, contra `/estilo`. Y la revisión cruzada de lo que las cinco manos de la tanda 1 hayan duplicado. |

---

## 3. Verificación

No basta con que compile.

```bash
npm run typecheck && npm test
```

Las 672 pruebas siguen en verde, más las nuevas. Y después, contra la base real:

1. Entrar como DOCENTE y comprobar que ve sus grupos —hoy ve cero—.
2. Entrar como suplente y comprobar que también.
3. Calificar una entrega y verla aparecer en el portal del padre.
4. Simular el lector muerto y pasar lista a mano; comprobar que el marcaje
   manual **no** cuenta como puntualidad de torniquete.
5. Abrir el portal con un tutor de tres hijos a 375 px.
6. Correr el migrador en simulacro sobre `acceso_verify` y comprobar que
   deshacer deja la base como estaba.

---

## 4. Lo que esta oleada NO hace, dicho a tiempo

- **Cuentas de alumno.** Siguen sin existir y siguen siendo la decisión más
  delicada (`PLAN-PLATAFORMA-COMPLETA.md` §1.3): hace falta la línea de edad,
  un propósito de consentimiento propio y `Alumno.fechaNacimiento`, que tampoco
  está. Van después del aula terminada, no antes, porque un alumno que entra a
  un aula a medias no tiene nada que hacer dentro.
- **Mensajería familia↔escuela.** Es un módulo entero —hilos, no leídos,
  moderación, retención— y meterlo a medias es peor que no tenerlo.
- **Reuniones.** Se quedan fuera a propósito, y no por falta de ganas: el
  esquema tendría que crecer con `Reunion` y sus asistentes, y en esta oleada
  ningún agente construye su pantalla. Un modelo sin pantalla es exactamente el
  problema que aquí se está curando —`TipoNotificacion.REUNION` ya lleva meses
  siendo un aviso que nada puede emitir— y añadir un segundo caso no lo mejora.
  Entran en la siguiente, con su pantalla en el mismo turno.
- **Comunicados de dirección a las familias.** Es el hueco de mayor valor
  comercial que queda —un colegio que no puede avisar «mañana no hay clases»
  desde su sistema se queda en WhatsApp, y entonces el sistema es opcional—.
  Se queda fuera porque necesita entidad de comunicado con destinatarios
  segmentados, borrador, acuse y moderación, y eso no cabe en esta oleada sin
  hacerlo mal. **Es lo primero de la siguiente.**
- **Cierre de ciclo y promoción de grado.** Es lo que decide la renovación,
  porque el contrato se firma en junio y es justo cuando el colegio necesita
  pasar 200 alumnos de grado, rearmar grupos y volver a enrolar rostros. No hay
  endpoint que cree un `CicloEscolar` ni un `GrupoEscolar`. Va después de esta
  oleada porque necesita el expediente y los periodos ya de pie.
- **Rol + alcance por nivel** para coordinadores. Hoy dar de alta a la
  coordinadora de primaria obliga a darle el plantel entero, cobranza y ARCO
  incluidos, y eso empuja a compartir una cuenta de DIRECTOR — que destruye el
  valor de la bitácora, que es el argumento de venta.
- **Invitación y recuperación de contraseña.** Hoy se entrega en el pasillo.
- **CFDI, becas, hermanos y conciliación de pagos.**
- Nada de esto se ha probado contra hardware Hikvision real.
