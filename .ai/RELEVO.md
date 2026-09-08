# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-07 (oleada «sistema conectado», tanda 1 rescatada / claude-code)

## Hecho en este turno

Plan en `docs/PLAN-SISTEMA-CONECTADO.md`. La **tanda 0 cerró completa** en
`a16f28e` (ver abajo). De la **tanda 1, siete agentes, seis murieron a media
escritura** por el límite de sesión de las 17:00. Su trabajo estaba en disco sin
commitear: se rescató en `09aaa42` antes de tocar nada, y este turno lo dejó
compilando, en verde y —lo que importa— **alcanzable**.

### Lo que estaba roto al recoger

1. **`lib/api.ts` no compilaba**: tres choques de nombre entre agentes que
   editaron el archivo compartido a la vez.
   - `MarcajeDelDia` declarado dos veces (mismo alias) → se quitó el segundo.
   - `CursoDelPlantel`: un alias viejo y una interfaz nueva **con forma
     distinta** → la nueva pasa a `CursoDeLaPuestaEnMarcha`.
   - `calendarioEscolar` dos veces, y **no eran lo mismo**: uno sirve
     `/calendario` (eventos que alguien programó), el otro
     `/inasistencia/calendario` (`DiaNoLaborable`, la tabla que decide qué día
     cuenta como falta). El segundo pasa a `diasNoLaborablesEscolares`. No
     tenía consumidores todavía, así que el cambio no arrastró nada.

2. **Dos secciones enteras eran código muerto**: `app/academico/_piezas/`
   (2 792 líneas) y `app/docente/_piezas/` (516) tenían sus piezas terminadas y
   **ninguna `page.tsx`**, así que la ruta no existía. Escritas en este turno:
   - `app/academico/page.tsx` — el diagnóstico del espinazo («tu colegio tiene
     N cursos sin materia, 0 periodos, 0 asignaciones; mientras no haya
     asignaciones **ningún maestro ve su aula**»), los paneles de materias y
     periodos, y el migrador de docentes con simulacro y deshacer.
   - `app/docente/page.tsx` — la portada del maestro: el día no laborable,
     quién vino hoy, sospecha de lector muerto, el periodo abierto y lo que
     vence. Y el **pase de lista a mano**, que es lo que faltaba cuando el
     torniquete se cae.
   - Entradas de menú para las dos, que tampoco existían.

3. **`sembrarCalendario` prometía idempotencia y duplicaba el calendario.**
   `@@unique([tenantId, fecha, nivel])` con `nivel: null` en todo el calendario
   oficial: en Postgres dos NULL no son iguales, así que `skipDuplicates` no
   tenía nada que evitar. Reproducido en la base:

       nivel = NULL          -> 2 filas del mismo día
       nivel = 'PREESCOLAR'  -> 1 fila

   Arreglado con lectura previa **y** `id` determinista (lo segundo lo añadió
   otra sesión encima, y cierra la carrera que la lectura sola deja abierta).
   `yaExistian` ya no sale de restar `propuestos - insertados`, que daba un
   informe cuadrado justo cuando algo había salido raro.

### Lo que trajo la tanda 0 (`a16f28e`)

- **El aula estaba apagada para todos los maestros.** `DocenteCurso` con 0
  filas en toda base sembrada; `alcanceDe()` la lee y **no hay respaldo al
  campo legado**, así que el servidor contestaba `{grupoIds: [], cursoIds: []}`.
  Sembrado el espinazo: 42 `DocenteCurso`, 20 `Materia`, 39/39 cursos con
  materia, 3 `PeriodoEvaluacion` con pesos `1.000` exacto, 40 `DiaNoLaborable`.
- **El cliente volvía a filtrar por `docenteUsuarioId`**, que solo admite un
  titular congelado: un auxiliar o suplente veía ceros. Sustituido por
  `GET /docentes/mis-cursos`.
- **La web pasó de 0 pruebas a 252.**
- Migración `20260907120000`: `Entrega.observacion/calificadaEn/calificadaPorId/
  registradaPorId` y `AsistenciaMarcaje.origen/registradoPorId/motivo`.

### 4. El portal del padre, cableado (segunda mitad del turno)

Las cuatro piezas que T1-PORTAL dejó escritas y sin importar ya están en
`familia/page.tsx`. **Cero piezas muertas en toda la web.**

- **`ordenarHijos`** — el servidor los manda por `creadoEn desc`, o sea fecha
  de alta: orden arbitrario para un papá, y que **cambia** si administración
  rehace un expediente. Con un hijo daba igual; con tres, las tarjetas se le
  reordenaban solas.
- **Calificación por materia.** Antes: «Promedio 82». Ahora el desglose, con
  las reprobadas en negrita —**no en rojo**: verde, ámbar y rojo están
  reservados al semáforo de acceso—. La aritmética a mano se sustituyó por
  `materiasDelTramo`/`promedioDelTramo`, que hacen lo mismo pero probadas y
  siguen acotando al periodo.
- **«Lo que viene».** Sección nueva: eventos del calendario y días sin clases,
  los dos servidos por la API y abiertos al TUTOR desde hace meses y que el
  portal no enseñaba. Los días sin clases van **arriba** de los eventos:
  «mañana no hay clases» cambia lo que un padre hace esta noche. Un consejo
  técnico de secundaria no se le enseña a la madre de un niño de preescolar.
- **Cargos por hijo.** El desglose se recortaba a los cuatro primeros cargos
  del montón: con tres hijos y dos ciclos truncaba antes de nombrar al tercero.
  Ahora el recorte es de tres cargos **dentro de cada hijo**.

**Comprobado:** typecheck limpio en los 7 espacios. `npm test` = **1 225
pruebas** (781 Jest en 58 suites + 444 `node:test`), cero fallos.

Cuentas de prueba del sembrado: `docente4@` AUXILIAR vigente · `docente2@`
SUPLENTE con `hasta` futuro · `docente5@` SUPLENTE vencida, que ya no ve el
curso.

## Siguiente paso

1. Los agentes muertos dejaron cosas a medias que no se han revisado una por
   una: `expediente.*` en la API con su `/alumnos/[alumnoId]` (esa sí completa),
   `asistencia-manual.*`, `aula/_piezas/{entregas,rubricas}` y
   `inasistencia/_piezas/ausentes`. Compilan y están importadas, pero **nadie
   las ha recorrido en pantalla con datos**.
2. La portada del docente **no calcula qué calificaciones faltan por capturar**,
   a propósito: `capturaDelCurso` necesita las calificaciones alumno por alumno
   y no hay ruta por curso. Serían ~180 peticiones contra un techo de 120/min.
   Falta `GET /cursos/:id/calificaciones`.
3. Los seis defectos que cazó T0-PRUEBAS-WEB **ya están corregidos** por
   T1-DEFECTOS, con sus pruebas dadas la vuelta.
4. `tsx` no está declarado en `apps/web/devDependencies` (funciona izado desde
   la raíz). Añadirlo obliga a `npm install`.

## No tocar

- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`faltasTipicasDelGrupo: null` no es cero.**
- **Un retardo no es una falta.**
- **Todo promedio que se enseñe al lado de las faltas se acota al mismo tramo.**
- **No encender `INASISTENCIA_AUTOMATICA` ni `DIGEST_SEMANAL_ACTIVO` sin
  allowlist + candados / plantilla Meta.**
- **Nada de objetos ni funciones sueltos en las props de `Tabla`.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
- **Un marcaje `MANUAL` no cuenta como puntualidad de torniquete.** La
  asistencia (¿vino?) se cuenta con todos los orígenes; la puntualidad (¿a qué
  hora?) solo con `TORNIQUETE`, y el informe dice cuántos dejó fuera.
- **`DocenteCurso` es la autoridad sobre quién da un curso.**
  `Curso.docenteUsuarioId` es un testigo de migración y no decide nada. Si
  vuelve a aparecer un filtro por ese campo en la web, es el defecto volviendo.
- **Un índice único con una columna nulable no impide duplicados.** Dos NULL no
  son iguales en Postgres. Si el `skipDuplicates` de un `createMany` depende de
  una columna que va siempre en `null`, no está haciendo nada.
- **`calendarioEscolar` y `diasNoLaborablesEscolares` no son lo mismo.** Un
  evento de más es un renglón en la rejilla; un día no laborable de menos son
  doscientos avisos de «su hijo no llegó» un día de consejo técnico.
- **Varios agentes sobre `lib/api.ts` chocan por nombre, no por línea.** El
  typecheck lo caza, pero solo al final: si vuelves a repartir ese archivo,
  reparte también los prefijos de nombre.
- **El clúster de agentes vive en el puerto 55444** (rol `hik`), una base por
  agente. Compilar la API a `dist-<agente>`, nunca a `dist/`.
