# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (render del panel: teclear dejó de bloquear / claude-code)

## Hecho en este turno

Recogido lo que dejó Cursor y cerrados tres huecos suyos.

**La suite estaba en rojo y el relevo decía verde.** Cursor comprobó
`alumnos.service.spec` —un archivo— y commiteó con dos pruebas caídas en
`enrolamiento.flujo.spec`. La causa: `d7605fb` añadió a `enrolamiento.service`
el chequeo de idempotencia por ciclo, que lee `alumno.persona`, y no actualizó
el simulacro. `Alumno.persona` es obligatoria en el esquema, así que en
producción nunca falta: el simulacro mentía.

**Ese chequeo no tenía prueba, y es el que impide duplicar a un menor en la
nube de Hikvision.** `persons/quick/add` no es idempotente: dos POST son dos
personas con dos plantillas del mismo niño. Añadidas tres pruebas — ya enrolado
en el ciclo vigente no llama a HCT, enrolado en un ciclo anterior sí (ADR-0006),
y con id pero sin ciclo sellado también, porque no se supone lo que no consta.

**El buscador ciego a los acentos, que Cursor dejó anotado, cerrado en los tres
sitios que faltaban**: cobranza, familias y tutores. Ya existía la herramienta
(`dominio/busqueda.ts`, hecha para alumnos). Verificado contra datos reales:
antes `gomez` daba 0 y `Gómez` daba 10; ahora los cuatro buscadores devuelven
lo mismo con y sin tilde.

**Y una fuga que estuve a un paso de introducir.** En cobranza, el alcance del
tutor ya usa `alumnoId`, así que esparcir el filtro de búsqueda al mismo nivel
lo habría **sustituido**: un papá tecleando un apellido vería los cargos de
todo el colegio. Va dentro de `AND` para que los dos se sumen, con dos pruebas
que lo fijan — el typecheck no ve esa diferencia.

Pruebas: **636** (línea base de Cursor: 631, con 2 en rojo). Typecheck limpio
en los siete espacios.

### Rendimiento de render (turno aparte, solo `apps/web`)

Cursor lleva la eficiencia **del servidor** —paginar y filtrar en la API para
no bajar el plantel entero—. Esto es la otra mitad: lo que cuesta **pintar** en
el navegador. No se tocó `apps/api`.

Método: compilación de producción, API de pruebas con 400 alumnos, 300
familias y 231 adultos, escribiendo «martinez» letra a letra. La métrica son
los milisegundos de *long task* —lo que el usuario percibe como tirones—, y las
dos compilaciones se midieron **alternando** para descartar deriva de la
máquina.

| Al teclear en el buscador | Antes | Ahora |
|---|---|---|
| `/alumnos` (400 filas) | 1.260 ms, 8 tirones | **240 ms, 1** |
| `/familias` (300 filas) | 3.007 ms, 17-20 tirones | **335 ms, 1-2** |

Cinco causas, ninguna en el filtrado:

1. **Cada tecla escribía la URL** con `router.replace`. Desde que `q` viaja al
   servidor eso cuesta **dos** viajes: la carga RSC de Next y la petición a la
   API. Ocho letras salían con ocho peticiones. Ahora el texto es estado local
   y la URL se escribe cuando el usuario para (`lib/busqueda-en-url.ts`). El
   enlace que queda en la barra es el mismo y se sigue pudiendo compartir.
2. **La espera de 250 ms no bastaba**, medido: el hueco entre teclas no es el
   que teclea la persona sino ese *más lo que tarda la pantalla*, así que con
   la pantalla cargada el reloj saltaba igual. Se muerde la cola. Está en 500,
   que es lo normal para una búsqueda contra servidor.
3. **Los objetos de filtros eran literales**, o sea identidad nueva por render,
   y todo `useMemo` que dependiera de ellos dejaba de acertar. El del padrón
   volvía a filtrar 400 alumnos en cada repintado.
4. **Las tablas recibían `vacio`, `extra` y `onClicFila` escritos en el JSX**, y
   sus columnas se declaraban sueltas. El DataGrid decide si rehace la rejilla
   comparando **identidades**: con las de las columnas cambiando, repintaba las
   225 celdas visibles por cada tecla.
5. **El avatar de iniciales** —que sale en veinte sitios— calculaba hash, HSL a
   RGB, contraste y tres expresiones regulares por fila y render, y metía el
   color en `sx`: **una clase de emotion por alumno**. Ahora se memoriza por
   nombre y el color va en `style`. Comprobado que sale el mismo color exacto.

`components/ui/tabla.tsx` además se defiende sola: las ranuras y los
manejadores van por referencia, así que una pantalla que pase props en el JSX
ya no obliga a rehacer la rejilla. Eso vale para las diez tablas sin tocarlas.

**Lo que se decidió NO hacer.** `/visitas` carga 69 kB de selector de fechas
(376 kB contra los ~315 del resto). Cargarlo en diferido retrasaría justo el
formulario que recepción abre la pantalla para usar, y ese peso lo paga solo
esa ruta. Optimizar ahí sería empeorar la tarea principal para lucir una cifra.

**Pendiente medido pero no hecho:** quedan sin memoizar las columnas de
`acceso`, `asistencia`, `bitácora`, `boletas`, `cobranza`, `usuarios` y
`visitas`. No se hicieron a ciegas: una dependencia mal puesta deja una
clausura obsoleta —datos viejos en pantalla— y el typecheck no lo ve. El patrón
está resuelto en `alumnos` y `familias`; se copia leyendo las dependencias
reales de cada una.

## Siguiente paso

1. Ops mensajería / restore (humano).
2. Opcional: enrolamiento facial sin `GET /alumnos` entero; onboarding sin
   `gobiernoFamilias.listar` completo; `GET /asistencia/pase` agregado+paginado.
3. **Memoizar las columnas de las siete tablas que faltan** (ver arriba). Hay
   patrón resuelto en `alumnos` y `familias`; hay que leer las dependencias de
   cada array, no adivinarlas.
4. **Los indicadores de Familias escriben «NaN»** si `/familias/resumen` no
   devuelve números. Visto con la API de pruebas devolviendo vacío. En
   producción siempre responde, pero un fallo parcial pinta «NaN» delante de la
   dirección: debería degradar a «—».
5. No encender `INASISTENCIA_AUTOMATICA` sin allowlist + candados.

## No tocar

- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **Nada de objetos ni funciones sueltos en las props de `Tabla`.** `vacio`,
  `extra`, `onClicFila` y las columnas van memoizados. Es lo que separa 335 ms
  de 3 segundos, y el typecheck no lo ve.
- **`Iniciales` no vuelve a meter el color en `sx`.** Un color por nombre es
  una clase de emotion por nombre.
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
