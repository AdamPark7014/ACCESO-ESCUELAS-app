# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-07 (oleada «sistema conectado», tanda 0 / claude-code)

## Hecho en este turno

Plan nuevo en `docs/PLAN-SISTEMA-CONECTADO.md`, escrito sobre evidencia medida,
no leída. Continúa `PLAN-PLATAFORMA-COMPLETA.md`. **Tanda 0 entregada; la
tanda 1 (siete agentes) todavía no ha empezado.**

### 1. El aula estaba apagada para TODOS los maestros, y nadie lo sabía

Medido en `acceso_verify`: `DocenteCurso` **0 filas**, `Materia` **0**,
`PeriodoEvaluacion` **0**, con 39 cursos y 7 usuarios DOCENTE.

Desde S3-ACADEMICO, `alcanceDe()` (`aula.controller.ts:52-68`) resuelve lo que
ve un docente leyendo `DocenteCurso`, y **no hay respaldo al campo legado**.
Tabla vacía = `{grupoIds: [], cursoIds: []}` = cero grupos, cero alumnos, cero
tareas, cero calificaciones que capturar. Y estaba vacía en toda base sembrada
porque **ningún seed la poblaba**: solo se llena creando el curso por la API o
corriendo `POST /docentes/migrar`, que no tiene botón en ninguna parte.

No se vio antes porque el recorte por docente se probó con simulacros, y un
simulacro devuelve las filas que le pides.

**Arreglado sembrando el espinazo** (`seed-escala.ts`, `seed.ts`), idempotente
—tres corridas, MD5 fila a fila idéntico—: 42 `DocenteCurso`, 20 `Materia`,
39/39 cursos con materia, 3 `PeriodoEvaluacion` con pesos que suman `1.000`
exacto en `Decimal(4,3)`, 40 `DiaNoLaborable` del calendario oficial. Los 7
docentes pasan de 0 a entre 1 y 7 cursos.

### 2. El cliente volvía a filtrar por el campo legado

`misCursos` (`lib/api.ts`) filtraba por `Curso.docenteUsuarioId`, que solo
admite **un titular congelado**. Un AUXILIAR o SUPLENTE veía «Mis grupos: 0»,
«De otro docente» sobre su propia materia, y no podía crear tarea ni capturar
calificaciones. El servidor ya le había mandado sus cursos.

Sustituido por `GET /docentes/mis-cursos`, que existía sin usar. Con el caso
delicado cuidado: alcance sin resolver **no** se degrada a «no tienes nada»
—eso es el mismo defecto con otra excusa— sino a lo que el servidor garantiza,
y el 403 sigue mandando. 26 pruebas, incluida una que afirma que los dos
criterios divergen (el typecheck no lo ve: los dos son `T[] -> T[]`).

El sembrado deja los tres casos vivos para poder probarlo:
`docente4@` AUXILIAR vigente · `docente2@` SUPLENTE con `hasta` futuro ·
`docente5@` SUPLENTE con `hasta` vencido, que ya no ve el curso.

### 3. `sembrarCalendario` prometía idempotencia y duplicaba el calendario

`@@unique([tenantId, fecha, nivel])` y el calendario oficial entero se siembra
con `nivel: null`. **En Postgres dos NULL no son iguales**, así que
`skipDuplicates` no tenía nada que evitar. Reproducido en la base:

    nivel = NULL          -> 2 filas para el mismo día
    nivel = 'PREESCOLAR'  -> 1 fila

Correr el endpoint dos veces metía los 38 días otra vez, y `DiaNoLaborable` es
la tabla que decide qué día cuenta como falta: no se ve el día que se duplica,
se ve semanas después en el informe de un niño. Ahora se leen las fechas ya
cargadas y se siembra solo lo que falta. De paso, `yaExistian` lo dice la
lectura previa y no la resta `propuestos - insertados`, que daba un informe
redondo justo cuando algo había salido raro.

### 4. La web pasa de CERO pruebas a 252

Corredor `tsx --test` copiado del patrón de `packages/*`, encadenado al `test`
de la raíz. Ocho suites sobre la lógica pura donde salieron los últimos
defectos reales: dinero, pase de lista, censo, ARCO, día escolar, padrón,
tareas, jornada.

### 5. Esquema (única migración de la oleada)

`20260907120000_calificar_entrega_y_marcaje_manual`, +70 líneas, 0 borradas,
todo nulable o con omisión. `Entrega`: `observacion`, `calificadaEn`,
`calificadaPorId`, `registradaPorId`. `AsistenciaMarcaje`: enum `OrigenMarcaje`,
`origen @default(TORNIQUETE)`, `registradoPorId`, `motivo`. Las 22 758 filas de
marcaje y las 1 640 entregas quedaron correctas sin un solo UPDATE.

**Comprobado:** typecheck limpio en los 7 espacios. `npm test` = **998 pruebas**
(674 Jest + 324 `node:test`), cero fallos. Sembrado verificado con SQL contra
`acceso_b1`.

## Siguiente paso

1. **Lanzar la tanda 1** — siete agentes, repartidos en
   `docs/PLAN-SISTEMA-CONECTADO.md` §2: expediente del alumno (`/alumnos/[id]`),
   puesta en marcha (materias/periodos/asignación docente + los tres
   migradores), portada del docente con pase de lista manual, calificar
   entregas, portal de familia completo, panel de dirección con nombres, y los
   seis defectos de abajo.
2. **Los seis defectos que encontró T0-PRUEBAS-WEB**, cada uno ya con su prueba
   fijando el comportamiento actual y diciendo qué expectativa cambiar:
   - `censo.ts:141` — «hijos sin tutor» clavado en cero; el código contradice a
     sus dos comentarios (dicen que sin padrón no se afirma la falta).
   - `censo.ts:191` vs `:227` — dos «sin portal» que no cuadran entre el KPI y
     el filtro. La API le da la razón a `contar()`.
   - `arco.ts:203` — una CONCEDIDA sin fecha de ejecución vuelve al plazo de
     responder, que suele estar en el pasado: rojo falso sobre un plazo legal.
   - `dinero.ts:428` — el nombre de la familia sale del primer cargo; con
     `/cargos` paginado cambia según la página.
   - `pase-de-lista.ts:269` — `DESCARTADO` suma como presente.
   - `dia-escolar.ts:152` — latente: `esperado` no mira `finDeSemana`.
3. `tsx` no está declarado en `apps/web/devDependencies` (funciona izado desde
   la raíz). Añadirlo obliga a `npm install`; hacerlo en un turno tranquilo.
4. Ops: plantilla digest en Meta; no encender flags automáticos sin allowlist.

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
  hora?) solo con `TORNIQUETE`, y el informe dice cuántos dejó fuera. Nunca se
  descartan en silencio.
- **`DocenteCurso` es la autoridad sobre quién da un curso.**
  `Curso.docenteUsuarioId` es un testigo de migración y no decide nada. Si
  vuelve a aparecer un filtro por ese campo en la web, es el defecto de arriba
  volviendo.
- **Un índice único con una columna nulable no impide duplicados.** Dos NULL no
  son iguales en Postgres. Si el `skipDuplicates` de un `createMany` depende de
  una columna que va siempre en `null`, no está haciendo nada.
- **El clúster de agentes vive en el puerto 55444** (rol `hik`), una base por
  agente. Compilar la API a `dist-<agente>`, nunca a `dist/`.
