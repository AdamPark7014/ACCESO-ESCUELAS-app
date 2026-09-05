# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-04 (oleada de interfaz, tandas 1 y 2 / claude-code)

## Hecho en este turno

Cierre de la oleada de interfaz: **once agentes** en tres tandas sobre las
diecinueve pantallas, más el trabajo de coordinación. Antes de tocar nada se
rescató en `b6b81f8` lo que los cuatro agentes de la tanda 1B habían dejado sin
commitear cuando murió el proceso anterior.

**Tanda 1B** (`acceso`, `cobranza`, `aula`, `boletas`, `calendario`,
`privacidad`, `bitacora`, `usuarios`): entregada completa.
**Tanda 1B-bis** (`alumnos`, `familias`, `onboarding`): las tres que P8-GOBIERNO
no alcanzó, rehechas.
**Tanda 2** (C1 chasis + las tres caras, C2 las nueve de gestión): accesibilidad,
coherencia y deduplicación.

### Lo que arreglé yo como coordinador, fuera del ámbito de cualquier agente

- **Un tutor podía marcar su propio cargo de $300 como PAGADO sin pagar.**
  Encontrado probando la API en vivo, no leyendo código. Dos mitades:
  `POST .../checkout` aceptaba `{"proveedor":"DEMO"}` de un TUTOR, y
  `resolverProveedorEfectivo` **cae a DEMO cuando faltan las llaves de Stripe**
  — que es el estado de todo colegio recién instalado, así que el botón «Pagar
  con tarjeta» del portal saldaba el cargo solo. El atajo de piloto se conserva
  para el personal (es deliberado y tiene prueba propia); para la familia ahora
  es 403 si pide simulación y 503 si el colegio no tiene pasarela. Además el
  controlador ya no usa `DEMO` como valor por omisión: un cuerpo vacío daba el
  cargo por pagado. **Dos pruebas de regresión** y verificado en vivo en las
  tres formas del ataque.
- **White-label por colegio, cableado de verdad.** La arquitectura lo esperaba
  (`Proveedores` aceptaba `marca`, `crearTema` la pasa por `paletaDeMarca`) pero
  **nadie traía el dato**: el tema se construye por encima de `SesionGuard`, que
  es quien sabe de qué plantel es el usuario. Se resolvió con
  `contexto-marca.tsx` (estado arriba, se rellena desde abajo) y
  `sincronizar-marca.tsx`. Y faltaba la otra mitad: el color solo llegaba a la
  paleta de MUI, no a los tokens `--ae-*` que consume medio sistema en CSS puro
  — un colegio verde veía su escudo sobre una interfaz azul. Ahora se
  sobrescriben los cinco `--marca-primario*` en `:root` y todo lo demás deriva.
- **Comentario mentiroso en `app/cuenta/page.tsx`.** Describía como vigente un
  fallo de `pedir()` que ya estaba corregido, y decía que arreglarlo era tarea
  pendiente. Engañó a un agente, que me lo reportó como defecto real.
- **`components/ui/`**: `Kpi` rotulaba con `h3` (salto h1→h3 en toda pantalla
  con indicadores; ahora no es encabezado, que es lo que corresponde a un dato
  rotulado); `Seccion` no envolvía sus acciones (causa raíz del desbordamiento
  de privacidad a 462 px en un teléfono de 375); `Tabla` no alineaba las celdas
  con `renderCell` (MUI X v7 exige `display: 'flex'`, fallaba en cobranza,
  usuarios y acceso a la vez); el rol se pintaba en mayúsculas de enum en el
  chasis (`ETIQUETA_ROL` / `rolLegible` en `permisos.ts`, una sola fuente).
  Las tres superficies que nombran un rol —barra lateral, Usuarios y
  Bitácora— salen ya del mismo diccionario; antes eran tres nombres para la
  misma persona.

### Verificado contra datos reales, no contra reportes de agente

Todo en `docs/VERIFICACION-OLEADA-UIUX.md`. Lo esencial:

- **La hora de México, probada en la ventana del fallo**: a las 19:48 locales
  (01:48 UTC del día siguiente) la base tenía **228 marcajes hoy** y **cero** en
  el «hoy» de UTC. El panel dijo 228.
- **Reloj ARCO**, los cuatro expedientes recalculados a mano en días hábiles.
  El que importa: una cancelación vencida hace un mes **ya no sale en riesgo**
  porque está ejecutada. Comprobado además que el servicio pasa `ejecutadaEn`
  (`privacidad.service.ts:60`); un campo que el servicio no alimenta no arregla
  nada.
- **Dinero**: API y SQL cuadran al peso — $22,800 cobrado, $30,300 por cobrar,
  $7,200 condonado, $60,300 emitido en 201 cargos.
- **La N+1 murió**: `/acceso` carga con **cinco** peticiones, no 202.
- **Alcance por rol**: un tutor ve 1 cargo, 2 grupos y 8 cursos; el director,
  201, 10 y 39. La fuga del aula está cerrada.
- **Indicadores de acceso**: 146 al día / 30 sin autorización / 18 por renovar /
  194 activos, idénticos a mi consulta SQL.
- **White-label en vivo** con el colegio sembrado (Xicoténcatl, `#1b4d3e`):
  escudo, nombre y todo el cromo en verde, y el semáforo **sin moverse**
  (`#15803d` / `#b91c1c` / `#a16207`).

- Pruebas: **215** en Jest (2 nuevas) + 37 de diseño + 22 de dominio + 5 + 2.
  Typecheck limpio en los siete espacios de trabajo.

## A medias - CUIDADO

- **Docker sigue caído.** `com.docker.service` está detenido y arrancarlo pide
  elevación: `Start-Service com.docker.service` desde una consola de
  administrador. La migración `20260904140000_marca_colegio` **no está aplicada
  en la base de Docker de Adam**; se aplica con `npm run local:setup`.
- Toda la verificación de este turno se hizo contra un clúster PostgreSQL 17
  desechable en el puerto **55444** (base `acceso_verify`), levantado en el
  scratchpad de la sesión. Se apaga al cerrar; sus datos no son los de Docker.
- **12 h contra 24 h sin decidir del todo.** C1 fijó `lib/reloj.ts` en 12 h y
  migró asistencia y familia; C2 dejó sus nueve en 24 h con formateadores
  propios. Peor que la incoherencia: **los formateadores de C2 usan la zona
  horaria del navegador**, no la del plantel. `lib/reloj.ts` sí fija
  `America/Mexico_City`. Migrar las nueve a `lib/reloj.ts` arregla las dos cosas
  de una vez. Mi criterio para cuando se haga: 12 h con a.m./p.m. como norma
  —es como se habla aquí— y 24 h solo en la bitácora, que es un registro de
  auditoría.
- `HCT` sin AK/SK reales; `JWT_SECRET` sigue en el valor de ejemplo.
- `prisma generate` da EPERM en Windows si hay un `nest --watch` abierto; el
  cliente se regenera igual, solo falla el rename del motor.

## Siguiente paso

1. **Cablear `evaluarAccesoEscolar` al flujo real.** Sigue sin tener un solo
   llamador en producción: entrada contra retardo, anti-passback y la caducidad
   del rostro por ciclo están probados y muertos. Y `AsistenciaMarcaje` no tiene
   dónde guardar la clasificación, ni existe `JornadaEscolar` en el esquema. Hoy
   la pantalla de asistencia calcula el retardo en el navegador con una hora
   límite editable **y lo dice en pantalla**, que es lo honesto mientras esto no
   se resuelva, pero es un hueco de verdad.
2. **Paginar en la API.** `alumnos` devuelve 202 y `cargos` 201 en una sola
   respuesta. Con mil alumnos se cae.
3. **No hay forma de dar acceso al portal a un tutor que ya existe.**
   `POST /familias/:id/tutores` crea tutor y usuario juntos, y crear usuario
   suelto es solo de ADMIN y vive en otra pantalla. Con **231 de 232 adultos sin
   acceso**, un director no lo puede resolver. Es el hueco más caro del producto
   hoy: sin esto no hay portal de padres que vender.
4. **No hay endpoints de edición ni de desvinculación** (alumno, familia, tutor,
   relación). Un alta equivocada solo se corrige por ARCO.
5. Cuenta HCT México + cotización SYSCOM con el SKU correcto (trípode
   DS-K3G411LXR). Preguntar si la licencia por puerta libera el tope de 100
   personas.
6. Pendiente de negocio: Expo, CFDI/IEDU, webhook HCT. Sin cambios.

## No tocar

- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010). Ni «para probar».
- No dar Bitácora/Usuarios a DIRECTOR salvo decisión explícita.
- Los plazos ARCO son hábiles: no volver a naturales sin leer el art. 2 fr. VIII.
- **El semáforo de acceso no es marca.** Permitido verde, denegado rojo, retardo
  ámbar, aunque el colegio contrate rojo. Vive en `dominio.css` y no deriva de
  `--marca-*`. Hay prueba con marca hostil que lo vigila.
- **El escudo del colegio se pinta con `<img>`, nunca inyectando el SVG.** Es
  una imagen que sube un cliente y puede traer `<script>`.
- **Ninguna ruta de cobro puede acabar en DEMO para un TUTOR.** Hay dos pruebas
  que lo sujetan; si alguna estorba, se lee antes el porqué en `pagos.service`.
- **La bitácora nombra las acciones de dos maneras y las dos son correctas.**
  Trece llevan nombre puesto a mano con `@Auditar('...')` —con guiones, como
  `auth.cambiar-password`— y el resto las compone el interceptor como
  `controlador.metodo`, en camello. Un agente creyó que los guiones eran un
  error y los "corrigió" a camello: eso renombra la clave a algo que no casa
  con nada, y la acción pierde la etiqueta **y la gravedad**. Antes de tocar
  una clave: `grep -rn "@Auditar('" apps/api`. Hoy las 52 claves de la
  pantalla casan con una acción real; se comprueba cruzando el mapa contra los
  controladores.
