# Remates de la web y la app móvil nativa — plan

> Escrito el 2026-09-08 sobre `56a44bb`, con 1 225 pruebas en verde.
> Continúa `docs/PLAN-SISTEMA-CONECTADO.md`.

---

## 0. Dónde estamos

La oleada de ayer entregó cinco cosas. Auditadas contra el código, **cuatro están
de pie** —expediente, pase de lista manual, calificar entregas, lista nominal de
ausentes— con sus permisos por el camino bueno (`grupoIdsVigentes()`, nunca el
campo legado) y con pruebas del límite, no solo del camino feliz.

**La quinta está a medias, y arrastra a las otras.**

### 0.1 El panel que falta y el enlace que promete lo que no existe

En `/academico` hay materias y periodos enteros, pero del tercer cimiento
—asignar un docente a un curso— solo está el **migrador masivo**, que copia el
campo legado. Los tres clientes que hacen el trabajo real están escritos y
**no los llama nadie**:

    lib/api.ts:4349  asignacionDeDocentes.asignar
    lib/api.ts:4360  asignacionDeDocentes.actualizar
    lib/api.ts:4375  asignacionDeDocentes.terminar
    lib/api.ts:4466  plantillaDeDocentes   ← el selector que nunca se construyó

Los endpoints existen, con sus `@Roles` y su `@Auditar`. **Falta la pantalla.**

Y hay una consecuencia que se ve desde el aula: cuando un curso no tiene
maestro, `aula/page.tsx:790` enlaza a «Académico → docentes del curso», que
**no existe**. Peor: un curso creado por dirección nace con
`docenteUsuarioId: undefined`, así que el migrador no tiene nada que copiar y
ese curso no se puede arreglar desde ninguna parte. El comentario del propio
código lo delata —«donde otro turno está construyendo esa pantalla»—: el turno
murió antes de construirla.

Hoy no se puede dar de alta a un auxiliar, ni registrar una suplencia, ni
terminarla.

### 0.2 El expediente es una hoja, no un centro

Se construyó para ser la pieza que conecta el producto. Llegan a él **dos
enlaces, los dos dentro de `/alumnos`**. No enlazan `/inasistencia` —que tiene
el `alumnoId` en la mano—, ni `/docente`, ni `/aula`, ni `/familias`.

Y el **TUTOR no puede llegar nunca**: la API le abre la puerta, la pantalla
tiene copia escrita para él, y el único camino pasa por `/alumnos`, que su rol
no ve. Todo ese trabajo es hoy inalcanzable salvo tecleando la URL.

Además no lleva `@Auditar`, siendo la lectura más sensible del producto —notas,
deuda, teléfonos de los tutores y firmas en una sola respuesta—. Hay precedente:
el QR del alumno sí se audita, y es menos.

### 0.3 Lo que la app móvil exige y hoy no existe

- **No hay canal push.** `CanalNotificacion` es INAPP/WHATSAPP/SMS/CORREO y no
  hay ningún registro de dispositivos. El despachador ya trabaja contra un
  puerto (`Enviador`), así que el adaptador entra limpio; falta la tabla.
- **El token dura 8 horas y no hay refresh.** En el navegador se aguanta; en un
  teléfono significa volver a teclear la contraseña cada día.
- **La política de acceso vive en el cliente** (`components/ui/permisos.ts`, 50
  capacidades). Copiarla al teléfono es el error que NEXARA pagó dos veces.

---

## 1. Lo que NEXARA enseña, y que aquí se aplica desde el minuto uno

Su app es 100 % nativa —Kotlin/Compose e iOS en Swift/SwiftUI, sin WebView ni
Capacitor—, en `apps/mobile-native/{android,ios}` dentro del mismo monorepo.
308 archivos Kotlin y 180 Swift. De recorrerla entera salen cinco lecciones que
valen más que la estructura:

1. **La política de acceso no se copia al cliente.** Allí existe cuatro veces
   —web, API, Kotlin, Swift— con unas 1 170 líneas duplicadas a mano y nada que
   las sincronice. Costó dos incidentes: un rol entero se quedó sin ningún
   panel, y el grupo más numeroso de empleados perdió media app teniendo el
   permiso. **Aquí se saca a un endpoint antes de escribir la primera pantalla.**
2. **Romper la compilación a propósito.** Un bloque de preflight aborta el
   empaquetado de release si falta la keystore o la versión, con un comentario
   que enumera las tres formas de subir un paquete roto a Play. Las tres ya les
   pasaron.
3. **Un solo constructor de HTTP**, con el token entrando por lambda —no por
   valor— para que nunca se capture uno caducado, y el 401 saliendo por un flujo
   global.
4. **El `.gitignore` protege archivos, no formatos.** Su clave de Google Maps
   acabó publicada dentro de un artefacto binario que nadie miró. El escaneo de
   fugas del CI solo leía texto.
5. **Comentar lo que se rompió, no lo que hace el código.** Es lo más valioso de
   su repositorio y ya es la costumbre de este.

Y dos cosas que **no** se copian: el login que prueba cuatro endpoints en
cascada, y los ViewModels sin inyección, que dejaron 94 000 líneas sin una sola
prueba de estado.

---

## 2. La oleada

Convención de siempre: cada agente es dueño de sus archivos, nadie reescribe un
archivo compartido, y en `lib/api.ts` cada quien añade en su propio espacio.
**Un solo agente toca Prisma.**

### Vía A — rematar lo que ya está pagado (3 agentes)

| Agente | Dueño de | Entrega |
|---|---|---|
| **A1-DOCENTES** | `app/academico/**` | El panel que falta: asignar un maestro a un curso con papel y vigencia, cambiar el papel, terminar una suplencia. Los tres endpoints y el helper del selector ya están escritos. Arregla de paso el enlace roto del aula. |
| **A2-EXPEDIENTE** | `app/alumnos/**`, `app/inasistencia/**`, `api/src/escuela/expediente.*`, `api/src/escuela/inasistencia.service.ts` | El expediente como centro: enlaces desde donde ya se tiene el `alumnoId`, `@Auditar` sobre la lectura, y el teléfono del tutor en la lista de ausentes —que existe para llamar y no dice a qué número—. |
| **A3-REMATES** | `app/docente/**`, `app/aula/_piezas/**`, `app/familia/_piezas/tarjeta-hijo.tsx`, `components/ui/permisos.ts` | La puerta del TUTOR al expediente de su hijo. Pruebas de `mi-jornada.ts`, la única pieza pura sin cubrir y la que decide quién sale como «falta». La rúbrica al lado de la caja de calificar. Y cerrar `/academico` al docente, que hoy ve un diagnóstico falso. |

### Vía B — los cimientos que la app exige (2 agentes)

| Agente | Dueño de | Entrega |
|---|---|---|
| **B1-NAVEGACION** | `api/src/escuela/navegacion.*` (nuevo), `packages/dominio/src/acceso.ts` (nuevo) | `GET /me/navegacion`: el menú ya resuelto por el servidor, derivado de **una sola** matriz en el paquete compartido. Con una prueba de contrato que falle si la web y el endpoint divergen. Es la lección número uno de NEXARA y va antes que cualquier pantalla. |
| **B2-PUSH** | `prisma/**` (único con permiso), `api/src/auth/**`, `api/src/escuela/mensajeria/**`, `api/src/escuela/dispositivos.*` | Registro de dispositivos, `CanalNotificacion.PUSH` con su adaptador del puerto `Enviador`, y sesión que aguante un teléfono sin volver a pedir la contraseña cada día. |

### Vía C — la app (1 agente ahora, el resto cuando B esté)

| Agente | Dueño de | Entrega |
|---|---|---|
| **C1-ANDROID** | `apps/movil-nativo/**` (nuevo), `package.json` de la raíz (solo scripts), `scripts/movil-*`, `.gitignore` | El esqueleto con higiene desde el minuto uno: Gradle con catálogo de versiones, preflight de release que rompe la compilación a propósito, `.gitignore` completo, `ApiClient` con token por lambda, sesión cifrada con degradación, y la primera pantalla del papá —«¿llegó mi hijo?»— compilando y corriendo en el emulador. |

**iOS no entra en esta oleada.** Es Windows: no hay Xcode, y escribir Swift que
nadie puede compilar es exactamente el tipo de trabajo que esta oleada viene a
eliminar. Entra cuando exista el flujo de CI en macOS, siguiendo el patrón
`workflow_dispatch` de NEXARA.

---

## 3. Verificación

`npm run typecheck && npm test` en la raíz: las 1 225 siguen en verde, más las
nuevas. Y para C1, además: `gradlew assembleDebug` y la app instalada y abierta
en el emulador, con captura.

---

## 4. Lo que sigue sin resolverse

- Cuentas de alumno, mensajería familia↔escuela, comunicados de dirección,
  cierre de ciclo y promoción de grado, rol + alcance por nivel. Todo sigue
  anotado en `PLAN-SISTEMA-CONECTADO.md` §4.
- Unos veinte clientes muertos en `lib/api.ts`, entre ellos
  `portalFamilia.boletas`: la boleta del hijo sigue escondida al padre.
- Nada se ha probado contra hardware Hikvision real.
