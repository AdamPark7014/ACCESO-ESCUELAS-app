# RELEVO

> Protocolo: `C:\dev\scripts
elevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-08 (app Android nativa + rescate de la oleada de remates / claude-code)

## Hecho en este turno

Plan en `docs/PLAN-MOVIL-Y-REMATES.md`. Se lanzaron **seis agentes en tres
vías** y **los seis murieron a media escritura** por el límite de sesión (mismo
patrón que el 07-09). Su trabajo se rescató en `72cf33f` antes de tocar nada, y
este turno lo dejó compilando y en verde.

### 1. La app Android nativa arranca y corre

`apps/movil-nativo/android` — Kotlin + Jetpack Compose, **sin WebView ni
Capacitor**, siguiendo la partición de `NEXARA-app/apps/mobile-native`.

El agente dejó el esqueleto de Gradle entero y **un solo archivo Kotlin**, así
que la app no compilaba: no había Activity. Escrito en este turno:

- `dominio/DiaDelHijo.kt` — la lógica pura que contesta «¿llegó mi hijo?», con
  las tres reglas que la web pagó caras: puntualidad de **tres** estados,
  retardo ≠ falta, y sin hora de corte **nunca** se afirma «no llegó».
- `datos/` — `AlmacenSesion` (cifrado con degradación a claro si el Keystore
  del fabricante está roto), `ClienteApi` (**token por lambda**, no por valor),
  `ApiEscuela`, `RepositorioPortal`.
- `ui/` — `Tema` (el semáforo de acceso FUERA del `ColorScheme`, para que un
  cambio de marca no lo arrastre), `ModeloPortal` (inyección por constructor y
  reloj inyectado, para que la decisión se pueda probar) y `ActividadPrincipal`.
- Se añadió **KSP + codegen de Moshi**: es la deuda que el propio informe de
  NEXARA señala en su §7.4 (reflexión ⇒ reglas `-keep` a mano y fallos que solo
  aparecen en producción).

**Comprobado de verdad**, no afirmado: `assembleDebug` produce un APK de
12,7 MB · `testDebugUnitTest` pasa **17 pruebas** · la app se instala en el
emulador, arranca sin excepciones y pinta la pantalla de acceso (captura en el
turno).

**NO comprobado:** el ciclo completo de entrar con un tutor real y ver a sus
hijos. El clúster de Postgres del puerto 55444 estaba caído y Docker parado, así
que no hubo contra qué autenticar. **Es lo primero que hay que hacer.**

### 2. Lo que dejaron los otros cinco agentes

Todo compila y está en verde, pero **solo A1 quedó completo**:

| Vía | Estado |
|---|---|
| **A1-DOCENTES** | **Listo.** `panel-docentes.tsx` + `docentes.ts` + spec, montado en `/academico`. Cierra el hueco que impedía dar de alta un auxiliar o una suplencia. |
| **A2-EXPEDIENTE** | Parcial. `@Auditar` sobre la lectura del expediente y el teléfono del tutor en la lista de ausentes. |
| **A3-REMATES** | Parcial. Pruebas de `mi-jornada.ts`, entregas, `permisos.ts`, tarjeta del hijo. |
| **B1-NAVEGACION** | **A medias.** `packages/dominio/src/acceso.ts` (687 líneas, la matriz compartida) está escrito; **el endpoint `GET /me/navegacion` NO existe.** |
| **B2-PUSH** | **A medias.** Migración `20260908120000` con `DispositivoPush`, `SesionUsuario` y `CanalNotificacion.PUSH`; `puerto.ts` extendido. **No hay controlador, ni servicio, ni adaptador de envío.** |

### 3. Dos contratos rotos que arreglé al recoger

- `CanalNotificacion.PUSH` entró en el enum y la pantalla de preferencias del
  padre no compilaba: le faltaba la etiqueta. Se llama **«En el teléfono»** y no
  «Push»: una madre no tiene por qué saber esa palabra.
- `situacionDe()` de `/inasistencia` pedía un `AusenteDelDia` entero y el bloque
  «Por qué no se avisó» le fabricaba uno de mentira, así que cada campo nuevo de
  la fila rompía esa llamada —pasó con el teléfono—. Ahora pide un
  `Pick<...>` de los dos campos que de verdad lee.

**Comprobado:** typecheck limpio en los 7 espacios. `npm test` = **1 330
pruebas** (790 Jest en 59 suites + 540 `node:test`), cero fallos. Más 17 en
Android.

## Siguiente paso

1. **Levantar una base y probar el ciclo del papá en la app.** Entrar con un
   tutor sembrado y comprobar que ve a sus hijos y su hora de llegada. Es lo
   único de la app que no está verificado. El clúster del 55444 está caído y
   Docker parado (`Start-Service com.docker.service` pide elevación).
2. **Rematar B1**: `packages/dominio/src/acceso.ts` está escrito y no lo usa
   nadie. Falta `GET /me/navegacion` y su prueba de contrato. **Va antes de
   escribir más pantallas en Kotlin**: es lo que impide copiar `permisos.ts` al
   teléfono, que es el error que a NEXARA le costó dos incidentes.
3. **Rematar B2**: el esquema de push está puesto y no hay endpoint de alta de
   dispositivo, ni adaptador de envío, ni política de canal. Hoy `PUSH` es un
   valor de enum que nada produce — la misma enfermedad que `REUNION`.
4. La portada del docente **no calcula qué calificaciones faltan por capturar**,
   a propósito: `capturaDelCurso` necesita las calificaciones alumno por alumno
   y no hay ruta por curso. Serían ~180 peticiones contra un techo de 120/min.
   Falta `GET /cursos/:id/calificaciones`.
5. Los seis defectos que cazó T0-PRUEBAS-WEB **ya están corregidos** por
   T1-DEFECTOS, con sus pruebas dadas la vuelta.
6. `tsx` no está declarado en `apps/web/devDependencies` (funciona izado desde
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
- **En la app, el día se calcula con la zona del COLEGIO.** `RelojEscolar` no
  llama nunca a `ZoneId.systemDefault()`. Un papá de viaje pediría la
  asistencia de mañana y leería que su hijo no llegó.
- **El semáforo de acceso vive fuera del `ColorScheme` de Material.** Si
  estuviera dentro, un colegio que cambie su marca arrastraría el verde de
  «entró». Ver `ui/Tema.kt`.
- **En Kotlin, el token entra en el cliente HTTP como lambda, no como valor.**
  Con el valor, el cliente queda construido con el token de ese instante y
  sigue mandando el viejo después de renovar.
- **No escribir un espejo de `permisos.ts` en Kotlin.** Ver el punto 2 de
  «Siguiente paso».
- **El clúster de agentes vive en el puerto 55444** (rol `hik`), una base por
  agente. Compilar la API a `dist-<agente>`, nunca a `dist/`.
