# RELEVO

- **2026-12-04 07:40 México / 13:40 UTC (claude-code, hilo «Sistema Escolar») — rebanada 3 de QuillSlate en la web: barra del teléfono por perfil de uso, lanzadera de módulos y rondas del capataz sobre administración, docente y familia. Sin desplegar.**
  - **`friccion-mas` resuelto de verdad.** `65531be`: `destacadosDe(rol, visibles)` en `packages/dominio/src/acceso.ts` elige la barra por **perfil de uso derivado de capacidades** (no de nombres de rol): alumno, familia, docencia (da clase y no crea cursos), caja, entrada (caseta sin padrón: recepción, operación), prefectura, orientación, académico (control escolar y dirección académica) y dirección (administra colegiaturas: ADMIN, DIRECTOR, RECTOR, SUPER_ADMIN). Con ≤ 5 destinos van todos en la barra y no hay «Más» (caja, operación, alumno de prepa). Administración pasó de «Panel · Mi jornada · Caseta · Acceso» a **Panel · Alumnos · Asistencia · Cobros + Más**; docente Mi jornada · Aula · Horario · Conducta; familia Mi familia · Aula · Pagos · Horario; recepción Caseta · Justificar · Visitas · Faltas. `GET me/navegacion` sirve los mismos `destacados`. Rótulos cortos de la barra (`rotuloDeBarra` en `navegacion.tsx`: Cobranza/Pagos, Faltas, Justificar, Reglas) para que a 360 px nada salga con «…».
  - **Lanzadera** (`components/lanzadera.tsx`, lógica pura `lib/lanzadera.ts`): «Más» abre una hoja a pantalla completa (Dialog `fullScreen`, sube desde abajo) con fichas de 64 px del color de su módulo por sección (Día a día · Escuela · Administración), buscador con el mismo `puntuar` y sinónimos de Ctrl+K («faltas» → Inasistencia), acciones de la paleta (Mi cuenta, cerrar sesión…) solo al buscar, avisos del tutor como fichas, Esc / cierre de 48 px / tocar una ficha la cierran, fondo bloqueado (`overflow: hidden`). **Solo existe en el DOM mientras está abierta** (sin `keepMounted`): por eso `friccion-mas` pasó de grave a «revisar a ojo» (peso 0); lo que lo gana de verdad es que lo diario está a 1 toque en la barra. «Más» se marca cuando estás en un destino que no va en la barra. Sin hamburguesa en el teléfono; la marca vuelve a la portada de cada quien (44 px). El tablet (600–899) sigue con hamburguesa + cajón. Sin ella, `pruebaMenuMovil` del capataz no encuentra disparador arriba: la lanzadera se midió a mano (fichas 64 px, letra 14, cierre 48, Esc, fondo bloqueado, sin desborde a 360).
  - **Arreglo de paso:** `acceso.spec.ts` leía `destinos.tsx` por un nombre que cambió en la rebanada 1 (`DESTINOS_SIN_MODULO`) y llevaba rota desde entonces (nadie corría las pruebas del dominio); marcador corregido.
  - **Capataz, grupo `administracion` (23 pantallas × 11 anchos, informes en `C:/dev/datos/capataz/quillslate-administracion/`):** ronda 0 `2026-12-04_0506` **0/10** (12 bloqueos, 74 graves, 87 menores) → ronda 1 `_0537` 0.6 (1 bloqueo, 17 graves, 38 menores) → ronda 2 `_0607` 0 (3 bloqueos: regresión mía, la columna de acciones de «Puesta en marcha» quedó angosta y las 4 acciones se pisaban) → ronda 3 `_0627` 2.8 (2 bloqueos: `TablaMovil` encogía los botones de 44 px) → **cierre `_0647` 4.9: 0 bloqueos, 10 graves, 34 menores**. Parciales después: `_0644` (academico, inasistencia, privacidad, boletas) **9.5, 0 graves**; `_0735` (calendario) **9.6, 0 graves**. Se pasó del tope de tres rondas de arreglo en una (el arreglo de `TablaMovil` y de las acciones de materias, medido en `_0647` y en `_0644`).
  - **Qué se arregló, en la causa:** *salto al cargar* (CLS): caseta, acceso, aula, boletas, privacidad, usuarios, inasistencia, calendario, familia y docente esperan a lo que decide su forma y pintan UN bloque que se quita al llegar (nodos nuevos); boletas espera además a que se elijan solos grupo, materia y periodo y a que lleguen las notas por tandas; privacidad pide el aviso junto con los expedientes (`traerAvisoInicial`, la sección nace asentada); acceso espera padrón Y contexto; calendario ya no añade un esqueleto bajo la rejilla ni deja el selector «Mostrar» sin reservar. *Desborde de lado*: `secundarias` en cobranza (2), boletas, acceso, expediente y materias; `data-scroll-x` en las pestañas que se desplazan a propósito; reglas cabe sin icono en el teléfono. *Bug real*: en `/acceso` el desplegable «Sentido» (campo a todo lo ancho por el tema) se comía la columna del nombre de la puerta (una palabra por renglón, encimado). *Teléfono como app*: captura de notas en fichas (no tabla de 3 columnas), bitácora como lista de lado a lado (no tarjeta de 3 pantallas), calendario abre en semana, materias del aula con el selector del sistema, acciones a ancho completo. *Escala de 5 tamaños*: `h5` 18→16, chips y botones de alternar a 14, `size="large"` a 16, cifra de indicadores 28→24 en pantalla grande. *Contraste/estado*: botones de alternar y etiquetas deshabilitadas a 4.5:1, filtro marcado en tinte (1 solo primario por pantalla), icono de ayuda del indicador ya no se encima con la cifra, hover y `:active` en botones de icono, autocompletado de 44 px al tacto (en `globals.css`; desde `tema.ts` no se le gana a MUI), nombres accesibles que contienen lo visible (espacios entre bloques).
  - **Queda por debajo de 10 y por qué (admin 4.9):** (1) **Caseta, 8 graves + 1 menor**: `canon-controles`, `canon-cuerpo` ×3, `canon-tamanos` ×3, `inconsistente-entre-paginas` ×1 y la altura de controles: es la densidad «cómoda» de la caseta a propósito (letra 18, controles de 48–72 px, «se lee de pie, de lejos»; `ConDensidadDeCaseta`). **Es una excepción que solo Adam puede dar** (`excepciones` del config) o decidir bajar la caseta a la densidad normal; no se tocó. (2) `/avisos` a 1180: «Horario» a 2 px del buscador del menú: es la medición del capataz sobre elementos del menú que el scroll del propio menú dejó fuera de su caja (`visible()` no considera el recorte por `overflow`); no es una pantalla de más. (3) Bitácora a 1536 dio CLS 0.133 una vez bajo carga del capataz (local 0–0.027: pie del DataGrid). (4) Menores: `metrica-sin-accion` (cada cifra debería abrir su lista filtrada: trabajo de producto en ~12 pantallas), `canon-filas`/`canon-rejilla` del calendario, `desalineado` 155/156 px (no localizado), `campo-sin-teclado`/`autocompletar` de dos buscadores (falsos positivos por la palabra «correo»/«teléfono» en la etiqueta), `ritmo-desparejo` del expediente.
  - **A ojo (rebanadas `trozos/` de `_0647`, 390/820/1366/1920):** bien: barra y lanzadera, calendario semana en el teléfono, captura de notas en fichas, bitácora, acceso con puertas en su columna, materias con acciones que bajan de renglón. Corregido tras mirar: títulos de evento del calendario a 14 px quedaban «Examen d…» (ahora el título entero, y las casillas de una semana miden lo mismo: había un hueco blanco bajo los fines de semana), filas de cobranza a 52 px (botones de 44 px dentro de 44), «Subir archivo» en una sola línea.
  - **Docente (`C:/dev/datos/capataz/quillslate-docente/2026-12-04_0706`): 0/10** (16 bloqueos, 38 graves, 21 menores). Obvio y arreglado: el nombre del alumno y su grupo se pisaban a 360 px en el pase de lista (ahora el grupo va bajo el nombre), atajos a 8 px, esqueleto único en `/docente` (CLS 0.58). Re-medido solo `/docente` (`_0726`): 6.8. **Sin arreglar** (siguiente rebanada, rol docente): `/aula/libro` (CLS a 1180, 30 botones de nota de 40 px al tacto, `canon-controles`, sin respuesta al presionar), `canon-cuerpo` 12 px de `/docente` en escritorio, axe `label-content-name-mismatch` de la lista del pase.
  - **Familia (`C:/dev/datos/capataz/quillslate-familia/2026-12-04_0713`): 3.3/10** (1 bloqueo, 9 graves, 17 menores). Arreglado el bloqueo: el portal `/familia` brincaba 0.74 por llegar sus secciones por tandas (ahora un esqueleto hasta que llega todo: **cambia el diseño de «fase 1 / fase 2» del portal, que pintaba «Hoy» antes**; si Adam prefiere lo anterior se quita el `listo` de `familia/page.tsx`). `/familia` re-medido (`_0734`): 6.8, 0 bloqueos, 7 graves (`canon-tamanos` por el 18 del portal, párrafo del aviso de fotos de 118 caracteres, un botón de hijo a 7 px de un atajo, axe del nombre accesible, canon-controles de 44).
  - **Paridad móvil:** Web hecho; API hecho (`destacados` por perfil, `GET me/navegacion`); Android/iOS **no aplica** (las apps nativas tienen su barra propia por rol y no leen `destacados`; confirmado por búsqueda); la barra y la lanzadera son del navegador en teléfono.
  - Verificado: `tsc` web limpio; 576 pruebas web (571 + 5 de `lanzadera`), 43 diseno, 175 dominio (172 + 3), 53 de `navegacion.controller.spec` (API); sin desborde horizontal del documento a 360 en 22 rutas de admin, 5 de docente y 8 de familia. Capturas: `C:/dev/datos/capataz/quillslate-boceto-web/s3-*.png` (barra y lanzadera de administración, docente, familia y recepción). Nota: el diff de `aula`, `boletas`, `acceso`, `caseta` y `privacidad` es grande por la sangría al envolver el cuerpo en el bloque de espera (`git diff -w` lo reduce a lo real).
  - Pendiente: decisión de Adam sobre la caseta (excepción o densidad normal); `metrica-sin-accion` (cifra → lista filtrada) en todo el producto; rol docente (`/aula/libro`, `/docente`); cada papel que sigue (rectoría, dirección, caja, prefectura, control escolar, orientación, recepción, alumno); modo oscuro y apps con la paleta nueva (rebanadas aparte).

- **2026-12-04 mañana (claude-code, hilo «Sistema Escolar») — apps nativas: marca, alerta médica y calificar desde el teléfono. Sin desplegar.**
  - `b6260d6`: Android con esquema completo claro/oscuro (tinta y papel; ya no el lila de fábrica de Material), «Salir» → «Más → Cerrar sesión» con confirmación (`AccionesDeCuenta.kt`; iOS `MenuDeCuenta.swift`), entrada con logo y sobre el teclado (antes la contraseña y «Entrar» quedaban tapados), avisos con fondo teñido, tarjeta del hijo con nombre junto a iniciales.
  - `5d02504`: el roster del pase de lista trae solo `alertaMedica` (regla `hayAlerta`); «✚ Salud» junto al nombre abre la ficha de solo lectura con pie para el maestro. La escuela simulada local tiene una ficha de prueba (`ficha-prueba-*`, Ariadna Medina Estrada) solo en la base desechable 55477.
  - `c5508bc`: el maestro califica desde «Por calificar» (lista por estado, nota 0–100 con punto o coma, retroalimentación privada, «Guardar y seguir»); entrega sin intentos → PATCH a la entrega, con intentos → PATCH al último intento. Probado en el emulador (docente04: dos notas puestas en la simulación local). Sin probar contra servidor: intentos y notas en borrador (la simulación no tiene). iOS de todo esto sin compilar (falta Mac, `ios-pruebas.yml`).
  - `159db63`: Acceso `#2f6f9f` y Ajustes `#8a5a32` (Adam no quiere iconos grises); prueba que falla si un módulo es gris o repite color.
  - Script de entrada al emulador: `scratchpad/and-login.sh <correo> <captura>` (AVD `quillslate_phone`, puerto 5580, contraseña de la simulación leída del archivo de secretos).

- **2026-12-04 04:40 México / 10:40 UTC (claude-code, hilo «Sistema Escolar») — rebanada 2 de QuillSlate en la web: los dos bloqueos del capataz (salto al cargar y scroll del padrón), indicadores balanceados y cifras sin «Ø». Sin desplegar.**
  - **Capataz, administración, `/` + `/alumnos` + `/asistencia`, matriz completa de 11 anchos** (informes en `C:/dev/datos/capataz/quillslate-administracion/`): ronda 0 (antes, `2026-12-04_0400`) **0/10**, 3 bloqueos (CLS 0.105; scroll horizontal del DataGrid ×2), 16 graves, 9 menores → ronda 1 (`..._0425`) 1/10: 36 bloqueos, **todos míos**: un velo `<button>` sobre cada fila del teléfono y un enlace-velo en el indicador, que el capataz marca «encimado/tapado» → ronda 2 (`..._0433`) **6.9/10**: 1 bloqueo, 1 grave, 3 menores → ronda 3 (`..._0439`) **6.9/10**: el mismo bloqueo (el botón de ayuda del indicador, de 44 px al tacto, se metía bajo el rótulo largo «Colegiaturas vencidas» a 360–390 px: `Stack spacing` le ganaba el margen negativo al botón; ahora `gap`, y el indicador del teléfono es una tarjeta en columna con la flecha en una columna de 44 px) → **ronda de cierre (`..._0445`, matriz completa de 11 anchos) 8.9/10: 0 bloqueos, 1 grave (`friccion-mas`), 1 menor (`desalineado`)**. Después de ella solo se tocó la lista del teléfono (`ocultasEnTelefono`) y el buscador de asistencia; la sonda `sonda-c` (360 a 1920, 6 anchos) da lo mismo, 8.9. Se pasó de «máx. 3 rondas» en una (la de cierre) porque la ronda 3 solo comprobaba un bloqueo que ya estaba corregido.
  - **CLS (0.18 medido a 1366 con sonda propia; el capataz decía 0.105):** el panel pintaba 4 esqueletos de indicador SIN renglón de enlace y luego 5 tarjetas con enlace y ayuda de dos líneas → la fila saltaba 207 px. Ahora `tarjetas.map(<Kpi cargando>)`: el juego de tarjetas lo deciden los permisos, no los datos (la tarjeta de dinero se reserva mientras carga: «Colegiaturas vencidas» o «Por cobrar», siempre una), `Kpi` reserva el renglón del enlace (invisible) y la ayuda (`1lh`; `2lh` si la tarjeta mide < 472 px, por container query en `globals.css`, `.ae-kpi`); «Datos de las 4:06» ya no empuja el botón Actualizar (ancho reservado). `KpisEsqueleto` lleva enlace invisible. `/alumnos`: el aviso de Hik-Connect (`ColaHikConnect`) se pintaba ARRIBA de todo al llegar y empujaba 280 px (CLS 0.13); ahora el cuerpo espera a que el aviso sepa qué decir (`alTerminar`, tope 3 s) y mientras tanto va un esqueleto con `key` distinta (nodos nuevos, nada se mueve). Medido con `cls-probe` (scratchpad): `/` 0.000 a 1366, 0.008 a 390; `/alumnos` 0.000 a 390/820/1180/1366/1920.
  - **Scroll del padrón:** `Tabla` gana `secundarias` (campos que se esconden, de la primera a la última, mientras la suma de anchos mínimos pase del ancho de la tarjeta; se mide la caja con `ResizeObserver`, no la ventana). Las cuentas están en `lib/ajuste-responsivo.ts` (`columnasQueSeEsconden`, `kpisPorFila`, con `lib/ajuste-responsivo.spec.ts`, 11 pruebas). `/alumnos` esconde Nivel, Situación, Familia, Rostro y Quién responde en ese orden (Alumno, Grupo y Ficha nunca); mismo mecanismo, sin que el capataz lo pida aún, en familias (2 tablas), visitas, usuarios y bitácora. A 820/1180 el enlace del alumno medía 44 px en filas de 52 (a 4 px del encabezado): al tacto la fila es de 60.
  - **Indicadores (`Kpi`/`FilaKpis`):** `FilaKpis` reparte en renglones parejos (5 → 3+2, 7 → 4+3; flex con crecimiento, el último renglón se estira) y en el teléfono es una columna. El indicador del teléfono es un renglón de lista (rótulo y cifra arriba, ayuda a todo lo ancho, flecha en una columna de 44 px que es el enlace; el resto de la tarjeta responde por el `::after`). **Cifra: Instrument Sans 700 con cifras tabulares, ya no Geist Mono** (decisión mía, el boceto la dibujaba en mono): el subconjunto de Geist Mono que sirve `next/font` no trae el cero liso (`GSUB` solo `ccmp/dnom/frac/locl/numr`, sin `zero` ni `ss0x`), así que con datos reales «0» sale «Ø» y «$447,000.00» pesa el doble que el rótulo; en el boceto no se notaba porque sus cifras no traen ceros. La mono se queda en tablas, horas, calificaciones y matrículas (`.ae-mono` y las celdas de DataGrid). Si Adam quiere la mono en las cifras hay que sustituir el `.woff2` por Geist Mono completo (paquete `geist`, OFL) y activar `zero 0`.
  - **Cinco tamaños de letra** (`canon-tamanos`): `--ae-texto-2xs` pasa de 11 a 12 px (la «11» del menú, del `kbd` y de los rótulos de sección), los botones `small` y las etiquetas de `Chip small` salen de 13 (14.9 al tacto) al peldaño de 14/12, `Iniciales` toma 12/14/16/22 según el diámetro, y `calendario/page.tsx` dejó sus `0.6875rem` sueltos. Escala web: 12, 14, 16, 22 y la cifra de 28 (22 en teléfono; el h1 es 24 y no pasa del 0.4 % de los caracteres).
  - Otros tachones del capataz resueltos en la causa: `axe nested-interactive` (la lista del teléfono ya no envuelve enlaces en un `role="button"`: `FilaTocable` solo se vuelve botón cuando la fila no trae controles), `axe label-content-name-mismatch` (los `Tooltip` del encabezado de asistencia con `describeChild`), `canon-primarios` (el vacío de asistencia llevaba un 2.º botón primario: ahora es secundario), `objetivos-pegados` (hueco de 8 px entre acciones de alerta y entre las flechas del día), `botones-apilados-desparejos` (acciones de `Pagina` y puertas del panel, apiladas y a ancho completo en el teléfono), `linea-larguisima` (los párrafos de las alertas del panel topan a 58ch), `metrica-sin-accion` (el indicador «Grupos con alumnos» lleva su ayuda), `cifra-partida` (`nowrap`), rejilla de 4 px (relleno de `Alert` 8/16, `AlertTitle` 4, ítems del menú 12/12/4, que eran 10/10/2) y bordes casi alineados (icono de `Alert` y de `Kpi` a 24 px: el texto cae en la misma columna).
  - **Queda por debajo de 10 y por qué (8.9):** (1) `friccion-mas` (grave, peso ×2, −1): la barra del teléfono lleva 4 destinos + «Más» con 20 módulos dentro y el capataz exige que lo frecuente esté a 1 toque; es la navegación del teléfono (barra por rol —hoy administración trae Panel, Mi jornada, Caseta y Acceso por prioridad fija, no por uso—, lanzadera de módulos), rebanada propia. No se «arregló» desmontando el cajón cerrado (`keepMounted`): eso lo oculta de la regla sin cambiar nada para quien lo usa. (2) `desalineado` (menor, −0.15) 432/435 px a 820–1180 en `/alumnos`: la etiqueta flotante de MUI (a 14 px de su campo) contra el texto del indicador (a 17 px de su tarjeta), en la segunda columna de las dos rejillas; no se tocó la geometría del `TextField` global. Ya pasaron `canon-rejilla` (el DataGrid usa 12 px de relleno en celdas y encabezados juntos, no 10) y `tarjeta-grande`.
  - **A ojo (rebanadas `trozos/` de la ronda de cierre, 390/820/1366/1920):** bien: indicadores 3+2 y 5 en fila, sin «Ø», sin celdas cortadas, acciones del teléfono a ancho completo, padrón sin scroll. Corregido tras mirar: el grupo se cortaba a «Derecho 3er cuatri…» (ahora `flex 1.3`, mínimo 200), el buscador de asistencia quedaba solo a la izquierda en un renglón de tres columnas (ahora ocupa el renglón), la lista del teléfono repetía Nivel y Familia en cada fila de ocho líneas (ahora seis). Visto y NO tocado (rebanada del teléfono como app): en `/alumnos` el aviso de Hik-Connect, los filtros y los cuatro indicadores ocupan casi tres pantallas antes del primer alumno; las tarjetas de indicador sin enlace (`/alumnos`) son grandes para ser solo un dato.
  - Verificado: `tsc` web y diseno limpios; 571 pruebas web (560 + 11 nuevas), 43 diseno; sin desborde horizontal del documento ni de contenedores de scroll a 360/390/820/1180/1366/1920 en `/`, `/alumnos` y `/asistencia` (barrido propio `barrido.mjs`; fuera de las tres pantallas siguen con scroll horizontal cobranza, boletas, visitas a 820…, y con CLS > 0.1 privacidad, caseta, acceso, aula, calendario, usuarios a 820: no se tocaron). Capturas: `C:/dev/datos/capataz/quillslate-boceto-web/s2-admin-*.png`.
  - Pendiente: ronda completa de las otras 20 rutas del grupo `administracion`; los demás papeles (rectoría, dirección, docente, familia…); decisión de Adam sobre la cifra mono; paridad móvil (apps: la cifra y el renglón de indicador son solo web, la API no cambió); la bitácora de la sesión de pruebas de fábrica.

- **2026-12-04 09:56 UTC / 03:56 México (claude-code, hilo «Sistema Escolar») — primera rebanada de la identidad aprobada en la web: paleta, letras, menú de pizarra, color por módulo y trazo de pluma. Sin desplegar.**
  - Adam aprobó el boceto (`C:/dev/temporal/quillslate-mockups/boceto`, `TOKENS.md`): «genérico» 4/10 → pluma y pizarra. Esta rebanada solo toca el chasis y los tokens; las pantallas, portadas, Ctrl+K y el teléfono más allá de la barra son rebanadas siguientes.
  - Tokens (`packages/diseno`): marca por omisión nueva (tinta `#0f4e96`, neutros de papel cálido con fondo `#f5f4f0` y superficies blancas, estado `#1d7a4f`/`#9a5b00`/`#b42318`), más `--marca-pizarra-*` y `--marca-tiza` y los roles `--ae-menu-*`, `--ae-tiza`, `--ae-tiza-texto` (sin hex en `tokens.base.css`). Espejo en `paleta.ts`, `prueba-hostil.css` y `FONDO_PAGINA_REFERENCIA`; 5 pares de contraste nuevos del menú. El semáforo de acceso NO cambió. La marca de un colegio sigue sobrescribiendo solo los cinco `--marca-primario*` (probado con un colegio verde y escudo oscuro: botones verdes, pizarra y tiza iguales; el escudo va en un cuadro blanco, `Marca sobreOscuro`).
  - `packages/diseno/src/modulos.ts`: `COLOR_MODULO` (los 12 del boceto, más `panel` `#2457d6`) y `colorDeModulo(modulo, 'claro'|'pizarra')`, que aclara/oscurece lo justo con `ajustarSiIlegible` (3:1 sobre blanco, 4.5:1 sobre la pizarra). `apps/web/components/modulos-menu.ts` dice qué ruta es de qué módulo; `lib/modulos-menu.spec.ts` canta cualquier destino de `DESTINOS_NAVEGACION` sin color.
  - Letras: Instrument Sans (`next/font/google`) y Geist Mono. **Geist Mono es un archivo propio** (`apps/web/app/fonts/GeistMono-latin.woff2`, OFL, subconjunto latino variable 400–700, 23 KB, bajado de fonts.gstatic.com) con `next/font/local`, porque la lista de fuentes de Next 14.2.35 no trae Geist Mono y pedirla por nombre revienta la compilación. Variables `--ae-fuente-next` y `--ae-fuente-mono-next`. Mono + cifras tabulares solo en el valor de `Kpi` (`ae-mono`) y en las celdas de tabla con `ae-cifras`; `ae-cifras` suelta no cambió porque se usa también en frases («1 falta», «Salió a las 8:15»).
  - Menú (`navegacion.tsx`): pizarra `#101b25` con retícula de 16 px al 4.5 %, texto claro AA, rótulos de sección, activo con fondo más claro y barra de tiza al borde, foco de tiza, pendientes en tiza con texto oscuro, barra delgada con tonos de pizarra (`ae-scroll-menu`, sin scroll horizontal), el destino activo se desplaza a la vista. Cada icono en `IconoModulo` (trazo del color del módulo sobre cuadrito tintado al 16 %); la barra inferior del teléfono usa los mismos colores. `Pagina`: trazo de pluma de tiza bajo el `h1` (máscara con `--ae-tiza`), solo ahí.
  - **No hay modo oscuro en el producto** (el tema MUI es `mode: 'light'` y `tokens.base.css` lo dice): el encargo suponía que sí. El menú es la pizarra en claro y en oscuro por diseño; el modo oscuro completo (colorSchemes de MUI, `data-tema`, pares de contraste, interruptor) es una rebanada aparte.
  - Capataz (admin; `/`, `/alumnos`, `/asistencia` × 390/1366/1920, ronda parcial): antes 0/10 con 2 bloqueos, 18 graves, 8 menores (`C:/dev/datos/capataz/quillslate-administracion/2026-12-04_0341`); después 0/10 con 2 bloqueos, 12 graves, 8 menores (`..._0352`). Desaparecen `fuente-generica` (el tope 8.9), `canon-cuerpo`, `foco-invisible` y `inconsistente-entre-paginas`; `iconos-grises` baja de grave a menor (quedan en gris los módulos `acceso` y `ajustes`, que el boceto manda gris). Los dos bloqueos son anteriores a esta rebanada: CLS 0.103 al cargar y el scroll horizontal del DataGrid en `/alumnos`.
  - Verificado: tsc web y diseno limpios; 560 web (556 + 4 nuevas), 42 diseno; sin desborde horizontal del documento a 360 ni del menú (`scrollWidth == clientWidth`) en `/`, `/alumnos`, `/asistencia`, `/cobranza`, `/horario`; capturas 1366/390/1920 de admin y familia/docente en `C:/dev/datos/capataz/quillslate-boceto-web/` (`antes-*`, `final-*`, `boceto-*`).
  - Pendiente / decisión de Adam: (1) el capataz marca gris `acceso`/`ajustes` (9 de 25 iconos del menú, 2 de 4 en la barra de recepción); el boceto los manda gris: elegir otro tono para `acceso` o aceptar la excepción. (2) Las apps Android/iOS siguen con su paleta (paridad móvil: colores de módulo y pizarra en las apps). (3) `consola/page.tsx` precarga `#0f5c9c` como color del colegio nuevo; no se tocó. (4) CLS 0.103 y el scroll del DataGrid de `/alumnos` para llegar a 10. (5) Matriz completa de anchos (11) y los demás papeles.

- **2026-12-04 mañana (claude-code, hilo «Sistema Escolar») — críticas de la auditoría, retención, recepción y DESPLIEGUE de 98a8374.**
  - Producción: Adam aprobó en el hilo («si pero continua mejorando», 09:13 UTC) desplegar `98a8374`. Subido con `git archive` a `/var/www/quillslate-app` (VERSION 98a8374), imágenes previas etiquetadas `acceso-escuelas-{api,web}:previo-1794f10` para regresar, `/root/desplegar-quillslate.sh`, log `/root/deploy-quillslate-20261204-0916.log`. Sanas a la primera, 200 en app y api, 0 errores en logs. Disco 89 % (8.6 GB libres). Lo de main posterior a 98a8374 **no está en producción**: espera el «sí» de Adam.
  - `68d7c5c` + `9526274` expediente y portada de familia leen colegiaturas reales. `d990f47` OPERADOR = caseta. `f96c994` crítica 3: `dominio/padron-visible.ts` quita CURP y `hctPersonId` de las listas y los contactos de tutores a quien no tiene `puedeVerFamilias`.
  - `226d02c` crítica 7: `RetiroHctService`. Baja (DELETE o PATCH activo=false) → `persons/delete` (guía §7.14); si falla o no hay credenciales, queda en la cola (derivada del estado: alumno inactivo con `Persona.activo` y `hctPersonId`). Rostro revocado: la guía no trae cómo borrar solo la foto, así que no se borra a la persona (perdería credencial/PIN); va a la cola para quitarlo a mano y marcar «Ya lo quité». Rutas `hik-connect/retiros-pendientes` (+ `/reintentar`, `/:alumnoId/hecho`). `a5dc90b` aviso en Alumnos para administración.
  - `9f6f981` retención: `EVENTOS_RETENCION_DIAS` 1825 por omisión; antes de borrar exporta CSV cifrado por plantel y ciclo a `retencion/<plantel>/<ciclo>/`; si la subida falla, ese plantel no se purga; eventos sin plantel no se tocan. El `.env` de producción no fija la variable (toma el valor del código).
  - `576d5a0` recepción: `GET justificantes/alumnos?q=` (nombre en cualquier parte, grupo por prefijo, 15 máx.) y el formulario busca en el servidor cuando no hay `puedeVerAlumnos`.
  - Verificado: 1246 API, 556 web, typecheck; capturas 1366/390 de la cola y del buscador (0 respuestas 403).
  - Siguiente: desplegar main cuando Adam diga; boceto aprobado → web real rol por rol con capataz; ronda de Android (AVD `quillslate_phone`, puerto 5580); B, C, D.

- **2026-12-04 madrugada (claude-code, hilo «Sistema Escolar», paso A del plan A→D de Adam) — capataz, cada rol ve lo suyo, auditoría y 3 propuestas visuales. Sin desplegar.**
  - Entorno: Postgres e2e 55477 (`pg_ctl` directo; el script se confunde con un TIME_WAIT), API 3477, web 3478 con `NEXT_DIST_DIR=.next-e2e` y **`NEXT_PUBLIC_API_URL=http://localhost:3477/api`** (sin `/api` todo da 404 y el capataz mide la pantalla de error). Sesiones por rol con `sesiones-api.cjs` (scratchpad de la sesión; límite 10 logins/min).
  - Adam pidió ver cada rol: Chrome visible con 11 contextos aislados (`ventanas.cjs`), uno por rol, título con el rol entre corchetes.
  - `f776005` capataz: aula 7.8 → 9.9 y expediente 6.7 → 9.7 (matriz completa). Leyenda a 14 px al tacto, rejilla de 4 en el tema (botón 12, campo táctil 12+20+12, iconos), KPI sin huérfana y sin brinco al cargar, tabla con `getRowHeight` auto (`Tabla` usa `autoHeight` entonces), componente `Correo` que parte en la arroba, párrafos a 36em. Quedan menores: rejilla del DataGrid en tablet (padding 10 que no se toca, ver nota en `tabla.tsx`) y ritmo del expediente.
  - Capataz (`C:/dev/scripts/capataz/lib/medidor.js`): «desalineado» mide donde empieza el texto (las cajas visibles —botón, chip, con fondo o borde— por su caja). Prueba del capataz en verde.
  - `d0fb787` permisos (regla de Adam: «cada quien ve lo que tiene que ver»): barrido de 14 papeles, 8 tenían 403 o «No tienes permiso»; hoy 0. Detalle en el commit. `scripts/e2e/pantallas.cjs` recorre el menú de cada papel y falla con 403 o texto de «sin permiso».
  - `docs/AUDITORIA-ROLES.md`: qué ve cada rol que no debería, qué le falta, módulos que no aportan. Decisión pendiente de Adam: buscador de alumnos para recepción (registra justificantes sin ver el padrón). Falta en el modelo: recorte de dirección por nivel/carrera.
  - Propuestas visuales (fuera de git): `C:\dev\temporal\quillslate-mockups\` (A Aula viva, B Tablero, C Cuaderno; portadas de administración, docente y familia; vista de teléfono). **Esperando que Adam elija**; no se toca nada visual del producto hasta entonces.
  - Verificado: typecheck verde; 1225 API, 552 web, 172 dominio.
  - Siguiente: con la elegida, tokens e iconos con color por módulo y portadas por rol; luego B (cobro sandbox), C (pantallas de dirección/prefectura/rectoría con mockup) y D (apps).

- **2026-12-03 mañana (claude-code, hilo «Sistema Escolar») — QuillSlate EN PRODUCCIÓN, escuela simulada, consola y ronda del capataz.**
  - Producción: https://app.quillslate.com y https://api.quillslate.com (Hetzner, `/var/www/quillslate-app`, script `/root/desplegar-quillslate.sh`, logs `/root/deploy-quillslate-20261203*.log`). Arreglos de despliegue: MinIO con la imagen que ya estaba en el servidor (`c1557a4`, Docker Hub ya no la entrega) y OpenSSL en la imagen de la API (`dfcce9a`). SUPER_ADMIN creado con `deploy/crear-superadmin.cjs` (credencial en `C:\dev\secrets\quillslate\superadmin.txt`). Respaldo nocturno (`respaldo-prod.json`, trabajo `quillslate`), tablero y Gatus dados de alta. Respaldos previos a migraciones en `/root/pre-migracion/` (600).
  - Consola central: `CONTROL_LLAVE_CONSOLA` (pública, de `/opt/zynora-consola/deploy/llaves/consola.pub.pem`) y `CONTROL_ACTOR_ID` en el `.env` del servidor. `8249697`: la firma Ed25519 de la consola cuenta como segundo factor (`firmadoPorConsola`, solo lo pone `ControlService`). `005f4cd`: capacidad `soporte` (manifiesto v2, nombre QuillSlate): enlace de un solo uso (5 min, `TokenAcceso` tipo `SOPORTE`, migración `20261203080000_token_soporte`) que abre `/soporte` y canjea una sesión de 2 h anclada al plantel (`sop` en el JWT), bitácora `consola.soporte`.
  - `cb195eb`: el login con contraseña mal escrita ya no dice «Tu sesión expiró». `13caadd`: panel con «Colegiaturas vencidas» y cobrado del mes (antes mostraba la cuota de plataforma); saludo por nombre de pila sin título.
  - Escuela simulada (datos ficticios, slug `colegio-simulado`): sembrador FUERA de git en `apps/api/prisma/simulacion/` (`sembrar.ts` + `escala-sim.ts`, empaquetado `sembrar.cjs` con esbuild) y en el servidor en `/var/www/quillslate-app/simulacion/`. 300 alumnos (20 grupos de 15, kínder a universidad con 4 carreras), 15 docentes, rectoría, 4 direcciones de carrera, 4 de nivel, personal de apoyo, 258 tutores con cuenta, 115 alumnos con cuenta, colegiaturas con pagos en línea/caja, recargos, becas. Contraseña común en `C:\dev\secrets\quillslate\simulacion.txt`. Excel: `C:\dev\datos\proyectos-claude\sistema-escolar\simulacion\QuillSlate-simulacion-perfiles.xlsx`. Borrar todo: `/root/borrar-simulacion-quillslate.sh` (pide escribir BORRAR). Rehacer solo cobranza: `--rehacer-cobranza`.
  - `1794f10`: ronda del capataz como administración (213 → 94 tachones, 0 bloqueos): `TablaMovil` (la tabla es lista en el teléfono), sin virtualización, objetivos táctiles de 44 px por tema/CSS, universitarios sin tutor ya no son pendiente, calendario, usuarios paginado, bitácora 14 px. Medidor del capataz: adorno de Autocomplete y texto en tablas con scroll ya no dan falsos positivos.
  - Sesiones locales del capataz por rol: `scratchpad/sesiones-api.cjs` (login por API a 3477; límite 10/min).
  - Pendiente: rondas de maestro, familia, alumno, caja, rectoría, dirección, prefectura y control escolar; matriz completa de anchos; aula y expediente a 10.

- **2026-12-03 madrugada (claude-code, hilo «Sistema Escolar») — Privados, material con archivo, notas en borrador, reglas de tarea y horario/reportes en las apps. Sin desplegar.**
  - `ce0199f` + `635ec4e`: `ComentarioPrivado` (tarea × alumno; maestro, alumno y su familia) y material con archivo (mismo filtro, antivirus y cifrado que entregas; `ClaseService`; `MATERIAL_VISIBLE` oculta llave y huella; descarga por `GET materiales/:id/archivo` revisando alcance). Web: «Subir archivo» en el aula, «Mensaje privado» por alumno en entregas, hilo para la familia en la tarea y para el alumno en el diálogo de entrega.
  - `b026fb3` + `3222666`: notas en borrador por tarea (`Tarea.notasEnBorrador`, campos `*Borrador` en intento y entrega). Diseño de escritura: la nota visible no se escribe hasta `POST tareas/:id/notas/publicar`, así que libro, boleta, promedios y expediente no cambian. Web: diálogo «Reglas de la tarea» (antes no había pantalla para abre/vence/cierra, intentos, tipo, puntos) con «Publicar notas».
  - `5420e3c`: apps con pestaña «Horario» (maestro con barra «Mi jornada | Horario») y «Reportes de la escuela» con «Estoy enterado» para la familia. Android compila; iOS sin compilar.
  - Capataz: falso positivo arreglado en `C:/dev/scripts/capataz/lib/medidor.js` (etiqueta flotante de MUI dentro de su campo vacío ya no es «encimado»). El aula sigue en 4.1/10 por cosas previas (regla de borde de campo, objetivos de 24 px en la lista de tareas, textos truncados): pendiente antes de desplegar.
  - Verificado: 148/148 flujos, 1215 API, 546 web, pruebas Android.
  - `6849776`: token `--ae-borde-control` (neutro-500, 3:1) para el contorno de todos los campos; campos de 44 px al tacto en el tema; aula de 4.1 a 7.7 (falta cuerpo 15 px en tablet, etiquetas truncadas, datos de prueba «E2E…» leídos como otro idioma). Capataz arreglado también para medir el `fieldset` de MUI. Conducta y horario siguen en 10.
  - Pendiente: capataz 10 del aula y del expediente; editar/quitar material; avisar al alumno de nota publicada; plantilla WhatsApp de CONDUCTA; pantallas de dirección/prefectura/rectoría.

- **2026-12-02 noche (claude-code, hilo «Sistema Escolar») — Horario y asistencia por clase. Sin desplegar.**
  - `9399ea4` API: `BloqueHorario` y `AsistenciaClase` (migración `*_horario_asistencia_clase`), capacidades `puedeVerHorario` / `puedeEditarHorario` / `puedePasarListaClase`. Reglas en `escuela/dominio/horario.ts`. Choques de grupo y de maestro revisados en transacción con `pg_advisory_xact_lock` por plantel. Pase idempotente (upsert), sin días futuros, maestro hasta 7 días atrás. `GET alumnos/:id/asistencia-por-materia` (120 días).
  - `5b0a182` web: `/horario` (dirección arma por grupo; maestro «Mi semana» y pase desde la clase de hoy; familia y alumno su grupo) y «Asistencia por materia» en el expediente. Capataz 10/10 automático como maestro y dirección. Trampa: el estilo de `.MuiSelect-select` necesita doble clase para ganarle al `min-height` de MUI.
  - `637e9fb`: `packages/dominio` compila antes de probar (las pruebas de contrato leen `dist` vía la web; falló dos veces con dist viejo).
  - Verificado: 125/125 flujos, 48 pantallas sin errores, 1215 API, 546 web, 172 dominio.
  - Pendiente: horario y pase por clase en las apps; editar un bloque (hoy se quita y se agrega); justificar desde un justificante aprobado; avisar a la familia de faltas por materia.

- **2026-12-02 noche (claude-code, hilo «Sistema Escolar») — Conducta e incidencias. Sin desplegar.**
  - `fa22057` API: modelos `Incidencia` y `SeguimientoIncidencia` (migración `*_incidencias`), tipo de aviso `CONDUCTA` (portal y correo, sin WhatsApp), capacidades `puedeVerIncidencias` / `puedeReportarIncidencias`. Reglas en `escuela/dominio/incidencia.ts`. Escriben prefectura (`@Ambito('disciplina')`) y dirección; maestro reporta solo a sus grupos y sigue lo suyo; orientación consulta; la familia solo ve lo avisado, sin notas internas ni quién reportó, y marca «Enterado». Avisar es una vez (409). La bitácora oculta descripción, medidas y cierre.
  - `07e203d` + `e27a5ad` web: `/conducta` (bandeja) y sección «Conducta» en el expediente; menú «Conducta» (no para la familia). Capataz 10/10 con matriz completa. `TACTIL` (32/44 px por puntero) en `app/conducta/_piezas/tactil.ts`; cabecera móvil con botones de 44 px.
  - Verificado: 110/110 flujos, 44 pantallas sin errores, 1210 API, 542 web, 171 dominio. Ojo: las pruebas de contrato del dominio leen `packages/dominio/dist` vía la web: recompilar el paquete antes de correrlas.
  - Pendiente: detalle y «Enterado» en las apps (hoy llega el aviso con su etiqueta), plantilla de WhatsApp para CONDUCTA.
  - Siguiente: horario y asistencia por clase.

- **2026-12-02 noche (claude-code, hilo «Sistema Escolar») — Ficha médica y de emergencia (P0 de la auditoría). Sin desplegar.**
  - `a5af49e` API: modelo `FichaMedica` (migración `20261202233808_ficha_medica`), propósito de consentimiento `DATOS_SALUD`, capacidad `puedeVerFichaMedica`, `GET/PUT alumnos/:id/ficha-medica` auditados. Reglas puras en `escuela/dominio/ficha-medica.ts`: tutor edita lo de sus hijos; escuela solo con DATOS_SALUD (de los papeles por ámbito, solo control escolar escribe: `@Ambito('control-escolar')` en el PUT, lo exigió `ambitos.spec.ts`); maestro lee sin seguro/médico/quién capturó; recepción, operación y caja fuera. PUT con `version` (409 si cambió; `updateMany` con `actualizadaEn`). `redact.ts` ya no copia datos de salud a la bitácora.
  - `4221091` web: alerta grave como chip junto al nombre (ancla `#salud`) y sección completa junto a la familia (`app/alumnos/_piezas/bloque-ficha-medica.tsx`, lógica pura en `ficha-medica.ts`); «Ficha médica» en el portal de consentimientos; KPI con ayuda tocable (44 px, `enterTouchDelay`). Capataz del expediente 7.9/10: lo restante es preexistente (tabla de tareas en el teléfono, 8 tamaños de letra, rejilla, mayúsculas).
  - `b1bde9b` apps: la familia consulta la ficha (solo lectura, «Llamar» de un toque); se pide al abrirla. Android compila y pasa; iOS sin compilar.
  - Verificado: 94/94 flujos dos veces seguidas, 1203 pruebas API, 539 web, 168 dominio, guardado real desde el diálogo en el navegador.
  - Pendiente de la ficha: captura en las apps, icono de alerta en el pase de lista del maestro, capataz 10 del expediente completo.
  - Siguiente (pedido por Adam vía coordinador): conducta e incidencias, horario, asistencia por clase.

- **2026-12-02 noche (claude-code, hilo «Sistema Escolar») — Auditoría rigurosa con base y API reales. Sin desplegar.**
  - `473a486`: la API compilada no arrancaba desde septiembre (`@escuela/dominio` sin `dist`); paquete con exports condicionales, dependencia en la API, mapper de Jest y Dockerfile que lo compila y copia. Pruebas de punta a punta nuevas: `scripts/e2e/flujos.mjs` + `otro-plantel.cjs`, guía en `docs/PRUEBAS-E2E.md`.
  - `fe32a7e`: recorrido de 41 pantallas por seis papeles (`scripts/e2e/pantallas.cjs`) y cuatro huecos matriz↔API cerrados: marca para ALUMNO, ALUMNO de `/` a `/mi-aula`, DOCENTE lee ciclos, capacidad `puedeVerSaludLectores` (sin recepción) para conexión y reenrolamiento. `packages/dominio/src/contrato-api.spec.ts` cruza cada `@Roles` con `@Ambito(...AMBITO_DE_CAPACIDAD.x)` contra la matriz (dos diferencias a propósito documentadas).
  - `5f610be`: familia y alumno ya no ven tareas antes de `abreEn` (ni su material ni conteos) y la lista de cursos ya no les da el conteo de entregas del grupo.
  - Verificado: 28 migraciones limpias, 80/80 flujos, 41 pantallas sin errores (único 403: alumno de primaria en estado de cuenta, explicado en pantalla), 1191 pruebas de la API, typecheck verde.
  - Informe para Adam (Claude Doc): https://claude.ai/artifact/7xvioX388ecNEEN73USgKt — matriz contra Blackboard/Canvas/Classroom/PowerSchool. Siguiente recomendado: ficha médica y de emergencia, conducta/incidencias, horario y asistencia por clase, notas en borrador y comentario privado, material con archivo.
  - Para repetir: Postgres 17 desechable en 55477 (`C:/dev/temporal/pg-e2e-escuelas`), API en 3477, web `NEXT_DIST_DIR=.next-e2e` en 3478 (ignoradas en `.gitignore`); `next dev` reescribe `apps/web/tsconfig.json`: no commitearlo.

- **2026-12-02 noche (claude-code, hilo «consola central multi-SaaS») — Adaptador `/control/v1` para la consola de Zynora. Sin desplegar ni conectar.**
  - `6c2365f`: `apps/api/src/control/` (archivos nuevos) + una línea en `app.module.ts`. Rutas `ALL /api/control/v1/*`, públicas para el JWT y autenticadas por firma Ed25519 de la consola sobre el cuerpo crudo (`rawBody`). Traducen el contrato a `ConsolaService` (alta, editar), que **no se tocó**; `ControlModule` provee su propia instancia (dependencias globales).
  - `manifiesto.ts`: campos de una escuela tal como los acepta `ConsolaService` (clave, ciclo, cuota, política, comisión y mínima, marca; alumnos, cuentas y cobro en línea de solo lectura). Capacidades: suspender (`activo=false`), libro de cobros (un cobro y su comisión por `PagoColegio` PAGADO) y métricas por día. Sin baja ni «entrar como soporte».
  - `contrato/` es COPIA de `ZYNORA-CONSOLA-app/packages/contrato` (no se edita aquí).
  - Variables para conectarlo: `CONTROL_LLAVE_CONSOLA` (PEM público de la consola; `\n` escapados valen) y `CONTROL_ACTOR_ID` (id de un SUPER_ADMIN real con 2FA; la bitácora queda a su nombre). Sin ellas responde 503. Alta repetida con misma clave y mismo admin devuelve la misma escuela (idempotente sin tabla nueva).
  - 12 pruebas nuevas (`control.service.spec.ts`); suite de la API 1191/1191; tipos verdes.

- **2026-12-02 noche (claude-code) — La jornada del maestro en la app nativa, con su auditoría. Sin desplegar.**
  - `2a6c159` Android, `59fc6c9` iOS, `f1cd275` + `82fc2bd` auditoría. El DOCENTE entra a «Mi jornada»: pase de lista por grupo con los mismos estados y textos que la web (`dominio/PaseDeLista`), avisos de fin de semana y de lector callado, «Elegir a los N sin paso», marcar presentes con motivo (POST asistencia/manual) y «Por calificar» (mi-bandeja) con lo más atrasado primero.
  - API (`asistencia-manual.service.ts`): un paso descartado por el lector o fallido ya no cuenta como «ya tenía paso»; antes la web y la app ofrecían marcarlo y el servidor no creaba nada.
  - Android compila y pasa (7 `PaseDeListaTest`). iOS sin compilar (sin Mac). Consola multi-SaaS: otro hilo escribirá `apps/api/src/control/*` (adaptador /control/v1) sin tocar ConsolaService; se le avisó que `exigir` pide SUPER_ADMIN real con 2FA en producción.
  - Pendiente: días no laborables en la app (endpoint), calificar desde el teléfono, titular de grupo sin materia no ve su grupo (también en la web), revisión a ojo en emulador.

- **2026-12-02 noche (claude-code) — «Mis clases» del alumno en la app nativa, con su auditoría. Sin desplegar.**
  - `10f490e` Android, `8a9bbb1` iOS, `abae191` auditoría. El ALUMNO entra a Clases | Pagos (sin «Hoy»). Lo que sigue con su botón, entrega con archivos (Android: selector de documentos; iOS: Archivos y Fotos) o texto según `tipoEntrega`, recibo, calificaciones nuevas y promedios. El cuestionario se contesta en la web (no hay URL de la web en la app; pendiente).
  - Subidas: Android con cliente propio (180 s, sin reintento silencioso); iOS con `ClienteApi.sesionDeSubida` (900 s). Sin respuesta → «no sabemos si llegó» y se recarga la lista antes de reintentar.
  - Android compila y pasa (6 pruebas `MisClasesTest` + 7 `ColegiaturasTest`). iOS sin compilar (sin Mac).
  - Pendiente: app del maestro; cuestionario dentro de la app; cámara en Android; subida por streaming (hoy los archivos van en memoria, con tope de 25 MB c/u); revisión a ojo en emulador.

- **2026-12-02 noche (claude-code) — Pagos de colegiaturas en la app nativa (Android e iOS) con su auditoría. Sin desplegar.**
  - `af96f43` + `a3a743a`: pestaña Pagos (Hoy | Pagos) para TUTOR y ALUMNO. Estado de cuenta por hijo, lo vencido marcado, centavos enteros, fechas en la zona del colegio (`Colegiaturas.fechaCorta`), pasarela solo Stripe/Mercado Pago por https (`esPasarelaValida`), y al volver se pregunta `pagos/:id` 6 veces (pagado / en proceso / sin cobro). Las respuestas tardías no se escriben si cambió la sesión (`siSigue(token)`). Errores con el `message` del servidor junto al botón.
  - Android compila y pasa (`./gradlew.bat testDebugUnitTest assembleDebug` en `apps/movil-nativo/android`; 7 pruebas de `ColegiaturasTest`). **iOS no se compiló** (sin Mac): revisado a mano y con llaves balanceadas; corre en `.github/workflows/ios-pruebas.yml` (manual, macOS) cuando haya minutos.
  - API: Stripe y Mercado Pago regresaban a `/familia/pagos` (no existe); ahora a `/colegiaturas`. Web: el retorno del pago ya no consulta sin fin.
  - Pendiente: app nativa del alumno (Mis clases) y del maestro; recibos en la app; probar en emulador a ojo; líneas de Stripe/MP sin nombre del hijo (`colegiaturas.service.ts` descripción del cargo); sesiones de pago abiertas antes del despliegue conservan la URL vieja.

- **2026-12-02 tarde (claude-code) — Auditoría del maestro y del libro corregida, constructor de cuestionarios y portada por papel. Sin desplegar.**
  - `6cdea43` portada por papel (atajos y frase de caja, prefectura, orientación, control escolar, dirección académica, rectoría; caja sin pasos de torniquete).
  - `6add91b` auditoría: un intento devuelto se queda devuelto al guardar (solo `devolver:false` lo reabre; devolver exige observación), la nota no se pisa (remontaje con la llave del servidor y bandera «tecleada»), criterios sin niveles no bloquean, bandeja sin nota rápida en filas con intentos (`conIntentos`, `devuelta`), libro con `valor`/`estado` por celda desde el servidor (prórroga incluida), la primera categoría adopta las tareas y las nuevas entran en la primera, selector de periodo, CSV sin fórmulas. Constructor de cuestionarios en `app/aula/_piezas/constructor-cuestionario.tsx` (botón «Cuestionario en línea» en la tarea).
  - La consola multi-SaaS la construye otro hilo como repo aparte; la lógica de alta/editar debe quedarse en `ConsolaService` para su adaptador `/control/v1`. `/consola` se queda de respaldo.
  - Pendiente: P3 de la auditoría (comentario de rúbrica sin tope, PUT rúbrica no atómico, exentar sin transacción, autoguardado del cuestionario en servidor), app nativa (familia: estado de cuenta y pagar; alumno: mis clases; maestro). 1178/1178.

- **2026-12-02 (claude-code) — Profesor: entrega abierta y libro de calificaciones; la plataforma no es Zynora. Sin desplegar.**
  - Marca: Adam aclaró que esta plataforma y su consola son de otra marca, todavía sin nombre. Se quitó «Zynora» de textos, errores y comentarios; usar «la plataforma» / «el operador» hasta que diga el nombre. La app sigue llamándose «Acceso Escuelas».
  - Bandeja del maestro: «Abrir la entrega» (`app/aula/_piezas/intentos.tsx`) con intentos, archivos con descarga autenticada, rúbrica por niveles, nota, retroalimentación y «Devolver para corregir». Un intento devuelto ya no gasta el límite (`puedeEnviarIntento(..., devueltos)`), y «lo que sigue» decide con intentos, devueltos y prórroga reales (auditoría de Mis clases).
  - `/aula/libro?curso=` (botón «Libro de calificaciones» en la materia): KPIs, categorías y pesos (alta, edición, borrado), rejilla alumnos × tareas con cabecera y columnas fijas, categoría por columna, exentar por celda, CSV; en el teléfono, lista por alumno que se abre.
  - Pendiente: auditoría del panel de intentos (quedó a medias al cerrarse la sesión), constructor de cuestionarios, portadas de prefectura/caja/control escolar/rectoría, app nativa. 1175/1175.

- **2026-12-02 (claude-code) — «Mis clases» del alumno (web) y colegiaturas/consola en 9.7–10 del capataz. Sin desplegar.**
  - `/mi-aula` (no existía aunque el menú del alumno la enlazaba): lo que sigue con acción (entregar, entregar tarde, corregir, contestar), `DialogoEntregar` (multipart con `pedirFormulario`, recibo) y `DialogoCuestionario` (aviso de tiempo, reloj, envío automático al llegar a cero, calificación). «Lo que sigue» (API) ahora trae `tipoEntrega`, `cuestionario.minutos`, `intentosUsados/Max` y `observacion`.
  - Revisión a ojo obligatoria: una nota alta del capataz convivió con una tabla rota (padding de celdas del DataGrid; revertido y comentado en `components/ui/tabla.tsx`).
  - Siguiente (profesor): la bandeja de `app/aula/_piezas/entregas.tsx` sigue sobre el modelo viejo de `Entrega`; falta llevarla a intentos (archivos con descarga autenticada `GET archivos-entrega/:id`, calificar/devolver `PATCH intentos/:id`, rúbrica por niveles `PUT intentos/:id/rubrica`), pantalla del libro (`GET cursos/:id/libro`, categorías y exenciones) y constructor de cuestionarios (`PUT/GET tareas/:id/cuestionario`, preguntas). Después: portadas de prefectura/caja/control escolar, app nativa (familia: estado de cuenta y pagar; alumno: mis clases). 1173/1173.

- **2026-12-02 (claude-code) — Rondas del capataz en colegiaturas, consola y el armazón de toda la web. Sin desplegar.**
  - Matriz completa (360–3440, `--anchos todos`) contra la API de mentira (`scratchpad/api-doble/servidor.mjs`, sesiones por papel `sesion-<rol>.json`, `next dev -p 3007` con `NEXT_PUBLIC_API_URL=http://127.0.0.1:3101/api`; `next dev` reescribe `apps/web/tsconfig.json`: restaurarlo con `git show HEAD:…`): caja 9.9, consola 8.9, administración 8.6, familia 8.2. Pendiente: paginador del DataGrid al tacto (32 px), rejilla de 4 px y bordes 31/33 px, letras en la familia (8 tamaños), tarjeta de pendientes alta en el teléfono, «objetivos pegados» en el menú de familia.
  - Cambios de sistema hechos (afectan a toda la web): `--ae-texto-tenue` = neutro-600; densidad táctil también con `pointer: coarse` (tablets); densidad media con controles de 36 px; cuerpo/leyendas desde los tokens (16/14/12) en media y táctil; botones con respuesta al tocar; menú del teléfono a todo lo ancho con el fondo fijo y renglones de 48 px; título de página de 24 px en el teléfono; KPI sin mayúsculas; nombres accesibles que contienen lo visible.
  - `TablaAdaptable` (`app/colegiaturas/_piezas/tabla-adaptable.tsx`): tabla en escritorio, lista en el teléfono (`listaHasta`). Candidata a subir a `components/ui` para el resto de pantallas.
  - Siguiente: terminar el 10 (y la revisión a ojo), portadas por papel (prefectura, caja, control escolar, rectoría), y la app nativa de familias con estado de cuenta y pagar. 1173/1173.

- **2026-12-02 (claude-code) — Consola central de Zynora, pantallas de colegiaturas y arreglos de auditorías. Sin desplegar.**
  - **Consola** (`apps/api/src/consola/`, web `/consola`, solo SUPER_ADMIN y en producción con 2FA): alta completa de escuela en una transacción (tenant, ciclo vigente, cuota, comisión, ADMIN con invitación), lista con métricas, editar cuota/comisión/política/estado/marca, conectar cobro en línea, reenviar invitaciones. **Suspender (`tenant.activo=false`) corta login, sesiones abiertas y avisos programados.**
  - **Web `/colegiaturas`**: familia (estado de cuenta, pagar con Stripe/MP, vuelta de pasarela, recibos), caja (cobro en ventanilla con folio) y administración (resumen, cargos con plan y condonación, conceptos y generación por mes, becas, recargos, cobro en línea). `/colegiaturas/conectar-mercadopago` recibe el OAuth (apunta ahí `MP_REDIRECT_URI`). Stripe vuelve a `/consola` o `/colegiaturas`.
  - **Auditoría de papeles corregida**: escrituras de reglas de puerta y avisos masivos = gobierno; enrolar rostro y QR solo acceso; justificantes escribe solo disciplina; expediente sin dinero para prefectura/orientación/control escolar/dirección académica; bitácora con rol real; `apps/api/src/auth/guards/ambitos.spec.ts` barre todos los controladores y fija qué escrituras alcanza cada papel nuevo.
  - **Capataz** (API de mentira en el scratchpad + `next dev -p 3007`, ver memoria acceso-escuelas-base-local-docker): colegiaturas y consola de 0 a ~5.5–5.8/10 en 390/1536. Lo que falta es del armazón: menú del teléfono (hoja a todo lo ancho, bloquear fondo, renglones de 48 px), nombre accesible de «Avisos» y del botón de usuario, `ul` del menú, margen de 14 px de la barra inferior, título de página de 28 px en teléfono, controles de 37–48 px en escritorio (canon erp 28–36). `--ae-texto-tenue` ya pasó a neutro-600.
  - Siguiente: pasada al armazón hasta 10/10 con matriz completa; pantallas de dirección, profesor y prefectura; paridad móvil (la app nativa es solo familias: estado de cuenta y pagar). 1173/1173.

- **2026-12-02 (claude-code) — Colegiaturas con comisión de la plataforma y papeles nuevos por ámbito. Sin desplegar.** Migraciones `150000_colegiaturas`, `160000_roles_y_programas`, `170000_colegiaturas_conservar_pagos`.
  - **Colegiaturas** (decisión de Adam: la plataforma cobra y reparte, comisión ~1 % configurable solo por SUPER_ADMIN): `colegiaturas.service.ts` (conceptos, cargos por grupo/nivel/alumnos y mes con ciclo en la llave, becas con la mejor beca y beca completa = condonado, recargos fijo/% con gracia, mensual y tope, planes de pago, condonación, caja con folio, recibo no fiscal, estado de cuenta, reporte de morosidad) y `cobro-colegio.service.ts` (Stripe Connect con **cargos directos** `Stripe-Account` + `application_fee_amount`; Mercado Pago Marketplace con OAuth, tokens cifrados con `PAGOS_CLAVE` y `marketplace_fee`; webhooks `webhooks/pagos/stripe-connect` y `mercadopago-colegio/:tenantId`; conciliación cada 3 h). Un candado por plantel (`candadoDeCobro`) para todo lo que cambia un cobro. ARCO no borra cargos con pagos (CFF art. 30): pide resolverlo como bloqueo.
  - **Papeles nuevos**: PREFECTO, ORIENTADOR, CONTROL_ESCOLAR, CAJA, RECTOR, DIRECTOR_ACADEMICO actúan como un rol existente solo en su ámbito (`EQUIVALENCIAS` y `rolEfectivo` en `packages/dominio/src/acceso.ts`; `@Ambito` en cada controlador; `RolesGuard` reescribe `req.usuario.rol` y guarda `rolReal`). Ruta sin ámbito = falla cerrado. La web toma `permisosDe` del paquete (ya no copia la matriz). Universidad: `ProgramaAcademico` + papel `COORDINADOR_PROGRAMA`.
  - Variables nuevas: `STRIPE_CONNECT_WEBHOOK_SECRET`, `MP_CLIENT_ID`, `MP_CLIENT_SECRET`, `MP_REDIRECT_URI`, `MP_MARKETPLACE_WEBHOOK_SECRET`, `PAGOS_CLAVE`.
  - Antes de cobrar dinero real: probar en sandbox el alta Connect (controller fees=account, dashboard full) y la preferencia MP con `marketplace_fee`; la contadora confirma que el colegio factura la colegiatura y Zynora solo su comisión. Faltan devoluciones (`charge.refunded`) y disputas.
  - Siguiente: auditoría de los papeles, pantallas por rol con diseño v2 (familia: estado de cuenta y pagar; caja; dirección; prefectura; profesor), destinos de menú para colegiaturas. 1160/1160.

- **2026-12-02 (claude-code) — Aula P1 completa + cobranza reforzada, cada tanda auditada y corregida. Sin desplegar.** Migraciones nuevas `090000_rubrica_por_niveles`, `100000_libro_ponderado`, `110000_cuestionarios`, `120000_pagos_refuerzo`, `130000_cuestionario_un_abierto`, `140000_pago_un_abierto` (las dos últimas con índice único parcial escrito a mano en SQL).
  - Rúbrica por niveles (`dominio/rubrica.ts`), libro ponderado con categorías y exenciones (`libro.service.ts`, periodo por día del colegio), «lo que sigue» del alumno y de la familia (`lo-que-sigue.service.ts`), cuestionarios autocalificados (`cuestionarios.service.ts`; opción múltiple, V/F, respuesta corta, numérica).
  - Cuestionarios tras auditoría: un intento abierto sin tiempo se cierra solo y cuenta; uno abierto por alumno; límite y «tarde» con la prórroga (`ventanaDelAlumno` en `dominio/intento.ts`, misma regla que `puedeEnviarIntento`); AL_CERRAR espera la última prórroga; sin cambiar preguntas, tiempo ni orden con alumnos dentro.
  - Cobranza (cuota de $300): sesiones reutilizables con caducidad, una sola abierta por cargo, cierre real de las viejas en Stripe y MP (si ya se pagó se aplica; vale OXXO en camino bloquea abrir otra), conciliación `POST cobranza/conciliar`, comprobante `GET cobranza/cargos/:id/comprobante`, `PUBLIC_API_URL` para el `notification_url` de MP.
  - **Decisión de Adam (02-12, noche):** colegiaturas con la plataforma cobrando y repartiendo (Stripe Connect con cargos de destino + Mercado Pago Marketplace), comisión de la plataforma ~1 % por transacción, configurable por plantel. Es lo siguiente; luego los papeles que faltan (prefecto, orientador, control escolar, caja; rector, director académico, coordinador de carrera) y las pantallas por rol con diseño v2 (boceto: https://claude.ai/artifact/Lo8pfLNeb2iatvL99T3NBg).
  - Probar en sandbox antes de cobrar: preferencia de MP sin `expiration_date_from`, PUT de vencimiento de preferencia, expire de Stripe con sesión `complete`. 1096/1096.

- **2026-12-02 (claude-code) — Auditoría de la Fase 2 (entregas con archivo) corregida. Sin desplegar.**
  - La ruta vieja `POST tareas/:id/entregas` (marcar entregado) ya respeta apertura y cierre, y no sirve para tareas de archivo, texto o papel. `PATCH tareas/:id/entregas/:id` ya no escribe la nota si hay intentos (una sola vía: el intento).
  - `calificar` en transacción: devueltos no cuentan, borrar la nota deja el intento ENVIADO sin fecha de revisión, el resumen se recalcula con `upsert` y toma la retroalimentación del último intento comentado. Cambiar `cuentaIntento` recalcula todos los resúmenes.
  - `PuedeEnviarGuard` valida tarea, grupo, cierre e intentos ANTES de que multer lea el cuerpo (el tutor manda a su hijo en `?alumnoId=`). Archivos subidos dentro del try (sin huérfanos si falla el segundo). Recibo de 64 bits.
  - Cifrado v2: `AE2` + huella de llave + AAD = llave del almacén; anillo con `ARCHIVOS_CLAVE_ANTERIOR` para rotar; la descarga compara el sha256 guardado. Solo `development`/`test` (o NODE_ENV vacío) arrancan sin `ARCHIVOS_CLAVE` (mín. 32), sin MinIO ni ClamAV. S3 con timeout de 60 s y 404 limpio; disco con separador. Antivirus con tope total de 60 s.
  - Reglas: sin entrega tarde cierra al vencer aunque haya cierre declarado; una prórroga nunca acorta; la prórroga conserva lo que no se manda; borrar fechas se valida con el valor final. Tipos: Office solo con `[Content_Types].xml` y su carpeta, PNG con 8 bytes, MP3 FFF3/FFF2, webm, ogg, wav y gif. Nombres latin1 recuperados a UTF-8. `texto` y `observacion` fuera de la bitácora.
  - Para el despliegue: clamd con `StreamMaxLength 30M` y `AlertExceedsMax yes`. Pendiente: retención (ciclo + 1 año), soporte de Range para video en iOS, `filename=` ASCII de respaldo, acceso a lo entregado tras cambio de grupo. 1016/1016.

- **2026-12-02 (claude-code) — Fase 2: entregas reales con archivo (API). Sin desplegar.** Migración `20261202080000_entregas_reales`.
  - Reglas por tarea (`dominio/intento.ts`): `abreEn`, `venceEn`, `cierraEn`, `intentosMax` (1 por omisión), `aceptaTarde`, `cuentaIntento` (último, mejor, promedio), `tipoEntrega` (archivo, texto, ambos, papel), `puntos`. Prórroga por alumno (`ExcepcionTarea`) corre vencimiento y cierre y suma intentos.
  - `POST tenants/:t/tareas/:id/intentos` (ALUMNO o TUTOR por su hijo; multipart `archivos` hasta 5 de 25 MB + `texto`): tipo real por los primeros bytes, antivirus ClamAV por INSTREAM (`archivos/antivirus.ts`; en producción falla cerrado), archivo cifrado AES-256-GCM antes de salir de la API y guardado en MinIO con SigV4 propio (`archivos/almacen.ts`) o en disco en desarrollo; recibo `XXXX-XXXX`; `Entrega` sigue como resumen. Si la base rechaza el intento, los archivos subidos se borran.
  - `GET .../intentos?alumnoId=`, `GET archivos-entrega/:id` (descifra al vuelo, `nosniff`, `no-store`), `PATCH intentos/:id` (calificar, comentar, devolver; recalcula la nota que cuenta), `PUT/DELETE tareas/:id/excepciones/:alumnoId`, `PATCH tareas/:id/reglas`. Escribir: quien da el curso o dirección.
  - Variables nuevas en `.env.example` (ARCHIVOS_CLAVE, ALMACEN*, CLAMAV*). No probado contra un MinIO real (Docker apagado en la laptop): verificar PUT/GET al instalar MinIO en el Hetzner. Pendiente: retención (borrar al cerrar el ciclo + 1 año), pantallas web y app. 1001/1001.

- **2026-12-02 (claude-code) — Segunda auditoría (alcances y acceso) corregida. Sin desplegar.**
  - Bloqueo: el conteo de fallos ahora es atómico en la base (`registrarFallo`, `increment`); antes una ráfaga en paralelo lo burlaba. También cuenta los fallos al cambiar la contraseña propia.
  - Login: hash señuelo real de costo 10 (el anterior delataba por tiempo qué correos existen).
  - Recuperación: un enlace cada 5 min por cuenta, envío sin esperar al proveedor, bitácora con usuario y plantel (`auth.recuperar-enviado`, `auth.password-restablecida`, `auth.invitacion-aceptada`), token en el fragmento `#token=` (no llega a logs ni Referer), 503 en producción sin `PUBLIC_WEB_URL`, canje atómico (de dos canjes simultáneos gana uno).
  - Alcances: el coordinador o titular ve los cursos del nivel o grupo SIN entregas (nota y retroalimentación solo en los que da, `cursoIdsCalificables`); el grupo del titular también debe ser del ciclo vigente; terminar una asignación ya terminada no reescribe la fecha. Única escritura de un papel con alcance: el titular pasa lista a su grupo.
  - ARCO borra los enlaces de la cuenta del alumno. Entradas de texto se convierten a cadena antes de validar.
  - Pendiente conocido: `TRUST_PROXY_HOPS` en producción para que el throttle sea por IP y no global; sesión renovable. 976/976 en API.

- **2026-12-02 (claude-code) — Verificación en dos pasos (TOTP) y cierre de sesiones anteriores (API). Sin desplegar.** Migración `20261202070000_dos_pasos`.
  - TOTP propio con `node:crypto` (`auth/totp.ts`, probado con los vectores del RFC 6238); secreto cifrado AES-256-GCM con llave HKDF de `JWT_SECRET` (rotar `JWT_SECRET` invalida los secretos de 2FA: hay que reactivarlos).
  - Login: con `totpActivo` devuelve `{requiere2fa, desafio}` (JWT de 5 min con `tipo:'2fa'`, que `validarToken` rechaza como sesión) y `POST auth/2fa/verificar` lo canjea; los códigos malos suman al bloqueo. `POST auth/2fa/iniciar|confirmar|desactivar` (desactivar exige código). Respuesta de login trae `debeActivar2fa` para SUPER_ADMIN, ADMIN y DIRECTOR sin 2FA (no se obliga todavía).
  - `Usuario.sesionesValidasDesde`: activar 2FA, canjear un enlace de recuperación o que dirección reponga la contraseña cierran los tokens anteriores.
  - Pendiente web: pantalla del segundo paso en el login, alta de 2FA con QR en /cuenta, `/bienvenida` y `/restablecer`. Sesión renovable (refresh) sigue pendiente. 964/964.

- **2026-12-02 (claude-code) — Bloqueo por intentos, recuperación de contraseña e invitaciones (API). Sin desplegar.** Migración `20261202060000_bloqueo_y_tokens`.
  - Login: 5 fallos seguidos cierran la cuenta 15 min; al vencer, el contador vuelve a cero (`auth/bloqueo.ts`); con bloqueo ni la contraseña buena entra y la bitácora dice `cuenta-bloqueada`.
  - `POST auth/recuperar` (misma respuesta exista o no el correo, 5/min) y `POST auth/fijar-password` (canjea invitación o recuperación; invalida los demás enlaces; no enciende cuentas apagadas). `POST tenants/:t/usuarios/:id/invitacion` (ADMIN, DIRECTOR; dirección no invita a administración). Token de 32 bytes, solo se guarda su SHA-256; 72 h invitación, 30 min recuperación. Enlaces a `PUBLIC_WEB_URL/bienvenida` y `/restablecer`.
  - Correo: `CorreoEnviador.enviarTransaccional` (mismo remitente verificado; en modo bitácora no registra el texto porque lleva el token). Nada se mandó: falta configurar correo del dominio de ACCESO-ESCUELAS.
  - Pendiente: páginas web `/bienvenida` y `/restablecer`, sesión renovable (`SesionUsuario`), 2FA para dirección. API y paquetes 956/956.

- **2026-12-02 (claude-code) — Auditoría de la cuenta de alumno corregida + papeles con alcance. Sin desplegar.**
  - Auditoría (subagente, solo lectura) y arreglos con una prueba por hallazgo en `cuentas-auditoria.spec.ts`: Usuarios ya no reactiva ni cambia de rol la cuenta de un alumno (eso salta la firma del tutor); re-entregar de alumno o tutor no mueve `enviadaEn` ni pisa quién registró; comentarios sin correos para familia y alumno, saneados y con tope de 1000; ARCO cancelación apaga y anonimiza la cuenta del alumno antes de borrar la ficha; `validarToken` corta al ALUMNO dado de baja o sin ficha; entre firmas vivas gana la del aviso vigente; carrera de altas devuelve 409; el personal no registra consentimientos con medio «portal del tutor».
  - Papeles con alcance: `AsignacionDeAlcance` (COORDINADOR_NIVEL por nivel del ciclo vigente, TITULAR_GRUPO por grupo, con `desde`/`hasta`), migración `20261202050000_alcances`, `GET/POST/DELETE tenants/:t/alcances` (ADMIN, DIRECTOR). Se dan a cuentas DOCENTE y solo amplían lo que ven: `grupoIdsVigentes` = grupos que da + de alcance (alumnos, boletas, expediente, inasistencia, resumen) y `cursoIdsDeLectura` en el aula. Escribir sigue exigiendo dar el curso (`puedeConCurso`); pasar lista: grupos que da + titularidad (`grupoIdsQueDa`).
  - Pendiente de la Fase 1: dirección general sobre varios planteles (Organización) y familias con hijos en varios planteles; invitaciones, recuperación, sesión renovable, 2FA y bloqueo; pantalla de alcances y del alumno (boceto primero). API y paquetes 946/946.

- **2026-12-02 (claude-code) — Nivel UNIVERSIDAD. Sin desplegar.** Migración `20261202040000_nivel_universidad` (agrega al final del enum). Jornada por omisión 07:00–07:30. En universidad la cuenta del alumno no pide firma de tutor y `vincularAlumno` niega el vínculo de familia (decisión de Adam 01-12). Listas y etiquetas de la web al día. Apps móviles: no aplica (son solo de familias y en universidad no hay familia). Pendiente: acceso de solo lectura que el alumno de universidad comparte con quien quiera (tercero autorizado). API 925/925.

- **2026-12-02 (claude-code) — Fase 1 de cuentas: el alumno ya puede tener cuenta propia (API). Sin desplegar.** Plan aprobado por Adam el 01-12: https://claude.ai/artifact/QebX1H1yvmTZasfhjqjy83 (decisiones: guardar archivos de menores cifrados en MinIO del Hetzner, QR o sesión del tutor hasta 3.º de primaria, universidad sin familias con acceso compartido opcional).
  - Esquema: rol `ALUMNO`, consentimiento `CUENTA_ALUMNO`, `Usuario.alumnoId` único. Migración `20261202030000_cuenta_de_alumno` (solo agrega).
  - API: `GET/POST/DELETE tenants/:t/alumnos/:id/cuenta` (ADMIN, DIRECTOR) abre, reabre o apaga la cuenta; un menor solo con `CUENTA_ALUMNO` vigente de un tutor con facultad. Revocar esa firma, quitar la facultad o desvincular al tutor apaga la cuenta si nadie más autoriza (`ConsentimientoService.sincronizarCuentaAlumno`). `GET tenants/:t/mi-aula` (ALUMNO) devuelve sus cursos y tareas con su entrega. En el aula el alumno ve su grupo y entrega solo por sí mismo (dos llaves: controlador y `LmsService.entregar`).
  - Fuga cerrada de paso: `GET cursos/:id` devolvía a cualquier TUTOR las entregas (nota y retroalimentación) de todo el grupo; ahora solo las de sus hijos (`AlcanceAula.alumnoIds`).
  - Navegación: destino `mi-aula` («Mis clases») para ALUMNO; el alumno no es `esStaff`. La página web `/mi-aula` y la app aún NO existen: falta boceto y visto bueno de Adam.
  - Pruebas: API 923/923 (21 nuevas en `cuenta-alumno.spec.ts` y `dominio/cuenta-alumno.spec.ts`), typecheck en verde. La migración no se aplicó a una base real todavía.
  - Siguiente: nivel `UNIVERSIDAD` (toca jornadas por nivel), `Organizacion` + `AsignacionDeAlcance` (coordinador, titular, dirección general), invitaciones y recuperación de contraseña, luego Fase 2 (archivos y entregas reales). Brechas extra del estudio de otras plataformas: https://claude.ai/artifact/2owVQTLcne2rFJgcVSDXnE

- **2026-11-25 (claude-code) — El seed ya no trae contraseña de ejemplo (pedido de Adam). Sin desplegar.** Pide `SEED_ADMIN_PASSWORD` de 12 caracteres o más y se detiene si falta (probado en base desechable). API 899/899. Pendiente: las guías y `scripts/smoke-piloto.ps1` aún citan la vieja; si una cuenta del piloto la usa, cambiarla.

- **2026-11-15 (claude-code) — Dependencias al día con Node 26.13.1 / npm 12.2.2 (solo parches y menores). NO desplegado.**
  - 35 especificadores de api, web y paquetes (Nest, Prisma, next, typescript y herramientas, sin mayores).
  - npm 12 bloquea los scripts de instalación: `package.json` lleva `allowScripts` (Prisma, esbuild, @nestjs/core).
    Docker (`node:22-alpine`, `npm install --omit=optional`) no cambia.
  - Verificado con Node 26: `prisma:generate`, `typecheck`, `test` (todas las suites del script) y `build` en verde.
  - Mayores pendientes y su costo: `C:\dev\.ai\dependencias-2026-11.md`.

- **2026-11-14 (claude-code) — Limpieza de documentación (Adam: «quita documentación y unifica»).** Borrados 7 documentos obsoletos sin referencias (auditorías, planes y prompts viejos; están en el historial de git). Índice único del repo: `docs/INDICE.md`; índice de todos los proyectos: `C:\dev\DOCS.md`; memoria compartida de Codex/Claude/Cursor/Grok: `C:\dev\.ai\memoria`.

> Protocolo: `C:/dev/scripts
elevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-08 (paridad móvil: iOS, guardián y menú del servidor / claude-code)

## Hecho en este turno

### 1. El ciclo del papá en Android, comprobado de punta a punta

Lo que ayer quedó sin verificar ya está: resucité el clúster del 55444 —seguía
en disco, solo parado—, apliqué la migración, levanté la API contra los 202
alumnos sembrados y entré desde la app con una cuenta de tutor real. Ve a sus
dos hijos con su grupo y con la hora de corte **de su nivel** (8:45 preescolar,
8:00 primaria), que viene del servidor.

**Y salió la mejor prueba del turno, por accidente:** el emulador estaba en GMT
(12:30) y la máquina en hora de México (6:30). La app dijo «todavía no ha
cruzado, la entrada cierra a las 8:45» —correcto, en hora del colegio son las
6:30—. Con la zona del aparato habría dicho «ya cerró» a las dos familias. Es
justo el defecto que `RelojEscolar` existe para evitar, demostrado en vivo.

### 2. iOS existe y es espejo de Android

`apps/movil-nativo/ios/MiColegio` — Swift + SwiftUI, **cero dependencias
externas** a propósito: cada una es una resolución que puede fallar en el
runner y que no se puede reproducir desde Windows.

El agente dejó dominio, datos, sesión y modelo de estado; escribí las pantallas,
el punto de entrada, `project.yml` de XcodeGen, la prueba de paridad y el flujo
de CI. **Nada de esto está compilado** —no hay Xcode en Windows— y por eso
existe `.github/workflows/ios-pruebas.yml`: manual (`workflow_dispatch`), que
es la costumbre que hay que establecer antes de que el flujo de publicación
maneje certificados.

### 3. El guardián de paridad, que es la pieza que a NEXARA le falta

`scripts/paridad/casos-dia-del-hijo.json` — 16 casos neutros, 5 de ellos
nacidos de un defecto que llegó a producción. Los tres espejos los leen:
`npm run paridad:movil` **ejecuta** la web, y Kotlin y Swift tienen cada uno su
prueba que carga la misma tabla.

Comprobé que **sabe fallar**: rompí a propósito la regla del marcaje manual en
Kotlin y la prueba dijo «manual-clasificado-sigue-sin-juzgar: la tabla dice
SIN_JUZGAR y Kotlin dice PUNTUAL». Restaurado y en verde.

**Encontró cinco divergencias reales de la web**, todas registradas con causa y
dueño. Dos merecen subir aquí:

- **`MarcajeAsistencia` no expone `origen`** (`packages/dominio/src/entidades.ts`)
  aunque la columna existe en Prisma. Consecuencia viva: **el portal del padre
  enseña un marcaje capturado a mano como «puntual», con la hora del tecleo**.
  La app dice SIN_JUZGAR para el mismo dato.
- **`apps/web/lib/reloj.ts` fija `America/Mexico_City` en el módulo** y no
  admite la zona del plantel, aunque `GET /jornada` ya la publica. Para un
  colegio de Tijuana son 60 minutos al día en que la web y la app están en
  días distintos.

### 4. `GET /me/navegacion`, y dos divergencias más

El endpoint que impide copiar `permisos.ts` al teléfono. Sin consultas: todo lo
que necesita ya lo revalidó el guard, así que el menú sigue en pie con Postgres
caído. Su prueba de contrato **importa y ejecuta** el `permisosDe()` real de la
web y compara los 7 roles.

Encontró dos divergencias, y la segunda era grave: **`puedeVerExpediente` no
existía en `acceso.ts`**. El servidor habría servido la capacidad ausente y
Kotlin/Swift la habrían leído como falsa → enlace al expediente escondido al
TUTOR, sin un solo error.

**Comprobado:** typecheck limpio en los 7 espacios · `npm test` = **1 437
pruebas** (822 Jest en 60 suites + 615 `node:test`), cero fallos · Android
`assembleDebug` + **18 pruebas** en verde · `npm run paridad:movil` en orden.

## Siguiente paso

1. **Las dos divergencias de la web que encontró el guardián**, por este orden:
   exponer `origen` en `MarcajeAsistencia` (API + `packages/dominio`, luego la
   web) —hoy el portal del padre miente sobre un marcaje a mano— y que
   `lib/reloj.ts` acepte la zona del plantel. Las cinco están detalladas en
   `scripts/paridad/deuda-registrada.json`, con quién las arregla.
2. **Migrar la web a `GET /me/navegacion`** en vez de `permisos.ts`, y que
   Android e iOS lo llamen en lugar de resolver nada en el cliente. Hasta que
   eso pase, la matriz sigue existiendo dos veces aunque ahora haya una prueba
   que las compare.
3. **Compilar iOS por primera vez**: `.github/workflows/ios-pruebas.yml`, a
   mano desde la pestaña de acciones. **Nada del Swift está compilado**; lo más
   probable que falle a la primera son los nombres de SwiftUI de las pantallas.
   Para publicar hace falta además el alta en el Apple Developer Program
   (99 USD/año) — NEXARA ya tiene la suya en trámite y el procedimiento está en
   `NEXARA-app/apps/mobile-native/ios/PUBLICAR-SIN-MAC.md`.
4. **La puerta del TUTOR al expediente sigue sin existir en la web.** El
   endpoint ya le concede `puedeVerExpediente`, pero el único camino sería
   `apps/web/app/familia/_piezas/tarjeta-hijo.tsx`, y ese enlace no está puesto.
5. **B2-PUSH sigue a medias**: el esquema está (`DispositivoPush`,
   `SesionUsuario`, `CanalNotificacion.PUSH`) y no hay endpoint de alta, ni
   adaptador de envío, ni política de canal. `PUSH` es hoy un valor de enum que
   nada produce.
6. La portada del docente **no calcula qué calificaciones faltan por capturar**,
   a propósito: falta `GET /cursos/:id/calificaciones` y serían ~180 peticiones
   contra un techo de 120/min.
7. `tsx` no está declarado en `apps/web/devDependencies` (funciona izado desde
   la raíz).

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
- **No escribir un espejo de `permisos.ts` en Kotlin ni en Swift.** Existe
  `GET /me/navegacion` justo para eso. Ver el punto 2 de «Siguiente paso».
- **La tabla de paridad tiene un solo dueño**: `scripts/paridad/casos-dia-del-hijo.json`.
  Los tres espejos la leen; copiar sus casos a una plataforma es reproducir un
  nivel más abajo el problema que la tabla viene a evitar.
- **Una capacidad que falta en `acceso.ts` no da error: da `undefined`**, que es
  falso, que es una pantalla escondida en silencio. Si añades una capacidad a la
  web, añádela también ahí — la prueba de contrato lo caza, pero solo si existe.
- **El flujo de iOS es `workflow_dispatch` y nada más.** Con `pull_request`,
  cualquiera desde una bifurcación podría abrir un PR que imprima el certificado
  de distribución el día que ese flujo firme algo.
- **El clúster de agentes vive en el puerto 55444** (rol `hik`), una base por
  agente. Compilar la API a `dist-<agente>`, nunca a `dist/`.

## Ajuste de reglas compartidas — Codex, 2026-10-31
Se alinearon instrucciones genericas de Cursor con AGENT-POLICY y LOCAL-DELEGATION: instructores autonomos, main y un escritor por archivo; sin handoff automatico ni worktrees. Solo documentos de reglas; sin cambios de codigo. Se conservan A medias/Siguiente/No tocar anteriores. Verificacion: diff de reglas y comprobacion de rama.
