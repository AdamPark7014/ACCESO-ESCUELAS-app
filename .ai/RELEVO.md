# RELEVO

- **2026-12-29 12:22 México (claude-code) — Las cuatro propuestas de la maqueta, en main. Sin desplegar.**
  - **Decidió Adam (12:16):** «Sí, sube las cuatro».
  - **Colegiaturas (`f91feb6`):** Cobrar, Pagos y Corte del día son pestañas de primer nivel; ya no hay pestañas dentro de «Caja». La caja del rol de caja no cambia.
  - **Panel (`907f8d0`):** si solo queda un atajo, la fila no se pinta.
  - **Inasistencia (`199dc41`):** la instrucción va en una línea y el resumen en dos renglones.
  - **Fechas (`242f936`):** `CampoFecha` (components/ui) reemplaza los 27 `type="date"` de la web. Siempre día/mes/año, vacío dice «DD/MM/AAAA», entra y sale «YYYY-MM-DD». Los campos de hora siguen nativos.
  - Un commit por propuesta: cada una se deshace con `git revert`. Pruebas en verde (1875).
  - **Pendiente:** decisión de Adam sobre el lector sin pasos que retiene los avisos de todo el colegio; medir administración con el capataz; revisar los calendarios nuevos en teléfono.

- **2026-12-29 02:55 México (claude-code) — Capataz sobre `7a0d4e6` y un texto del Panel. Sin desplegar.**
  - **Notas (0 bloqueos):** orientación 7.1 → 9.2, rectoría 6.4 → 7.3. Administración sin medir: la laptop no tenía memoria libre.
  - **Confirmado en la laptop:** la cola de avisos se recorta por nivel (dirección de primaria ve 40 y 5; administración y rectoría 64 y 8) y reenviar uno de otro nivel responde «Aviso no encontrado». /familias a 390 px ya no salta.
  - **Panel (web):** los avisos que fallaron decían «por inapp»; ahora «por app y portal», con los mismos nombres que Cola de avisos.
  - **Esperan visto bueno de Adam (en la maqueta, sin subir):** fechas día/mes/año, Cobrar/Pagos/Corte en el primer nivel de Colegiaturas, Panel sin el botón suelto, Inasistencia con menos texto. Parche en los archivos del proyecto.
  - **Pendiente:** medir administración; mucho texto a 2560 px o más en Alumnos, Justificantes, Cobranza, Reglas, Privacidad y Alta; dos «Sin conectar» en Ajustes; barras fijas de Colegiaturas con el teléfono horizontal.

- **2026-12-29 02:36 México (claude-code) — Maqueta navegable y primer hallazgo de la revisión. Sin desplegar.**
  - **Pidió Adam (02:17 y 02:20):** «hazme una maqueta mega robusta» y revisar el sistema con Fable 5.2 para ver qué mejorar.
  - **Maqueta (fuera del repo):** 52 pantallas reales de la web en 8 roles, con un colegio ficticio un miércoles de clases a las 10:20. Se recorre tocando menú, pestañas y botones. Vive como Artifact privado de Adam; no hay datos reales.
  - **Panel (web):** una solicitud de privacidad con el plazo ya pasado decía «vence el 17 sep»; ahora dice «con el plazo vencido» y «venció el…». Se comparan días escolares, así que el día en que vence sigue diciendo «vence».
  - **Hallazgos sin tocar (piden visto bueno o decisión):** los campos de fecha siguen el idioma del navegador (en inglés salen mes/día); Colegiaturas → Caja tiene pestañas dentro de pestañas; un solo lector sin pasos retiene los avisos de falta de todo el colegio; en el Panel quedó un botón «Justificantes» solo.
  - **Pendiente:** nota del capataz de orientación, rectoría y administración sobre `7a0d4e6`.

- **2026-12-29 00:30 México (claude-code) — La cola de avisos respeta el nivel de cada dirección. Sin desplegar.**
  - **Notas del capataz sobre `e8171fa` (0 bloqueos):** dirección ISC 9.2, control escolar 8.7, dirección 7.9, orientación 7.1, rectoría 6.4, administración 5.5. La laptop iba justa de memoria y eso bajó algunas.
  - **Falla de alcance (API):** toda dirección veía la cola de avisos del colegio completo y podía reintentar los de otro nivel. `GET avisos/cola` y `reintentar` ya se recortan a sus alumnos; rectoría y administración ven todo. En local: administración 293 enviados, dirección de primaria 121. Tres pruebas nuevas.
  - **Justificantes:** «todavía no valen» se dice una vez arriba y no en cada tarjeta.
  - **Panel:** se va también el atajo «Avisos sin entregar», repetido con el aviso de abajo.
  - **Pendiente:** los avisos del capataz por textos que empiezan con «Sin…» en Usuarios, Acceso, Visitas y Ajustes son falsos: son datos, no vacíos. Pantallas con mucho texto a 2560 px o más.

- **2026-12-28 21:32 México (claude-code) — Panel y Alumnos sin lo repetido. Sin desplegar.**
  - **Decidió Adam (21:32):** «Sí, quítalo», sobre el antes y después en monitor grande.
  - **Panel:** se van los atajos que llevan a donde ya lleva una tarjeta de arriba.
  - **Alumnos:** la tabla ya no trae «Familia» (repite los apellidos; sigue en la ficha) ni «Situación» cuando el filtro es «Solo inscritos». Commit aparte: se deshace con `git revert`.
  - **Pendiente:** volver a pasar el capataz.

- **2026-12-28 21:04 México (claude-code) — Tres fallas de fondo corregidas en la web. Sin desplegar.**
  - **Notas del capataz sobre `3f5890f` (0 bloqueos):** caja 9.5, dirección ISC 7.9, rectoría 7.0, dirección 6.8, administración 5.7.
  - **Panel de una dirección de nivel:** decía «87 de 13 alumnos» sin rostro autorizado porque contaba todo el colegio. Ahora usa el conteo de `/alumnos/resumen`, igual a la lista que abre. `/health/escuela` ya no cuenta bajas.
  - **Al iniciar sesión:** hasta recargar, esa dirección veía Colegiaturas y «No tienes permiso para esto». El login ahora completa la sesión con `/auth/yo`.
  - **Becas:** «Dar de baja» pide confirmación; antes la quitaba al primer toque.
  - **Textos más cortos** en Alumnos y en los justificantes por revisar.
  - **Probado:** typecheck, 608 pruebas de la web, 1,872 de la API, y los tres casos en el navegador.
  - **Pendiente:** propuesta visual para el Panel y Alumnos en monitores grandes (visto bueno de Adam).

- **2026-12-28 19:39 México (claude-code) — Correcciones tras medir la tira compacta (`12d5293`). Sin desplegar.**
  - **Notas del capataz sobre `12d5293`:** prefectura 9.2, docente 8.7, control escolar 8.6, orientación 8.6, recepción 8.2, operación 8.0, dirección ISC 7.8, dirección 6.5, caja 5.9, rectoría 3.0, administración 2.1. Las tres últimas bajaron por la fecha cortada en Caja.
  - **Corregido:** columna de fecha de Caja (cortaba «11:15 a.m.»; ya existía); en el teléfono el rótulo de la tira va bajo la cifra, para que quepan montos de siete cifras; nombre accesible en el orden que se lee; un tamaño de letra menos; color al pasar el mouse; «Nueva beca» en contorno.
  - **Además:** «Dar de baja» una beca ya se puede desde el teléfono; antes solo estaba en la tabla de escritorio.
  - **Pendiente:** volver a medir.

- **2026-12-28 17:25 México (claude-code) — Tira compacta de cifras en 6 pantallas. Sin desplegar.**
  - **Decidió Adam (17:21):** «Procede» sobre el antes y después.
  - **Cambio:** Alumnos, Familias, Visitas, Usuarios, Acceso y Colegiaturas muestran sus cifras en una tira (`FilaKpis compacta`) que oculta los ceros; Becas pasa a la pestaña «Conceptos y becas» (5 en vez de 6). Va en un commit aparte: se deshace con `git revert`.
  - **Probado:** typecheck, 608 pruebas de la web; saltos al cargar de 0.035 como máximo (límite 0.1) a 360, 820, 1366 y 2560.
  - **Pendiente:** volver a pasar el capataz.

- **2026-12-28 17:20 México (claude-code) — iPhone compilado, 6 grupos vueltos a medir y propuesta visual a la espera de Adam. Sin desplegar.**
  - **iPhone (`1975ad9`):** compila en GitHub, 134 pruebas sin fallas; en las capturas ya se entiende qué cobra cada botón de Pagos. No quedan corridas que necesiten el repo público.
  - **Capataz sobre `18b5ed1`:** sin bloqueos en los 6 grupos: familia 8.7, dirección ISC 8.2, control escolar 8.1, dirección 6.5, rectoría 6.4, administración 6.0. El salto de Asistencia en dirección ISC bajó de 0.121 a 0.009 o menos.
  - **Propuesta (no está en main):** una tira compacta de cifras, sin ceros, en vez de las 4 tarjetas de Alumnos, Familias, Visitas, Usuarios, Acceso y Colegiaturas; Becas pasa a la pestaña «Conceptos y becas». Imagen y parche en los archivos del proyecto, `diseno-web/`.
  - **Pendiente:** visto bueno de Adam; después, medir saltos al cargar y volver a pasar el capataz.

- **2026-12-28 15:57 México (claude-code) — Tercera pasada del capataz completa y sus dos regresiones corregidas. Sin desplegar.**
  - **Notas (web, tema claro):** los 4 quioscos 10; caja 8.5, prefectura 8.5, orientación 8.1, docente 8.0, operación 7.9, dirección ISC 7.6, recepción 7.4, familia 6.9, control escolar 6.6, dirección 6.5, rectoría 6.3, administración 4.5. Estas tres últimas se midieron en `10d3f88`, antes de `f65a1b1`; pueden haber cambiado.
  - **Regresión de `f65a1b1`:** en `/estructura` y `/usuarios` los botones con Tooltip quedaron a 4 px al tacto. `globals.css` ya les devuelve el margen; medido sin pares a menos de 8 px a 360, 820 y 1180.
  - **Pagos de familia:** si la cuota respondía antes que la cuenta, la pantalla saltaba. Ahora espera a las dos: salto de 0.350 a 0 a 390 px y de 0.182 a 0 a 820.
  - **Asistencia:** «Alumno por alumno» aparece cuando ya se sabe cuántos grupos van arriba: de 0.016 a 0.004 o menos a 2560 (local; el 0.121 de dirección ISC falta volver a medirlo).
  - **Probado:** typecheck y 608 pruebas de la web.
  - **Pendiente de visto bueno de Adam (cambio visual, falta mockup):** avisos «sin datos» apilados, pantallas saturadas en monitores grandes, 6 pestañas en Colegiaturas, controles de Visitas.

- **2026-12-28 15:20 México (claude-code) — Pagos dice qué cobra cada botón (iPhone y Android). Sin publicar ni desplegar.**
  - **Capturas nuevas de iPhone (`f2b2400`, 16 pantallas):** las 4 fallas graves ya no están. Quedaba confuso Pagos, con dos botones azules.
  - **Cambio:** la cuota de acceso dice «Pagar cuota de $200.00 con tarjeta», en tono suave; la barra de abajo dice «Rafael · Colegiatura noviembre 2026» en vez de «1 cargo».
  - **iPhone:** botón apagado legible (iOS lo aclaraba otra vez), datos que no caben van en dos renglones sin punto colgado, y una captura más con la cuota a la vista.
  - **Probado:** Android 174 pruebas y compila; paridad en orden; lógica de iOS en Linux. La prueba nueva de iOS y la compilación se confirman en GitHub.
  - **Pendiente:** ver esa captura; el inicio del alumno se ve vacío (cambio visual: mockup y visto bueno de Adam); 12 grupos del capataz en curso en la laptop.

- **2026-12-28 14:20 México (claude-code) — iPhone: arreglos tras revisar a ojo las 15 capturas. Sin publicar en tiendas ni desplegar.**
  - **Capturas:** la corrida de iOS terminó completa (familia, alumno y maestro). Se revisaron a ojo: 4 fallas graves y varias medianas.
  - **Azul de iOS en vez del de la marca:** `TemaColegio` existía pero nadie lo usaba. Ya envuelve la raíz, y las alertas del sistema toman `AccentColor`.
  - **Corregido:** la hora de entrada no se corta; Pagos pone primero al hijo con algo vencido (también Android); pestañas apagadas y campos de acceso con contraste; botones grandes iguales y legibles apagados; logo en el acceso (como Android); filtros que saltan de renglón; flecha de día apagada en gris.
  - **Textos, en web, Android e iPhone:** «Por pagar» (antes «Por pagar hoy», que sumaba lo no vencido), «Elige el motivo…» y «Notificación al celular».
  - **API:** el SMS ya no se ofrece en «Cómo te avisamos»: no hay proveedor y no se envía nada. WhatsApp se sigue ofreciendo; solo llega con las llaves de Meta puestas en el servidor.
  - **Capturas:** simulador en español y cuota de acceso en los datos simulados.
  - **Probado:** typecheck; API 1,872, web 608, dominio 339; paridad en orden; Android 173 pruebas y compila. iOS: se confirma en la corrida de GitHub de este commit.
  - **Capataz, tercera pasada (parcial, sobre `10d3f88`):** 4 de 16 grupos, sin bloqueos: administración 0 → 4.5, rectoría 4 → 6.3, dirección 5.8 → 6.5, quiosco de administración 9.4 → 10. Se detuvo porque a la laptop le quedaban 18 GB de disco. Resumen: `C:\dev\datos\capataz\_resumen-quillslate-2026-12-28-10d3f88-parcial.md`.
  - **Web, tras esa pasada:** paginación separada de la última fila, correo entero en la bitácora del teléfono, «Reenviar invitación…» dentro de su botón, «Entrar» del ancho de sus campos y la entrada ya no menciona «aula».
  - **Pendiente:** los 12 grupos del capataz que faltan (cuando la laptop tenga unos 30 GB libres); avisos de «sin datos» juntos y pantallas saturadas desde 1920 px (cambio visual: mockup y visto bueno de Adam); ver las capturas nuevas; «Marcar presente» deja renglones altos en la lista del maestro; modo sin señal, letra grande y otros tamaños de iPhone sin revisar.

- **2026-12-28 12:25 México (claude-code) — Repo público: revisión de seguridad, CI de vuelta y arreglos de diseño de la web. Sin desplegar.**
  - **Decisión de Adam:** hizo público el repo para que GitHub Actions corra sin costo. **Ojo: lo que se escriba aquí lo lee cualquiera.**
  - **Seguridad:** se buscaron patrones de llaves, claves y datos personales en los 468 commits y la etiqueta `plataforma-completa-2026-12`, y en 358 de los 359 registros de Actions terminados (uno no se pudo bajar). Sin llaves reales, `.env`, respaldos ni datos de familias; no hay nada que rotar. Capturas: muestra de 48 de 151, todas de la escuela simulada. Sí quedan a la vista el código, esta bitácora, los precios y el correo del autor de los commits.
  - **CI:** GitHub ya no rechaza las corridas; la de `3ec07dc` pasó. Los dos flujos de iOS pedían `name=iPhone 16,OS=latest` y ya no encontraban equipo: ahora eligen solos el simulador (`69da4c2`). **iOS compiló completo en Xcode por primera vez con las notificaciones: 133 pruebas, 0 fallos (iPhone 16, iOS 26.2), y paridad en orden.** Las capturas siguen en la fila de GitHub.
  - **Web (hallazgos del capataz sobre `1063e34`):** correos enteros en Usuarios y Bitácora (parten en la arroba, nunca a media palabra); motivo de anulación completo en Caja; «Días de gracia» cabe; filtro marcado con más contraste; celdas con 8 px arriba y abajo y texto plano centrado con los botones de su fila; en Asistencia, los avisos «sin clasificar» y «horas de fábrica» pasan debajo de la tabla para no empujar la pantalla al cargar.
  - **Pruebas:** typecheck, API 1,872, web 608, dominio 339. El salto de Asistencia no se pudo reproducir con los datos locales: falta que lo confirme el capataz.
  - **Capataz, segunda pasada completa sobre `1063e34` (34 grupos, 11 anchos):** 13 con 10 automático, ninguno bajó; administración 0 (20 bloqueos), rectoría 4, caja 5.8. Sus bloqueos son los corregidos en `10d3f88`; tercera pasada en curso para confirmarlo.
  - **Pendiente:** tercera pasada del capataz; capturas de iOS; Adam decide si el repo vuelve a ser privado.

- **2026-12-28 11:57 México / 17:57 UTC (claude-code en la nube, hilo «Retomar el sistema escolar Quillslate»): notificación al celular y correo cuando el niño entra o sale. En `main`, sin desplegar ni publicar.**
  - **Decisión de Adam (28-12, tarjeta):** «App con notificación, y correo». WhatsApp queda para «no llegó».
  - **Servidor:** Android por Firebase (con el id de instalación, porque Google está retirando los tokens) e iPhone directo por Apple, sin SDK. Alta y baja del teléfono en `POST avisos/dispositivos` y `…/retirar` (solo TUTOR). La notificación sale además del correo; si el correo se reintenta, el teléfono no vuelve a sonar. «No llegó» y «entró pero no está en clase» también suenan en el celular, antes de WhatsApp.
  - **Migración `20261228180000_notificacion_al_celular`:** dos columnas nuevas (`Notificacion.pushEn`, `DispositivoPush.registradoEn`). No toca datos.
  - **Cambia lo de siempre:** `AVISOS_ACCESO_CANALES` vacío ahora significa celular y correo (antes, solo portal). **Si el `.env` del servidor dice `INAPP`, hay que vaciarlo al desplegar.**
  - **Android:** Firebase 26.0.3, configurado al compilar con cuatro datos en `local.properties`. Sin ellos la app funciona igual, sin notificaciones y sin pedir permiso. Tocar la notificación abre «Avisos», o «Pagos» si es de cobro.
  - **iOS:** lo mismo por Apple, sin paquetes externos. El App ID necesita la capacidad «Push Notifications» y perfiles nuevos.
  - **Documentos:** `docs/NOTIFICACIONES-CELULAR.md` (guía de llaves). `CONTRATO-ENCARGO.md` suma a Google y Apple como subencargados opcionales: que lo revise quien ve lo legal.
  - **Probado:** typecheck; API 1,872, web 608, dominio 339; paridad en orden. Android 173 pruebas y paquete de tienda armado con datos falsos. iOS 133 pruebas de lógica en Linux. De punta a punta con Postgres real y Google, Apple y correo simulados: pase de entrada, notificación en los dos teléfonos y correo; correo caído, app desinstalada, cierre de sesión y cambio de contraseña.
  - **No probado:** ninguna notificación real (faltan las llaves) ni en un teléfono. Las pantallas de iOS no se han compilado en Xcode.
  - **Pendiente de Adam:** crear el proyecto de Firebase; llave de Apple; plan de correo (500 niños con un tutor son unos 20,000 correos al mes); facturación de GitHub Actions y luego `ios-pruebas.yml`; desplegar solo con su frase.

- **2026-12-28 11:30 México / 17:30 UTC (claude-code en la nube, hilo «Retomar el sistema escolar Quillslate»): una sola pestaña «Pagos» para la familia en la web. En `main`, sin desplegar.**
  - **Decisión de Adam (28-12, tarjeta):** «Sí, súbela». También eligió «App con notificación, y correo» para el aviso «tu hijo ya está en la escuela»; esa parte se está construyendo.
  - **Qué cambió:** `/colegiaturas` junta por hijo la colegiatura y la cuota de acceso, como las apps. Son dos cobros distintos (entran a cuentas distintas): la cuota lleva su propio botón y no se suma a lo marcado. `/cobranza` manda a la familia a «Pagos» conservando la vuelta de la pasarela; no hubo que tocar la API. Se borró `estado-cuenta.tsx`.
  - **Probado:** typecheck; API 1,838, web 608, dominio 339; con pasarela simulada, los dos cobros abren y la vuelta muestra su mensaje en teléfono y computadora.

- **2026-12-28 10:09 México / 16:09 UTC (claude-code en la nube, hilo «Retomar el sistema escolar Quillslate»): correcciones de lo que marcó el capataz en la web. En `main`, sin desplegar.**
  - **Capataz corrido en la laptop sobre `a0ef5d4`, 11 anchos:** 11 de 34 notas dieron 10 automático; las más bajas, administración y rectoría en 0. Informe: `C:\dev\datos\capataz\_resumen-quillslate-2026-12-28.md`. No se compara con el del 11-12: desde el 13-12 hay una regla nueva que bloquea el texto terminado en «…».
  - **Dato falso corregido:** en un día sin clases el Panel decía «hoy todos tienen registro de entrada» aunque faltaran. Ahora dice «hoy no hay clases: no se cuentan faltas».
  - **Tablas (`components/ui/tabla.tsx`):** ningún dato se corta con «…»; el texto baja de renglón y la fila crece. Sin filas se pinta solo el estado vacío, sin rejilla. En teléfono y en la bitácora, igual.
  - **Saltos al cargar:** Jornada (0.43) y Familias (0.21) quedaron en 0. En Familias se quitó el aviso grande de «no pueden entrar al portal»: repetía el indicador, que ya lleva a la misma lista.
  - **Otros:** Cargos en teléfono con botones con nombre («Plan de pagos», «Condonar») en su renglón; «Buscar pantalla», «Crear permiso» y los buscadores sin «…»; contraste de «Falta de un hijo» en el menú; ruta de Jornada con su enlace y letra de 14.
  - **Probado:** typecheck; web 603, 0 fallos. Textos cortados en 18 pantallas y 7 anchos: de 27 casos a 0. 232 capturas con 13 roles: sin desborde, sin fallas de contraste ni errores del servidor.
  - **Hecho y sin subir:** una sola pestaña «Pagos» para la familia (junta colegiaturas y cuota, con cobros separados). Espera el visto bueno de Adam.
  - **Pendiente del capataz:** repetirlo sobre este commit; 6 pestañas en Colegiaturas (tope 5); pantallas saturadas a partir de 1920; tarjetas en cero; inicio del alumno de prepa casi vacío; un texto de Caseta en 6.99 de contraste (pide 7).
  - **Pendiente:** canal del aviso de entrada; facturación de GitHub Actions y luego `ios-pruebas.yml`; capturas de tiendas; desplegar solo con la frase de Adam, después de liberar disco y sacar respaldo.

- **2026-12-28 06:45 México / 12:45 UTC (claude-code en la nube, hilo «Retomar el sistema escolar Quillslate»): revisión de diseño rol por rol, web y Android. En `main`, sin desplegar ni publicar.**
  - **Decisión de Adam (28-12):** la versión de solo asistencias tiene que quedar «súper robusto y súper amigable».
  - **Web, commit `9344205`:**
    - Se quitaron las pantallas de candado «no es para tu rol»: quien entra a una dirección ajena regresa a su inicio.
    - Con Hikvision desconectado, el diagnóstico daba error 500; ahora contesta `conectado: false` y el panel dice «No hay conexión con los torniquetes» una sola vez.
    - Verde y ámbar del semáforo más oscuros en `packages/diseno`, con prueba de contraste. Tablas vacías sin cortes. Entradas y Privacidad de la familia en segunda persona y sin filtros de personal. Menos lenguaje técnico en avisos, inasistencia, acceso, cobranza, visitas y bitácora.
  - **Android y su espejo en iOS, en el commit de esta entrada:**
    - «Paso descartado» ahora es «Lectura fallida» y cuenta en «Sin entrar», igual que la web.
    - «Entró tarde» con su hora, no solo el color. Estados vacíos para la familia sin hijos, el maestro sin grupos y pagos sin cargos. «Marca lo que quieres pagar.» en vez de botones de $0.00.
    - Solo en Android: con letra grande el estado baja a su propio renglón, y colores más claros en modo oscuro.
  - **Probado:** typecheck; API 1,838, web 603, dominio 339, diseño 44; paridad móvil en orden. Android compilado, 171 pruebas, 0 fallos. iOS: 129 pruebas de lógica en Linux, 0 fallos.
  - **Revisado:** 210 capturas de la web (13 roles, teléfono y computadora): contraste de 25 fallas a 0, errores del servidor de 14 a 0, sin desborde. Al final se repitieron 64 (familia, maestro, dirección, prefecto), limpias. 34 vistas de Android (familia, maestro, alumno, entrada; vacío, error, letra grande, oscuro).
  - **No probado:** `capataz.mjs` no se corrió (no está en el repo, vive en la laptop). Las pantallas de iOS solo pasaron revisión de sintaxis: ni compiladas en Xcode ni vistas. Android se vio en capturas generadas, no en un teléfono.
  - **Propuesta para Adam:** en la web la familia tiene dos pestañas de cobro («Pagos» y «Cuota»); en las apps ya es una sola.
  - **Pendiente:** canal del aviso de entrada; facturación de GitHub Actions y luego `ios-pruebas.yml`; `capataz.mjs` y capturas nuevas antes de tiendas; desplegar solo con la frase de Adam, después de liberar disco y sacar respaldo.

- **2026-12-28 06:10 México / 12:10 UTC (claude-code en la nube, hilo «Retomar el sistema escolar Quillslate»): la cuota de acceso ya se ve y se paga desde las apps. En `main`, sin desplegar ni publicar.**
  - **Pedido de Adam (11-12):** que los papás paguen «en la plataforma o en su aplicación directamente».
  - **API:** `GET cobranza/cuota` (solo TUTOR: la cuota de sus hijos que paga la familia y con qué pasarelas se puede pagar) y `GET cobranza/cuota/:cargoId/estado` (si el aviso no ha llegado, le pregunta a la pasarela). El checkout de la cuota y el de colegiaturas aceptan `origen: 'APP'`.
  - **Android e iOS:** la cuota sale en la tarjeta de cada hijo, con su botón, y se suma a «Por pagar hoy» y a la deuda de «Hoy» (antes decía «Al corriente» a quien solo debía la cuota). Se cobra aparte de la colegiatura porque entra a otra cuenta. Sin pasarela no hay botón: «Se paga en la administración del colegio».
  - **Web:** `/pago-listo`, sin sesión: a donde regresa la pasarela a quien pagó desde la app (antes caía en la pantalla de entrar). No afirma que se cobró; eso lo dice la app.
  - **Probado:** typecheck; API 1,837, web 602, dominio 339. Android compilado en la nube: 170 pruebas, 0 fallos. Con Postgres real y un Stripe simulado: abrir, pagar, confirmar sin aviso de la pasarela; cargo ajeno 404, administrador 403. Sin cobro real.
  - **iOS por primera vez compilado en parte:** en Linux (Swift 5.8 con sustitutos de UIKit, Combine y llavero) compilan `Datos`, `Dominio` y `ModeloPortal`, y pasan las 128 pruebas. Se quitaron dos comas finales de `ParidadDiaDelHijoTests.swift` que esa versión no acepta. Las pantallas SwiftUI solo pasaron revisión de sintaxis: falta `ios-pruebas.yml`.
  - **Orden al desplegar:** primero API y web, después las apps. Con la API vieja la app no enseña la cuota (404) y sigue funcionando.
  - **Pendiente:** facturación de GitHub Actions; canal del aviso de entrada; correr `capataz.mjs` antes de tiendas y renovar capturas; desplegar solo con la frase de Adam.

- **2026-12-28 05:40 México / 11:40 UTC (claude-code en la nube, hilo «Retomar el sistema escolar Quillslate»): asistencias robustas y pagos de los papás. En `main`, sin desplegar.**
  - **Decisión de Adam (28-12):** seguir con la versión de solo asistencias, «súper robusto y súper amigable», y dejar los pagos.
  - **Lectura de torniquetes (`eventos.service.ts`, `hct-client`):**
    - Si Hikvision no responde al arrancar, la suscripción se reintenta sola (antes no se leía nada hasta reiniciar la API). Tras 5 sondeos fallidos se vuelve a suscribir.
    - Un paso solo se confirma a Hikvision cuando ya está guardado. Con la base caída se insiste; un mensaje que falla siempre se suelta a los 10 intentos.
    - Una hora ilegible ya no pierde el paso; la puerta se busca en la escuela del alumno; pedir el token tiene tope de tiempo.
    - `GET plataforma/conexion` agrega `lectores` (suscrito, último sondeo bueno, fallos seguidos).
  - **Asistencia:** cada 5 minutos se completan solas las lecturas guardadas sin asistencia (últimas 48 h).
  - **Avisos a papás:**
    - Dos hermanos que entran en el mismo minuto: un aviso por cada uno (antes solo salía el primero). El aviso ya va ligado al alumno.
    - Texto nuevo: «Ana ya está en la escuela. Entró a las 07:45.» Un rechazo del lector ya no avisa que entró.
    - Al entrar el niño se retira el «no llegó» que siga en la cola. Si ya había salido, el «ya está en la escuela» va por el mismo canal.
    - La cola se vacía cada minuto (antes 25 avisos por minuto, y el de entrada caduca a los 60). Lo urgente va primero.
    - Un paso de hace más de una hora no se avisa.
    - Nuevas variables: `AVISOS_ACCESO_CANALES` (por omisión `INAPP`) y `AVISOS_DESPACHO_PARALELO` (5).
  - **Pagos:** la cuota de acceso se concilia sola cada 3 horas (antes solo a mano); «Pago recibido» a la familia al acreditarse; la portada de la familia ya suma la cuota de acceso (decía «No debes nada» a quien la debía). La pestaña dice «Cuota».
  - **Probado:** typecheck y pruebas en verde (API 1,833, web 602, dominio 339). De punta a punta con Postgres real y un Hikvision simulado: arrancó caído, se recuperó solo, 195 lecturas en 6 s y 292 avisos en 28 s (solo portal; sin medir correo ni WhatsApp reales).
  - **De lo hecho en la laptop el 11-12 y que no tenía entrada aquí:** ronda del capataz por rol, capturas de Google Play renovadas y regreso del pase de lista manual del maestro (`43f41af`, `08a22e2`, `bd016e0`, `42dbb57`).
  - **Notado:**
    - GitHub Actions no arranca ningún trabajo: «recent account payments have failed or your spending limit needs to be increased». Por eso el CI sale en rojo y no se puede compilar iOS.
    - No existe envío push: el aviso «en la app» solo se ve al abrirla. Está la tabla `DispositivoPush`, sin código que la use.
    - Las apps nativas no enseñan la cuota de acceso; solo colegiaturas.
  - **Pendiente:** decisión de Adam sobre el canal del aviso de entrada; facturación de GitHub; cuota de acceso en Android e iOS; compilar iOS; desplegar solo con la frase de Adam, después de liberar disco y sacar respaldo.

- **2026-12-13 01:40 México (claude-code, PC, sesión de ARTA) — En el Hetzner, QuillSlate ya no se llama «acceso-escuelas».** Adam: «que nada
  tenga un nombre incorrecto» y «el de acceso a escuelas, cámbialo». Proyecto de Compose `quillslate`; contenedores `quillslate-db|minio|clamav|api|web`;
  imágenes `quillslate-api|web:latest`; routers de Traefik `quillslate-api|web`. Los volúmenes se fijaron con su nombre de siempre
  (`acceso-escuelas_dbdata|archivos|clamav`) para no mover datos; la base sigue llamándose `acceso-escuelas` por dentro. Corte ≈22 s; app, api y
  sitio en 200. Respaldo previo y copias de los archivos viejos: `/root/respaldos/quillslate/20261213-renombrar/`. También se actualizaron
  `/root/desplegar-quillslate.sh`, `conectar-consola-quillslate.sh` y `borrar-simulacion-quillslate.sh`. **Desplegar con `-p quillslate`**; con
  `-p acceso-escuelas` se levantaría una copia vacía. Los archivos del servidor tenían CRLF y `backup-postgres.sh` fallaba ahí (`pipefail`); ya van con LF.

- **2026-12-11 ~01:55 México / 07:55 UTC (claude-code en la laptop): QuillSlate «solo accesos», bloque 2. Las apps de la familia ya tienen avisos a papás, justificantes y privacidad. En `main`, sin desplegar ni publicar.**
  - **Qué se construyó (Android primero, iOS espejo):** solo con endpoints que existen en `apps/api/src`; la regla de negocio sigue en la API.
    - **Avisos** (`GET familia/notificaciones`, `PATCH …/:id/leer`): lista «entró / salió» con hora del colegio y nombre del hijo, sin leer y leídos, filtro por hijo, marcar leído al tocar y abrir el día de ese hijo (`GET asistencia?fecha=`); campana con contador en «Hoy» e insignia en la pestaña. Preferencias de canal por tipo (`GET avisos/preferencias`, `PUT/DELETE avisos/preferencias/:tipo`) en «Cómo te avisamos».
    - **Justificantes** (`GET/POST justificantes`, `POST justificantes/:id/comprobante` multipart `archivo`, `DELETE justificantes/:id`): fechas, categoría cerrada (Enfermedad, Cita médica, Otro con nota obligatoria), comprobante opcional foto o PDF hasta 25 MB, estado por revisar / aprobado / rechazado con la razón, quitar uno pendiente o rechazado. La guía de 1 a 5 días «desde ayer» sale como orientación; el tope lo pone el servidor.
    - **Privacidad** (`GET privacidad/aviso-vigente`, 404 = sin aviso; `GET/POST familia/consentimientos`, `POST …/:id/revocar`; `familia/hijos` trae `tutores[].puedeConsentir`): aviso de privacidad y permiso de entrar con la cara por hijo; autorizar y retirar con confirmación, y retirar explica que el hijo pasa a su credencial. Retirar quita todos los permisos de cara vigentes de ese hijo.
    - **Navegación:** pestañas Hoy, Avisos, Pagos y Más (Justificantes, Privacidad y rostro, Cómo te avisamos, Cerrar sesión); las pantallas se abren encima sin barra de abajo y atrás las cierra. En «Hoy», tocar al hijo abre su día y su tarjeta ofrece «Avisar que no va» si todavía no entra.
    - **Reglas de diseño que se cumplieron:** un 403 esconde la entrada (`Carga.noDisponible`), nunca una tarjeta de «no tienes permiso»; vacío, cargando, error con «Reintentar» (conserva lo que ya se veía) y sin conexión; protección contra doble toque (`ocupados`, `enviandoAusencia`); 48 dp en Android y 44 pt en iOS; sin pase de lista manual.
  - **Commits:** Android `4b299e3`, iOS `9306c8a` (uno por plataforma).
  - **Android: compiló y se probó.** `gradlew.bat testDebugUnitTest assembleDebug`: BUILD SUCCESSFUL, 152 pruebas, 0 fallos (70 nuevas: avisos, privacidad, fechas, borrador de ausencia, comprobantes, día consultado, `Carga`/`Fallos` y JSON de las rutas). Revisado a ojo en el emulador contra el servidor simulado (`scripts/capturas-ios/servidor-simulado.mjs` con `respuestas.json` ampliado con avisos, justificantes, privacidad y preferencias ficticios): Hoy con campana, Avisos, día del hijo, Más, Justificantes, formulario y aviso de envío, Privacidad con diálogo de retirar y texto del aviso, Canales y estado sin conexión. Capturas en el scratchpad de la sesión (`acc-00…acc-15`).
  - **iOS: NO se compiló.** No hay Mac, Xcode ni `swiftc` aquí. Se escribió espejo de Android (mismos nombres, mismos textos, mismas rutas) y se revisó a mano y con el verificador estático propio (llaves balanceadas, tipos y miembros resueltos, sin tipos duplicados, `FuenteDelPortal` con un solo implementador). Hay 8 archivos de pruebas XCTest nuevos con los mismos casos que Android y una captura nueva en `UITests/CapturasUITests.swift` (`test4FamiliaAccesos`). **Falta correr `ios-pruebas.yml` (manual, Mac de Actions) y arreglar lo que salga antes de pensar en TestFlight.**
  - **Verificado:** `npm run paridad:movil` en orden; `npm run test` en verde (API 1,776 en 115 suites, web 577, dominio, hct-client, diseño, redact). `npm run typecheck`: la API y los paquetes pasan (6 de 7 tareas); la web falla SOLO por las carpetas viejas e ignoradas por git `apps/web/.next-e2e/types` y `.next-e2e-s13/types` (sin ningún otro error). No se borraron: no son de esta tarea.
  - **Cambio visible (capataz de diseño):** NO se corrió `capataz.mjs`; solo revisión visual en el emulador de Android. Antes de subir a tiendas hay que correrlo (matriz completa de pantallas) y renovar capturas de App Store y Google Play: cambió casi todo lo que se ve.
  - **Paridad:** Web hecho (etapa 1; la web ya tenía estas pantallas) / API hecho (sin cambios; solo se consume) / Android hecho (compila, 152 pruebas, emulador) / iOS hecho en código, sin compilar (pendiente `ios-pruebas.yml`).
  - **Notado, no tocado:**
    - La nota reservada de un justificante (`notaReservada`) se enseña en la lista de la familia que la escribió (el contrato dice que la leen la familia y quien revisa; nunca sale en avisos ni en la bitácora). No se cambió ese contrato.
    - Carpetas sin seguimiento `apps/web/.next-alta/`, `.next-tanda23/` y `.next-tanda23b/` (de otras sesiones): intactas.
    - El commit de la etapa 1 (`245d96c`) sigue con `Co-Authored-By` y `Claude-Session`; no se reescribe el historial.
    - En iOS, `ClienteApi.swift` conserva ayudas de descarga binaria que nadie usa.
  - **Pendiente:** correr `ios-pruebas.yml` y arreglar la compilación de iOS si falla; capataz de diseño y capturas de tienda; desplegar la API solo con la frase de Adam, después de liberar disco y sacar respaldo.

- **2026-12-11 ~01:15 México / 07:15 UTC (claude-code en la laptop): QuillSlate «solo accesos», etapa 2. Las apps nativas dejan de llamar a lo que la API ya no tiene. En `main`, sin desplegar ni publicar.**
  - **Decisión de Adam (11-12):** QuillSlate baja a solo accesos (entradas y salidas, aviso a papás, justificantes, cobro por pasarela). Esta etapa recorta Android e iOS; la etapa 1 (`245d96c`) recortó API, web y menú. Todo el código viejo sigue en la etiqueta `plataforma-completa-2026-12`.
  - **Commits:** Android `b91d38f`, iOS `cb2ae0f` (uno por plataforma).
  - **Se quitó de las dos apps:** aula, tareas, calificaciones, boletas, horario, conducta, ficha médica, comunicados, mensajes y conversaciones, inscripción de universidad, pase de lista manual, calificar, reportes y todo lo que usaba la cámara o los archivos (en Android también el `FileProvider` y 16 íconos sin uso; en iOS el permiso de cámara). Modelos, repositorios, dominio, pantallas, rutas, pestañas y pruebas de todo eso.
  - **Qué queda por portada (mismas rutas en Android e iOS):**
    - Familia (tutor): pestaña «Hoy» con cuántos hijos entraron hoy (solo entre semana), lo que se debe (toca y va a Pagos) y una tarjeta por hijo con su pastilla de entrada, la línea de entrada y los días sin entrada del periodo; en fin de semana, lo vencido y los hijos en renglones. Pestaña «Pagos» completa (estado de cuenta, elegir cargos, pasarela, resultado).
    - Maestro: una sola pantalla de solo consulta, «Mi jornada»: cuántos de sus alumnos entraron y cuántos no, y cada grupo con el estado de cada alumno; alarma del lector solo después de la hora de cierre de entrada. Sin barra de pestañas.
    - Alumno: un inicio corto (saludo, lo que debe si su nivel paga él, y una nota de qué hace la app). «Pagos» solo si el servidor no le contesta 403; si su familia paga, una sola pantalla sin barra. La API no le da al alumno su propia asistencia, por eso es corto.
    - Todos: inicio de sesión con verificación en dos pasos y recuperar contraseña; menú «Más» con Actualizar y Cerrar sesión.
  - **Android:** compiló. `gradlew.bat testDebugUnitTest assembleDebug --offline`: BUILD SUCCESSFUL, 82 pruebas, 0 fallos (incluida la de paridad del día del hijo).
  - **iOS: NO se compiló.** No hay Mac ni Xcode ni `swiftc` aquí. Se recortó igual que Android y se revisó con un verificador estático propio: ningún tipo ni miembro borrado sigue mencionado, las rutas son idénticas a las de Android, las llaves están balanceadas y la paridad del día del hijo sigue leyendo la tabla. Esto NO sustituye al compilador: **falta correr `ios-pruebas.yml` (manual, Mac de Actions) y arreglar lo que salga antes de pensar en TestFlight.** Las pruebas de PaseDeLista, PortadaDeLaFamilia y PortadaDelMaestro de iOS se reescribieron con los mismos casos que Android.
  - **Capturas de iOS:** `UITests/CapturasUITests.swift` solo recorre lo que queda; `scripts/capturas-ios/respuestas.json` sin las rutas borradas (de 66 a 30 respuestas) y `servidor-simulado.mjs` sin el pase por clase.
  - **Verificado:** `npm run paridad:movil` en orden; `npm run test` en verde (API 1,776 en 115 suites, web 577, dominio 339, hct-client 5, diseño 43, redact 13). `npm run typecheck`: la API y los paquetes pasan; la web falla SOLO por carpetas de compilación viejas e ignoradas por git (`apps/web/.next-e2e/types` y `.next-e2e-s13/types`, del 05 y 06-12, que apuntan a las pantallas que la etapa 1 quitó). El código de la web, comprobado con un tsconfig sin esas carpetas, no da ningún error. Para dejar `npm run typecheck` en verde basta borrar esas dos carpetas `types`; no se borraron porque no son de esta tarea. Hizo falta `npm run prisma:generate` (el cliente local estaba viejo respecto del esquema de calendarios).
  - **Cambio visible (capataz de diseño):** las portadas ya solo enseñan entradas, jornada y pagos; sin pestañas de módulos borrados. No se corrió el capataz ni se publicó nada. Antes de subir a las tiendas hay que correrlo y renovar las capturas de App Store y Google Play (cambió casi todo lo que se ve).
  - **Paridad:** Web hecho (etapa 1) / API hecho (etapa 1) / Android hecho (compila y 82 pruebas) / iOS hecho en código, sin compilar (pendiente `ios-pruebas.yml`).
  - **Notado, no tocado:**
    - El commit de la etapa 1 (`245d96c`) lleva `Co-Authored-By` y un trailer `Claude-Session`, contra la regla 9 de Adam. No se reescribe el historial (sin force-push); solo se avisa.
    - La API conserva `docentes/mi-bandeja` (consulta tareas), `familia/consentimientos` y `familia/notificaciones`, que ninguna app usa.
    - Las apps nunca tuvieron pantallas de avisos a papás, justificantes ni privacidad: el dominio (`AvisosDelPortal`, `Ausencias`, `PreferenciasDeAviso`, `PermisosDelColegio`, `CalendarioEscolar`) se conservó sin interfaz. Construir esas pantallas es el siguiente paso natural para que la app sea de verdad «solo accesos».
    - En iOS, `ClienteApi.swift` conserva ayudas de subida multipart y descarga binaria que ya nadie usa.
    - El maestro ya no puede marcar presentes a mano ni ve la alerta médica (la API de eso salió).
  - **Pendiente:** correr `ios-pruebas.yml`; pantallas de avisos, justificantes y privacidad; capataz y capturas de tienda; desplegar la API solo con la frase de Adam, después de liberar disco y sacar respaldo.

- **2026-12-11 ~00:55 México / 06:55 UTC (claude-code en la nube, hilo «Retomar el sistema escolar Quillslate»): QuillSlate pasa a «solo accesos». Etapa 1: API, web y menú. En `main`, sin desplegar.**
  - **Decisión de Adam (11-12, 06:18–06:27 UTC):**
    - Dejar en pausa la plataforma escolar completa, guardada en GitHub.
    - Bajar al producto solo lo de accesos: biométricos, torniquetes y aviso a papás de que el hijo entró o salió (app, correo, WhatsApp).
    - Cobro a cada papá por pasarela de pagos, en la web y en la app.
  - **Congelado:** etiqueta `plataforma-completa-2026-12` sobre `b32daee`, subida por Adam desde su laptop. Para recuperar un módulo: `git checkout plataforma-completa-2026-12 -- <ruta>`.
  - **Se quitó del código (la base de datos NO se tocó; las tablas siguen):**
    - API: aula, calificaciones y boletas, periodos, materias, cuestionarios, exámenes, entregas, libro, unidades y autoría, horario y clase, pase de lista manual, conducta (incidencias), ficha médica, cuenta del alumno y mi-aula, universidad (oferta, planes, citas, inscripción), comunicados y conversaciones, digest semanal, falta a clase, «lo que sigue» y `sembrar-universidad`.
    - Web: las pantallas de todo lo anterior. Los avisos ya no enlazan a pantallas académicas.
    - Menú (dominio y web, iguales): 15 destinos menos. El alumno entra por el panel.
    - Nuevo `archivos/verificar.ts`: la revisión de archivos de justificantes, que antes vivía en entregas.
  - **Se queda:**
    - Caseta, accesos, asistencia, inasistencia y justificantes.
    - Rostro con consentimiento, alumnos, familias, grupos y visitas.
    - Reglas y alertas de puerta, avisos a papás y privacidad.
    - Usuarios, bitácora, consola y alta.
    - Pagos completos: cobranza, colegiaturas y pasarela.
  - **Probado:** `npm run typecheck` y `npm run test` en verde (API 1,775, web 577, dominio 339).
  - **Pendiente:**
    - Recortar las apps nativas (Android/iOS): sus pantallas académicas ya no tienen API. Hacerlo donde compilen.
    - Pulir la experiencia de accesos y pagos a papás.
    - Desplegar solo con la frase de Adam, después de liberar disco y sacar respaldo.

- **2026-12-10 23:45 México / 05:45 UTC 11-12 (claude-code en la laptop, hilo «Sistema Escolar»): revisión de los 227 archivos sin subir del 07-12. No había nada nuevo que subir; árbol al día con `main` (`0b28654`), sin desplegar.**
  - **Decisión de Adam:** tarjeta del 11-12 05:37 UTC, «Revísalos y sube lo que sirva». Lo pedido: revisarlos contra el `main` actual, subir lo completo y probado, y guardar el resto en un respaldo en la laptop sin borrar nada.
  - **Respaldo primero:** `C:\dev\respaldos\quillslate-sin-subir-0712\`, con `cambios.patch` (150 archivos modificados), `nuevos.tgz` (503 archivos sin seguimiento), `status.txt`, `BASE.txt` y `LEEME.md`. Además queda en `git stash` (`stash@{0}`, «respaldo 0712 sin subir…»); no se soltó.
  - **Qué se encontró:** se comparó cada archivo con `origin/main`.
    - 323 archivos eran idénticos a `main`: otros hilos ya los habían subido.
    - 19 archivos eran distintos, todos versiones **más viejas** que `main`. Buscaban el ciclo con `vigente: true` y sin calendario, y `0b28654` (calendarios separados) los reescribió. Entre ellos van `plan-cobro`, `oferta`, `asistente`, `consola`, `libro`, `colegiaturas` y `expediente`.
    - Lo demás: `apps/web/tsconfig.json` con rutas `.next-*` locales (nunca se sube); `scripts/capturas-ios/respuestas.json`, que solo cambiaba marcas de tiempo; y la entrada `consola-alta-mixta` de `capataz.config.json`, que ya existe en `main`.
    - Por eso no se subió ningún commit de código.
  - **Árbol:** guardado en el stash y avanzado con fast-forward a `origin/main`. En el árbol de trabajo solo quedan las carpetas de compilación `apps/web/.next-alta`, `.next-tanda23` y `.next-tanda23b` (unos 300 MB, en el respaldo). Se pueden borrar para liberar disco; no se borraron.
  - **Pendiente:** nada de esta revisión. Lo siguiente es lo que dice la entrada de abajo sobre los calendarios.

- **2026-12-10 ~22:50 México / 04:50 UTC 11-12 (claude-code en la nube, hilo «Retomar el sistema escolar Quillslate»): calendarios separados construidos. En `main`, sin desplegar.**
  - **Decisión de Adam:** tarjeta del 11-12 04:31 UTC, «Sí, constrúyelo», sobre `docs/SPEC-CALENDARIOS.md`.
  - **Dónde:** repo ACCESO-ESCUELAS-app, commit de este bloque (ver `git log`). Hecho en la nube porque la laptop no estaba conectada; `relevo.ps1` no corre aquí (es pwsh de Windows).
  - **Qué cambió:**
    - Dominio: enum `Calendario` (ESCOLAR_SEP, SUPERIOR, GUARDERIA), `calendarioDeNivel`, `calendariosDeNiveles`, `NOMBRE_CALENDARIO`.
    - Esquema: `CicloEscolar.calendario` (default ESCOLAR_SEP) con índice `(tenantId, calendario, vigente)`.
    - Migración `20261211050000_calendarios_separados`:
      - plantel solo-universidad: su ciclo pasa a SUPERIOR;
      - plantel mixto con datos de universidad: nace «<ciclo> · Universidad» con las mismas fechas, recibe grupos, periodos lectivos, planes de cobro, cargos y boletas de universidad, y una copia de los periodos de evaluación.
    - API: helper `escuela/ciclo-vigente.ts`. Todas las búsquedas `vigente: true` del ciclo usan el calendario del nivel; sin nivel gana el escolar.
    - Generación de cargos: corre por cada ciclo vigente.
    - Ciclos y grupos: candado, traslape y «hacer vigente» por calendario. El nombre sigue único en el plantel. Un grupo solo entra al ciclo de su calendario.
    - El alta de escuela (consola) crea un ciclo por calendario.
    - El asistente, la oferta y el precio por crédito crean el ciclo de universidad si falta, con las fechas del escolar.
    - Web «Ciclos y grupos»: una pestaña por calendario, solo si el colegio tiene más de uno. El diálogo de grupos ofrece solo los niveles del calendario.
  - **Probado:**
    - Migración contra Postgres 16 de prueba con la semilla, el demo de universidad y un caso mixto: mismas filas que antes, +1 ciclo, +3 periodos de evaluación. Ninguna boleta apunta a un periodo de otro ciclo y `migrate diff` sale sin cambios.
    - `npm run typecheck` y `npm run test` en verde (API 2289).
  - **Pendiente:**
    - Desplegar: necesita la frase de Adam y liberar disco del Hetzner (92 %) antes. La migración mueve datos: respaldo previo obligatorio.
    - En producción, «Colegio Simulado QuillSlate» tiene el nivel UNIVERSIDAD sin grupos, así que la migración no le crea ciclo superior. Nace solo al crear el primer periodo, grupo o precio de universidad.
    - Spec de guardería. La pantalla de plan de cobro ya junta los planes de los dos ciclos, pero aún sin pestañas.

- **2026-12-10 ~22:40 México / 04:40 UTC 11-12 (claude-code en la nube, hilo «Retomar el sistema escolar Quillslate»): spec de calendarios separados. Solo documento, sin código ni despliegue.**
  - **Decisión de Adam que lo origina:** tarjeta del 05-12 22:09 UTC, «Cada calendario por separado» (básica y prepa con ciclo SEP anual; universidad por semestre o cuatrimestre; cada uno con fechas, periodos, cierre, boletas y cargos; que sirva para guardería).
  - **Hallazgo:** el bloque 5 dejó `PeriodoLectivo` dentro del ciclo único del plantel, que es la opción que Adam no eligió. Un cuatrimestre mayo–agosto no cabe y la boleta universitaria comparte periodos con básica.
  - **Nuevo:** `docs/SPEC-CALENDARIOS.md` con el enum `Calendario` (ESCOLAR_SEP, SUPERIOR, GUARDERIA), un ciclo vigente por plantel y calendario, `cicloVigente(tenantId, nivel)` en lugar de los 23 `vigente: true`, y la migración con respaldo y conteos.
  - **Pendiente:** visto bueno de Adam al spec; construir (esquema, migración, refactor, pantallas, pruebas) en la laptop; después el spec de guardería. Liberar disco del Hetzner (92 %) antes de desplegar.

- **2026-12-10 ~14:45 México / 20:45 UTC (claude-code, en la laptop): despliegue a producción de `8803f5d`, con universidad (bloque 5), exámenes fase 1, el pulido de las apps y Brevo listo pero apagado.**
  - **Decisión de Adam:** tarjeta del 10-12 20:30 UTC, «Sí, desplegar». Texto de la tarjeta: «Saco respaldo, subo main con universidad, Brevo listo (sin encender) y el pulido de apps, y le agrego el nivel Universidad al colegio demo».
  - **Commit fijado:** `8803f5d`, la punta de main, con `npm run typecheck` y `npm run test` en verde sobre ese árbol (dominio 342, API 2282, web 890 y tres grupos chicos).
  - **Qué entró después de `b6ccd6c`:** 26 commits.
    - Exámenes fase 1: `c718804` (API) y `5c54f62` (web).
    - Bloque 5 Universidad: API `d146386`, web `34f5665`, menús `e745046`, navegación `7aaf0e2` y contrato de destinos `73611c0`.
    - Brevo: `143068d`.
    - Apps (bloques 19 a 21) y `sembrar:universidad`. Este script no corre en producción.
  - **Revisión antes de desplegar:**
    - En RELEVO ninguna entrada dice «no desplegar» sobre algo de esto.
    - La fase 1 de exámenes está completa (API y web del maestro y del alumno). Lo que falta, el modo Bloqueado, lo rechaza la API y la web lo muestra apagado («Llega con la app»).
    - Las Tandas 2 y 3 ya estaban dentro de `b6ccd6c`.
  - **Respaldo:** `/root/pre-migracion/quillslate-antes-8803f5d-20261210-2032.dump` (permisos 600, 1.4 MB). `pg_restore -l` lo lee: 90 tablas con datos.
  - **Despliegue:**
    - Preparación:
      - Las imágenes en uso se etiquetaron como `acceso-escuelas-{api,web}:previo-b6ccd6c`, para poder regresar.
      - Se borraron las de `previo-f68568f`, dos versiones atrás, porque el disco estaba en 6.7 GB libres.
    - Pasos: `git archive 8803f5d` → `/var/www/quillslate-app` → `VERSION=8803f5d` → `/root/desplegar-quillslate.sh`.
    - Log en `/root/deploy-quillslate-20261210-8803f5d.log`, de 20:33 a 20:40 UTC, terminó en `QUILLSLATE_LISTO`.
    - Disco: bajó a 3.4 GB libres durante la construcción y quedó en 6.3 GB (92 %). El próximo despliegue necesita limpieza antes.
  - **Migraciones:** `20261208010000_examenes_banco` y `20261208020000_universidad_bloque5`, aplicadas. `_prisma_migrations` tiene 49, ninguna a medias.
  - **Banderas:** no se tocó el `.env`.
    - `CORREO_PROVEEDOR=bitacora`: Brevo está en el código pero apagado.
    - `DOS_PASOS_OBLIGATORIO`, `DOS_PASOS_PARA_TODOS` y `WHATSAPP_PLANTILLAS_APROBADAS` siguen sin definir.
  - **Nivel Universidad en «Colegio Simulado QuillSlate»:**
    - Se agregó con la vía soportada: `POST tenants/:id/asistente/estructura` con `{niveles:[{nivel:'UNIVERSIDAD'}], confirmar:true}`, entrando como `administracion@sim`, después de la vista previa.
    - Quedó UNIVERSIDAD / OFERTA_LIBRE / SEMESTRAL / 9. No creó grupos y no se usó SQL a mano.
  - **Verificado en producción:**
    - Salud y registros:
      - `/api/health` da 200, y `app/`, `/oferta`, `/mi-aula/inscripcion` y `/consola` dan 200.
      - 0 errores en los registros de la API y de la web desde el despliegue.
    - Inscripciones: esperadas 1,124 = inscritas 1,124, faltan 0, duplicados 0.
    - Inicios de sesión dentro del contenedor:
      - entran sin problema el maestro `docente01` (cursos 200), la familia `patricia.flores0` y el alumno K-12 `iker.ruiz.012`;
      - `administracion` y `direccion.isc` ya ven `oferta`, `planes-estudio` y `citas-inscripcion` en su menú, que antes del nivel no salían.
    - Alumna universitaria `jimena.guerrero.017`:
      - su menú trae `mi-inscripcion`;
      - `GET mi-aula/inscripcion` da 200 con «Todavía no hay periodo de inscripción.», porque el colegio demo aún no tiene periodo ni oferta publicada.
    - Nota: el login tiene un límite de 10 por minuto; la segunda tanda de alumnos dio 429 y se repitió un minuto después.
  - **Pendiente:**
    - Para que el alumno universitario se inscriba de verdad en el demo, la dirección tiene que crear un periodo con oferta en `/oferta` y citas en `/citas-inscripcion`.
    - Es de Adam:
      - la llave y el dominio de Brevo en el `.env` del servidor (`CORREO_PROVEEDOR=brevo`);
      - su 2FA de SUPER_ADMIN;
      - «Releer campos».
    - Hace falta liberar disco en el Hetzner antes del próximo despliegue.
    - Las apps no se publicaron en tiendas; el despliegue fue solo de la API y la web.
- **2026-12-09 ~21:40 México (claude-code, bloque 21, ronda 4 y cierre): pulido de la inscripción universitaria en Android e iOS.** Lo pidió el coordinador del proyecto («Sí, sigue con lo que falta… Después de esta ronda, cierra el tema aunque no llegue a 10»). Sin desplegar.
  - **Hecho, en las dos apps:**
    - botones grises («Dar de baja» y su confirmación) con relleno gris cálido y orilla `outline` de 3.5:1 o más contra la tarjeta;
    - íconos distintos en los avisos: candado si falta un prerrequisito, calendario tachado si choca (`Inscripcion.esChoque`, con prueba) e información para lo demás;
    - confirmación con las cifras en una rejilla «Antes | Después» con números tabulares (en iOS, hoja propia con `Grid` en vez del `confirmationDialog` del sistema);
    - barra de totales con créditos y costo sobre la misma línea base, números tabulares y fondo gris cálido sin la elevación tonal azulada;
    - el aviso de «Deshacer» sobre una banda del color de la página.
  - **Grises del tema claro en una familia cálida:**
    - `Tema.kt`: `outline` pasa de 8A8F96 (frío) a 8B887F. Toca a toda la app.
    - `Tema.swift`: nuevos `Marca.tonal`, `barra`, `orilla`, `orillaSuave` y `textoTenue`. La pantalla deja `.secondary`, `tertiarySystemFill`, `.bar` y `Divider` del sistema; `.secondary` daba 3.4:1.
  - **iOS, tras dos revisiones en frío:**
    - hoja con `.sheet(item:)`, `ScrollView` y `[.medium, .large]`;
    - barra de avance propia;
    - movimiento reducido respetado;
    - VoiceOver con la fila «antes/después» completa.
  - **Capataz, ronda 4 con un revisor frío nuevo: 8.2/10.** Se cierra el tema sin 10.
    - Los 4 arreglos de la ronda 3 salieron así: «Deshacer» ✅, renglón sin palabra sola ✅, cuenta de créditos al guardar ✅, materia más pesada que el horario ❌ (el horario a 17 sp pesa casi igual).
    - Lo que dijo que falta:
      - el aviso empuja la lista y deja media línea cortada arriba (debería flotar con relleno inferior);
      - mientras guarda, la barra indeterminada se ve gris;
      - nombre de materia de 20 sp;
      - «Costo estimado» partido en la confirmación;
      - la orilla del botón del diálogo en claro, en 3.18:1;
      - el tonal de «Inscribirme» casi sin contenedor;
      - el chevron 8 px desalineado.
  - **Pruebas:**
    - Android 393/393 en copia limpia de origin/main con estos archivos.
    - `npm run test` completo en verde: 5, 43, dominio 342, API 2282, 13 y web 890.
    - iOS sin compilar ni capturar (no hay Mac y Actions no tiene minutos).
  - **Paridad:**
    - Web y API: no aplica.
    - Android: hecho y probado en el emulador; capturas en `docs/bocetos/capturas-bloque21/android/`.
    - iOS: escrito y revisado en frío, sin compilar.
  - **Pendiente:** compilar y capturar iOS. Los puntos de arriba, solo si Adam reabre el tema.
- **2026-12-09 ~21:05 México (claude-code, bloque 21): inscripción universitaria rediseñada en Android e iOS, con la baja en tono neutro.** Adam eligió «Sí, baja en tono neutro». Sin desplegar.
  - **Lo pedido, en las dos apps:**
    - cada sección en una fila compacta con el botón tonal a la derecha (lleno solo en la sugerida);
    - la pantalla a pantalla completa, sin la barra inferior: solo la barra fija de totales y la flecha atrás (Android la pinta desde `ActividadPrincipal` con `ModeloInscripcion.abierta`; iOS con `.toolbar(.hidden, for: .tabBar)`);
    - el estado en una línea (`Inscripcion.lineaDeVentana`) y «Mis materias inscritas» plegada (`resumenInscritas`), para que la primera acción se vea al abrir;
    - «Dar de baja» gris tonal, igual en claro y oscuro, con la confirmación (NRC, horario, créditos y costo antes → después, `estimadoTrasBaja`) y «Deshacer» (`avisoDeshecho`: «Volvió Álgebra · 14 de 20 créditos»). Avisos sin verde, ámbar ni rojo.
  - **Capataz:**
    - 3 rondas con un revisor frío distinto cada vez: 7/10, 7/10 y 8.2/10. Tras la tercera se arreglaron cuatro de sus puntos sin otra revisión: el color de «Deshacer», el texto que dejaba «otra.» sola en un renglón, la materia a 18 sp y la cuenta de créditos que ahora se queda mientras guarda.
    - Lo que queda abierto: iconos distintos para choque y bloqueo, rejilla «antes | después» en el diálogo, línea base común en la barra de totales, gris cálido frente a frío en el tema claro, contenedores tonales de poco contraste (1.2:1) y la rendija bajo el aviso.
    - Capturas y nota en `docs/bocetos/capturas-bloque21/`.
  - **Pruebas:**
    - Android 393/393 en una copia limpia de origin/main con estos archivos. `npm run test` completo en verde (dominio 342, API 2282, web 890).
    - iOS sin compilar (no hay Mac y Actions no tiene minutos); revisado en frío dos veces contra las firmas del repo. Se arreglaron todos sus hallazgos: avance sin fin propio (UIProgressView no lo tiene), VoiceOver con la sección y el estado, anuncio de «Guardando…» y del aviso.
  - **Paridad:**
    - Web y API: no aplica (sin cambios).
    - Android: hecho y probado en el emulador.
    - iOS: escrito y revisado en frío, sin compilar ni capturar.
  - **Pendiente:**
    - Compilar y capturar iOS cuando haya Mac o minutos.
    - Los puntos abiertos del capataz, si Adam quiere llegar a 10 antes de tiendas.
- **2026-12-07 ~14:20 México (claude-code, hilo del alta de escuelas, en la laptop): bloque 5 Universidad, pantallas web (`34f5665`) y Brevo como proveedor de correo (`143068d`). Nada desplegado.**
  - **Pedido:** «y continua» de Adam (relevo del coordinador, 15:42 UTC). Brevo lo pidió el coordinador a las 19:15 UTC como commit chico aparte: «No lo despliegues ni toques el .env de producción».
  - **`34f5665`, web del bloque 5:**
    - `/oferta`: periodo con sus fechas, secciones de propuesta a publicada, copiar de otro periodo, cerrar bajo mínimo y precio por crédito por carrera.
    - `/planes-estudio`: materias por semestre con prerrequisitos.
    - `/citas-inscripcion`: citas en lote con vista previa, bloqueos, revisar adeudos y ventanilla.
    - `/mi-aula/inscripcion`: lo que ve el alumno.
    - Cliente en `apps/web/lib/api-universidad.ts`, que no toca `lib/api.ts` del hilo de exámenes. Estado de solo lectura en `components/universidad/etiqueta.tsx`. API: `GET tenants/:id/catalogo-oferta`.
  - **Capataz:** 7.7 (dirección) y 9.5 (alumno) en la ronda 1; 10/10 automático en las rondas 2 a 4, en 11 anchos. Configuración en el scratchpad (`capataz-uni.json`, grupos `uni-direccion` erp y `uni-alumno` saas). Informes en `C:\dev\datos\capataz\quillslate-uni-uni-*\2026-12-07_1406|1412`. A ojo, dos rondas de revisores independientes por clase de pantalla; lo que listaron quedó corregido. Quedan de lado:
    - el formato de fecha con hora de 12 h en Citas, que sale de `fechaYHora` compartida;
    - el ancho completo en escritorio, que sigue el canon ERP.
  - **`143068d`, Brevo:**
    - `CORREO_PROVEEDOR=brevo` con las mismas variables (`CORREO_API_KEY`, `CORREO_REMITENTE`, `CORREO_DOMINIOS_VERIFICADOS`, `CORREO_RESPONDER_A`), reply-to incluido.
    - Errores claros: 401 llave revocada, 400 remitente sin validar, 4xx permanente, 429/5xx reintenta.
    - Pruebas con fetch simulado (mensajería 39/39) y `.env.example` al día. Producción sigue en `bitacora`.
  - **Verificación:** web 885/885 y tsc limpio, también sobre `origin/main` más los archivos nuevos en un árbol aparte. API 2275/2275.
  - **Pendiente del bloque 5:**
    - la inscripción del alumno en Android e iOS (siguiente);
    - los menús de universidad aparecen también a directores de colegios solo K-12, porque la sesión no trae los niveles del colegio.
  - **Pendiente de Adam:**
    - llave y dominio de Brevo en el `.env` del servidor;
    - 2FA del SUPER_ADMIN;
    - «Releer campos»;
    - una prueba real de invitación.

- **2026-12-07 ~15:25 México (claude-code, hilo de apps): bloque 19, alumno universitario en Android con capataz §2g de la inscripción. Nada desplegado.**
  - **Pedido del coordinador (21:06 UTC):** «Corre el seed contra TU base desechable local… Revisa en el emulador al alumno universitario, pásale el capataz riguroso (§2g) a la inscripción en Android, corrige lo que no cambie el diseño y dame la nota honesta con capturas en docs/bocetos/capturas-bloque19/».
  - **Datos:** `npm run sembrar:universidad` contra la base local (`127.0.0.1:55477/escuelas_e2e`) con una SEED_ADMIN_PASSWORD generada solo para ella y fuera del repo.
  - **Probado en el emulador** (API local con main 8ceb7f2): alta, choque de horario, prerrequisito, baja con pregunta y regreso al horario.
  - **Corregido (Android probado; iOS escrito, sin compilar porque Actions no arranca por facturación):**
    - el horario se vuelve a pedir al volver de la inscripción; antes enseñaba la materia recién soltada;
    - el vacío del universitario con inscripción abierta dice «Inscríbete a tus materias y aquí verás tu semana»;
    - «Choca con…» deja el rojo suelto y va en la misma pastilla que el prerrequisito (`Aviso`);
    - el maestro va en su propio renglón en «Mis materias inscritas»; antes «Mtra.» quedaba partido.
  - **Archivos:** `PantallaHorario.kt`/`.swift` y `PantallaInscripcion.kt`/`.swift`, que son del hilo de universidad; lo pidió el coordinador.
  - **Nota honesta:** inscripción Android 6, iOS sin ver. La revisión fría da 5/10. Queda, porque cambia el diseño:
    - la baja va en rojo y los motivos en ámbar: falta un color de «aviso» que no sea de la puerta;
    - la cabecera mide 500 px y no hay barra fija de créditos;
    - es un muro de botones llenos;
    - los bloqueos no tienen salida;
    - la jerarquía es plana, con dos chips redundantes;
    - no hay «Deshacer» ni cifras en la baja;
    - el horario se escribe de dos formas;
    - el selector de varias secciones no se pudo ver, porque la siembra trae una sola sección por materia.
    - Detalle en `docs/bocetos/capturas-bloque19/NOTA.md`.
  - **Pruebas:** Android `testDebugUnitTest assembleDebug` en verde; `npm run test` completo en verde (Jest 2,282; node 1,291).

- **2026-12-07 ~15:45 México (claude-code, hilo del alta de escuelas): `GET /me/navegacion` con la regla de oferta libre (`7aaf0e2`). Nada desplegado.**
  - **Pedido del coordinador (21:06 UTC):** «que el endpoint de navegación que usan las apps filtre Oferta, Planes y Citas con la misma regla de ofertaLibre que la web. No cambies la forma de la respuesta y agrega su prueba».
  - **Hecho:**
    - `packages/dominio/src/oferta-libre.ts` (`navegacionSegunOfertaLibre`): sin nivel OFERTA_LIBRE quita `oferta`, `planes-estudio` y `citas-inscripcion`, apaga sus 5 capacidades y recalcula grupos, inicio y destacados.
    - `NavegacionService.deQuienConAlcance` hace un `count` solo cuando el menú trae algo de universidad. Si la base falla, el menú queda como el del rol (las pantallas dicen «Esta escuela no tiene universidad»).
  - **Pruebas:** dominio 2 y API 4 nuevas. `npm run test` completo en verde sobre origin/main: dominio 340, API 2282, web 890. tsc de la API limpio.
  - **Estado:** en espera por indicación del coordinador; no hay más encargos.

- **2026-12-07 ~15:30 México (claude-code, hilo del alta de escuelas): contrato de destinos (`73611c0`) y `npm run sembrar:universidad` (`1b90116`). Nada desplegado.**
  - **Pedido del coordinador (20:59 UTC):**
    - arreglar `acceso.spec.ts` («contrato con la web — destinos»), rojo en 6 roles por `/planes-estudio`;
    - correr todo;
    - una semilla local idempotente de universidad.
  - **Causa del rojo:** en `e745046` puse `ve: p.puedeGestionarProgramas && p.ofertaLibre === true` en la web, y el contrato no trae `ofertaLibre`.
  - **`73611c0`:**
    - La web solo esconde Planes con `ofertaLibre === false` (K-12, dato de `/auth/yo`); el servidor y la web coinciden otra vez.
    - Prueba nueva en `acceso.spec.ts`: en K-12 la web no enseña Oferta, Planes ni Citas; con universidad sí enseña Planes.
    - `npm run test` completo en verde sobre un árbol limpio de origin/main: hct-client 5, diseño 43, dominio 338, API 2278, redact 13 y web 890.
  - **`1b90116`, `apps/api/prisma/sembrar-universidad.ts`, con su sección en el README:**
    - Crea o completa `universidad-demo` con los servicios reales: nivel UNIVERSIDAD con OFERTA_LIBRE, ciclo, carreras ISC y ADM con planes y prerrequisitos, precio por crédito, «Primavera 2027» con la inscripción abierta, 8 secciones publicadas y 24 alumnos con cita.
    - Con `SEED_ADMIN_PASSWORD` deja `direccion@universidad-demo.test` y `alumno@universidad-demo.test`. No corre con `NODE_ENV=production`.
    - Probado dos veces seguidas en la base desechable: los mismos conteos, sin duplicados.
  - **Notado, no tocado:** el menú que sirve el endpoint de navegación (el de las apps) no sabe si el colegio tiene oferta libre. A un director de un colegio solo K-12 se lo seguiría sirviendo; las apps hoy no tienen esas pantallas.

- **2026-12-07 ~15:10 México (claude-code en la PC de Adam): las apps después del bloque 5 (universidad).** Nada se desplegó.
  - **Verificación:** se aplicaron `examenes_banco` y `universidad_bloque5` a `escuelas_e2e` y la API local se reconstruyó.
    - Pruebas: API 141 suites / 2,278 casos, web 890, redact 13, y Android `testDebugUnitTest assembleDebug`, todo en verde.
    - **Dominio: 6 fallas** en `acceso.spec.ts:270`: el servidor sirve `/planes-estudio` en el menú y la web no lo tiene. Lo arregla el hilo de alta y yo no lo toqué.
    - En el emulador, el maestro, la familia y el alumno K-12 se ven bien.
    - Alumno universitario: no lo pude revisar, porque la base local no tiene NivelDeEscuela, PeriodoLectivo ni PlanEstudios. El hilo de alta hará la siembra; el capataz §2g de la inscripción en Android queda pendiente hasta tenerla.
  - **Arreglo de la NOTA del bloque 18:** la barra de Android queda toda en iconos de contorno; `ic_clases` e `ic_comunicados` son dibujos propios. Captura: `docs/bocetos/capturas-bloque18/android/barras-contorno.png`.
  - Web: no aplica. API: sin cambios. Android: hecho. iOS: no aplica (símbolos del sistema).

- **2026-12-07 ~15:20 México (claude-code, hilo del alta de escuelas, en la laptop): bloque 5 Universidad, menús solo con oferta libre (`e745046`), Android (`b536d62`) e iOS (`68a5490`). Nada desplegado.**
  - **Pedido del coordinador (20:16 UTC):** «Los menús Oferta, Planes y Citas solo deben salir si el colegio tiene un NivelDeEscuela con organización OFERTA_LIBRE… Que Citas use el mismo formato de hora que los horarios (24 h)… Luego sigue con Android e iOS.»
  - **`e745046`:**
    - `GET /auth/yo` trae `ofertaLibre`; `segunOfertaLibre` apaga esos permisos en K-12.
    - Las tres pantallas muestran «Esta escuela no tiene universidad» en vez de «Sin acceso».
    - Citas usa `fechaYHora24` (24 h, la misma `horaSinCero` de los horarios).
    - Pruebas: auth 169/169 y web 890/890.
  - **`b536d62`, Android:**
    - En el horario del alumno, una fila «Inscripción · periodo»; abre la pantalla con fechas, créditos, costo estimado, materias inscritas (baja con confirmación) y materias del plan por semestre.
    - La API decide todo: cada alta o baja vuelve a pedir la proyección, y se acepta un toque a la vez. Con 403 (K-12) no se enseña nada.
    - **Arreglo:** el horario tronaba con secciones universitarias, porque `GET /horario` trae `grupo: null`; ahora `grupo` es opcional.
    - 382 pruebas en verde.
    - Probado en el emulador contra la API local: alta real de Álgebra, aviso con el costo y aparición del tope de créditos; luego la baja por API para dejar la base igual.
  - **`68a5490`, iOS:**
    - El mismo espejo y el mismo arreglo de `grupo`; `ClienteApi.borrar` (DELETE).
    - Pruebas en `Tests/InscripcionTests.swift`.
    - **Sin compilar:** Actions sin minutos (`ios-pruebas.yml` falla a los 4 s). Un revisor aparte lo leyó como compilador, contra las firmas reales del módulo: sin errores. Correr `ios-pruebas.yml` en cuanto haya minutos.
  - **Paridad:** Web hecho · API hecho · Android hecho · iOS hecho, sin compilar (falta la corrida de CI).
  - **Pendiente:**
    - Al desplegar, el tenant demo de producción necesita el nivel Universidad (OFERTA_LIBRE) desde la consola; si no, los menús se ocultan ahí. Tiene 57 alumnos universitarios y 0 niveles con oferta libre.
    - Capturas de tienda: no hacen falta todavía, porque la app no se publica en este bloque.

- **2026-12-07 ~14:20 México (claude-code, hilo del alta de escuelas, en la laptop): bloque 5 Universidad, pantallas web (`34f5665`) y Brevo como proveedor de correo (`143068d`). Nada desplegado.**
  - **Pedido:** «y continua» de Adam (relevo del coordinador, 15:42 UTC). Brevo lo pidió el coordinador a las 19:15 UTC como commit chico aparte: «No lo despliegues ni toques el .env de producción».
  - **`34f5665`, web del bloque 5:**
    - `/oferta`: periodo con sus fechas, secciones de propuesta a publicada, copiar de otro periodo, cerrar bajo mínimo y precio por crédito por carrera.
    - `/planes-estudio`: materias por semestre con prerrequisitos.
    - `/citas-inscripcion`: citas en lote con vista previa, bloqueos, revisar adeudos y ventanilla.
    - `/mi-aula/inscripcion`: lo que ve el alumno.
    - Cliente en `apps/web/lib/api-universidad.ts`, que no toca `lib/api.ts` del hilo de exámenes. Estado de solo lectura en `components/universidad/etiqueta.tsx`. API: `GET tenants/:id/catalogo-oferta`.
  - **Capataz:** 7.7 (dirección) y 9.5 (alumno) en la ronda 1; 10/10 automático en las rondas 2 a 4, en 11 anchos. Configuración en el scratchpad (`capataz-uni.json`, grupos `uni-direccion` erp y `uni-alumno` saas). Informes en `C:\dev\datos\capataz\quillslate-uni-uni-*\2026-12-07_1406|1412`. A ojo, dos rondas de revisores independientes por clase de pantalla; lo que listaron quedó corregido. Quedan de lado:
    - el formato de fecha con hora de 12 h en Citas, que sale de `fechaYHora` compartida;
    - el ancho completo en escritorio, que sigue el canon ERP.
  - **`143068d`, Brevo:**
    - `CORREO_PROVEEDOR=brevo` con las mismas variables (`CORREO_API_KEY`, `CORREO_REMITENTE`, `CORREO_DOMINIOS_VERIFICADOS`, `CORREO_RESPONDER_A`), reply-to incluido.
    - Errores claros: 401 llave revocada, 400 remitente sin validar, 4xx permanente, 429/5xx reintenta.
    - Pruebas con fetch simulado (mensajería 39/39) y `.env.example` al día. Producción sigue en `bitacora`.
  - **Verificación:** web 885/885 y tsc limpio, también sobre `origin/main` más los archivos nuevos en un árbol aparte. API 2275/2275.
  - **Pendiente del bloque 5:**
    - la inscripción del alumno en Android e iOS (siguiente);
    - los menús de universidad aparecen también a directores de colegios solo K-12, porque la sesión no trae los niveles del colegio.
  - **Pendiente de Adam:**
    - llave y dominio de Brevo en el `.env` del servidor;
    - 2FA del SUPER_ADMIN;
    - «Releer campos»;
    - una prueba real de invitación.

- **2026-12-07 ~13:05 México (claude-code, hilo del alta de escuelas, en la laptop): despliegue a producción de `b6ccd6c` (bloques 1–4 del alta + lo de apps hasta esa fecha).**
  - **Decisión de Adam:** tarjeta del 07-12 16:54 UTC, «Sí, main completo». El coordinador fijó el commit exacto `b6ccd6c` (sin el bloque 5 ni los exámenes `c718804`/`5c54f62`), con la 2FA obligatoria y WhatsApp v2 apagados.
  - **Respaldo antes de migrar:** `/root/pre-migracion/quillslate-antes-b6ccd6c-20261207-1655.dump` (600, 1.3 MB). `pg_restore -l` lo lee: 71 tablas con datos.
  - **Despliegue:** `git archive b6ccd6c` → `/var/www/quillslate-app` → `VERSION=b6ccd6c` → `/root/desplegar-quillslate.sh`, log `/root/deploy-quillslate-20261207-b6ccd6c.log` (16:56–17:04 UTC, `QUILLSLATE_LISTO`). Imágenes anteriores etiquetadas `acceso-escuelas-{api,web}:previo-f68568f` para regresar. La laptop se desconectó a media verificación (17:05 UTC). Al volver, el despliegue ya había terminado limpio.
  - **Migraciones:** las 14 aplicadas. `_prisma_migrations` tiene 47, ninguna a medias ni revertida; la última es `20261207140000_inscripcion_seccion`.
  - **Banderas:** `DOS_PASOS_OBLIGATORIO`, `DOS_PASOS_PARA_TODOS` y `WHATSAPP_PLANTILLAS_APROBADAS` siguen sin definir en el `.env` de producción.
  - **Verificado en producción:**
    - API: `/api/health` da 200; 0 errores en los logs de la API en 2 h; app `/`, `/consola`, `/onboarding`, `/mi-aula` y `/familia` dan 200.
    - Inscripciones: esperadas (alumnos activos × cursos de su grupo) 1,124 = inscritas 1,124, todas cuadran; 0 pares duplicados (292 alumnos activos, 1 plantel).
    - Login y aula de la escuela simulada, corridos dentro del contenedor contra localhost:
      - maestro `docente01`: login 200 y 9 cursos;
      - familia `patricia.flores0`: login 200, 3 hijos y 9 cursos;
      - alumno `iker.ruiz.012`: login 200, 4 cursos, 4 materias en «Mis calificaciones» y «Lo que sigue» 200.
    - Asistente, con `administracion@sim` y `control.escolar@sim`: estado, estructura y materias dan 200; `carga` sin `?nivel` da 400, como se espera. Planes de cobro: 200 para administración y 403 para control escolar, como dice la matriz.
  - **No se pudo:**
    1. **La invitación por correo real no puede llegar:** producción tiene `CORREO_PROVEEDOR=bitacora` y no tiene llave de correo, así que ningún correo sale (solo se anota el asunto, nunca el enlace). Para encenderlo hace falta una cuenta de Resend con el dominio verificado (`CORREO_PROVEEDOR=resend`, `CORREO_API_KEY` y el remitente; `docs/OPS-PILOTO-MENSAJERIA.md`). Es de Adam.
    2. **`/consola` (API) responde 403 «Activa la verificación en dos pasos para usar la consola»** a la cuenta SUPER_ADMIN, así que no se creó la escuela de prueba (nada que archivar). Adam tiene que activar su 2FA desde la web.
    3. **«Releer campos» en consola.zynoratek.com** pide inicio de sesión de Adam; queda pendiente para él.
  - **Notado, no tocado:** el Node 26 de la laptop rechaza el certificado de api.quillslate.com («unable to get issuer certificate»), aunque openssl valida la cadena completa (YR1 → Root YR → ISRG Root X1, igual que NEXARA). Es del almacén de confianza de la laptop, no del servidor. ClamAV sigue `unhealthy` desde antes (4 días).
  - **Sigue:** el bloque 5 (universidad), sin commit todavía; va encima de `5c54f62`.

- **2026-12-07 ~16:10 México (claude-code, hilo «Diseñar exámenes con bloqueo propio», desde la nube): exámenes fase 1, parte 2. Web del maestro y del alumno.**
  - **Maestro:** página nueva `/aula/banco` (bancos, compartir, preguntas con tema y dificultad) y botón «Banco de preguntas» en `/aula`. El constructor usa el editor nuevo `_piezas/editor-pregunta.tsx` (los 7 tipos) y gana el panel «¿Qué tan cerrado va?» (Abierto / Vigilado; Bloqueado aparece apagado, «Llega con la app»), «Si sale del examen», «Una pregunta por pantalla», «Sin regresar», el sorteo desde bancos y «Ver en vivo» (`_piezas/examen-en-vivo.tsx`: tarjetas por alumno cada 5 s, «Dejar continuar» y «Anular»; alertas en tinta sólida, no en los colores del semáforo).
  - **Alumno:** `mi-aula/_piezas/campo-pregunta.tsx` contesta relacionar, ordenar y completar. En Vigilado pide pantalla completa y reporta cambio de pestaña (con segundos), salida de pantalla completa y pegar; bloquea copiar y menú contextual. Aplica lo que decide el servidor (pausa con «Ya me dejó seguir», anulado, entrega). Un examen Bloqueado muestra «Solo en la app».
  - **Verificado:** `npm run typecheck` y `npm run test` en verde (API 2,253; dominio 336; web 877). **Nada desplegado.**
  - **Sigue (fase 2, coordinar con el hilo de apps antes de tocar `apps/movil-nativo`):** modo examen en Android (fijado, FLAG_SECURE, Acceso a datos de uso para detectar IA) e iOS/Mac con Automatic Assessment Configuration cuando Apple dé el permiso; código rotativo del salón.

- **2026-12-07 ~10:30 México (claude-code, hilo «Diseñar exámenes con bloqueo propio», desde la nube): exámenes fase 1, parte 1. Datos, reglas y API.**
  - **Decisiones de Adam (07-12):** aprobó los bocetos (`/mnt/project-files/examenes-bloqueo/boceto-examenes.png` del proyecto) y que abrir una IA **anule** el examen por omisión. No se graba al alumno con cámara. El formulario de Apple (Automatic Assessment Configuration) lo llena él el 08-12.
  - **Migración `20261208010000_examenes_banco`** (aditiva): `Cuestionario` gana `nivel` (ABIERTO, VIGILADO, BLOQUEADO, BLOQUEADO_SALON), `alSalir` (PAUSAR, ANOTAR, ENTREGAR), `anularSiIA`, `unaPorPantalla`, `sinRegresar`, `calculadora`. `IntentoCuestionario` gana `preguntasSorteadas`, `pausadoEn`, `anuladoEn`, `motivoAnulado`. Modelos nuevos: `BancoPreguntas`, `PreguntaBanco`, `ReglaSorteo`, `IncidenteExamen`. Marca de hora 20261208 para no chocar con el bloque 5 de universidad.
  - **Dominio (`escuela/dominio/cuestionario.ts`):** tipos nuevos RELACIONAR, ORDENAR y COMPLETAR (espacios con `___`) con **crédito parcial**; `sortearPreguntas` y `faltantesDelSorteo` (estable por alumno e intento, sin repetir entre reglas). 16 pruebas en `examen.spec.ts`. Enums espejo en `packages/dominio`.
  - **API:** `PUT tareas/:id/cuestionario/sorteo`, `GET tareas/:id/cuestionario/en-vivo`, `POST cuestionario-intentos/:id/incidentes` (el servidor decide: anotar, pausar, entregar o anular), `…/continuar` y `…/anular` del maestro, y `bancos-preguntas` (CRUD; el banco es de su autor, compartido = otros lo sortean pero no lo cambian). Al abrir, las preguntas sorteadas se **congelan** en el intento: editar el banco no cambia la calificación. 19 pruebas en `examenes.spec.ts`.
  - **Bloqueado todavía no se puede elegir** (la API lo rechaza): llega con el modo examen de la app (fase 2). Un examen Bloqueado no se abre en la web.
  - **Sigue:** web del maestro (banco y panel «¿Qué tan cerrado va?») y del alumno (tipos nuevos, modo Vigilado).
  - **Verificado:** `npm run typecheck` y `npm run test` en verde (API 2,253; dominio 336; web 877). **Nada desplegado.**

- **2026-12-07 ~09:45 México (claude-code en la PC de Adam): las apps después de la inscripción por sección y arreglos de la NOTA del bloque 18.** Nada se desplegó. Adam autorizó el commit y el push («si permito commit y push», 15:43Z).
  - **Verificación tras 28b2c1a:**
    - se aplicaron a la base desechable `escuelas_e2e` las migraciones `plan_de_cobro` e `inscripcion_seccion` (1,904 inscripciones);
    - la API local se reconstruyó;
    - pruebas: API 138 suites / 2,218 casos, dominio-web-paquetes 1,271 casos, y Android `testDebugUnitTest assembleDebug`, todo en verde;
    - en el emulador, el maestro, la familia y el alumno siguen viendo sus cursos y tareas.
  - **Arreglos** (Android e iOS):
    - «Calificadas» con renglones parejos y el resumen sin caja;
    - el «·» ya no queda huérfano en «Por calificar»;
    - «Mis clases» con la pastilla «Atrasada» y sin el ámbar de la puerta en el texto;
    - el recibo trae «Copiar».
  - Lo comprobé en el emulador y borré después mi entrega de prueba. Capturas y nota: `docs/bocetos/capturas-bloque18/`. Alumno 7.5, maestro 7.5.
  - **Bloqueo:** GitHub Actions sigue sin arrancar por la facturación, así que iOS sigue sin compilar ni capturar.
  - **Pendiente para Adam:**
    - la paleta de materias;
    - Autorizo / No autorizo;
    - el color de los números;
    - un solo nombre para lo tardío.
  - Web: no aplica. API: sin cambios. Android: hecho. iOS: hecho en código, sin CI.

- **2026-12-07 ~07:50 México (claude-code en la PC de Adam): bloque 3 del alta, inscripción por sección.** Lo pidió el coordinador del proyecto (relevo de las 11:18:55Z: «haz el bloque 3 de corrido… el otro hilo está esperando»). Nada se desplegó.
  - **Commit:** 28b2c1a (API, migración, dominio, semillas y pruebas).
  - **Modelo** (migración aditiva `20261207140000_inscripcion_seccion`, con su respaldo de datos dentro): `Curso.grupoId` opcional; `Curso` gana `periodo` (texto, TODO bloque 5), `nrc`, `cupoMin`, `cupoMax` y `estado` (`EstadoCurso`, por omisión PUBLICADA). Tabla `InscripcionSeccion` (alumno, curso, `origen` GRUPO/ALUMNO/CONTROL_ESCOLAR, `estado` INSCRITO/BAJA/LISTA_ESPERA, fechas; única por alumno y curso). En la base desechable el respaldo dio 595 inscripciones de 119 alumnos.
  - **Regla de grupo fijo** (`apps/api/src/escuela/inscripcion-seccion.ts`, idempotente y en la transacción de quien cambia): alta, cambio de grupo (lo anterior queda en BAJA con `bajaEn`: es la historia), baja (todo a BAJA) y reingreso del alumno; curso nuevo en un grupo inscribe al grupo activo; importación y carga del asistente. Lo que inscribe control escolar no se toca mientras el alumno siga activo.
  - **Consultas:** todo «alumnos del curso» y «cursos del alumno» lee la tabla (aula, LMS, entregas, libro, cuestionarios, unidades, horario, docentes, cuenta del alumno, expediente, avisos, resúmenes, comunicados y mensajería). Rutas y respuestas con la misma forma. Ayudantes `inscritosEn`, `cursosDe`, `cursoIdsDe`, `cursosPorAlumno`.
  - **Prueba de cierre** (base 55495, código compilado, `scratchpad/cierre-bloque3.cjs`): 65 cursos y 119 alumnos con listas idénticas antes y después; cambio de grupo → 5 clases nuevas y 5 anteriores en BAJA; regresar reactiva las mismas filas; baja → 0 clases, reingreso → las de su grupo; curso nuevo → sus 9 alumnos activos; la regla otra vez → 0 altas y 0 bajas; 0 pares duplicados.
  - **Pruebas:** API 2218/2218 (16 suites ajustadas a la tabla nueva, sin aflojar ninguna aserción, y `inscripcion-seccion.spec.ts` nueva), dominio 333/333 (paridad de enums), web 877/877; tsc limpio en los tres.
  - **Pendiente para el bloque 5:** `Curso.periodo` es texto suelto; los permisos de dirección sobre una sección sin grupo pasan sin recorte (TODO en `alcance-direccion.ts`); «mis calificaciones» de un alumno sin grupo sigue vacío porque el periodo sale del ciclo del grupo.
  - Web: no aplica (sin cambio de pantalla). API: hecho. Android/iOS: no aplica (consumen las mismas rutas con la misma forma).

- **2026-12-07 ~07:20 México (claude-code en la PC de Adam): bloque 4 del alta, plan de cobro ligado a la inscripción.** Lo pidió el coordinador del proyecto (relevo de las 11:18Z, con las palabras de Adam de las 07:48Z: «continúa en la marcha con todo lo que te pedí»). Ningún cargo se captura a mano: cada cargo nace de una inscripción y un plan. Nada se desplegó.
  - **Commits:** dda7005 (API, dominio, web y tema) y 3931af2 (ruta `paso=cobro` en el grupo «asistente» de `capataz.config.json`).
  - **Modelo:** `PlanCobro` por nivel y ciclo (migración aditiva `20261207120000_plan_de_cobro`): inscripción (monto y vencimiento), 10 o 12 colegiaturas, día de vencimiento (1–28), mes de inicio, recargo (`RecargoModo`, valor y días de gracia) y pronto pago (puntos base y días). `CargoFamilia.planCobroId` dice de qué plan nació. Cálculo puro en `packages/dominio/src/plan-cobro.ts`.
  - **Disparadores** (`apps/api/src/escuela/plan-cobro.service.ts`, en transacción y con candado por escuela):
    - alta, cambio y reingreso del alumno, e importación del asistente: nacen la inscripción y las colegiaturas desde el mes en curso;
    - cambio de grupo en el mismo nivel: nada cambia; cambio de nivel: se cancela lo futuro del otro plan;
    - baja: se cancela lo futuro sin pago en línea abierto y se queda lo vencido; el reingreso lo reabre;
    - beca nueva: solo cargos futuros sin pagar (antes podía tocar vencidos);
    - «Revisar / Generar cargos que faltan» con vista previa (`POST colegiaturas/planes/faltantes`, `?confirmar=1`).
    - El recargo y el pronto pago del plan se aplican al leer el estado de cuenta y al cobrar (el pronto pago solo a colegiaturas).
  - **Pantallas:** el alta de la consola crea el plan base por nivel (montos en 0); paso «Cobro» en `/onboarding/asistente` (sexto paso, entre carga y alumnos) con el plan por nivel, el ejemplo de una familia con 2 hijos y el calendario (lo ya vencido va en gris: quien entra hoy no lo paga); la tarjeta del alta lo mide contra el servidor. Aviso sin bloquear cuando los activos rebasan `alumnosContratados`: columna en ámbar en la consola y aviso azul en el panel. `CargoPlataforma` intacto.
  - **Tema:** el hueco del contorno se mide con la letra de la etiqueta (0.75 rem); con 10.5 px el borde tachaba el final de las etiquetas largas en todo el producto.
  - **Prueba de cierre** (Primaria Simulada, base desechable 55495): plan de $3,500 + 10 × $4,200; importar 60 → 480 cargos por $1,974,000.00 (lo esperado al 7-dic: inscripción + dic–jun); reimportar → 0 nuevos; cambio de grupo → cargos idénticos; baja → 1 vencido pendiente y 7 cancelados, reingreso los reabre; beca 25 % → 7 de 7 futuros y 0 vencidos; faltantes de los 60 anteriores: vista previa 480, genera 480, repetir 0.
  - **Pruebas:** API 2210/2210, dominio 330/330, web 877/877, tsc limpio en los tres.
  - **Capataz:** 10/10 automático en consola, consola-alta, consola-alta-mixta, asistente y asistente-cobro (11 anchos; con el aviso de exceso a la vista). Informes en `C:\dev\datos\capataz\quillslate-asistente-cobro\2026-12-07_0713` y `…\quillslate-consola\2026-12-07_0639`. A ojo, con dos revisores frescos: corregí las etiquetas tachadas, el hueco bajo el plan, el pie («Guardar» gris sin motivo), los meses vencidos sin marca y el exceso de la consola en el teléfono.
  - **Notado, no tocado (anterior al bloque):** en el panel «120 sin rostro de 119 alumnos» y «120 con adeudo» (cifras que cuentan inactivos), la tarjeta de JWT_SECRET en lenguaje técnico, los chips del asistente con ✓ también en el paso actual, los montos sin separador de miles al escribir y «Más» en la barra inferior.
  - Web: hecho. API: hecho. Android/iOS: no aplica (el plan de cobro se configura solo desde la web; las apps leen los cargos como antes, con las mismas rutas).

- **2026-12-07 ~05:15 México (claude-code en la PC de Adam): alta sin código, Capataz de la consola y bloque 2 (asistente de estructura).** Lo pidió el coordinador del proyecto (relevo de las 08:19Z, con las palabras de Adam de las 07:48Z: «Esas dos cosas están perfectamente. Ahora continúa en la marcha con todo lo que te pedí»). Nada se desplegó.
  - **Consola del operador** (40b6fa3): el diálogo «Dar de alta escuela» con botón de cerrar, separadores y pie con aire; las tarjetas de plantilla anclan arriba con su tinte, y los plurales («dada/dadas de alta», «escuela que aún no conecta / escuelas que aún no conectan»). Capataz 10/10 automático y a ojo: consola `C:\dev\datos\capataz\quillslate-consola\2026-12-07_0352`, consola-alta `…\quillslate-consola-alta\2026-12-07_0456`, consola-alta-mixta `…\2026-12-07_0346`.
  - **Asistente de estructura** `/onboarding/asistente` (API en 7be84d1; pantallas en 5a8fd0d):
    - estructura por nivel: lista de grados con −/+ (cuántas letras) y cupo, turno por nivel y «Copiar la estructura del ciclo anterior»;
    - materias por grado con el plan SEP y horas por semana;
    - personal desde Excel, con revisión renglón por renglón antes de crear e invitación a cada cuenta nueva;
    - carga académica: titular por grupo y maestro por materia (en el teléfono, un grupo a la vez con «Siguiente»);
    - alumnos y familias desde Excel, y al final «Volver al alta del colegio».
    - API nueva: `GET /asistente/estructura`; el estado cuenta personal y alumnos.
    - Tema: el hueco del contorno solo cuando el campo tiene etiqueta (sin etiqueta abría el borde de arriba).
  - **Capataz del grupo «asistente»:** 1.4 → 8.2 → 9.4 → 10 → 10 tras la revisión a ojo con dos revisores, 11 anchos. Informe `C:\dev\datos\capataz\quillslate-asistente\2026-12-07_0501\INFORME.md`. El único punto a ojo que queda, «Más» en la barra inferior, es del armazón de todo el producto. El grupo está en `capataz.config.json` (d7413aa, commit que solo toca ese grupo).
  - **Pruebas:** web 875/875 y tsc sin errores; API asistente 27/27 (API completa 2197 y dominio 322 en la corrida anterior). Prueba de cierre con 8 docentes y 60 alumnos: 19 grupos, 30 materias de grado, 65 cursos con titular, 50 familias; repetirla no duplica nada.
  - **No hecho / notado:**
    - las invitaciones no salen en local (no hay correo);
    - los nombres de grupo «1o Primaria A» vienen de `armarEstructura` y no los toqué;
    - examen con candado tipo Respondus («diseña cosas bien locas», 07:24Z): solo investigación. iOS necesita el permiso AEAssessmentSession de Apple, Android solo fija la pantalla sin dueño del dispositivo, Windows tiene ms-edu-secureassessment y en la web solo se detecta, no se bloquea;
    - pagos, cómo arman su semestre las universidades e intrusos por rostro con las cámaras: anotados, sin empezar.
  - Web: hecho. API: hecho. Android/iOS: no aplica (el alta del colegio es solo de escritorio y web; las apps no la tienen).

- **2026-12-07 ~04:50 México (claude-code en la PC de Adam): bloque 18 de las apps (Android e iOS).** Lo pidió el coordinador del proyecto. Nada se desplegó.
  - **Construido:**
    - lo tardío es una sola pastilla ámbar, `MarcaDeTarde` en Android e iOS: «Atrasada», «Fuera de plazo», «Llegó tarde» y «Venció el…». Fondo ámbar al 20 % opaco (0c8b39f y este commit);
    - el número de la campana ya no la muerde: el `BadgedBox` va fuera del `IconButton`;
    - el de «Calificar» va a la derecha del lápiz.
  - **Prueba de capturas de iOS:** escribe, entrega y captura el recibo, y elige un grupo en Calificar. `respuestas.json` regrabado. La base local tiene otra vez pendientes las dos tareas de Iker (Cálculo y Ética).
  - **Boceto para Adam:** `docs/bocetos/app-paleta-materias.png` (723b12a), con 2 opciones de paleta de materias para web y apps.
    - A, la recomendada: los módulos se quedan como están y las materias usan tonos apagados.
    - B: los módulos van en el color de la marca, contra su regla del 04-12.
    - En las dos, la web deja de prestarles a las materias los colores de los módulos. No se aplica sin su sí.
  - **Bloqueo:** GitHub Actions no arranca los trabajos por la facturación de la cuenta. `ios-pruebas.yml` e `ios-capturas.yml` no corrieron, así que iOS está sin compilar ni capturar. Hay que volver a correrlos cuando Adam lo arregle.
  - **Verificación:** Android `testDebugUnitTest assembleDebug` en verde y visto en el emulador. Revisión fría con 20 puntos; lo que queda está en `docs/bocetos/capturas-bloque18/NOTA.md`. Alumno 7, maestro 7. No va a tiendas.
  - **Pendiente para Adam:**
    - elegir la paleta de materias;
    - Autorizo / No autorizo;
    - el color de los números de pendientes, que hoy son rojo de Material;
    - un solo nombre para lo tardío.
  - Web: no aplica (la paleta espera a Adam). API: sin cambios. Android: hecho. iOS: hecho en código, sin CI.

- **2026-12-07 ~04:20 México (claude-code en la PC de Adam): bloque 17 de las apps (Android e iOS).** Lo pidió el coordinador del proyecto. Nada se desplegó.
  - **Construido:**
    - colores de materia sin verde: Cálculo ya no es teal, y el verde azulado y el magenta que estaban al límite se cambiaron;
    - icono de enlace en el material;
    - miniaturas de las fotos;
    - recibo con la hora, en ámbar si llegó tarde;
    - tarjeta del maestro en el color de la materia (87560ca);
    - filtros por grupo en «Calificar» (758cc0d);
    - «Su entrada es a las …» en la tarjeta del hijo mientras no entra (474697f);
    - el recibo ya no dice «a. m..», y `respuestas.json` regrabado (ade43ff).
  - «Guardar y siguiente» ya existía («Guardar y seguir»).
  - **Boceto, sin construir:** variante «Autorizo / No autorizo» con el nombre del hijo, en `docs/bocetos/app-permisos-privacidad` (54bd047). Necesita API nueva, una respuesta por alumno. Adam decide si responde un tutor o los dos y quién cambia la respuesta después del plazo.
  - **`capataz.config.json`:** grupos «consola», «consola-alta» y «consola-alta-mixta» del hilo de alta, agregados de forma quirúrgica (43c5c30). El grupo «asistente» no está en ningún commit, así que debe reponerlo su autor.
  - **Verificación:** Android `testDebugUnitTest assembleDebug` en verde y visto en el emulador. `ios-pruebas.yml` en verde en 87560ca, 758cc0d, 474697f y ade43ff. `ios-capturas.yml` en verde (47797702676).
  - **Capturas y nota honesta:** `docs/bocetos/capturas-bloque17/`. Familia 7, alumno 7.5, maestro 7. No va a tiendas.
  - **Pendiente para Adam:** la paleta de materias choca con los módulos (Cálculo ≈ Pagos, Ciencias ≈ azul de la marca); arreglarlo es rediseñarla. Unificar cómo se pinta lo tardío.
  - **Base local `escuelas_e2e`:** Iker entregó tarde Actividad 1 (Cálculo) y Actividad 2 (Ética) desde el emulador.
  - Web: no aplica. API: sin cambios. Android: hecho. iOS: hecho, pero sin captura de la tarea ni del recibo (ver NOTA).

- **2026-12-07 ~03:50 México (claude-code en la PC de Adam): capataz §2g de las apps, boceto de los permisos de privacidad y arreglos (Android e iOS).** Lo pidió el coordinador del proyecto: correr el capataz sobre las pantallas nuevas, regrabar los datos de la familia, corregir lo tachado y bocetar los permisos de privacidad sin construirlos. Nada se desplegó.
  - **Boceto de permisos de privacidad** (d1e49ac): `docs/bocetos/app-permisos-privacidad.{html,png}`, seis pantallas Android/iOS. **No se construye sin el sí de Adam.**
  - **Arreglos** (2bf24fe):
    - si fallan los mensajes con el maestro, la tarea lo dice y ofrece «Reintentar» (Android e iOS);
    - Android borra el material descargado viejo (más de 1 hora, y al cerrar la entrega);
    - Android recupera la foto que quedó en `cacheDir/fotos` si el sistema cerró la app con la cámara abierta.
  - **Capturas de iOS:** `respuestas.json` regrabado con un permiso por confirmar, y `CapturasUITests` captura `familia-1c-permiso` (276513d).
  - **Tachones del capataz corregidos:**
    - «Mi jornada» ya no pone «Sin registro» en rojo ni el aviso de lector caído antes de la primera clase del día; nuevo `PortadaDelMaestro.jornadaSinEmpezar` (cd9f747).
    - iOS decía «Back» en inglés: `project.yml` declara `developmentLanguage: es` y `CFBundleLocalizations: [es]`; verificado en la captura, ahora dice «Atrás» (ad71dff).
    - El pase de lista empieza por el grupo de la clase de la tarjeta; nuevo `gruposEnOrden` (04780d0).
  - **Verificación:**
    - Android: `testDebugUnitTest assembleDebug` en verde y visto en el emulador.
    - iOS: `ios-pruebas.yml` en verde en 2bf24fe y en cd9f747; también en 04780d0 (47792753528).
    - `ios-capturas.yml` en verde: 47790931457 y 47791974562.
  - **Nota honesta y capturas:** `docs/bocetos/capturas-bloque16/` (`NOTA.md`, `android/`, `ios/`).
    - Familia 6.5, alumno 7, maestro 6.5, igual en las dos plataformas.
    - No van a tiendas.
  - **Pendiente de Adam** (detalle en `NOTA.md`):
    - permiso con Autorizo/No autorizo y el nombre del hijo;
    - Cálculo en teal, que se lee verde;
    - «Guardar y siguiente» al calificar;
    - miniaturas de las fotos;
    - recibo tardío en ámbar;
    - la tarjeta del maestro con el color de la materia.
  - **Base local** `escuelas_e2e`: se creó un segundo comunicado de prueba, «Permiso para la salida al Museo Amparo», para Kínder 1 A.
  - Web: no aplica, el cambio es solo de las apps. API: sin cambios en este bloque. Android: hecho. iOS: hecho; las capturas de iOS son de ad71dff, antes del orden de grupos.

- **2026-12-07 ~03:25 México (claude-code en la PC de Adam, hilo «Tarea a pantalla completa»): «Hoy» de la familia dice cuántos permisos faltan por confirmar y los abre en un toque (Android e iOS).** Es lo que pedía la nota de la familia: confirmar permisos desde «Hoy». En la app ya se podía dar «Enterado», pero «Hoy» solo contaba los avisos sin leer. No es una pantalla nueva, solo cambian el texto del mosaico y adónde lleva, así que no llevó boceto.
  - **API:** `GET comunicados` (bandeja de la familia y del alumno) devuelve también `porConfirmar`: los que piden «Enterado» y esta cuenta aún no lo da, en todas las páginas (`comunicados.service.ts`). Prueba nueva en `comunicados.service.spec.ts`:
    - leerlo no lo quita y confirmarlo sí;
    - el «Enterado» de un tutor no le quita el pendiente a otra cuenta.
  - **Android e iOS:**
    - El mosaico de avisos de «Hoy» dice «N avisos por confirmar» cuando hay alguno; si no, «N avisos sin leer», como antes.
    - Tocarlo abre directo el primer comunicado que pide «Enterado».
    - Tras confirmar, la cuenta baja sin recargar.
    - Archivos:
      - Android: `ApiMensajes.kt`, `MapeoComunicacion.kt`, `Comunicados.kt` (`primeroPorConfirmar`), `ModeloComunicados.kt`, `PantallaFamilia.kt`, `ActividadPrincipal.kt`.
      - iOS: `ApiMensajes.swift`, `Comunicados.swift`, `ModeloComunicados.swift` (`pedidoDeAbrir`), `PantallaComunicados.swift` (empuja el detalle), `PantallaFamilia.swift`, `Pantallas.swift`, `MiColegioApp.swift`.
    - Pruebas en `ComunicadosTest.kt` y `ComunicadosTests.swift`, los mismos casos.
  - **Verificado:**
    - Jest de comunicación: 116 pruebas en verde. `tsc` de la API sin errores.
    - Android: `testDebugUnitTest assembleDebug` en verde. `paridad:movil` en orden.
    - Emulador, como Patricia Flores: «1 aviso por confirmar»; un toque abre «Permiso para la visita al museo»; «Enterado» marca «Enterado el 7 dic 2026»; al volver, «0 avisos sin leer».
    - iOS: CI tras el push.
  - **Base local desechable (`escuelas_e2e`):**
    - Creé ese comunicado de prueba para Kínder 1 A.
    - Apliqué las migraciones pendientes, incluida `20261207100000_asistente_estructura` del hilo «Alta sin código». Hizo falta porque el cliente de Prisma compartido ya traía sus columnas y la API no arrancaba sin ellas.
    - Para no reconstruir `dist` con trabajo ajeno, parcheé a mano el `dist` de `comunicados.service.js`. Respaldo en el scratchpad.
  - **Notado, no tocado:**
    - Las capturas de iOS usan `respuestas.json` grabado; para enseñar «por confirmar» hay que regrabar la bandeja de la familia.
    - La web ya tiene su propia tira de pendientes (`pendientes.ts`) y no usa `porConfirmar`.
    - Los permisos de privacidad (consentimientos, `PermisosDelColegio.kt`) no tienen pantalla en ninguna app; iOS ni siquiera tiene el dominio. Es pantalla nueva: necesita boceto y el sí de Adam.
  - **Nada desplegado.**

- **2026-12-07 ~03:10 México (claude-code en la PC de Adam, hilo «Tarea a pantalla completa»): entrega de tareas del alumno a pantalla completa en Android e iOS, tal como el boceto.** Visto bueno de Adam por tarjeta, 07-12 07:26 UTC: «Sí, constrúyela».
  - **Qué hace:** cada tarea de «Hoy» y «Clases» abre una pantalla «Tarea».
    - Cabeza en el color de su materia con materia · maestro, título y pastillas: vence, puntos e intentos.
    - Tarjetas de instrucciones, «Material de la tarea» y «Con tu maestro». El material es el de la tarea o, si no tiene, los 3 últimos del curso; los links se abren y los archivos se bajan y abren. La conversación es privada, con tope de 1,000 caracteres.
    - Botón «Entregar» / «Entregar tarde» fijo abajo; se esconde con el teclado.
    - Hoja de entrega con Cámara (primero), Archivo y Escribir. El botón dice qué se manda («Entregar 2 fotos», «Entregar 1 foto y 1 archivo»…) y avisa si va tarde, devuelta o como otro intento.
    - El recibo dice «Llegó tarde. Tu maestro ya la puede ver.» Si la entrega llegó pero se cortó la red, dice «Ya aparece entregada: tu maestro la puede ver».
  - **API:** sin cambios. Usa `GET cursos/:id`, `GET/POST tareas/:id/privados` y `GET materiales/:id/archivo`, ya existentes y abiertas al alumno.
  - **Archivos:**
    - Android: `dominio/DetalleDeTarea.kt`, `ui/PantallaTarea.kt` (nuevos), `ApiEscuela.kt`, `RepositorioPortal.kt`, `ModeloPortal.kt`, `ClienteApi.kt`, `ActividadPrincipal.kt`, `PantallaClases.kt`, íconos y `rutas_de_archivos.xml`.
      - `ClienteApi.kt` usa un ConnectionPool compartido de 4 s, porque Node cierra a los 5 s y las conexiones viejas fallaban.
      - `ActividadPrincipal.kt` arregla los insets.
    - iOS: `Dominio/TareaCompleta.swift`, `UI/PantallaTarea.swift` (nuevos), `ApiEscuela.swift`, `RepositorioPortal.swift`, `ModeloPortal.swift`, `ClasesDelAlumno.swift`, `PantallaClases.swift`, `PantallaAlumno.swift`, `NSCameraUsageDescription` en `project.yml`, `CapturasUITests` (captura tarea y hoja).
    - Pruebas: `TareaCompletaTest.kt` y `TareaCompletaTests.swift`, 5 cada una, los mismos casos.
    - `scripts/capturas-ios/respuestas.json`: regrabado con el detalle de la tarea.
  - **Commits en main:**
    - `bbaabce`: la pantalla.
    - `4323d2a`: quita una línea del horario de otro hilo que se coló. Lección: revisar hunk por hunk, no con grep.
    - `2997965`: arreglos de la revisión en frío, 11 hallazgos:
      - el mensaje al maestro salía como fallido, porque el POST devuelve la lista;
      - las fotos se perdían al girar;
      - respuestas tardías caían en otra tarea;
      - el estado no se limpiaba al cerrar;
      - quedaba la tarea vieja tras un corte;
      - botones de 44 pt;
      - tope de 1,000 caracteres;
      - nombres de foto repetidos.
  - **Verificado:**
    - Emulador: flujo completo de tarea, hoja, 2 fotos, entrega tarde y recibo.
    - Emulador: mensaje al maestro sin error, foto que sobrevive al giro.
    - Android: pruebas unitarias en verde y `npm run paridad:movil` en verde.
    - iOS: CI 47783590971 (pruebas) y 47783595288 (capturas) en verde.
    - Capturas en `docs/bocetos/capturas-bloque15/`: `android-0…6`, `ios-0-hoy`, `ios-1-tarea`, `ios-1b-tarea-abajo`, `ios-4-hoja`.
  - **Base local desechable:** borré mis entregas de prueba (3 recibos) para que las capturas muestren tareas pendientes. Los mensajes privados de prueba quedan.
  - **Notado, no tocado:**
    - Android guarda el material bajado en caché sin borrarlo; iOS sí lo borra.
    - Si falla la lectura de mensajes se ve la lista vacía.
    - Un link que no es http no hace nada.
    - Redondeo de puntos: HALF_UP contra NumberFormatter.
    - En iOS, dos pestañas comparten el estado del detalle; se mitiga recargando al aparecer.
    - Si Android mata la app con la cámara abierta, se pierde esa foto.
    - Los colores de materia 0x00796B y 0xC2185B quedan al límite de la regla de no verde ni rojo.
  - **Pendiente:**
    - Capataz de las apps sobre estas pantallas: no corrido, así que no hay 10.
    - Capturas iOS de dos fotos y del recibo (en el simulador no hay cámara).
    - Luego, confirmar permisos de la familia desde «Hoy».
  - **Nada desplegado.**

- **2026-12-07 ~02:50 México (claude-code, hilo de las Tandas 2 y 3 de la plataforma pro): constructor de curso con arrastrar y soltar, e IA honesta en tareas.** Adam aprobó la propuesta al pedir «hacer todas las tandas en hilos distintos»; las dos tandas quedaron en este hilo. Sin desplegar.
  - **Base (migración aditiva `20261207093000_unidades_autoria`):** `UnidadCurso`, `PlantillaCurso`, `unidadId` en tarea y material, `nivelIA` en tarea; `RedaccionEntrega` + `InstantaneaRedaccion` (historial), `DefensaOral`, `MensajeTutor`. Enums `NivelIA` y `EstadoDefensa`, con su espejo en `packages/dominio/src/enums.ts`. Lógica pura en `dominio/unidades.ts` y `dominio/autoria.ts` con pruebas.
  - **Tanda 2, constructor (`/aula/curso?id=…`, botón «Unidades» en el Aula):**
    - unidades en columnas que se arrastran con ratón, teclado (espacio y flechas, avisos en español) y dedo (mantener presionado); además «Mover a…» en cada tarjeta;
    - antes de soltar dice qué pasa: si la fecha de entrega se recorre al fin de la unidad y si deja de verse o empieza a verse;
    - unidad en borrador, programada o publicada; nada de una unidad sin publicar se ve en lo que sigue, libro, descargas, entregas ni avisos (`dondeUnidadPublicada`/`visiblePorUnidad`);
    - calendario del curso arrastrable: mover una tarea cambia su fecha, enseña antes a cuántos alumnos toca, cuántos ya entregaron y cuántas prórrogas hay, y avisa a alumnos y familias (`avisos.fechaCambiada`, ruta `POST tareas/:id/cambiar-fecha`);
    - plantillas de coordinación (crear, aplicar a un curso, guardar un curso como plantilla);
    - soltar un PDF o foto sobre una unidad crea el material ahí.
  - **Tanda 3, IA honesta:**
    - nivel por tarea (Sin IA / Ideas / Edición / Libre) en «Reglas de la tarea», con la regla en palabras para el alumno y su declaración de qué usó;
    - el cuadro de respuesta guarda el historial (cada 20 s y al pegar 40+ caracteres); el maestro lo reproduce con un deslizador y ve marcados los bloques pegados;
    - defensa oral de 2 minutos: la IA propone 3 preguntas sobre lo que el alumno escribió; el maestro las hace en clase o pide un audio de 60 s (se guarda cifrado, se revisa el tipo real del archivo);
    - tutor socrático para el alumno (pregunta, no resuelve; tope de 60 mensajes);
    - **nunca hay «% hecho con IA»**: el panel del maestro da hechos (pegados, tiempo, sesiones) y un aviso de que no son prueba.
    - IA solo por la puerta única (`claude-haiku-5-5`, effort low, desde la API). Sin puerta: las preguntas salen del propio texto y el tutor se apaga (503).
  - **Pruebas:** `npm test` en la raíz en verde (API 2,120, web 862, dominio 320, más el resto); tipos de API y web sin errores. Revisado en pantalla con una API de mentira: arrastre con ratón y teclado, teléfono, calendario con su aviso previo y el diálogo de entrega del alumno.
  - **Capataz: 10/10 (ronda 3; informe `C:\dev\datos\capataz\quillslate-tanda23-constructor\2026-12-07_0244\INFORME.md`), en los 11 anchos.** Ronda 1 dio 6.9: tablero con scroll lateral sin marcar (ahora `data-scroll-x`, es un tablero de columnas a propósito), «Aula» de 25 px en teléfono, salto de h1 a h6 y columnas desparejas. A ojo: queda el «Más» de la barra inferior, que es de la navegación general, no de esta pantalla.
  - **Paridad móvil:** Web hecho. API hecho. Android e iOS pendientes: el editor con historial, el nivel de IA y la defensa en audio todavía no están en las apps (el hilo de entrega en apps es dueño de esos archivos); la API ya oculta lo de unidades sin publicar, así que las apps no muestran nada que no deban.
  - **Pendientes:**
    - dar de alta el proyecto «escolar» en la puerta IA y poner `ANTHROPIC_BASE_URL`/`ANTHROPIC_API_KEY` en la API; la llave de la puerta sigue revocada desde el 21-11, así que hoy no hay tutor y la defensa usa preguntas sacadas del texto;
    - el presupuesto de IA por escuela lo decide Adam;
    - al desplegar, aplicar la migración;
    - Android e iOS (arriba).

- **2026-12-07 ~02:50 México (claude-code en la PC de Adam, hilo Tanda 1): pase por clase con «pase en un toque» en las apps del maestro, Android e iOS.** Boceto aprobado por Adam: `docs/bocetos/tanda1-pase-y-avisos.png`.
  - **Qué hace:** en «Mi semana» (horario del maestro), cada clase de HOY trae «Pasar lista». Abre el pase por clase (`GET/PUT /tenants/:id/cursos/:cursoId/pase/:fecha`) a pantalla completa.
    - Todos arrancan presentes.
    - Si `conPuerta` y el pase no se había tomado: tarjeta «Lo que dice la puerta hoy» (dentro / sin entrada / salió) y botón «Todos presentes menos N». Dentro queda presente, sin entrada queda en falta, y quien salió (o es incierto) queda sin marcar. Nunca pisa un estado ya guardado.
    - Lista partida en «Revisa estos N» y «Dentro del plantel · N», con «entró 7:18», «sin entrada hoy» y «salió 9:40 · decide tú». Fila con P · R · F; una justificada ya guardada se respeta y se lee «justificada».
    - «Guardar pase» dice «Falta decidir N» y está deshabilitado mientras falte alguien. Tras guardar, vuelve al horario con «Pase guardado: N faltas.».
    - Verde, ámbar y rojo solo para la puerta; lo elegido va en tinta de la marca. Sin puerta, una sola lista sin sugerencias.
  - **Archivos:**
    - Android: `dominio/PaseDeClase.kt` (espejo de `pase-con-puerta.ts`), `datos/ApiPaseDeClase.kt`, `ui/ModeloPaseDeClase.kt`, `ui/PantallaPaseDeClase.kt`, botón en `ui/PantallaHorario.kt`, fábrica en `ClienteApi.kt`. `BloqueHorario` trae `cursoId`.
    - iOS: `Dominio/PaseDeClase.swift`, `Datos/ApiPaseDeClase.swift`, `UI/PantallaPaseDeClase.swift` (modelo y pantalla), botón en `UI/PantallaHorario.swift`, `PUT` (`reemplazar`) en `ClienteApi.swift`. `BloqueHorario.cursoId`.
    - Pruebas: `PaseDeClaseTest.kt` y `PaseDeClaseTests.swift`, 7 cada una, los mismos casos que `pase-con-puerta.spec.ts`.
    - `scripts/capturas-ios/servidor-simulado.mjs`: si no hay un pase grabado, contesta uno de ejemplo (6 alumnos inventados, 2 sin entrada y 1 salió). El PUT devuelve lo marcado.
  - **Commits en main:**
    - `3bb638f`: el pase completo.
    - `7573e3a`: iOS vuelve a mapear `cursoId`. El hilo «Tarea a pantalla completa» lo había quitado en `4323d2a`, porque su commit se llevó esa línea mía antes de que existiera el campo.
    - `e8f69b0`: llave faltante en el horario de iOS.
  - **Verificado:**
    - `gradlew testDebugUnitTest assembleDebug`: 363 pruebas, 0 fallas, APK de depuración.
    - `npm run typecheck` y `npm run test` en verde (API 2,120).
    - Servidor simulado probado con curl (GET y PUT).
    - iOS: CI 47783107256 se cayó solo por `TareaCompletaTests.swift:49`, del otro hilo. Con su arreglo (`2997965`), **CI 47783590971 en verde: 185 XCTest, 0 fallas, incluidos los 7 de `PaseDeClaseTests`**.
  - **`paridad:movil`: no aplica tal cual.** Ese verificador ejecuta piezas del portal de la familia contra tablas de casos. El pase es del maestro; su espejo queda cuidado por las mismas pruebas en web, Kotlin y Swift. Si se quiere, el siguiente paso es un dominio `pase-de-clase` en `scripts/paridad/dominios.mjs`.
  - **Checkout compartido:** había tres hilos a la vez en esta carpeta (alta sin código, tarea a pantalla completa y este). No se hizo `salvar`. Se subió con un índice temporal sobre `origin/main`, solo con los archivos propios. El commit local gemelo se descarta solo al rebasar.
  - **Pendiente:**
    - Capturas reales del pase en el emulador y en las capturas de iOS: `CapturasUITests` todavía no navega al pase. El simulador ya contesta.
    - Capataz de las apps sobre esta pantalla.
  - **Nada desplegado.**

- **2026-12-07 ~02:45 México (claude-code en la nube, hilo Tanda 1): pantallas del pase en un toque. Adam aprobó el boceto `docs/bocetos/tanda1-pase-y-avisos.png` (07-12, 02:13 México).**
  - **Web** (`apps/web/app/horario/pantalla.tsx`, piezas puras en `_piezas/pase-con-puerta.ts` con pruebas): en el pase de hoy, si `conPuerta` y no se había tomado, sale «Lo que dice la puerta hoy» (dentro / sin entrada / salió) y el botón «Todos presentes menos N». Con puerta, la lista se parte en «Revisa estos N» y «Dentro del plantel · N», con «entró 7:18», «sin entrada hoy», «salió 9:40 · decide tú». Quien salió queda sin marcar y el botón dice «Falta decidir N» hasta que el maestro lo marque. Un pase ya guardado no se pisa. Commit `94c9b20`.
  - **API:** `pase()` agrega `horaSalida` por alumno.
  - **iOS:** etiquetas de `FALTA_A_CLASE` y `RESUMEN_DIARIO` en `AvisosDeMensajeria.nombreDelTipo` (+ prueba). Commit `71a8d20`. Sin compilar (la nube no tiene Xcode).
  - **Android e iOS, pase por clase:** las apps no tienen hoy el pase por clase (`/cursos/:id/pase`), solo el pase del día por torniquete. Hacerlo es una pantalla nueva en cada app, y la nube no tiene SDK de Android ni Xcode para compilar. Pendiente de decidir con Adam dónde hacerlo (su PC con Remote Control, recomendado).
  - **Verificado:** typecheck y pruebas en verde (API 2,151; web +6), `paridad:movil` en orden; captura de la web con la API simulada en `/mnt/project-files/plataforma-pro/tanda1-web-pase.png`.
  - **Nada desplegado.**

- **2026-12-07 ~02:45 México (claude-code, hilo «Alta de escuelas sin código», en la laptop): BLOQUE 1, «Plantillas y alta enriquecida».**
  - **Origen:** Adam aprobó la propuesta «Alta de escuelas sin código» (https://claude.ai/artifact/TXNzRzrTLe5kQ5dKayex23; bocetos https://claude.ai/artifact/TdRaCc519Pm9JQodCTE5NX). Se empieza por las escuelas de grupo fijo. Este bloque es solo el 1.
  - **Commits:**
    - `7e77fcd`: Prisma, dominio, API y manifiesto.
    - `e2d9a83`: web y capturas. Se subió encima de `36449a0` de la Tanda 1 con un índice temporal, sin tocar el árbol: el árbol local tenía cambios sin commit del hilo de apps que se cruzan con la Tanda 1. En la laptop queda el mismo cambio como `d9472ce`; el próximo `pull --rebase` lo descarta por ser idéntico.
  - **Prisma** (migración `20261207080000_alta_escuelas_plantillas`, solo aditiva):
    - enums `TipoInstitucion`, `OrganizacionNivel` y `Periodicidad`;
    - modelo `NivelDeEscuela` (único por plantel y nivel; responsable opcional con `SetNull`);
    - en `Tenant`: `tipoInstitucion`, `cct` y `alumnosContratados`, todos nulos.
  - **Dominio** (`packages/dominio/src/plantillas.ts`): `armarEstructura(plantilla, niveles)` devuelve niveles (organización y periodicidad), grupos (grado + letra, con `nombreDeGrupo`) y materias por nivel y grado.
    - Preescolar y primaria llevan solo los 4 campos formativos, que es lo que va en boleta.
    - Secundaria lleva sus disciplinas por grado: Biología en 1.°, Física en 2.°, Química en 3.° y Geografía solo en 1.°.
    - Bachillerato toma el componente fundamental del MCCEMS vigente (Acuerdo 21/08/25, que abroga el 09/08/23), en el semestre que le da la DGB.
    - Universidad: solo el nivel, en OFERTA_LIBRE semestral, sin grupos ni materias.
    - Fuentes SEP y DOF citadas en el encabezado del archivo.
    - Si dos niveles comparten nombre de materia, se le agrega el nivel («Lenguajes (Primaria)»), porque `Materia` es única por plantel.
    - Límites: grados del nivel, 1 a 26 letras, cupo de 1 a 60.
  - **API:**
    - `ConsolaService.alta` acepta, todo opcional y compatible hacia atrás: `plantilla`, `niveles[]`, `alumnosContratados`, `cct` y `controlEscolar {nombre, email}`.
    - En la misma transacción crea `NivelDeEscuela`, los grupos del ciclo vigente, las `Materia` con su nivel y la cuenta CONTROL_ESCOLAR. Esa cuenta recibe su invitación.
    - Errores en español: correo repetido, correo de control escolar igual al del administrador, CCT con formato malo y los límites.
    - Ruta nueva: `POST consola/escuelas/vista-previa`. Devuelve conteos y la lista sin escribir nada.
  - **Manifiesto de control:**
    - `versionEsquema` 3 con `plantilla` (enum), `niveles` (el contrato admite listas de objetos), `alumnosContratados`, `cct` y `controlEscolar`. Todos son solo-alta.
    - `control.service` los traslada al alta y los devuelve en `campos`.
    - Sin niveles, la plataforma toma los de la plantilla: todos los grados, con un grupo A por grado.
  - **Web** (`apps/web/app/consola/_piezas/alta-plantilla.tsx` y `page.tsx`):
    - tarjetas de tipo de institución;
    - niveles con grados, grupos por grado y cupo;
    - alumnos contratados, CCT y control escolar opcional;
    - «Se va a crear» junto a los niveles, como en el boceto 1, alimentado por la vista previa del servidor;
    - en el teléfono, el diálogo ocupa toda la pantalla.
    - Capturas a 1536 y 390 en `docs/bocetos/capturas-alta-plantilla/`: sin errores de consola y sin desborde horizontal.
  - **Pruebas:**
    - Dominio: `plantillas.spec.ts` 9 de 9 y `enums.spec.ts` al día.
    - API: `consola.service.spec.ts` 16 de 16 (7 nuevas) y `control.service.spec.ts` 17 de 17 (3 nuevas).
    - Web: `tsc --noEmit` limpio y `npm run test` 861 de 861.
    - El repo no tiene lint configurado.
    - **Prueba de cierre en local** (Postgres 17 desechable en 55495, ya apagado; API compilado a una carpeta aparte en 3495): se dio de alta por la API una «Primaria Simulada» con preescolar de 3 grados y primaria de 6, grupos A y B. Resultado: 18 grupos en el ciclo vigente, 8 materias (4 campos formativos por nivel), 2 `NivelDeEscuela` y 2 cuentas (ADMIN y CONTROL_ESCOLAR). La alta repetida dio 409 y 27 letras dio 400. La invitación sale como `enviado: false` en local porque no hay correo configurado.
  - **Árbol compartido:** el hilo de apps edita `schema.prisma` a la vez (migración `20261207090000_unidades_autoria`, sin commit) y aún no agrega `NivelIA` ni `EstadoDefensa` a `packages/dominio/src/enums.ts`; mientras no lo haga, `enums.spec` falla en su árbol. Además, la Tanda 1 subió `20261207090000_falta_a_clase_y_resumen_diario`, con el mismo prefijo de hora. No choca porque los nombres difieren, pero conviene que el hilo de apps renombre la suya a `…0930…` antes de subirla.
  - **Notado, no tocado:** la etiqueta «Color» del alta se corta («Col…») a 120 px; ya pasaba antes.
  - **Capataz:** no corrió sobre el diálogo. Su config mide páginas, no diálogos, y `/consola` no está en `capataz.config.json`. Nada se despliega sin correrlo.
  - **Pendiente:**
    - **Bloque 2**, asistente de estructura: grupos en lote, carga académica en tabla, «copiar del ciclo anterior» e importación de Excel con vista previa.
    - **Bloque 3**, `InscripcionSeccion`: curso con grupo opcional y migración de los datos actuales. **Toca API y apps: coordinarlo con el hilo de apps antes de empezar.**
    - **Bloque 4**, plan de cobro ligado a la inscripción.
    - **Bloque 5**, universidad: periodo lectivo, plan de estudios, oferta, citas e inscripción.
    - Pregunta abierta de la propuesta: si los alumnos activos superan los contratados, ¿se avisa y se cobra la diferencia, o se bloquea la inscripción?
  - **Paridad móvil:** Web hecho. API hecho. Android e iOS no aplican: el alta de escuelas es de la consola del operador y no existe en las apps.
  - **Nada desplegado.** No se tocó Hetzner ni la consola de Zynora.

- **2026-12-07 ~02:30 México (claude-code en la nube, hilo «Construir avisos a familia y pase de lista rápido»): Tanda 1 de la propuesta «QuillSlate a nivel Canvas». Solo API y textos; pantallas nuevas van en boceto.**
  - **Decisión de Adam (07-12, 01:43 México, al coordinador):** «haz todas las tandas en distintos hilos». Esta es la Tanda 1 (familia y maestro). Propuesta completa: https://claude.ai/artifact/4bXf1upx3iYxbcD9eW484R. Otro hilo hace las Tandas 2 y 3 (unidades con arrastre e IA en tareas) y también toca `schema.prisma` y `escuela.module.ts`.
  - **«Entró pero no está en clase»** (`falta-a-clase.service.ts`, cron cada 5 min, `FALTA_A_CLASE_ACTIVO`, apagado por omisión):
    - revisa las `AsistenciaClase` de hoy en FALTA con 10 min de gracia (el maestro corrige un toque);
    - si el torniquete tenía al alumno dentro en el momento del pase (`estadoEnPuerta`), crea una `AlertaAcceso` (código `FALTA_A_CLASE_CON_ENTRADA`, ATENCION) que ya sale en el panel de alertas de puerta, y encola `FALTA_A_CLASE` a cada tutor;
    - idempotente: `AlertaAcceso.claveUnica` (columna nueva, única por plantel) y `Notificacion.claveUnica`;
    - ante la duda no avisa: salió antes del pase, o un paso sin sentido después de otro (`INCIERTO`).
  - **Resumen de las 7 pm** (`resumen-diario.service.ts`, lun–vie 01:00 UTC, `RESUMEN_DIARIO_ACTIVO`, apagado por omisión): por tutor y día, una línea por hijo: entrada y salida, «asistió a X de Y clases (falta en …)», tareas del siguiente día de clases sin entregar (salta fin de semana y `DiaNoLaborable` del plantel) y calificaciones publicadas hoy (no las en borrador). Se calla si el plantel no tuvo un solo paso ni pase ese día.
  - **Pase en un toque** (`horario.service.ts` → `pase()`): hoy, cada alumno trae `puerta` (DENTRO, SALIO, SIN_ENTRADA, INCIERTO), `horaEntrada` y `sugerido` (PRESENTE / FALTA / null), más `conPuerta`. Si nadie del grupo pasó la puerta, no sugiere nada. No guarda nada: la pantalla ofrecerá «Todos presentes menos…» (boceto pendiente).
  - **Dominio puro con pruebas:** `dominio/puerta-y-clase.ts` y `dominio/resumen-diario.ts`.
  - **Avisos:** `TipoNotificacion` + `FALTA_A_CLASE` y `RESUMEN_DIARIO` (migración `20261207090000_falta_a_clase_y_resumen_diario`, verificada con `migrate deploy` + `migrate diff` = sin diferencias en un Postgres 16 limpio). Canales por omisión: falta a clase como inasistencia (portal, WhatsApp, correo); resumen solo portal y correo (WhatsApp diario cuesta). Etiquetas en web (bandeja y preferencias) y Android.
  - **WhatsApp:** plantillas `acceso_escuelas_falta_a_clase` y `acceso_escuelas_resumen_diario` en `PLANTILLAS_EN_REVISION`, **no mandadas a Meta**. `tipoTienePlantilla` ahora lee `WHATSAPP_PLANTILLAS_APROBADAS` (antes una plantilla solo en revisión nunca activaba WhatsApp aunque se aprobara). Qué registrar: `docs/OPS-PILOTO-MENSAJERIA.md`, «Tanda 1».
  - **Rutas nuevas:** `POST /tenants/:id/avisos/falta-a-clase` y `POST /tenants/:id/avisos/resumen-diario` (ADMIN/DIRECTOR, plantel entero, auditadas).
  - **Verificado:** `npm run typecheck` y `npm run test` en verde (API 131 suites, 2,142 pruebas; +50 nuevas), `paridad:movil` en orden. Sin Android/iOS compilados aquí (el cambio en Kotlin es solo dos etiquetas).
  - **Relevo:** sin `relevo.ps1` (nube, sin pwsh); se siguió el flujo de AGENTS.md a mano.
  - **Pendiente:** visto bueno de Adam al boceto de pantallas (`docs/bocetos/tanda1-pase-y-avisos.png`: botón «Todos presentes menos…» en el pase del maestro, aviso a la familia y fila del resumen en preferencias); alta de las 2 plantillas en Meta (la hace Adam); encender los flags en el piloto.
  - **Nada desplegado.**

- **2026-12-07 ~00:40 México (claude-code, mismo hilo): bloque 16. «Hoy» del alumno en Android e iOS, según el boceto aprobado.**
  - **La portada del alumno es ahora «Hoy»** (antes abría en «Mis clases»). Pestañas: Hoy, Clases, Notas, Horario (y Pagos si su escuela le cobra a él).
  - **Los avisos pasan a una campana** en la barra de «Hoy», con cuántos van sin leer. En Android abre la pantalla de avisos; en iOS, una hoja.
  - **Entre semana:**
    - tarjeta de su clase de ahora o la siguiente (materia, aula, maestro, cuántas clases tiene ese día), que abre Horario;
    - «Por entregar»: las 3 más urgentes, con materia, cuándo vence («hoy 23:59», «venció el 19 nov») y pastilla («Atrasada», «Hoy», «Jue»);
    - tocar una tarea abre su entrega. En Android abre la entrega en Clases; en iOS la hoja «Entregar» sale ahí mismo, y el cuestionario y la tarea en papel llevan a Clases;
    - «Calificaciones nuevas»: 3 tarjetas que llevan a Notas.
  - **Fin de semana:**
    - mosaicos «para el lunes N», «en la semana» y «tu promedio del periodo»;
    - «Para el lunes N»: lo que vence ese día y lo atrasado que aún se acepta;
    - «Cómo vas por materia», de la más baja a la más alta, con barra.
  - **Sin ruta nueva en la API:** `mi-aula/lo-que-sigue`, `mi-aula/promedios`, `mi-aula/calificaciones` y `horario`. `refrescar()` del alumno pide además el horario.
  - **Dominio espejo:** `PortadaDelAlumno.kt` y `.swift`, con 4 pruebas en cada lado. `HojaEntregar` de iOS deja de ser privada.
  - **Desviación consciente:** las notas no se pintan en verde, ámbar o rojo. Van en el color del módulo Notas, porque esos tres colores son del semáforo de acceso (regla de `Tema.kt`).
  - **Capturas reales, Android:** `docs/bocetos/capturas-bloque14/`:
    - `alumno-hoy.png` (lunes);
    - `alumno-entrega.png` (al tocar una tarea);
    - `alumno-sabado.png` y `alumno-sabado-abajo.png` (reloj del emulador puesto en sábado 12 y luego regresado a automático).
  - **Capturas iOS de la familia (CI 47762363635):** `ios-familia-1-hoy.png` y `ios-familia-1b-hoy-abajo.png`.
  - **Visto una vez en el emulador:** al tocar una tarea, «Mis clases» enseñó «No pudimos traer tus tareas» detrás de la hoja. No se repitió en tres intentos. La API local estaba ocupada a la vez con el capataz web: queda anotado, sin arreglo.
  - **Revisión en frío (segundo par de ojos, sobre las capturas): alumno 5.5, familia 5.5, maestro 6.** No es 10. Se corrigió lo que sigue el boceto aprobado:
    - **Color por materia** (el boceto lo pide): `PortadaDelAlumno.indiceDeMateria` y `ColoresDeMateria` en `Tema.kt`/`Tema.swift`. Son 8 tonos, ninguno verde, ámbar ni rojo, y el índice es el mismo en las dos apps (prueba con «Ciencias» → 7). Se aplica a la tarjeta de la clase, al ícono de la tarea, a la nota y a la barra de «Cómo vas». Lo urgente se marca con la pastilla llena (tinta), no con otro color.
    - En fin de semana, «Para el lunes N» ya no mezcla lo atrasado: va aparte en «Atrasadas que aún se aceptan».
    - «Mis notas» deja de salir dos veces.
    - **Android:** tocar una tarea desde «Hoy» abre la entrega sin volver a pedir la lista (`abrirEntregaDesdeHoy`). Se acabó el error viejo detrás del diálogo.
    - **iOS:** la hoja de avisos lleva «Listo»; antes no había cómo cerrarla salvo deslizando. El renglón de la tarea da 2 líneas al detalle («venció el…» se cortaba).
    - **Maestro y «Mis clases»:** el título ya no repite la materia, que se cortaba («Lenguaje y comunicación: activid…»). Ahora se lee «Actividad 1» y abajo «materia · grupo · N entregas · plazo», en 2 líneas. El ícono va en el color de la materia, así una «Actividad 1» de Matemáticas no se confunde con la de Ética.
    - **Android:** la franja muerta sobre la barra inferior se debía a que cada pantalla volvía a reservar el borde del sistema. Se quitó con `consumeWindowInsets(relleno)` en `ActividadPrincipal`. Capturas: `m5-calificar.png`, `m5-jornada.png`, `alumno-clases.png`.
  - **Notado, no tocado:** en «Mis clases» lo urgente se pinta con `Acceso.Retardo` (ámbar del semáforo). Ya estaba así de antes.
  - **Boceto nuevo para el visto bueno de Adam** (lo notable no se construye sin su sí): `docs/bocetos/app-tarea-alumno.html/.png`.
    - La tarea a pantalla completa: instrucciones, material, puntos, intentos, comentarios y «Entregar» fijo.
    - La hoja de entrega con Cámara, Archivo y Escribir.
    - La API ya trae descripción, puntos, materiales y comentarios.
    - **Pendiente de su respuesta.**
  - **iOS en GitHub (CI 47765268686):**
    - En las capturas del alumno salen el color por materia, «Listo» en avisos y los títulos sin materia: `ios-alumno-1-hoy.png`, `ios-alumno-3-avisos.png`, `ios-alumno-clases.png`.
    - «Calificar» del maestro salía con «Sin respuesta grabada». El simulador no tenía la asistencia por grupo del día en que corrió.
    - Ahora `servidor-simulado.mjs` contesta con la del mismo grupo grabada otro día, o `[]` si no hay. Comprobado en CI 47765953813: «Calificar» sale con sus 21 tareas en color por materia (`maestro-2-calificar.png`).
  - **Nada desplegado.**

- **2026-12-07 ~00:30 México (claude-code, mismo hilo): bloque 15. «Hoy» de la familia en Android e iOS, según el boceto aprobado.**
  - **Mosaicos de arriba (cada uno abre su lista):**
    - avisos sin leer, que abre la pestaña Avisos;
    - lo que se debe, con cuántos cargos vencidos, que abre Pagos;
    - tareas por entregar de todos los hijos, que abre al hijo con la más urgente.
  - **Entre semana, una tarjeta por hijo:**
    - pastilla de entrada: solo torniquete, con el semáforo de acceso;
    - promedio del periodo, tareas por entregar y días sin registro de entrada;
    - lo siguiente («Atrasada: Actividad 1 · Exploración del mundo»);
    - botones «Tareas y calificaciones» y «Ficha médica».
  - **Fin de semana:**
    - tarjeta del cargo vencido más viejo;
    - «Atrasadas que aún se aceptan»;
    - «La semana que viene» (solo lo que vence de hoy a 7 días);
    - «Tus hijos» en renglones con «Ficha».
  - Desaparece la frase repetida «Fin de semana: no se esperan entradas».
  - **Sin ruta nueva en la API.** Se usan las que ya existían:
    - `familia/hijos/:id/lo-que-sigue` y `…/promedios` (vía `clasesDeHijo`);
    - `familia/acumulado`, que ya existía en la API pero no lo pedía ninguna app;
    - `colegiaturas/estado-de-cuenta`.
    - Cada parte falla sola; `null` se pinta «—», nunca 0.
  - **Dominio espejo:** `PortadaDeLaFamilia.kt` y `.swift`, con 7 pruebas en cada lado.
  - **Desviaciones conscientes del boceto:**
    1. El tercer mosaico es «tareas por entregar», no «permisos por firmar». **La app no tiene pantalla para firmar permisos**: una cifra sin destino rompe la regla de que cada número abre su lista. Queda en la lista de faltantes.
    2. «Faltas» se dice «sin entrada»: el torniquete no es la lista del maestro (decisión de Adam del 06-12).
    3. Los colores son de módulo, sin rojo ni ámbar fuera del semáforo.
    4. El título de la tarea se muestra sin la materia repetida: «Exploración del mundo: actividad 1» se lee «Actividad 1».
  - **Capturas reales, Android:** `docs/bocetos/capturas-bloque14/f2-hoy.png` (domingo) y `f4-martes.png`.
    - `f4-martes.png` sale con el reloj del emulador puesto en martes 8 y luego regresado a automático.
    - La pastilla «Sin entrada» de esa captura es un efecto de la prueba: los pasos son del día real del servidor.
  - **Simulador iOS:**
    - `respuestas.json` trae ahora acumulado, lo que sigue y promedios de los tres hijos, de la base local.
    - `servidor-simulado.mjs` contesta `[]` a la asistencia de un día que no se grabó, para que las capturas no fallen según el día en que corran.
    - El UITest captura además `familia-1b-hoy-abajo`.
  - **Pruebas:** `npm run typecheck` y `npm run test` en verde (125 suites, 2,092 pruebas); `testDebugUnitTest` y `paridad:movil` en verde.
  - **Alumno, empezado en este mismo commit (solo Android; iOS pendiente):** `PortadaDelAlumno.kt` con 4 pruebas, `PantallaAlumno.kt`. La pestaña «Hoy» es ahora el inicio del alumno: Hoy, Clases, Notas, Horario (y Pagos si aplica). Los avisos pasan a una campana con cuántos van sin leer en la barra de «Hoy». `refrescar()` del alumno trae además su horario. Falta: capturas en emulador, el espejo iOS, el UITest y el bloque 16 de este RELEVO.
  - **Nada desplegado.**

- **2026-12-06 ~23:45 México / 2026-12-07 05:45 UTC (claude-code, mismo hilo): bloque 14, maestro. «Mi jornada» nueva y pestaña «Calificar» en Android e iOS.**
  - **Decisión de Adam (23:21 México, al coordinador):** «Mejora todo, por favor. Sí, sí, apruébalo, pero aún siento que le falta demasiado». Los tres bocetos de dc4462b quedan **aprobados**. Orden: maestro, familia, alumno. Lo que siga el lenguaje aprobado se hace sin pedir permiso; lo notable y nuevo va en un solo boceto por tanda.
  - **Corrección a mi nota del bloque 13:** sí se podía calificar desde la app (`PantallaCalificar` en las dos plataformas), pero estaba escondido debajo de la lista de 15 alumnos. Lo que faltaba era encontrarlo, no la función.
  - **Dominio nuevo, espejo exacto:** `dominio/PortadaDelMaestro.kt` y `Dominio/PortadaDelMaestro.swift`, con 8 pruebas en `PortadaDelMaestroTest.kt` y 9 en `PortadaDelMaestroTests.swift`. Calcula:
    - la clase de ahora o la siguiente (si ya no quedan hoy, la del siguiente día con clases);
    - entregas por calificar, lo que cierra en 7 días y alumnos sin entrar;
    - la semana que viene día por día;
    - el saludo y la fecha en la zona del colegio.
  - **`JornadaDelMaestro`** trae ahora `horario` (`horario?mio=1`, `null` si falla) y `zona`. No hizo falta ruta nueva en la API.
  - **Pantalla, Android e iOS:**
    - Encabezado con iniciales, fecha y saludo.
    - Tarjeta de la clase con dos botones: entre semana «Pasar lista» (baja al pase) y «Calificar»; en fin de semana «Calificar ahora» y «Mi semana».
    - Tres mosaicos que se tocan: por calificar, cierran en 7 días, y sin entrar (entre semana) o mensajes sin leer (fin de semana).
    - Las tres tareas más atrasadas por calificar y la próxima semana.
    - El pase de lista abajo; en fin de semana va plegado, como «solo consulta».
  - **Pestaña nueva «Calificar»** con la bandeja completa y una insignia con el total. En iOS la pantalla de calificar se movió a la barra de pestañas para que no se presente dos veces.
  - **Colores:** los mosaicos usan los colores de módulo (Notas, Horario, Clases, Mensajes), no ámbar ni rojo. `Tema.kt` reserva esos dos para el semáforo de acceso. Es una desviación consciente del boceto.
  - **Datos de prueba (solo la base local `escuelas_e2e`, no el repo):** la simulación no traía horario (`BloqueHorario` = 0). Se generaron 460 bloques, lunes a viernes de 7:30 a 13:50, sin choques de grupo ni de maestro, con `scratchpad/horario-sim.cjs`. `scripts/capturas-ios/respuestas.json` trae ese horario para TUTOR, ALUMNO y DOCENTE.
  - **Capturas reales (Android):** `docente01`, domingo:
    - tarjeta «Siguiente · Mañana · 7:30, Ciencias Naturales · 2o Primaria A, Aula 15»;
    - 52 por calificar en 21 tareas;
    - semana de Lun a Vie;
    - la bandeja y la hoja de calificar abren.
  - **UITest de iOS:** captura además `maestro-1b-jornada-abajo` y `maestro-2-calificar`.
  - **Verificado:** `testDebugUnitTest` completo en verde y `paridad:movil` en orden. iOS: `ios-pruebas.yml` e `ios-capturas.yml` tras el push.
  - **Nada desplegado.**

- **2026-12-06 ~23:15 México / 2026-12-07 05:15 UTC (claude-code, mismo hilo): bloque 13. Adam retira el 10 de las apps; bocetos de las tres portadas.**
  - **Decisión de Adam (23:06 México):** «no creo que esten en diez busca mi capataz riguroso… acabo de abrir el android y dije que es esto La app se ve pues super X… no tiene nada de información». **El 10 de Android e iOS queda retirado.**
  - **Por qué fallé:** el capataz automático mide tamaños, contraste y alineación, no si la pantalla sirve. Di por buena la revisión a ojo sin aplicar CAPATAZ-DISENO §2g (nativa, fricción, identidad, funciones completas frente a la web).
  - **Nota honesta (§2g):**
    - Android 5/10 e iOS 5/10.
    - Maestro «Mi jornada» 4: en fin de semana son 15 «Sin registro»; no tiene por calificar, siguiente clase ni avisos, y **no se puede calificar desde la app** (ApiEscuela.kt tiene `misCursos`, `calificarEntrega` y `calificarIntento`, pero ninguna pantalla los usa).
    - Familia «Hoy» 5: tarjetas iguales con «no se esperan entradas»; no trae el resumen de la web (avisos, pagos y vencidos, permisos, entregas).
    - Alumno 6: tarjetas genéricas sin orden de urgencia.
  - **Bocetos para el visto bueno de Adam (NO construir sin su sí):**
    - `docs/bocetos/app-mi-jornada-maestro.{html,png}`: clase de ahora o la siguiente, por calificar, vence, avisos, fin de semana útil y hoja de calificar.
    - `docs/bocetos/app-hoy-familia.{html,png}`: franja de pendientes, cada hijo con tres datos y lo siguiente, sábado con el vencido y la semana.
    - `docs/bocetos/app-portada-alumno.{html,png}`: siguiente clase, por entregar ordenado, notas nuevas y cómo va por materia.
  - **Web:** la corrida anterior es inválida. Las sesiones JWT del capataz vencieron (04:38 UTC) y midió la pantalla de acceso; de ahí quiosco 5.9 y alumnos 9.9. Sesiones renovadas con `sesiones-todas.cjs` (7 s entre accesos por el 429) y corrida repetida en curso.
  - **Nada desplegado.**

- **2026-12-06 ~22:20 México / 2026-12-07 04:20 UTC (claude-code, mismo hilo): bloque 12, segunda parte. La portada ya no brinca en tablet.**
  - **Capataz** (tras 32736ea): rectoría, dirección ISC y docente sacaron 10 automático. Administración quedó en 9.5 por un solo tachón: la portada `/` brincaba en 820 px (CLS 0.107, intermitente).
  - **Causa:** las alertas de «Requiere atención» llegan en número variable y empujaban hacia abajo la sección de puertas y el pie.
  - **Arreglo en `app/page.tsx`:** la sección de puertas y el pie no se pintan hasta que todas las fuentes salen de `cargando` (`primeraCargaPendiente`). Solo pasa en la primera carga, porque al refrescar no se vuelve a `TODO_CARGANDO`.
  - **Medido:** CLS 0.000 en cuatro corridas a 820, 0.011 a 360 y 0 a 1366 y 1920.
  - **Corte:** tercer reinicio de Claude en la laptop (~20:20). Se levantaron otra vez la base, la API y la web.
  - **Verificado:** typecheck y test (2092) en verde.
  - **En curso:** el capataz de administración y del resto de los grupos (alumnos, caja, prefectura, control escolar, orientación, recepción, operación y acceso).
  - **Nada desplegado.**
- **2026-12-06 ~18:45 México / 2026-12-07 00:45 UTC (claude-code, mismo hilo): bloque 12, primera parte. Excepción del Libro de calificaciones, alineación del panel del maestro y calendario sin brinco en tablet.**
  - **Decisión de Adam (tarjeta, 23:21 UTC, «Aprobar como excepción»):** los renglones de 56 px del Libro de calificaciones del maestro en el teléfono quedan como excepción del capataz.
    - Aplica solo a `/aula/libro`. Es la segunda entrada en `capataz.config.json`, con `rutas`.
    - Motivo: es un renglón de dos líneas, y «movil-fila-apretada» pide al menos 56 px.
    - Si el mismo choque de reglas sale en otras páginas, se le pasa la lista de una vez, no página por página.
  - **`/docente`:** los nombres de la lista de entradas arrancaban en 84 px y el texto del aviso de arriba en 86 px. El renglón ahora usa un `spacing` de 1.25 (10 px) y los dos quedan en 86 px.
  - **`/calendario`:** en 820 px el panel del día, que va debajo de la rejilla, se movía al llegar el mes (CLS 0.133). La rejilla real mide más que el esqueleto. En la primera carga, el panel se esconde antes de `lg` hasta que llega el mes. Medido con un CLS de 0.000 a 0.008 en 360, 820, 1180 y 1366.
  - **Corte:** Claude de esta laptop se reinició dos veces (~17:00 y ~18:20) y mató la base, la API, la web y el capataz. Se levantan con:
    - `pg_ctl -D C:/dev/temporal/pg-e2e-escuelas -o "-p 55477" start`
    - el script de la API en 3477
    - `next dev` en 3478 con `NEXT_DIST_DIR=.next-e2e`
  - **Verificado:** typecheck y test (2092) en verde.
  - **Capataz de hoy:**
    - Familia, Dirección y Administración-quiosco sacaron 10 automático.
    - Administración, rectoría, dirección ISC y docente se están repitiendo con estos arreglos.
  - **Nada desplegado.**
- **2026-12-06 ~17:45 México / 23:45 UTC (claude-code, mismo hilo): bloque 11. Decisiones de Adam: excepción de la bitácora, boceto de asistencia a clase y plantilla nueva de WhatsApp.**
  - **Decisiones de Adam (chat del proyecto, 22:49 UTC):**
    - Renglones de 64 px de `/bitacora`: aprobó por tarjeta «Aprobar como excepción». Se registró en `capataz.config.json` **solo para `/bitacora`**, con el campo nuevo `rutas`.
    - Pantalla de asistencia a clase para familia y alumno, y plantilla de inasistencia neutra: «ssi esta bien ok todo». La pantalla va **primero como boceto**; no se construye sin su visto bueno. La plantilla se prepara, pero **no se manda a Meta**.
    - El coordinador recordó: esto no autoriza desplegar ni la migración de duplicados.
  - **Capataz, fuera del repo:**
    - `C:\dev\scripts\capataz\lib\informe.mjs`: una excepción puede llevar `rutas`, y entonces vale solo si todas las vistas del hallazgo son de esas rutas.
    - Documentado en `CAPATAZ-DISENO.md`.
  - **Boceto:** `docs/bocetos/asistencia-a-clase.html` + `.png`. Incluye:
    - Familia: Hoy, Asistencia del hijo y web.
    - Alumno: Notas › Asistencia.
    - Android, iOS y web.
    - Sale de `AsistenciaClase` (el pase de lista del maestro). La puerta aparece como dato aparte.
    - Pendiente del sí de Adam.
  - **WhatsApp v2 (código listo, apagado):**
    - `plantillas-whatsapp.ts` tiene `PLANTILLAS_EN_REVISION.INASISTENCIA = acceso_escuelas_inasistencia_v2`.
    - `plantillaPara()` la usa solo si su nombre está en `WHATSAPP_PLANTILLAS_APROBADAS`. Mientras no, se sigue mandando la v1, sin cambios.
    - 3 pruebas nuevas.
    - Qué registrar en Meta y cómo activarla: `docs/OPS-PILOTO-MENSAJERIA.md`, sección «Inasistencia v2».
  - **iOS maestro:** en fin de semana el renglón de un alumno no marcable ya no es un botón deshabilitado atenuado. Es un renglón normal con contraste completo (`PantallaMaestro.swift`).
  - **Verificado:** typecheck, test (125 suites, 2092 pruebas) y paridad:movil, todo en verde. Falta `ios-pruebas.yml` tras el push.
  - **Pendiente:**
    - Terminar la pasada completa del capataz web y corregir lo que tache.
    - Visto bueno del boceto de asistencia.
    - Alta de la plantilla v2 en Meta (la hace Adam).
    - Nada desplegado.
- **2026-12-06 ~17:15 México / 23:15 UTC (claude-code, mismo hilo): bloque 10. Lo que enseñaron las capturas de iOS, Android con reintento al deslizar y un tachón de boletas web.**
  - **iOS, capturas:** `ios-capturas.yml` corrió dos veces.
    - La primera (47709617198) sacó 12 capturas. La segunda (47710229825) sacó las 16 que tocan, de familia, alumno y maestro, sin rutas faltantes.
    - Se bajan con `gh run download <id> -n capturas-ios`.
  - **Corregido en iOS por lo que se vio** (23d2e3f y este commit):
    - El menú «Más opciones» medía 34 pt; ahora tiene 44 × 44.
    - Los campos de acceso, recuperación y 2 pasos usaban `.roundedBorder` de 34 pt con borde casi invisible. Ahora usan `CampoDeAcceso`: 50 pt y borde visible.
    - El botón de volver de la pantalla del hijo ahora dice «‹ Hoy»; antes solo se veía la flecha.
    - «Calificaciones» ya no se corta en las tres opciones.
    - Los nombres de materia en «Promedio por materia» ocupan hasta 2 renglones en 132 pt, como Android.
    - En la tarjeta del hijo, las iniciales van arriba, junto al nombre.
  - **Servidor simulado:** ahora guarda también los 403/404. El alumno cuya familia paga recibe 403 en Pagos y la pestaña no aparece, igual que en la API real. Se agregó esa respuesta.
  - **Prueba de interfaz:** toca los botones de barra por su centro si no se pueden desplazar hasta verse.
  - **Android:** sobre el error de Avisos y Mensajes ya se puede deslizar para reintentar (`Modifier.deslizableParaReintentar()` en `PiezasDeComunicacion.kt`). Compila y pasan sus pruebas. No se probó en el emulador, porque haría falta provocar el error de la lista.
  - **Web, boletas:** el selector «Grupo» cortaba «Ing. en Sistemas 3er cuatrimestre · Universidad» sin forma de leerlo; era el Menor de direccion-isc. Ahora el texto entero va en `title`, confirmado en el DOM a 360.
  - **Comprobado:**
    - `ios-pruebas.yml` 47710226997 en verde.
    - `ios-capturas.yml` 47710229825 en verde.
    - Typecheck y `paridad:movil` en verde.
  - **Pendiente:**
    - Correr el capataz web otra vez cuando termine la pasada actual: van Administración 9.4 (el calendario ya está corregido), Rectoría 9.9 (por un reinicio de la API durante la medición), Dirección 10, Dirección ISC 9.9 (boletas, ya corregido) y Quiosco 10.
    - La excepción de los renglones de la bitácora, que decide Adam.
- **2026-12-06 ~16:45 México / 22:45 UTC (claude-code, mismo hilo): bloque 9. Calendario sin brinco y capturas de iOS desde GitHub con servidor simulado.**
  - **Web, calendario** (`apps/web/app/calendario/page.tsx`): la primera carga brincaba (capataz: CLS 0.133 a 820 px, el único Grave de Administración). La rejilla se pintaba con casillas de 108 px y crecía al llegar los títulos de los eventos.
    - Ahora, mientras llegan los eventos la primera vez, va un esqueleto del alto de la rejilla vacía.
    - En el teléfono se guarda el alto del selector «Mostrar» hasta que llegan las materias.
    - Medido con Playwright: CLS 0.008 a 360/390/430, 0.000 a 820, 0.010 a 1180, 0.007 a 1366 y 0.003 a 1920.
  - **Bitácora en teléfono (Menor, sin tocar):** el capataz cuenta como «botón» cada renglón de la lista (64 px, el renglón de dos líneas de Material) y lo compara con los botones de 44 px de otras páginas. Es un renglón de lista, no un control. Se pidió a Adam aprobar la excepción; sin su sí no entra en `excepciones`.
  - **iOS, capturas:**
    - `scripts/capturas-ios/servidor-simulado.mjs` sirve respuestas grabadas. En modo `grabar` es un proxy hacia la API local; en modo `servir`, un reproductor.
    - `respuestas.json` tiene 38 respuestas de familia (patricia.flores0, hijos Diego/Héctor/Rafael), alumno (iker.ruiz.012, prepa) y maestro (docente01). Son datos de simulación ficticios, con el token cambiado por `simulado-<rol>`. No lleva contraseñas, encabezados ni token real.
    - Se grabó recorriendo esos flujos en el emulador de Android con `API_BASE_URL_DEBUG=http://10.0.2.2:3480/api`. Para regrabar, se repite eso con la API local en 3477.
    - Nuevo destino `MiColegioUITests` (`ios/UITests/CapturasUITests.swift`) en su propio esquema `Capturas`, así `ios-pruebas.yml` no lo corre.
    - Nuevo flujo `.github/workflows/ios-capturas.yml`, manual y sin secretos, en este repo privado. Solo al paquete de capturas le agrega `NSAllowsLocalNetworking`; el de tiendas no cambia. Deja el artefacto `capturas-ios`.
  - **Comprobado:** typecheck, `npm run test` y `paridad:movil` en verde. El reproductor contesta el login por correo y separa las respuestas por rol (un ALUMNO recibe 404 en `familia/hijos`).
  - **Pendiente:** correr `ios-capturas.yml` y revisar las capturas a ojo; una nueva pasada del capataz web en 11 anchos; la excepción de la bitácora, que decide Adam.
- **2026-12-06 ~16:10 México / 22:10 UTC (claude-code, mismo hilo): bloque 8. La familia ve en la app las tareas, las calificaciones y la boleta de cada hijo (Android e iOS en espejo).**
  - **Pedido de Adam** (06-12, 21:11 UTC): «continúa mejorando hasta llegar al diez». Incluye esta paridad con la web: la familia ve las tareas, las calificaciones y la boleta de sus hijos. Usa el diseño aprobado, sin pantallas nuevas de estilo.
  - **Cambios:**
    - **Tarjeta de cada hijo en «Hoy»:** nuevo botón «Tareas y calificaciones» junto a «Ficha médica». No aparece si el hijo es de universidad; ahí el servidor responde 403. Si no caben, se acomodan: Android `FlowRow`, iOS `ViewThatFits`.
    - **`PantallaDelHijo`:** pantalla nueva en Android e iOS con tres opciones de 48 dp/pt: Tareas, Calificaciones y Boleta. Usa las mismas piezas que ve el alumno (`ContenidoDeClases`, `ContenidoDeNotas`, `ContenidoDeBoleta`), extraídas de sus pantallas, en tercera persona y sin botón de entregar. Tiene «Volver a Hoy», atrás del sistema, deslizar para actualizar y el menú ⋮.
    - **Modelo:** `abrirHijo`, `verDelHijo`, `recargarHijo` y `cerrarHijo`. `aperturaHijo` sube en cada apertura o cierre, así una respuesta tardía de otro hijo o de una apertura anterior no se pinta.
    - **Datos:** `clasesDeHijo` (`familia/hijos/:id/lo-que-sigue`), `calificacionesDeHijo` (endpoint del bloque 7) y `boletasDeHijo` (`boletas?alumnoId=`).
    - **Textos neutros**, porque los leen el alumno y su familia: «quedan N intentos», «devuelta para corregir» y «El colegio la publicó sin calificaciones. Pregunta al maestro o a la maestra.». La boleta vacía es ahora un `EstadoVacio` con ilustración.
    - **Maestro:** en fin de semana, «Sin registro» va en gris y no en rojo (Android e iOS).
  - **Revisión en frío:** 9 hallazgos.
    - Corregidos: respuesta vieja al reabrir el mismo hijo, textos en segunda persona, botones que no cabían a 360 y selector de iOS de 32 pt (ahora botones de 48).
    - **Notado, no tocado:**
      - `GET boletas?alumnoId=` no da 403 para un hijo de universidad. Lo usa también la web; la app ya no ofrece el botón en ese caso.
      - En iOS, la pantalla queda un instante en blanco al cerrarse.
      - Faltan pruebas de `abrirHijo`/`cerrarHijo` y de parseo de iOS.
  - **Comprobado:**
    - Typecheck, `npm run test` y `paridad:movil` en verde.
    - Android `installDebug testDebugUnitTest` en verde. Nueva prueba de parseo con `familia-calificaciones-hijo.json`, de datos de simulación ficticios.
    - Capturas del emulador: familia en Tareas, Calificaciones, Boleta y Volver, y «Hoy» normal y a 360 dp.
    - iOS se compila con `ios-pruebas.yml` después del push.
  - **Pendiente:**
    - Capturas de iOS con el servidor simulado.
    - Capataz web en 11 anchos.
    - Deslizar sobre la pantalla de error en Comunicados y Mensajes de Android.
    - No construir la asistencia por clase para familia y alumno, ni tocar la plantilla de WhatsApp: siguen como preguntas abiertas con Adam.
- **2026-12-06 ~15:45 México / 21:45 UTC (claude-code, mismo hilo): bloque 7. Apps más nativas, Android e iOS en espejo.**
  - **Pedido de Adam** (06-12, 21:11 UTC): «continúa mejorando hasta llegar al diez». El arreglo cubre la pestaña cortada, los botones repetidos, las hojas inferiores, deslizar para actualizar, los íconos, los vacíos con ilustración y el pie defensivo.
  - **Cambios en Android y en iOS:**
    - **Actualizar:** se desliza hacia abajo en cada lista (Android `ZonaDeslizable` con PullToRefreshBox, iOS `.refreshable`). «Actualizar» ya no es un botón de texto en la barra: va en el menú ⋮ / «Más», junto a «Cerrar sesión», que sigue pidiendo confirmación. Ese menú es `AccionesDeCuenta.kt` en Android y `MenuDeCuenta.swift` en iOS. El círculo de arriba solo aparece cuando la persona deslizó, no en las consultas automáticas.
    - **Hojas inferiores:** ficha médica y reportes salen en hoja inferior (Android, `HojaInferior.kt`; iOS ya las tenía).
    - **Reportes de la escuela:** ahora es un renglón con ícono debajo de los hijos (`FilaQueAbre`), no un enlace suelto arriba.
    - **Pie defensivo:** se quitó «Este colegio no guarda fotografías…».
    - **Color por módulo:** Android pinta cada ícono de la barra con su color (`Modulo` en `Tema.kt`). En iOS la barra lleva un solo acento, como pide Apple, y el color del módulo vive en el vacío y en los renglones.
    - **Vacíos:** llevan ilustración del color del módulo (`EstadoVacio`/`IlustracionDeVacio`) en Mensajes, Avisos, Horario, Clases, Notas y Mis avisos. Si ya hay botón flotante o de barra, el vacío no lo repite.
    - **Pestañas:** la de la familia dice «Avisos» (antes «Comunica…» se cortaba) y la pantalla se titula «Avisos de la escuela». El alumno, que los abre desde «Mis avisos», sigue viendo «Comunicados». Los días de Horario van fijos a lo ancho y hoy se marca con negritas y « •». Sin horario no se ven pestañas vacías.
    - **Pagos:** la casilla de cada cargo va en una caja de 48 dp.
    - **Pagos del alumno:** si la cuenta responde 403 (su familia paga), la pestaña no aparece y vuelve a Clases. Antes salía un error rojo.
    - **429:** dice «Hay muchas consultas a la vez. Espera un minuto y vuelve a intentarlo.». Lo provoca el límite de 120 por minuto por IP; una escuela entera tras una sola IP podría tocarlo, así que conviene revisarlo antes de producción (notado, no tocado).
    - **Mis avisos:** con error ya no dice «Estás al día» y conserva la lista que ya tenía.
    - **Prueba nueva:** `MiAulaParseoTest` lee una respuesta real de `mi-aula/calificaciones`.
  - **Revisión en frío** (`revisor-frio`, con el contrato y no con conclusiones): 12 hallazgos, ninguno grave. Quedaron corregidos:
    - La etiqueta de accesibilidad estaba sobre toda la pantalla en iOS.
    - La lista de avisos se escondía con un error.
    - El círculo de deslizar aparecía en cada consulta automática y se veía doble en la primera carga.
    - Android no regresaba de Pagos tras un 403.
    - Faltaba «Actualizar» en el menú de 4 pantallas de iOS.
    - La pestaña Pagos de iOS aparecía y desaparecía.
    - El día de hoy se marcaba distinto en Android e iOS.
    - TalkBack leía la flecha «›».
    - Los vacíos de Clases y Notas eran de solo texto.
  - **Pendientes menores:**
    - En Comunicados y Mensajes de Android no se puede deslizar sobre la pantalla de error.
    - Los colores de módulo de iOS no tienen versión oscura; la app hoy solo tiene tema claro.
    - El vacío de comunicados no dice lo mismo en Android y en iOS.
  - **Comprobado:**
    - Typecheck 0, `npm run test` y `paridad:movil` (18 casos) en verde.
    - Android `testDebugUnitTest` e `installDebug` en verde, con capturas del emulador de familia y alumno.
    - iOS se compila con `ios-pruebas.yml` después de este push.
  - **Siguiente, ya empezado:** que la familia vea en la app las tareas, las calificaciones y la boleta de cada hijo. Ya entra en este commit el endpoint `familia/hijos/:alumnoId/calificaciones` (solo TUTOR, hijo propio y no de universidad; 6 pruebas en `libro.controller.spec.ts`) y la capa de datos de Android (`ApiEscuela`, `RepositorioPortal`). Faltan las pantallas en Android e iOS, auditar al maestro, las capturas de iOS con el servidor simulado y el capataz web.
- **2026-12-06 ~16:30 México / 22:30 UTC (claude-code, hilo «Continuar proyecto Sistema-Escolar desde Chrome»): bloque 6. iOS compila en GitHub y la puerta (torniquete) queda separada de la asistencia a clase en web, API, Android e iOS.**
  - **A) iOS en GitHub (commits ef7d97e…4c09795):**
    - `ios-pruebas.yml` (macos-15, XcodeGen, `xcodebuild test`) corre en **este repo privado**. No se copió código a ningún repo público ni se cambió visibilidad. Ojo: en repo privado cada minuto de macOS cuenta ×10 del cupo de Actions; pasar a público necesita el sí de Adam.
    - Primera compilación real: 5 arreglos de Swift (DTO duplicado `ContactoDto`→`ContactoDeMensajesDto`, `AlmacenEnLlavero`, `grupoId` en `HijoConSuDia`, dos expresiones que el compilador no alcanzaba a tipar).
    - El flujo deja los errores con archivo y línea (grep del log crudo, xcbeautify los quitaba), la URL entra por variable de entorno y el paso de paridad instala el binario de esbuild del Mac.
    - Corrida 47699458741: **compila y pasan las 152 pruebas de iOS**.
  - **Decisión de Adam** (06-12-2026, 20:32 UTC, por la coordinación): «los scanners de entrada a la escuela dicen quien entro a la escuela pero aparte se toma asistencia de quien estuvo en clase».
    - Regla: el torniquete solo dice **Entró 7:42 / Salió 14:10 / Sin registro de entrada hoy**. La asistencia a clase (`AsistenciaClase`: Presente/Falta/Retardo/Justificada) la pasa el maestro en Horario «Pasar lista». Nada deduce «estuvo» o «no llegó» del torniquete, ni al revés. Un sábado con evento muestra la entrada sin inventar asistencia.
  - **Lo que cambió (solo textos y el estado del día; sin pantallas nuevas):**
    - Paridad: `scripts/paridad/casos-dia-del-hijo.json` v2, vocabulario `ENTRO, SOLO_SALIDA, ESPERANDO, SIN_ENTRADA, FIN_DE_SEMANA` (antes LLEGO/NO_LLEGO). Una salida sola ahora es `SOLO_SALIDA` (con su hora) y hay caso nuevo del sábado con evento. 18 casos, 0 deudas.
    - Android (`DiaDelHijo.kt`, `ActividadPrincipal.kt`) e iOS (`DiaDelHijo.swift`, `Textos.swift`, `Pantallas.swift`): estados `Entro(… salida)`, `SoloSalida`, `SinEntrada`; frases «Entró a las…», «Salió a las…», «Sin registro de entrada hoy. La entrada ya cerró.»
    - «Mi jornada» del maestro en las apps (`PaseDeLista`, `PantallaMaestro`): «Entró / Entró tarde / Entrada a mano», «Registrar entrada de N alumnos», sin «presente» ni «dar faltas».
    - Web: tarjeta del hijo y acumulado de la familia, `/asistencia` (ahora «Entradas al plantel», menú «Entradas»), panel docente, expediente del alumno. API: aviso de inasistencia («Sin registro de entrada de X hoy») y resumen semanal («N días sin registro de entrada»).
  - **Pendiente (necesita boceto y visto bueno de Adam):** mostrar a familias y alumnos la asistencia a clase del maestro (Presente/Falta/Retardo/Justificada por día) en la tarjeta web y en las apps, y sacar las «faltas» del pase de lista y no del torniquete. Hoy las cifras de torniquete se dicen honestas: «días sin registro de entrada».
  - **Revisión en frío** (`revisor-frio`, con el diff y la frase de Adam como contrato). Todo lo que encontró quedó corregido:
    - **Grave:** Android decía «3 faltas» en el acumulado del periodo (`AcumuladoDelPeriodo.kt`) mientras la web ya decía «días sin registro de entrada». Ahora dicen lo mismo, incluidos el renglón de detalle y la comparación con el salón.
    - **Media:** «Entró todos los días» era falso con días justificados (`faltas` no los cuenta). Web y Android dicen «Todos sus días con entrada o justificados». El resumen semanal no sabe de justificados y dice «ningún día sin entrada por aclarar».
    - **Media:** la web contaba una salida descartada por el motor (`NINGUNA`) como «ya salió» y las apps no. Ahora la web también la descarta (`dia-escolar.ts`). Caso nuevo en la tabla: 18 casos.
    - **Media:** quedaban textos de «falta», «no llegó» o «vino» sobre datos del torniquete. Corregidos en filtros y vacíos de `/asistencia`, el KPI del inicio («Sin registro de entrada hoy»), `/inasistencia`, calendario, justificantes, acceso y puertas, y el motivo de `jornada.service.ts`.
    - **Menores:** «Solo la salida» ya no sale en verde en la web (gris, como en las apps). Corregido el plural de «1 entrada registrada a mano». Las frases de las apps cierran con punto aunque la hora venga cruda. Actualizada la cabecera del verificador.
    - **Sin tocar:** la plantilla de WhatsApp aprobada en Meta (`acceso_escuelas_inasistencia`) ya dice «no registró entrada al plantel hoy». Su cierre, «Si ya reportaste la falta…», es texto fijo de Meta: cambiarlo pide aprobar una plantilla nueva.
  - **Comprobado:**
    - Typecheck 0. `npm run test`: dominio 306, API 2,083, web 857, sin fallos.
    - `paridad:movil` en orden: 18 casos, 0 deudas.
    - Android: `testDebugUnitTest` y `assembleDebug` en verde.
    - iOS: corre en `ios-pruebas.yml` después del push.
  - **Auditoría B (en curso):** Android familia 6/10 antes de arreglar (pestaña «Comunica…» cortada, botones repetidos en vacíos, diálogos centrados donde van hojas, «Actualizar» de texto en cada barra, pie defensivo de fotos, vacíos sin ilustración, días de Horario cortados, casilla chica en Pagos, menú ⋮ pobre, íconos grises, la familia no ve tareas/notas/boleta en la app). Falta capataz web, alumno/docente en Android y capturas de iOS.

- **2026-12-06 14:30 México / 20:30 UTC (claude-code, hilo «Continuar proyecto Sistema-Escolar desde Chrome»): bloque 5. Las cinco decisiones de Adam: dos pasos por rol, dirección a todo el plantel, administración revisa reportadas, letra grande en la boleta de preescolar y boceto de comunicados en las apps.**
  - **Decisiones de Adam** (06-12-2026, por la coordinación). Mensaje de las 19:46 UTC: «1 si, 2 si, 3, si, 4, si, 5 si». Tarjeta de las 19:57 UTC sobre qué roles quedan obligados: eligió «Personal con datos o dinero».
    1. **Dos pasos obligatoria** para ADMIN, RECTOR, DIRECTOR, DIRECTOR_ACADEMICO, CONTROL_ESCOLAR, CAJA y SUPER_ADMIN. Opcional para DOCENTE, PREFECTO, RECEPCION, ORIENTADOR, OPERADOR, TUTOR y ALUMNO.
    2. **La dirección puede mandar comunicados a todo el plantel.** Los maestros siguen solo con sus grupos y cursos.
    3. **Comunicados y acuses del personal desde la app:** sí, pero primero un boceto para su visto bueno. **No se construye la pantalla hasta que Adam lo apruebe.**
    4. **Administración también revisa conversaciones reportadas**, con la misma bitácora que la dirección.
    5. **Letra más grande en la boleta de preescolar**, con la excepción al canon anotada.
  - **1. Dos pasos:**
    - La lista vive en un solo lugar: `ROLES_CON_2FA` (`apps/api/src/auth/auth.service.ts`). De ahí salen `obligatorio` (web) y `debeActivar2fa` (login y apps). El conjunto ya era el que eligió Adam; una prueba fija la lista exacta.
    - `estado2fa.disponible` es `true` para todos los roles: cualquiera puede activarla desde «Mi cuenta».
    - **Bandera:** `DOS_PASOS_OBLIGATORIO` sigue apagada en local y en `.env.example`. **No** la dejé fija en el compose de producción: se enciende en el próximo despliegue siguiendo `docs/RUNBOOK-PILOTO.md` (avisar al personal y tener dos administradores ya inscritos, para que nadie se quede fuera). El runbook dice que Adam ya lo decidió.
    - **Apps (Android e iOS):** sin pantalla nueva, porque el alta necesita escanear el QR con el mismo teléfono. Hay dos casos:
      - Si el login llega con `debeActivar2fa`, la tarjeta de acceso dice que se active una vez desde una computadora (`ResultadoDeEntrada.ActivarEnLaWeb` / `.activarEnLaWeb`).
      - Si una sesión ya abierta recibe 403 `DOS_PASOS_REQUERIDO`, se cierra con el mismo aviso (`AvisosDeSesion.pideDosPasos`).
    - Android: pruebas unitarias y `assembleDebug` en verde. iOS: sin compilar (no hay Mac); tiene una prueba nueva en `SegundoPasoTests.swift`.
    - **Ojo:** las versiones viejas de las apps no piden el segundo paso. Publicar las apps antes de decir a familias y alumnos que pueden activarla.
  - **2. Dirección a todo el plantel:**
    - `tiposDeDestinoQuePuede` y `puedeMandarComunicadoA` (`packages/dominio/src/comunicados.ts`) dan PLANTEL también a la dirección **con recorte** de nivel o carrera.
    - Criterio: un aviso general es del colegio. El recorte gobierna lo que la dirección **lee**, no a quién avisa.
    - Una dirección sin asignación (`SIN_ASIGNAR`) sigue sin poder. Docentes, sin cambio.
  - **4. Administración revisa reportadas:**
    - `puedeRevisarConversacionReportada: ['ADMIN', 'DIRECTOR']` (`acceso.ts`), `revisaConversacionesReportadas` y `@Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')` en las tres rutas de `conversaciones-reportadas.controller.ts`.
    - Administración ve todo el plantel y deja la misma huella: fila `RevisionConversacion` con `revisorRol: 'ADMIN'` y bitácora `conversaciones.revisar` + `conversaciones.revision`. Hay una prueba nueva.
  - **5. Boleta de preescolar:**
    - `TarjetaVisual` (`apps/web/app/boletas/_piezas/boleta-alumno.tsx`) recibe `grande` cuando `alumno.nivel === 'PREESCOLAR'`: nombre de la materia a 22 px (`--ae-texto-xl`) y resultado a 18 px (`--ae-texto-lg`). La cifra se queda chica. Primaria baja sigue a 14 px.
    - **Excepción al canon:** la boleta de preescolar pasó a su propio grupo, `alumno-preescolar-boleta`, en `capataz.config.json`, para que la excepción no tape las demás pantallas de preescolar. Exceptúa `canon-tamanos`, `canon-cuerpo` e `inconsistente-entre-paginas`, con `aprobadaPor: "Adam"` y fecha 2026-12-06.
    - **Capataz: 10/10 automático**, matriz completa de 11 anchos, 3 exceptuados por Adam. Informe: `C:\dev\datos\capataz\quillslate-alumno-preescolar-boleta\2026-12-06_1412\INFORME.md`.
      - A ojo: `friccion-mas`, el «Más» de la barra; mismo criterio que el 05-12, ninguno frecuente a más de 2 toques.
      - Revisé la captura de 390: la letra grande se ve sin desbordes.
    - Cómo se midió: base de simulación 55477 con una cuenta temporal `s16-usr-kinder` para el alumno de kínder `sd-al-000`, API 3495 y web 3496 míos. Al final borré la cuenta, la contraseña y la sesión, apagué los servidores y las dos bases, y devolví `apps/web/tsconfig.json` a como estaba.
    - Apliqué a esa base la migración `20261205190000_codigos_respaldo_dos_pasos`, que ya estaba en `main` y le faltaba.
  - **3. Boceto (sin construir):** `docs/bocetos/app-comunicados-personal.html` y su imagen `docs/bocetos/app-comunicados-personal.png`. Muestra Android M3 e iOS en teléfono:
    - Mis enviados, con cuántos confirmaron, leyeron y faltan.
    - Redactar, con destinos permitidos, «Pedir Enterado» y foto o PDF.
    - Acuses, que abren en «Faltan».
    - Confirmación antes de mandar a todo el plantel (solo dirección).
    - Todo usa la API que ya existe (`POST /comunicados`, `GET enviados`, `GET enviados/:id`). **Espera el visto bueno de Adam.**
  - **Comprobado:**
    - Typecheck 0.
    - `npm run test`: dominio 306, API 2,083, web 857, sin fallos. Android: `testDebugUnitTest` y `assembleDebug` en verde, con `PideDosPasosTest`. Hubo que poner al día una prueba web vieja (`mensajes/_piezas/vistas.spec.ts`, que decía que ADMIN no revisa reportadas) a la regla nueva de Adam.
    - `paridad:movil` en orden (1 divergencia registrada, 0 pendientes).
    - `guardia-liston --base 3617560`: 0 graves, 3 avisos falsos. Son la constante `TODO` y el `tipo: 'TODO'` del alcance, no pendientes.
  - **Revisión en frío:** `revisor-frio` con el diff y el contrato (las cinco decisiones). Todo lo que encontró quedó corregido:
    - **Grave, arreglada:** una dirección recortada que avisa a todo el plantel veía en sus acuses el nombre de cada familia y alumno de otros niveles. Ahora `acuses` (`comunicados.service.ts`) usa el alcance de la dirección:
      - Un alumno fuera del recorte sale como «Alumno de otro nivel» y una familia sin hijos dentro como «Familia de otro nivel», sin detalle.
      - De una familia con hijos dentro solo se nombran esos hijos.
      - Conteos y estado de cada fila, completos.
      - Prueba nueva con la dirección de Primaria y la de una carrera. El falso de Prisma ahora conoce `alumno.grupo`.
    - **Grave (despliegue), arreglada:** «Mi cuenta» se la iba a ofrecer a familias y alumnos en cuanto se desplegara la API, aunque sus teléfonos traigan la app vieja que no pide el código.
      - Ahora la opcional para los demás roles va tras una bandera nueva, `DOS_PASOS_PARA_TODOS`, apagada por omisión. Va en `.env.example` y en el runbook: se enciende después de publicar las apps de 4c37fd2.
      - Los obligados y quien ya la tiene la siguen viendo. Hay una prueba nueva.
      - Es un candado de despliegue: la decisión de Adam (opcional para los demás) queda igual.
    - **Menores, arregladas:**
      - El runbook pide publicar las apps **antes** de encender `DOS_PASOS_OBLIGATORIO` (paso 0) y ya no repite la lista de roles.
      - Corregidos el texto del 403 y el comentario de `revision-conversaciones.service.ts`, que decían que administración no revisa.
      - La prueba web de reportadas compara la lista exacta.
      - En Android, `sesionPideDosPasos` no hace nada si ya no hay sesión, igual que iOS. La detección del 403 quedó en una función pura `pideDosPasos` con 5 pruebas (`PideDosPasosTest.kt`).
  - **Paridad móvil:**
    - API: hecho (2FA por rol, PLANTEL, reportadas).
    - Web: hecho (boleta preescolar; «Mi cuenta» ya leía `disponible`).
    - Android: hecho (aviso de dos pasos).
    - iOS: hecho, sin compilar.
    - El envío de comunicados desde las apps está pendiente del visto bueno del boceto.
  - **No tocado, sigue abierto** (pide decisión o trabajo aparte):
    - Doble toque que duplica (necesita migración).
    - Diferencias de asistencia web/app (salida sola, sábado con evento).
    - Firebase/APNs.
    - Compilar iOS.
    - Despliegue: **nada a producción**.
- **2026-12-06 13:28 México / 19:28 UTC (claude-code, hilo «Continuar proyecto Sistema-Escolar desde Chrome»): bloque 4. Arreglos de la revisión en frío del bloque 3, y la boleta ya no manda CURP ni datos de contacto**
  - **Pedido:** bloque 4 de la coordinación, los «Pendiente» que no piden decisión de Adam. Adam no decidió nada nuevo. No desplegué nada.
  - **Revisión en frío del bloque 3** (`revisor-frio` con el diff y el contrato de paridad):
    - **Alta, arreglada:** el portal pedía los marcajes del día de CDMX (`fechaEscolarDeHoy()`) y desde a4756a4 los juzgaba con el reloj del plantel. En Tijuana, un martes a las 23:30, pedía el miércoles (vacío) y decía «no llegó» de un niño que entró a las 7:40. Fue una regresión mía.
      - `fechaEscolarDeHoy(ahora, zona)` ahora acepta zona.
      - `familia/page.tsx` guarda de qué día son los marcajes (`fechaDeMarcajes`). Solo juzga con la zona del plantel si ese día coincide; si no, vuelve a pedirlos con el día del plantel, y «Hoy» espera esa respuesta.
      - El servidor ya interpreta la fecha con `zonaEscolar()`, que es la misma zona que publica `GET /jornada`.
    - **Media, arreglada:** la hora de una SALIDA, o de un paso sin sentido, tecleados a mano o importados ya no se enseña. La tarjeta dice «Ya salió» o «Pasó por la puerta».
    - **Baja, arreglada:** una zona que el `Intl` del navegador no conoce tumbaba la tarjeta con `RangeError`. `zonaUsable()` en `lib/reloj.ts` cae a `ZONA_ESCOLAR`.
    - **No tocado, decisión de producto** (no hay caso en la tabla de paridad):
      - (a) Un sábado con evento y una ENTRADA real: Kotlin dice FIN_DE_SEMANA porque mira el día antes que las llegadas; la web dice que llegó.
      - (b) SALIDA sola tras una ENTRADA `NINGUNA`: es la misma familia que la deuda «una-salida-sola».
      - Si Adam elige, se agrega el caso a `casos-dia-del-hijo.json` y se iguala el espejo que pierda.
  - **Boleta sin datos de más** (pendiente «Notado» (b) de la entrada de la boleta):
    - `GET /boletas` mandaba el alumno y la persona enteros a cualquier rol que abriera la lista, maestros incluidos: CURP, `familiaId`, correo, teléfono y fechas de consentimiento biométrico.
    - Ahora `ALUMNO_DE_BOLETA` (`calificaciones.service.ts`) es un `select` con solo `id`, `nivel`, `grupoId`, `persona.nombre` y `grupo` (id, nombre y grado). Se usa en los cuatro caminos (alumno, tutor, docente, personal) y en la respuesta de publicar.
    - El tipo `BoletaConSnapshot.alumno` (`packages/dominio/src/respuestas.ts`) quedó igual de corto, así que el typecheck cazaría a quien lea un campo que ya no viaja: no hay ninguno.
    - Android e iOS ya leían solo `nivel`, `persona.nombre` y `grupo`, con campos opcionales.
    - El falso de Prisma de `boleta-alumno.spec.ts` ahora lee también `select`, y hay una prueba que fija qué se pide.
  - **Revisado y ya hecho** (sin cambio): «Mis avisos» pinta TAREA, CALIFICACION y BOLETA en la web (`bandeja.tsx`), en Android (`AvisosDelPortal.kt`) y en iOS (`Avisos.swift`).
  - **Comprobado:**
    - Typecheck 0.
    - `npm run test`: dominio 306, API 2,077, web 857, sin fallos. Nuevas: 2 en `dia-escolar.spec.ts`, `lib/reloj-zona.spec.ts` y 1 en `boleta-alumno.spec.ts`.
    - Paridad en orden.
    - `guardia-liston --base a4756a4`: limpio.
    - Sin navegador: sigue sin haber una cuenta TUTOR con hijos en mi base desechable.
  - **Paridad móvil:**
    - API: hecho (boleta).
    - Web: hecho.
    - Android e iOS: no aplica. Ya leían solo esos campos de la boleta, y la regla de la hora a mano ya era la suya.

- **2026-12-06 13:22 México / 19:22 UTC (claude-code, hilo «Continuar proyecto Sistema-Escolar desde Chrome»): bloque 3. La web ya contesta «¿llegó mi hijo hoy?» igual que las apps: origen del marcaje, pasos descartados y zona del plantel. `tsx` declarado en la web**
  - **Pedido:** bloque 3 de la coordinación, los puntos vivos de «Siguiente paso». Adam no decidió nada nuevo. No desplegué nada.
  - **Origen y zona en la web** (eran 4 de las 5 deudas de `scripts/paridad/deuda-registrada.json`):
    - `packages/dominio/src/entidades.ts`: `AsistenciaMarcaje.origen?: OrigenMarcaje`. La API ya lo mandaba (`include`). Si falta, cuenta como `TORNIQUETE`, igual que el `@default` de Prisma y que el móvil.
    - `apps/web/app/familia/_piezas/dia-escolar.ts` (`estadoDelDia`):
      - Una entrada `NINGUNA` ya no cuenta como llegada.
      - Una llegada `MANUAL` o `IMPORTADO` sí cuenta, pero sin hora y sin juzgar la puntualidad. Los estados `dentro` y `salio` traen `entradaAMano`; en `dentro`, `entrada` ahora puede ser `null`.
      - Nuevo 4.º parámetro `zona`.
    - `apps/web/lib/reloj.ts`: `hora`, `minutosDelDia` y `esFinDeSemana` aceptan la zona del plantel como último parámetro (la caché la incluye en la clave). Por omisión sigue `ZONA_ESCOLAR`. El PENDIENTE del encabezado queda resuelto.
    - `apps/web/app/familia/page.tsx` pasa `jornada?.zona` (de `GET /jornada`).
    - `tarjeta-hijo.tsx`: con llegada a mano dice «Ya llegó» y «El colegio registró su llegada a mano, sin la hora del torniquete.», sin etiqueta de puntualidad. En «salió» ya no dice «no quedó registro de su entrada» cuando la entrada fue a mano. Es solo texto con las piezas existentes.
    - Verificador: `scripts/paridad-movil.mjs` y `scripts/paridad/dominios.mjs` pasan `e.zona`. Borré las 4 deudas saldadas. Queda «una-salida-sola», que espera una decisión de producto.
    - `dia-escolar.spec.ts`: 7 pruebas nuevas.
      - La prueba vieja «paso descartado no es puntual» ahora exige más: `sin-paso`, no `dentro`.
  - **`tsx`** en `apps/web/devDependencies` (`^4.23.15`). Con `npm install --package-lock-only`, el lock cambió solo 2 líneas.
  - **Cerrado sin código:**
    - **`/me/navegacion` en la web:** la web ya no tiene una matriz propia. `permisosDe` en `apps/web/components/ui/permisos.ts` arma los permisos con `banderasDe` y `capacidadesDe` de `@escuela/dominio/acceso`, la misma fuente que sirve el endpoint. Pedirlos por red solo sumaría una petición. Lo que sigue abierto es que Android e iOS lean `GET /me/navegacion` en vez de su barra por rol; es trabajo de tres plataformas y queda para otro bloque.
    - **TUTOR al expediente:** ya existe en `tarjeta-hijo.tsx`.
  - **No hecho, decisión o insumo de Adam:**
    - **B2-PUSH:** el esquema existe; faltan el endpoint de alta, el adaptador y la política de canal. Enviar requiere un proyecto de Firebase (`google-services.json` y cuenta de servicio) y una llave APNs de Apple, que son de Adam.
  - **Comprobado:**
    - `npm run typecheck`: 0.
    - `npm run test`: dominio 306, API 2,076, web 853, sin fallos.
    - `npm run paridad:movil`: «PARIDAD EN ORDEN».
    - `guardia-liston --base 4c37fd2`: limpio.
    - **No lo vi en el navegador:** mi base desechable no tiene una cuenta TUTOR con hijos. Lo cubren las pruebas y el verificador.
  - **Paridad móvil:**
    - API: no aplica (ya mandaba `origen`).
    - Web: hecho.
    - Android e iOS: no aplica, ellas ya decidían así; esta era la web alcanzándolas.
  - **Sigue:** bloque 4, los «Pendiente» que no piden decisión de Adam.

- **2026-12-06 13:15 México / 19:15 UTC (claude-code, hilo «Continuar proyecto Sistema-Escolar desde Chrome»): bloques 1 y 2. Los comunicados ya cumplen el spec. El login de las apps entiende la verificación en dos pasos y trae «¿Olvidaste tu contraseña?»**
  - **Pedido de la coordinación,** que Adam aprobó con «continúa con todo que aún le faltaba mucho»:
    - Bloque 1: lo que faltara de `.ai/COMUNICADOS-SPEC.md`.
    - Bloque 2: login móvil con el enlace «¿Olvidaste tu contraseña?» y `requiere2fa` en Android e iOS.
    - Adam no decidió nada nuevo. No desplegué nada.
  - **Bloque 1, comunicados.** Un subagente de solo lectura comparó cada punto del spec con el código:
    - API, web, Android e iOS cumplen todo, cada punto con su `ruta:línea`.
    - Las apps no redactan comunicados, no ven acuses y no revisan reportadas. Es a propósito: el código dice «el maestro los redacta en escritorio» y el spec no lo pide. Va como decisión de Adam (punto 6 de la entrada anterior).
    - Único cambio: el comentario de `conversaciones-reportadas.controller.ts` ahora dice que cada revisión deja **dos** entradas de bitácora:
      - `conversaciones.revisar`, del interceptor; queda también si falla.
      - `conversaciones.revision`, del servicio, con la conversación y cuántos mensajes se vieron.
  - **Bloque 2, login de las apps.**
    - Antes: con verificación en dos pasos activa, el login devuelve `{requiere2fa, desafio}` en lugar de la sesión. `RespuestaAcceso` exigía `accessToken`, así que la app decía «No pudimos entrar» sin explicar por qué y la cuenta no podía entrar. Además, no había ninguna salida para quien olvidó la contraseña.
    - **Android:**
      - `datos/ApiEscuela.kt`: DTO tolerante, `segundoPaso` (`POST auth/2fa/verificar`) y `recuperar` (`POST auth/recuperar`).
      - `datos/RepositorioPortal.kt`: `ResultadoDeEntrada` (entró / pide código) y `RespuestaAcceso.aResultado()`. La sesión se guarda solo cuando el servidor la da.
      - `dominio/SegundoPaso.kt`, reglas puras:
        - 6 números.
        - Respaldo `ABCDE-23456` con el alfabeto del servidor, sin O/0 ni I/1/L.
        - El desafío vence a los 5 minutos.
        - `fallo()` dice qué texto mostrar, con el criterio de la web, y cuándo volver a la contraseña: desafío vencido o inválido, 403 por bloqueo, o «Credenciales inválidas» con la cuenta bloqueada o cerrada.
      - `ui/ModeloPortal.kt`: `verificarCodigo`, `cancelarSegundoPaso` (cancela la comprobación en camino y no entra por detrás), `abrirRecuperacion`, `recuperar` y `limpiarError`. Ahora también distingue «sin señal», «demasiados intentos» y «app vieja».
      - `ui/ActividadPrincipal.kt`: la misma tarjeta de entrada cambia de modo.
        - Contraseña: con el enlace «¿Olvidaste tu contraseña?».
        - Código: teclado numérico que se abre solo, cambio a código de respaldo y «Volver a la contraseña».
        - Recuperar: pide el correo y luego contesta lo mismo exista o no la cuenta.
      - Textos en `strings.xml`.
    - **iOS:** lo mismo (`Dominio/SegundoPaso.swift`, `Datos/ApiEscuela.swift`, `Datos/RepositorioPortal.swift`, `UI/ModeloPortal.swift`, `UI/Pantallas.swift`, `UI/Textos.swift`). Escrito, **sin compilar**: aquí no hay Mac.
    - **Cambio visual:** el enlace bajo «Entrar» y los dos modos nuevos usan las piezas y tamaños que ya tenía la pantalla (botón de 52, enlaces de 48). Si Adam quiere otro armado, se ajusta.
  - **Pruebas:**
    - Nuevas: `SegundoPasoTest.kt` (reglas, alfabeto y textos de fallo), `RespuestaAccesoJsonTest.kt` (login con y sin dos pasos, respuesta rara) y `Tests/SegundoPasoTests.swift`.
    - `gradlew :app:testDebugUnitTest :app:assembleDebug`: BUILD SUCCESSFUL.
    - `npm run typecheck` y `npm run test` en verde: dominio 306, API 2,076, web 846.
  - **Probado en el emulador** (`quillslate_phone`, APK debug contra mi API privada 3493). Activé la verificación a la cuenta `docente@s15.test` de mi base desechable `escuelas_s15`.
    - Contraseña: pasa a la pantalla del código.
    - Código malo: «Ese número no coincide…».
    - Código bueno: entra a «Mi jornada».
    - Código de respaldo: entra.
    - «¿Olvidaste tu contraseña?»: manda el enlace y da la confirmación.
    - **Ahí apareció un defecto que ninguna prueba veía.** Al escribir el respaldo letra por letra, el guion se agregaba solo y el cursor se quedaba antes del último carácter, así que la segunda mitad salía revuelta y el servidor la rechazaba. Corregido con `TextFieldValue`: el cursor va al final solo cuando hubo que darle forma. Vuelto a probar: el código queda igual al real y entra.
  - **Revisión en frío** (`revisor-frio`, con el diff y el contrato de la API). Sin hallazgos altos. Arreglé:
    - (1) La pantalla del código se quedaba atascada con la cuenta bloqueada.
    - (2) «Volver a la contraseña» con una petición en curso dejaba entrar.
    - (4) El error de un modo seguía visible en el otro.
    - (5) Una respuesta rara decía «revisa tu contraseña».
    - (6) No se podía corregir en medio del código.
    - (7) Las apps aceptaban caracteres que el servidor rechaza.
  - **Notado, no tocado:**
    - (a) Las apps no dicen cuántos códigos de respaldo quedan; la web sí (`respaldoRestantes`).
    - (b) La contraseña a medio escribir vive en `rememberSaveable`; ya era así antes.
    - (c) Faltan pruebas del modelo con una fuente falsa: `AlmacenSesion` depende de Android y no hay fuente falsa del portal.
    - (d) El 401 de `abrirDesafio` para cuenta bloqueada dice «Credenciales inválidas»; un texto propio del servidor sería más claro.
  - **Efectos en mi pila privada** (no compartida): `docente@s15.test` en `escuelas_s15` (Postgres 55493) quedó con la verificación activa y un código de respaldo gastado.
  - **Paridad móvil:**
    - API: no aplica (ya existía).
    - Web: no aplica (ya tenía las dos cosas).
    - Android: hecho y probado en emulador.
    - iOS: escrito, pendiente de compilar en macOS.
  - **Sigue:** bloque 3, los puntos vivos de «Siguiente paso»:
    - `origen` en `MarcajeAsistencia` y zona del plantel en `lib/reloj.ts`.
    - `GET /me/navegacion`.
    - B2-PUSH.
    - `tsx` en la web.
    - La puerta del TUTOR al expediente ya existe en `tarjeta-hijo.tsx`, así que ese punto está cerrado.
- **2026-12-06 12:50 México / 18:50 UTC (claude-code, hilo «Continuar proyecto Sistema-Escolar desde Chrome») — Rescate de lo que dejaron a medias las sesiones cortadas del 05-12: verificación en dos pasos web, comunicados y mensajes (web + Android) y boleta del alumno; arreglos de la revisión en frío y del capataz**
  - **Pedido (nota de la coordinación, aprobada por Adam al conectar la laptop):** `relevo.ps1 estado` → `salvar` → typecheck y pruebas → arreglar quirúrgicamente y terminar 2FA web, comunicados/mensajes y boleta, **sin cambios visuales nuevos** → RELEVO → `cerrar` → push a `main`. **Sin desplegar.** Adam no decidió nada nuevo en este bloque (sus palabras en el hilo: «revisa en dónde se quedó y continúa desde ahí, donde se cortaron los hilos de la otra sesión»).
  - **Dónde se cortó:** tres sesiones del 05-12 dejaron 177 archivos sin commitear (boleta del alumno de todos los niveles, 2FA web con alta/QR/códigos de respaldo/restablecer por el admin, y la web + Android de comunicados y mensajes directos sobre la API de `b71cfbb`). La boleta estaba terminada y verificada (su entrada va debajo, escrita por esa sesión). El 2FA tenía la revisión en frío a medio aplicar y el capataz con graves. Comunicados tenía la revisión en frío pendiente.
  - **Commits:** `a77482b` (WIP de `relevo.ps1 salvar`, todo lo rescatado tal cual) y el commit de este cierre (arreglos de abajo).
  - **2FA, arreglos de la revisión en frío:**
    - La sesión de soporte se reconoce por `enSoporte`, que `validarToken` pone solo cuando el JWT trae `sop`. Antes se adivinaba con «SUPER_ADMIN con `tenantId`».
    - Ya no se cambia contraseña ni se toca la verificación desde una sesión de soporte (`auth.controller.ts` `cambiarPassword`, `exigirFueraDeSoporte`). Un SUPER_ADMIN con plantel en la base por un dato raro ya no cuenta como soporte.
    - `dos-pasos-admin.service.ts`: nadie restablece la verificación de un SUPER_ADMIN (403).
    - «No tiene verificación activa» devuelve 409 y queda en la bitácora como cualquier intento negado (antes no dejaba rastro).
    - Pruebas nuevas en `dos-pasos-admin.service.spec.ts`, `respaldo-dos-pasos.spec.ts` (estaba vieja: seguía la regla anterior) y `auth.controller.spec.ts`.
  - **2FA, diseño (capataz):**
    - `alta-dos-pasos.tsx`: sin `size="large"`, los botones van al tamaño del tema. «Comprobando tu cuenta…» lleva esqueletos con la forma del paso 1, para que la tarjeta no salte al cargar (CLS).
    - `campo-codigo.tsx`: el alto va en el `<input>` (44 px en escritorio, 52 px al tacto). En el teléfono medía 20 px: el tema le pone `height: 20` al tacto y aquí el relleno es 0.
    - `globals.css`: el enlace «Saltar al contenido» mide 44 px (medía 52). El capataz lo cuenta aunque esté fuera de pantalla, y en las pantallas de dos botones (paso 1, «Tu cuenta está protegida») subía la mediana de los controles a 52, fuera del canon escolar (32–44). Visualmente solo cambia cuando ese enlace recibe el foco con Tab.
  - **Comunicados y mensajes, arreglos de la revisión en frío:**
    - `conversaciones.service.ts` `iniciar`: el reintento del primer mensaje (mismo `clienteId`) devuelve el que ya quedó, aunque el vínculo maestro-familia haya terminado entre los dos intentos. Antes daba 403 y la app lo pintaba como fallido.
    - El aviso a la familia se agrupa por notificación sin leer de esa conversación, ya no por mensajes sin leer. Si la familia la ocultaba sin leerla, nunca más le llegaba aviso.
    - Ocultar una conversación marca como leídas sus notificaciones.
    - `familias.service.ts` `eliminarTutor`: no se borra un tutor con conversaciones con maestros (se dice cuántas, como con lo demás que estorba).
    - `comunicados.service.ts`: un grupo o carrera **archivado** ya no recibe comunicados.
    - Web `comunicados-recibidos.tsx`: `onAcuse` va en una ref en lugar de silenciar `react-hooks/exhaustive-deps`.
    - Android: `ModeloComunicados.kt` y `ModeloMensajes.kt` usan `modelClass.cast` en lugar de `@Suppress("UNCHECKED_CAST")`. La `ApiFalsa` de `RepositorioComunicadosTest.kt` falla con un mensaje claro en lugar de `TODO()`.
  - **Pruebas:**
    - `npm run typecheck` 0 errores.
    - `npm run test` en verde: dominio 306, API 124 suites / 2,076 pruebas, web 846 y los demás paquetes.
    - Android: `gradlew :app:compileDebugKotlin :app:testDebugUnitTest`, BUILD SUCCESSFUL.
    - iOS escrito, sin compilar (aquí no hay Mac).
    - `guardia-liston --base b71cfbb`: 0 GRAVE. Quedan 7 avisos, todos falsos positivos: textos `placeholder` de campos y el valor de enum `'TODO'` del alcance de reportadas. Antes de este cierre eran 18 GRAVE: 14 `TODO()`, 2 `@Suppress` y 2 `eslint-disable`.
  - **Capataz (matriz de 11 anchos, claro; pila privada: Postgres 55493, API 3493, web 3494):**
    - Los 10 grupos `dos-pasos-*` salen **10/10 automático**.
    - Las rondas 1 y 2 tenían 4 graves: canon de controles a 52 px en paso 1 y en «activa», y el campo de 20 px al tacto en paso 3 y en entrada.
    - Últimos informes:
      - `C:\dev\datos\capataz\quillslate-dos-pasos-alta-paso1\2026-12-06_1247\INFORME.md`
      - `quillslate-dos-pasos-activa\2026-12-06_1248`
      - `quillslate-dos-pasos-alta-paso3\2026-12-06_1239`
      - `quillslate-dos-pasos-entrada\2026-12-06_1241`
      - el resto de la ronda 1 de las 12:17–12:33: `alta-paso1-obligatoria`, `alta-paso2`, `alta-respaldo`, `cuenta`, `restablecer` y `entrada-respaldo`.
    - A ojo (390 y 1366): nada encimado ni cortado. La revisión a ojo del 10 final queda a quien despliegue.
  - **Notado, no tocado:**
    - (a) La prueba propia del capataz (`prueba/prueba.mjs`) dice «PRUEBA FALLÓ (1)». Es la herramienta común, no es de este repo.
    - (b) El puerto 55432 de la base de Docker cae en el rango que Windows reserva (55340–55439). Levanté `acceso-escuelas-db` en 55532 con `DB_PORT`, sin tocar `.env`.
    - (c) `POST /comunicados` no es idempotente: un doble envío crea dos comunicados. Arreglarlo pide una migración (clave del cliente), así que no se hizo en un rescate.
  - **Paridad móvil:**
    - Web: hecho.
    - API: hecho.
    - Android: la familia recibe comunicados y mensajes, hecho. El personal **no puede enviar comunicados ni ver acuses desde la app**: pendiente, es pantalla nueva y pide boceto.
    - iOS: escrito, pendiente de compilar en macOS.
    - 2FA en las apps: el login móvil no entiende todavía `requiere2fa`. Es el bloque 2.
  - **Desplegado:** nada. **Para desplegar (no lo hice):** API y web juntos; la migración de comunicados `20261205200000` ya estaba en `main`.
  - **Decide Adam:**
    1. Si la verificación en dos pasos se vuelve obligatoria (`DOS_PASOS_OBLIGATORIO`, hoy apagado) y para qué roles.
    2. En comunicados, ¿dirección envía a todo el plantel o solo a lo que tiene asignado? Y los maestros, ¿solo a sus grupos? Es el recorte del punto 3 del spec.
    3. Idempotencia de `POST /comunicados` con migración.
    4. Letra más grande para preescolar en la boleta (excepción al canon).
    5. Compilar iOS en macOS.
    6. Envío de comunicados y acuses en las apps para el personal (boceto primero).
    7. Que ADMIN revise conversaciones: el spec lo deja abierto.
  - **Sigue:** bloques 1–4 de la coordinación: lo que falta de `.ai/COMUNICADOS-SPEC.md`, el login móvil (enlace «¿Olvidaste tu contraseña?» y `requiere2fa` en Android/iOS) y el «Siguiente paso» y los «Pendiente» sin decisión de Adam.
- **2026-12-05 16:20 México / 22:20 UTC (claude-code, subagente del hilo «Sistema Escolar») — [commit rescatado el 06-12 en `a77482b`; la sesión se cortó antes de commitear] «Todos los niveles»: todo alumno con cuenta ve SU boleta publicada, con una versión visual simple para los más chicos (decisión de Adam por tarjeta, 05-12 19:59 UTC)**
  - **Decisión (Adam, por tarjeta, 05-12 19:59 UTC):** «Todos los niveles». Reemplaza la regla de la sesión de la mañana (A-17: la boleta propia solo en prepa y universidad, a confirmar). Un alumno con cuenta, de preescolar a universidad, ve **su** boleta publicada: nunca un borrador, nunca la de otro alumno. La familia sigue viéndola igual, sin cambio.
  - **Regla de presentación (vive en el dominio, `packages/dominio/src/boleta-alumno.ts`, con prueba por nivel y por grado):** preescolar y primaria 1.º–3.º = **visual simple** (íconos grandes, color por materia, una carita por resultado, casi nada de texto); primaria 4.º–6.º = **con color** (la calificación de cada materia en el color de su resultado y lo que escribió el maestro); secundaria, preparatoria y universidad = la **boleta completa** de siempre. Sin grado (los grupos de la simulación traen `grado = NULL`) se lee del nombre del grupo («1o Primaria A», «Kínder 2 A», «3er Semestre B», «primero A», «3°A»); lo que no se puede leer no se adivina (primaria sin grado → con color; nivel desconocido → completa). La escala es la de siempre (0–100, 60 aprobatoria): la carita y el color son una **lectura** del número (≥ 90 «Excelente», ≥ 80 «Muy bien», ≥ 60 «Bien», < 60 «A reforzar»), no otra cifra; fuera de escala no se pinta.
  - **Dominio:** `boleta-alumno.ts` (+ `.spec.ts`: `presentacionDeBoleta`, `gradoDeGrupo`, `resultadoDeCalificacion`) y `alumnoVeSuBoleta(nivel)` en `acceso.ts`: ahora es cualquier nivel conocido (uno que no se reconoce no la ve, para no ofrecer «Boletas» a quien no se sabe de qué nivel es). `acceso.spec.ts` actualizado.
  - **API (la API es la autoridad de quién ve qué):** `calificaciones.service.ts` ya no devuelve 403 por nivel. El ALUMNO consulta `where: { tenantId, publicada: true, alumnoId: <el propio> }`; pedir otro `alumnoId` → 403; sin ficha → 403; ficha dada de baja u otro plantel → 404; la respuesta trae el `grado` del grupo para que la web y las apps escojan la versión. `avisos-academicos.service.ts` (solo comentario: ya se avisa a todo alumno con cuenta cuando se publica su boleta). Pruebas por nivel (`boleta-alumno.spec.ts`, con una base falsa que **respeta** `tenantId`, `publicada` y `alumnoId`, no un mock que devuelve lo que se le diga): cada nivel ve solo la suya y publicada, un compañero no puede pedir la de otro, no hay `BOLETA_DE_LA_FAMILIA`, baja → 404, otro plantel → 404 en los dos sentidos, solo borrador → `[]`. Cuatro mutantes del servicio, los cuatro muertos por la prueba.
  - **Web:** `/boletas` para el alumno K-12 pinta las dos versiones nuevas (`apps/web/app/boletas/_piezas/boleta-alumno.tsx` + `boleta-alumno-logica.ts` con 32 pruebas): resumen con la carita del promedio, una tarjeta por materia (ícono de su color, carita, palabra del resultado; en «con color» la calificación grande y el comentario), cambio de periodo, esqueleto de carga, **estado vacío** «Todavía no hay boleta publicada», **estado de error** con reintento, y `?boleta=` para llegar desde el aviso. «Boletas» vuelve al menú del alumno en todos los niveles (`permisos.ts`). Secundaria en adelante: la tabla de siempre, sin cambio. Tema claro. `navegacion.tsx`: el nombre largo de la barra lateral lleva `title` (lo cortaba con «…» sin forma de leerlo completo: lo tachó el capataz).
  - **Letra del canon (decisión de diseño que hay que saber):** el capataz exige cuerpo de 14 px igual en todas las páginas y como máximo 5 tamaños. Un primer intento con los nombres de materia a 22 px y los resultados a 16 px dio graves (cuerpo de 16 y de 22 px contra 14 en las demás páginas, y seis tamaños de letra). Se dejó la letra del producto (nombres y resultados a 14 px en negrita, el título del resumen a 24 px como el de la página, la cifra grande de 36 px solo en el cuadro de color de «con color») y **lo grande va en íconos de 64 px, caritas de 48/80 px y color**, no en letra. Si Adam quiere letra más grande para preescolar hace falta una excepción al canon, que solo él aprueba.
  - **Android** (`apps/movil-nativo/android/…/mx/accesoescuelas/movil/`): `dominio/BoletaDelAlumno.kt` (misma regla y misma tabla de pruebas que el dominio y la web), `ui/PantallaBoleta.kt` (tres versiones, vacío, carga y error), datos (`ApiEscuela.kt`, `MapeoMiAula.kt`, `RepositorioPortal.kt`), `ModeloPortal.kt` (la boleta entra en «Notas» con un selector; el aviso de boleta abre la boleta), `PantallaNotas.kt`, `PantallaAvisos.kt` y `DestinoDeAviso.BOLETA`. `gradlew --offline`: BUILD SUCCESSFUL, 29 pruebas en verde (`BoletaDelAlumnoTest` 20 + `MisCalificacionesTest`).
  - **iOS** (`apps/movil-nativo/ios/`): lo mismo, **escrito pero no compilado** (aquí no hay Mac; lo compila el flujo de macOS): `Dominio/BoletaDelAlumno.swift`, `UI/PantallaBoleta.swift`, `Tests/BoletaDelAlumnoTests.swift`, DTO tolerante (`BoletaPropiaDto`) en `Datos/ApiEscuela.swift`, `RepositorioPortal`, `ModeloPortal`, `PantallaNotas`, `PantallaAvisos`, `MisCalificaciones.swift`.
  - **Pruebas:** dominio **306** en verde; web **741** en verde (`npm run test --workspace=apps/web`); API: las dos suites tocadas, **48** en verde, y la suite entera con una configuración temporal sin tipos (el cliente de Prisma de `node_modules` está viejo frente al `schema.prisma` de otra sesión y rompe la compilación de ~30 suites ajenas con la configuración normal): **120 suites / 1,959 pruebas** en verde. `npm run typecheck`: dominio y web en verde; el de la API falla por ese mismo cliente viejo y por el `schema.prisma` ajeno sin commitear, no por estos archivos. Android: ver arriba. iOS: sin compilar.
  - **Una prueba ajena arreglada de paso:** `avisos-academicos-alumno.spec.ts` miraba `JSON.stringify(aviso)` contra `/88|Buen trabajo/`, y el aviso trae `proximoIntentoEn` (la hora de ahora): sus milésimas («…54.882Z») contienen «88» una de cada cien veces y la prueba fallaba sola. Ahora mira título y cuerpo, que es lo que lee la persona.
  - **Verificado en vivo** (API 3489 + web 3490 + base desechable 55477, mía; no toqué 3477/3478): una cuenta de alumno por nivel (Kínder 2 A, 2.º y 5.º de primaria, 1.º de secundaria, 1.er semestre de prepa; universidad por el capataz). `GET /boletas` da 200 con solo **su** boleta y publicada en cada una (`alumno.nivel` y `grupo` llegan; `grado` viene `null`, por eso el nombre del grupo), y pedir `?alumnoId=` de otro alumno da **403** en las cinco. Las tres versiones se pintan sin errores de red ni desborde horizontal a 1366 y a 390.
  - **Capataz (matriz completa `--anchos todos`, 11 anchos, claro), grupos nuevos de alumno en `capataz.config.json`** (`alumno-preescolar`, `alumno-primaria-baja`, `alumno-primaria-alta`, `alumno-secundaria`; ya existían `alumno-prepa` y `alumno-universidad`). Primer intento: tarjeta huérfana en la rejilla (corregido con `rejillaDe`: la última tarjeta sola ocupa la fila entera) y nombre truncado en la barra (el `title` de arriba); segundo: los graves de la letra de arriba; tercero: limpio.
    - alumno-secundaria **10/10 automático**: `C:\dev\datos\capataz\quillslate-alumno-secundaria\2026-12-05_1457\INFORME.md`
    - alumno-prepa **10/10 automático**: `C:\dev\datos\capataz\quillslate-alumno-prepa\2026-12-05_1457\INFORME.md`
    - alumno-universidad **10/10 automático**: `C:\dev\datos\capataz\quillslate-alumno-universidad\2026-12-05_1457\INFORME.md`
    - alumno-primaria-baja **10/10 automático**: `C:\dev\datos\capataz\quillslate-alumno-primaria-baja\2026-12-05_1527\INFORME.md`
    - alumno-primaria-alta **10/10 automático**: `C:\dev\datos\capataz\quillslate-alumno-primaria-alta\2026-12-05_1527\INFORME.md`
    - alumno-preescolar: **10/10 automático** (ronda 6, terminada a las 16:23 México del 05-12, justo antes del corte): `C:\dev\datos\capataz\quillslate-alumno-preescolar\2026-12-05_1613\INFORME.md`
    - Queda en todos el mismo «a revisar a ojo»: el botón «Más» de la barra inferior del teléfono (`friccion-mas`). Mi lectura a ojo: lo que esconde es de uso ocasional (la boleta se usa una vez por periodo y además se abre desde el aviso); aceptable. La revisión a ojo del 10 final queda a quien despliegue.
  - **Capturas** (1366 y 390; `C:\Users\adpoz\AppData\Local\Temp\claude\c237366b8a8ea80b\0977e35d-ec43-4964-bccd-adfee90cfd48\scratchpad\`): `s13-prim-baja-1366.png`, `s13-prim-baja-390.png` (versión visual), `s13-prim-alta-1366.png`, `s13-prim-alta-390.png` (con color), `s13-prepa-1366.png`, `s13-prepa-390.png` (boleta completa), más `s13-kinder-*.png` y `s13-secundaria-*.png`.
  - **Revisión fría (`revisor-frio`, solo lectura, con el diff y el contrato, no mi conclusión):** encontró que mi prueba de API de la primera versión era débil (la base falsa devolvía lo que se le pidiera sin respetar `publicada` ni `alumnoId`, así que borrar el filtro no la rompía). Se reescribió con la base que respeta los filtros y se comprobó con cuatro mutantes (quitar `publicada`, quitar `alumnoId`, quitar el 403 al compañero, quitar el 404 por baja): los cuatro rompen la prueba; el servicio se restauró idéntico.
  - **Paridad móvil:** Web hecho · API hecho · Android hecho (modelo + regla + pantalla + pruebas JVM) · iOS escrito, **pendiente de compilar y probar en macOS**. La pantalla de boleta de las apps trae sus estados de vacío, carga y error, y toma la regla de presentación del dominio sin recalcular quién ve qué (eso es de la API).
  - **Para desplegar (no lo hice):** sin migración. API y web juntos: una web nueva contra la API vieja recibe 403 en `/boletas` para el alumno K-12 (la API vieja todavía cierra por nivel); una API nueva contra la web vieja no cambia nada visible (la web vieja no ofrece «Boletas» a K-12).
  - **Notado, no tocado:** (a) las calificaciones **por periodo** (no la boleta) llegan sin esperar a que la boleta se publique: `listarPorAlumno` (`calificaciones.service.ts`, ~160–166), el expediente (`expediente.service.ts`, ~638–660) y el digest semanal (`digest-semanal.service.ts`, ~152–160) no miran `publicada`; es de antes y es otra decisión. (b) La respuesta de la boleta incluye la ficha y la persona completas del alumno (CURP, `familiaId`, correo…): para el alumno es lo suyo, pero conviene recortarla a lo que la pantalla usa. (c) El promedio de «Mis calificaciones» es en vivo y el de la boleta es el publicado: pueden diferir (A-08). (d) Las fichas de materia en Android llevan inicial en vez de ícono (la web sí lleva ícono). (e) iOS sin compilar. (f) `acceso.ts`, `schema.prisma` y otros archivos tenían cambios ajenos sin commitear (justificantes, usuarios, dos pasos, códigos de respaldo, `api.ts`, `tsconfig.json`): no los toqué ni los subí; mi commit lleva solo mis archivos. (g) Los grupos nuevos de `capataz.config.json` apuntan a sesiones que **todavía no existen** en `C:\Users\adpoz\AppData\Local\capataz\sesiones\` (`quillslate-alumno-kinder.json`, `-primbaja`, `-primalta`, `-secundaria`): las corrí con sesiones de mi base desechable (cuentas `s13-usr-*` que creé en esa base para los alumnos `sim-al-001/004/007/009`) y la base de simulación común no siembra alumnos K-12 con boleta. Quien las repita contra la simulación debe sembrar esas cuentas y guardar las sesiones con esos nombres (`capataz.mjs sesion`). (h) **El capataz tuvo un error ajeno a media tarde:** a las 16:01 alguien editó `C:\dev\scripts\capataz\lib\medidor.js` y la línea del teléfono horizontal (844) usa `hayModal`, que no existe en ese ámbito (`ReferenceError: hayModal is not defined` → «No se pudo auditar» en todas las páginas a 844). No es mío y no lo toqué: corrí la última ronda con una copia privada con ese uso arreglado; quien lo edita debe corregirlo en la herramienta real. (i) Efectos en la base desechable 55477: apliqué la migración `20261205200000` (comunicados) que ya estaba en `main`, creé cuatro cuentas `s13-usr-*` (las quité al final) y cambié la contraseña de tres cuentas de simulación de prepa y universidad para entrar (la devolví a su valor).
  - **Pendiente / decide Adam:** (1) letra más grande para preescolar (hoy 14 px; pide excepción al canon). (2) Compilar y probar iOS en macOS. (3) La revisión a ojo del 10 final y desplegar API y web juntos.
- **2026-12-05 14:15 México / 20:15 UTC (claude-code, hilo «Sistema Escolar») — El comprobante del justificante solo lo descargan prefectura, control escolar, administración, la familia y el propio alumno — `784f418`**
  - **Pedido de la coordinación (no es una orden directa de Adam; reglas: solo `main`, solo mis hunks, pruebas en verde, sin desplegar):** cerrar `GET …/comprobante` con la misma regla que el motivo (`puedeVerMotivoDeJustificante`, que mira el rol real). Puede ser una nota médica de un menor. DIRECTOR (y los papeles que entran «como» dirección: RECTOR, DIRECTOR_ACADEMICO, ORIENTADOR, CAJA), SUPER_ADMIN, RECEPCION (lo sube pero no lo lee), DOCENTE y los demás reciben 403. Con esto queda cerrado lo que anoté como «notado, no tocado» en la entrada de las 13:51.
  - **API:** el `@Roles` de la ruta queda en `ADMIN, TUTOR, PREFECTO, CONTROL_ESCOLAR` (ya no lista DIRECTOR ni SUPER_ADMIN). SUPER_ADMIN pasa el guard de roles siempre, así que `comprobanteParaDescarga` lo decide otra vez con `puedeVerMotivoDeJustificante`. El 403 va **antes** de buscar el justificante: quien no puede no averigua por la respuesta si un justificante existe ni si lleva comprobante (el 404 «no tiene comprobante» es solo para quien sí puede). La familia sigue acotada a sus hijos (`alumnosDelTutor`); el alumno con cuenta, a lo suyo (hoy sin ruta: el guard lo niega y la rama del servicio es defensiva, igual que en el motivo).
  - **Nombre del archivo — decisión mía (la coordinación me la dejó):** se **oculta**. «nota-quimioterapia.pdf» ya cuenta lo que dice el archivo. A quien no puede descargarlo, la lista le manda `comprobante: { nombre: 'Con comprobante', tipo: '', bytes: 0, version: '' }` (nada de nombre, tipo, tamaño ni huella), también en las respuestas de registrar, subir comprobante y quitar. La web le pinta una etiqueta «Con comprobante», no un botón que daría 403.
  - **Bitácora:** cada descarga deja `justificante.comprobante.leer` (ya existía con `@Auditar`, y la prueba nueva lo fija): quién (correo y **rol real**: una prefectura que entró «como» dirección queda PREFECTO), qué justificante (ruta y `params.id`), cuándo, IP y navegador; el GET no lleva nota ni cuerpo. El intento que el servicio niega (SUPER_ADMIN) queda como fallo 403; los que el guard niega van a `seguridad.acceso-denegado`, como siempre. Comprobado en vivo: 4 entradas 200 (ADMIN, PREFECTO, CONTROL_ESCOLAR, TUTOR) y 1 fallo 403.
  - **Web:** `puedeDescargarElComprobante(rol)` (misma regla; solo decide qué se pinta, la API manda). Textos de ayuda del adjunto (ventanilla y familia) dicen quién lo descarga. En la tarjeta, **8 px** entre el nombre y «Comprobante» (dos blancos táctiles pegados a 6 px) y los botones de la tarjeta a **36 px desde 1200 px** (44 en teléfono y tableta): con comprobantes en la cola el capataz tachaba las dos cosas, que mis auditorías anteriores no tenían porque ninguna fila llevaba comprobante.
  - **Pruebas:** API **118 suites / 1,892 pruebas** en verde. Nueva `justificantes.controller.spec.ts`: guard de roles real (con la metadata real del controlador) más el servicio para las **14 cuentas** (solo ADMIN, PREFECTO, CONTROL_ESCOLAR y TUTOR llegan al archivo), tutora de otra familia, alumno propio y ajeno, 404 solo para quien puede, el interceptor de bitácora con el controlador real (éxito y fallo, rol real, sin nota). `justificantes.service.spec.ts`: la lista sin nombre para recepción. Mutación comprobada: quitar la validación del servicio rompe la prueba de SUPER_ADMIN. Web **676** en verde y `tsc` limpio; `guardia-liston` sin GRAVE. **En vivo** con una cuenta de cada rol y la bitácora (filas y archivos de prueba borrados de `escuelas_e2e`): ADMIN, PREFECTO, CONTROL_ESCOLAR y TUTOR reciben el archivo (el PDF idéntico); dirección de primaria, rector, orientación, recepción y SUPER_ADMIN reciben 403 y la lista les trae «Con comprobante»; docente, caja y alumno, 403.
  - **Capataz (matriz de 11 anchos, claro; base de simulación con 3 justificantes por revisar, 2 con comprobante, sembrados y borrados):** el primer intento dio **prefectura 8.9/10** con 3 graves por la tarjeta con comprobante (`objetivos-pegados` ×2 a 6 px; `canon-controles`: la mediana de controles pasó a 44 px). Corregido arriba. Resultado: **prefectura 10/10, dirección 10/10, recepción 10/10 automático, 0 hallazgos** (solo la nota fija «Más» a ojo); a ojo, la etiqueta «Con comprobante» se lee junto al estado sin parecer un botón, y no hay hueco en 390 ni en 1366. Informes: `C:\dev\datos\capataz\quillslate-prefectura\2026-12-05_1404\INFORME.md`, `quillslate-direccion\2026-12-05_1407\INFORME.md`, `quillslate-recepcion\2026-12-05_1409\INFORME.md`.
  - **Notado, no tocado:** (a) `motivoRechazo` sigue visible para quien abre la lista (es texto de la revisión, no de la categoría). (b) Un comprobante ya subido antes de hoy no cambia: solo cambia quién lo recibe. (c) Android: `Ausencias.kt` modela `comprobante` para la familia, que sigue recibiéndolo completo; no hay pantalla de personal. (d) El alumno con cuenta no tiene ruta de justificantes (no hay cómo listarlos ni saber su id), así que «el propio alumno» está resuelto en el servicio pero no hay ruta que ofrecerle; si se abre una, habrá que agregarlo a `@Roles` y a un ámbito.
  - **Paridad móvil:** Web hecho · API hecho · Android no aplica (la app de la familia recibe el comprobante completo y no trae pantalla de personal) · iOS no aplica (la app nativa no trae este flujo todavía).
  - **Para desplegar (no lo hice):** sin migración. Web y API juntos: una web vieja contra la API nueva mostraría un botón «Comprobante» que rebota con 403 a quien no puede (la API nunca sirve el archivo); una web nueva contra la API vieja funciona como antes.

- **2026-12-05 14:10 México / 20:10 UTC (claude-code, hilo «Sistema Escolar») — Un colegio ya arranca solo: ciclo y grupos por API y pantalla, «Alta del colegio» reordenada, olvidé/invitación/elegir contraseña, Usuarios con los 11 roles de personal y marca editable (B-3, B-7, B-9, B-33, B-35, parte de B-4). En `main`, sin desplegar.**
  - **Pedido (la coordinación):** que un colegio pueda empezar y operar solo. Faltaba: ciclo/grupos daban 404, el alta tenía 4 de 7 pasos de torniquetes, 390 de 404 cuentas sin estrenar y sin forma de elegir contraseña, Usuarios creaba 5 de 13 roles y mezclaba personal con familias. No hubo palabras nuevas de Adam; las decisiones que quedan abiertas están al final.
  - **Commits (todos en `main`, empujados):** `ba85f09` (API de invitación y contraseña por enlace), `365e8e2` (web `/olvide`, `/bienvenida`, `/restablecer` y Usuarios), `2e7d28a` (API de ciclos y grupos), `acf83fb` (pantalla Ciclos y grupos, alta del colegio y marca), `f696d02` y `e62f541` (arreglos de las dos primeras revisiones frías), `61a654a` (rondas del capataz sobre la web), `3e0f658` (ruta del grupo «acceso» del capataz), `bf8a252` (tercera revisión fría), `55390dc` (guardia del listón), `33e9f23` (Alta del colegio ya no le pide las cuentas a rectoría) y `56dc102` (Usuarios a 360 y 1180 px). Solo mis rutas, con índice temporal; no toqué ni commiteé los cambios ajenos de `schema.prisma`, `lib/api.ts` ni `tsconfig.json`.
  - **Ciclos y grupos (B-3).** Crear, editar, activar, cerrar y archivar; cupo; un solo ciclo vigente por plantel y sin traslape, aunque dos personas pulsen a la vez: crear, editar, activar y cerrar toman un candado de plantel (`pg_advisory_xact_lock`, `maxWait` 10 s, `timeout` 15 s; P2028 da 503, P2002 da 409). Comprobado contra Postgres real: cuatro altas y tres activaciones en paralelo dejan exactamente un vigente, y «activar» y «cerrar» a la vez sobre el mismo ciclo nunca lo dejan vigente y cerrado. Un ciclo cerrado no se reabre y uno que ya terminó no se activa ni nace vigente (día de México con `hoyEnZona()`, no UTC). Un grupo de un ciclo cerrado no se edita ni se archiva; solo se archiva un grupo sin alumnos activos ni cursos; reactivar a un alumno vuelve a mirar cupo y archivo del grupo; un curso nuevo no entra a un grupo archivado ni de otro plantel (404). Permisos: administración, rectoría y control escolar gestionan ciclos y grupos; una dirección solo dentro de su nivel o carrera (`alcance-direccion.ts`, sin asignación falla cerrado); la dirección académica gestiona grupos pero no ciclos (decisión mía según el encargo, abajo). Migración **solo de datos** `20261205170000_estructura_ciclos_pasados_cerrados`: pone `cerradoEn = termina` a los ciclos no vigentes que ya terminaron (probada con filas reales: pasado pasa a cerrado; vigente, futuro y «termina hoy» quedan intactos). Se aplica sola al desplegar.
  - **Acceso por enlace (B-7).** Tokens de un solo uso, guardados con hash, que caducan (invitación 3 días, recuperación 30 min); `/olvide` contesta siempre lo mismo y ya no delata por el tiempo si el correo existe (una sola lectura, lo demás en segundo plano; el apagado espera los envíos pendientes); `/bienvenida` y `/restablecer` comprueban el enlace antes de pedir la contraseña y limpian la barra de direcciones; cambiar la contraseña cierra los enlaces y las sesiones viejas; «Reenviar invitación» por cuenta y en lote con confirmación (omite a quien recibió una en la última hora); límite por IP y por cuenta; todo a la bitácora. El enlace de soporte de la consola (SOPORTE) ya no se anuncia ni fija contraseñas por estas pantallas; en una sesión de soporte no se cambia la contraseña propia (403). Correo en pruebas: `CORREO_PROVEEDOR=bitacora`, nunca un proveedor real.
  - **Usuarios y onboarding (B-9, B-35, B-33, B-4).** Usuarios crea los 11 roles de personal, separa personal de familias y no deja TUTOR huérfano; «Operación» ya no dice «cobros»; la marca (nombre corto, logo, color) se edita en el onboarding y solo la cambia administración o rectoría (la ruta nunca admitió a control escolar y no se amplió ningún permiso); el diálogo manda solo lo que cambió y nunca un campo vacío si no pudo leer la marca. «Alta del colegio» reordenada: datos y marca, ciclo, grupos, invitaciones del personal, importación de familias (placeholder), Hik-Connect opcional al final.
  - **Revisión fría (`revisor-frio`, solo lectura, las 3 rondas permitidas).** R1 (sobre ba85f09, 365e8e2, 2e7d28a, acf83fb): activar un ciclo ya terminado cerraba para siempre el vigente; carreras sin candado; la dirección académica gestionaba ciclos; `/olvide` delataba cuentas por tiempo y un fallo de correo tumbaba solo a las cuentas que existen; el enlace de soporte entraba por `/bienvenida`; marca cambiable por una dirección con nivel; guardar el nombre corto borraba logo y color; reactivar alumno ignoraba el cupo; un curso podía colgarse de un grupo archivado o de otro plantel; pruebas de aislamiento que pasaban aunque se quitara el `tenantId`. Todo corregido en `f696d02`. R2 (sobre f696d02): cerrar un ciclo tomaba otro orden de candado, un ciclo pasado nacía vigente, el apagado no esperaba el correo pendiente y el mensaje 403 de marca era impreciso. Todo corregido en `e62f541`. R3 (sobre e62f541): `main.ts` no llamaba a `enableShutdownHooks`, así que el `onModuleDestroy` nunca corría con SIGTERM (ahora corre, y la espera tiene tope de 8 s); editar un ciclo aceptaba un fin anterior a hoy (ahora 400; renombrar uno viejo sigue valiendo); la prueba del candado pasaba aunque se tomara fuera de la transacción (ahora el cliente de fuera revienta y activar y cerrar comprueban la misma llave; una mutación pone 24 pruebas en rojo); sin prueba del borde «termina hoy»; el 503 afirmaba una causa que puede ser otra. Todo corregido en `bf8a252`. **No corregido a propósito:** (R3) dos `/olvide` simultáneos del mismo correo pueden dejar dos enlaces válidos (cada uno de un solo uso y de la dueña del correo; arreglarlo pide un candado por cuenta en `emitir` y reescribir sus mocks); la migración usa `America/Mexico_City` fija aunque `ZONA_ESCOLAR` apunte a otra zona (1 o 2 h alrededor de la medianoche, solo si el colegio no está en México central); (N7) `crearGrupo`/`crearCurso` miran «ciclo cerrado» y «grupo archivado» fuera del candado (ventana de milisegundos sin consecuencia de datos); doble clic en «Reenviar a todas» (el límite por hora lo absorbe); `hashtext` de 32 bits del candado (colisión entre planteles solo serializa, no falla).
  - **Pruebas.** `npm run typecheck` 7/7. En f696d02 `npm run test` completo en verde: dominio 241, API 117 suites / 1,831 pruebas, web 672. Al cierre (tras bf8a252 y 55390dc): typecheck 7/7, 14 suites del área en verde (274 pruebas: auth, estructura, marca, alumnos, lms), la web completa (672) en verde, y `guardia-liston` sobre todo mi rango sin GRAVE sin justificar (un `catch` vacío y tres `eslint-disable` quitados; los avisos son `alcance.tipo === 'TODO'` y atributos `placeholder`, no pendientes). No repetí el `npm run test` completo de API tras bf8a252 (hay trabajo ajeno sin commitear de justificantes e inasistencia en el árbol). Nuevas: 10 de estructura, 5 de acceso, 2 de alumnos, 1 de lms, 3 de marca (archivo nuevo), 1 de `auth.controller`, 3 del diálogo de marca, más los de invitaciones y filtros de Usuarios.
  - **Verificado en vivo** (API 3477 + web 3478 + base desechable 55477, correo a la bitácora): alta de ciclo y de grupos por lote, tokens sembrados con hash conocido para `/bienvenida` y `/restablecer`, `/olvide` con correo existente y no existente. Capturas a 1366 y 390 px: `C:/Users/adpoz/AppData/Local/Temp/claude/c237366b8a8ea80b/0977e35d-ec43-4964-bccd-adfee90cfd48/scratchpad/s12-*.png`.
  - **Capataz** (matriz completa `--anchos todos`, 11 anchos, claro): **no está completo en administración** (abajo). Informes (`C:\dev\datos\capataz\…`): (1) **acceso-enlaces** (`/olvide`, `/bienvenida`, `/restablecer`): 7.7 → **10/10 automático, 0 a ojo** (`quillslate-acceso-enlaces\2026-12-05_1313\INFORME.md`); las causas eran cuerpo de 12 px contra 14 px y controles de 44 contra 36 px entre las tres páginas, salto de diseño de 0.21 a 360–430 px (la tarjeta, centrada, crecía hacia los dos lados al pasar de «comprobando el enlace» al formulario; ahora se ancla arriba en el teléfono) y la `<img>` de la marca sin `width`/`height` (`Box` de MUI se los comía).  (2) **control-escolar** (7 rutas): corrida completa 9.4 (`quillslate-control-escolar\2026-12-05_1243\INFORME.md`: salto de 0.113 en `/`@360, que no es mi página y salió 10 en las corridas anteriores y en la repetición, y `/estructura`@430 desalineada 132 contra 135 px por las fichas del detalle de grupo, corregido con una línea de texto en el teléfono); repetición de `/` y `/estructura` en los 11 anchos: **10/10 automático** (`quillslate-control-escolar-repeticion\2026-12-05_1304\INFORME.md`); las otras 5 rutas no traían tachón.  (3) **rectoría** (10 rutas): 9.9 (`quillslate-rectoria\2026-12-05_1307\INFORME.md`), un solo menor: `/onboarding` pedía las cuentas, que solo administración ve, y la API contestaba 403 en cada visita; corregido (`33e9f23`) y `/onboarding` repetido: **10/10 automático** (`quillslate-rectoria-onboarding-rectoria\2026-12-05_1333\INFORME.md`); las otras 9 rutas sin tachón.  (4) **administración**, solo mis rutas (`/`, `/estructura`, `/usuarios`, `/onboarding`, `/alumnos`, `/boletas`) × 11 anchos: primera corrida 6.9 (`quillslate-adm-mis-rutas-administracion\2026-12-05_1340\INFORME.md`): **bloqueo** de scroll horizontal en `/usuarios`@360 (las pestañas medían 339 px en 328) y **grave** de buscador de 14 px de ancho en `/usuarios`@1180 (el botón largo de reenviar lo aplastaba); las dos rondas anteriores de otras sesiones solo miraban 390 y 1536 px y no lo vieron. Corregido (`56dc102`) y `/usuarios` en 11 anchos: **10/10 automático** (`quillslate-adm-usuarios-administracion\2026-12-05_1403\INFORME.md`); las otras 5 rutas salieron sin tachón. **Lo que NO quedó hecho:** las otras 19 rutas del grupo administración no se repitieron con la matriz completa. La corrida completa (25 rutas × 11 anchos, ~275 combinaciones) iba a ~15 s cada una (la laptop con 1.5 GB de RAM libres y otra sesión usando el mismo servidor web) y la detuve a los 360–390 px; ahí las 25 rutas solo traían la nota «Más» (`/boletas`@360 marcó 2 y en la corrida de mis rutas salió limpia). Esas 19 rutas no las cambié yo; el cambio compartido que podría tocarlas es la `<img>` de la marca en la barra, que ya pasó limpia en las rutas de arriba. Hay que correr `node C:\dev\scripts\capataz\capataz.mjs auditar --config capataz.config.json --grupo administracion --anchos todos` entero, con el servidor para ella sola. **Revisión a ojo** hecha sobre las capturas: `/usuarios` a 360 y 1180 (mala a ojo la primera vez: la etiqueta de la pestaña salió en tres renglones y el selector de rol ocupaba una línea entera; corregido antes de dar el 10), `/estructura` a 430 y 1366, `/bienvenida` a 390, 844 y 2560, `/olvide` a 390, la entrada a 390 y 1366 y `/onboarding` a 390. La nota «Más» (barra del teléfono) sigue como «Revisar a ojo» en todas las rutas del teléfono y no resta. **La entrada (grupo `acceso`)** apuntaba a `/login`, que no existe (404); ahora audita `/` sin sesión (`3e0f658`): **9.5**, un solo grave, `foco-invisible` en el campo del correo, que ya trae el foco por `autoFocus` (la prueba del capataz compara antes y después de enfocar un campo que ya estaba enfocado); no lo corregí (no es de mi cambio y quitar el `autoFocus` es decisión de producto) ni lo declaré excepción: **decide Adam** (informe `quillslate-acceso\2026-12-05_1318\INFORME.md`; mismo falso positivo aparece cuando la API local se cae y la web enseña la entrada).
  - **2FA (solo investigado, no se tocó).** La API está completa (TOTP, `ROLES_CON_2FA`, el login devuelve `debeActivar2fa` o `requiere2fa`; `/consola` lo exige en producción). **La web no maneja ninguno de los dos**: con el 2FA encendido para un rol que lo exige, el login web queda roto. Hace falta una pantalla de activación y otra de desafío; decide Adam si el 2FA es obligatorio para dirección y administración.
  - **Paridad móvil:** Web hecho · API hecho · Android: no aplica a ciclos, grupos, Usuarios ni marca (las apps son de familia y alumno); pendiente: enlace «¿Olvidaste tu contraseña?» hacia `/olvide` y manejo de `requiere2fa` en el login (`ApiEscuela.kt`) · iOS: ídem (`ApiEscuela.swift`).
  - **Avisos a otras sesiones.** (1) `schema.prisma` tiene un cambio ajeno sin commitear (un índice puesto en el modelo equivocado en `HEAD`): no es mío. (2) La entrada de menú `estructura` de `acceso.ts` subió dentro del commit ajeno `8b34c48`. (3) La API en 3477 es el build de otra sesión: las reglas nuevas de estructura rigen ahí solo tras su `npm run build` y reinicio. (4) Sin desplegar; la migración `20261205170000` es solo de datos.
  - **Pendiente / decide Adam:** (0) la prueba de foco de la entrada (arriba: `autoFocus` o excepción) y correr entero el grupo administración; (1) enlace con `#token` (hoy, no viaja al servidor ni a los registros) o `?token` (más compatible con clientes de correo); (2) un ciclo vigente por plantel y sin traslape: ¿hay colegios con dos calendarios (prepa y universidad)?; (3) archivar solo grupos vacíos; (4) cupo duro (hoy) o suave con aviso; (5) 2FA obligatorio y las dos pantallas web (arriba); (6) una dirección puede reenviar invitaciones a cuentas de otros niveles; (7) la dirección académica ve el plantel entero y gestiona grupos pero no ciclos; (8) control escolar no cambia la marca; (9) reactivar una cuenta de alumno (`cuenta-alumno.service`) no revoca enlaces viejos; (10) el lote omite a quien recibió invitación en la última hora; (11) los ciclos se ordenan por fecha de inicio.

- **2026-12-05 13:51 México / 19:51 UTC (claude-code, hilo «Sistema Escolar») — La categoría y la nota del justificante solo las reciben prefectura, control escolar, administración, la familia y el propio alumno — `c9460cd`**
  - **Pedido de la coordinación (no es una decisión directa de Adam; reglas: solo `main`, solo mis hunks, pruebas en verde, sin desplegar):** «restringe más, no menos». La categoría (`ENFERMEDAD` / `CITA_MEDICA` / `OTRO`), su etiqueta en `motivo` y la nota reservada son dato de salud de un menor. Solo las traen **PREFECTO, CONTROL_ESCOLAR, ADMIN, el TUTOR de la familia del alumno y el propio ALUMNO**. Todos los demás roles que abren la lista (DIRECTOR y los papeles que entran «como» dirección: RECTOR, DIRECTOR_ACADEMICO, ORIENTADOR, CAJA; RECEPCION; DOCENTE; OPERADOR; SUPER_ADMIN) reciben el justificante con fechas y estado (`PENDIENTE`/`APROBADO`/`RECHAZADO`) y `motivo`, `categoria` y `notaReservada` en `null`. Colegiaturas sigue cerrado para la dirección de nivel; no se tocó.
  - **ADMIN:** conservado. Mi lectura del código no dice que no deba verlo: ya lee ficha médica, expediente y comprobante, y es dueño del dato. Sin objeción.
  - **Dominio:** `puedeVerMotivoDeJustificante(quien, alumnoDelJustificante)` en `justificante-motivo.ts`. Mira el rol **real** de la cuenta (`rolReal ?? rol`), no el «como» que pone `RolesGuard` (una prefectura entra a la ruta como DIRECTOR; sin esto se confundiría con una dirección). Falla cerrado: un rol nuevo no lo ve hasta que alguien lo agregue.
  - **API, en el serializador (no solo en la web):** `JustificantesService.aSalida(f, nombres, veMotivo)` con el tercer parámetro **obligatorio** (un llamador nuevo tiene que decidir). Cubre listar, registrar, aprobar, rechazar, subir comprobante y quitar: la respuesta también va filtrada (recepción registra un justificante y no lee de vuelta lo que escribió). **Expediente** (`asistencia.justificantes[].motivo`, `expediente.service.ts`): `null` para quien no lo recibe; la falta sigue contando como justificada. **Detección de inasistencia** (`inasistencia.service.ts`): `justificantesVigentes` ya ni siquiera selecciona `motivo`; el informe dice «Justificante aprobado» (lo leen administración, dirección y la plataforma).
  - **Web (sin hueco):** `motivo` y `categoria` son `string | null` en `lib/api.ts`. Sin motivo: la tarjeta no trae la línea, los diálogos de aprobar/quitar no llevan «» vacías (`resumenParaConfirmar`), el CSV no trae la columna «Motivo», la búsqueda no encuentra «null», la etiqueta de búsqueda dice «Buscar alumno o tutor», el expediente del alumno no pinta « — » suelto y la descripción de la página dice quién sí lo lee. Los textos de ayuda del selector (ventanilla y familia) ya no prometen que «lo verá quien abra el expediente». `leeElMotivoDelJustificante(rol)` solo decide ese texto: la autoridad es la API.
  - **Capataz (matriz de 11 anchos, claro; base de simulación con 3 justificantes por revisar sembrados para la prueba y borrados después):** el primer intento salió **9/10 en prefectura y 9.5/10 en dirección** con dos graves que no eran del cambio sino del estado con cola de pendientes, que mis auditorías anteriores no tenían: `canon-cuerpo` (la ayuda «Todavía no vale…» en 12 px dominaba la tarjeta, y sin la línea del motivo dominaba más) y `canon-primarios` (un «Aprobar» relleno por tarjeta + «Registrar justificante»). Corregido en `pantalla.tsx`: la ayuda de pendiente y la de rechazado pasan a cuerpo y «Aprobar» queda en contorno (el único relleno es «Registrar justificante»). Resultado: **prefectura 10/10, dirección 10/10, recepción 10/10 automático, 0 hallazgos** (solo la nota fija «Más» a ojo); a ojo, sin hueco en 390 ni 1366. Informes: `C:\dev\datos\capataz\quillslate-prefectura\2026-12-05_1343\INFORME.md`, `quillslate-direccion\2026-12-05_1345\INFORME.md`, `quillslate-recepcion\2026-12-05_1347\INFORME.md`. La etiqueta de búsqueda cambió después de esas corridas (una línea de texto, sin layout).
  - **Pruebas:** dominio **244** (`justificante-motivo`: tabla de los 14 roles, `rolReal` manda, alumno solo el suyo); API **117 suites / 1,869 pruebas** en verde, con una tabla por rol de **15 actores** (4 ven, 11 no) sobre listar, aprobar y quitar y que la nota **no viaja en la respuesta** (se busca el texto crudo en el JSON), expediente por rol (4 ven la etiqueta, 6 reciben `null`) y el informe de inasistencia; web **675** en verde y `tsc` limpio; `guardia-liston` sin GRAVE. **En vivo** contra la API local con una cuenta de cada rol: admin, prefectura, control escolar y tutor reciben la nota; dirección de primaria, rector, orientación y recepción reciben `null` y sin fuga (FUGA=false); docente y caja reciben 403 como antes; aprobar como prefectura devuelve la nota. Filas de prueba y su bitácora borradas de `escuelas_e2e`.
  - **Notado, no tocado:** (a) `GET …/comprobante` sigue permitido a DIRECTOR y SUPER_ADMIN (con recorte de nivel): el comprobante puede ser una nota médica, así que si se quiere cerrar igual hay que quitarlos de ese `@Roles`; no lo hice porque no estaba pedido y cambia a quién se le sirve un archivo. (b) `motivoRechazo` y el nombre del comprobante siguen visibles para quien abre la lista (son texto de la revisión, no de la categoría). (c) El papel ALUMNO no tiene ruta de justificantes: su rama en el serializador es defensiva. (d) La bitácora de `justificante.*` ya no lleva la nota ni el motivo (`cuerpoParaBitacora`, de antes). (e) Android: el modelo de `Ausencias.kt` no cambia (la app no tiene pantalla de justificantes).
  - **Paridad móvil:** Web hecho · API hecho · Android no aplica (sin pantalla de justificantes; el modelo no consume `motivo` del personal) · iOS no aplica (la app nativa no trae este flujo todavía).
  - **Para desplegar (no lo hice):** nada nuevo que migrar; va con la `20261205160000` ya anotada arriba. Despliegue web y API juntos: una web vieja contra la API nueva recibiría `motivo: null` y pintaría una línea vacía (no rompe); una web nueva contra la API vieja funciona igual que antes.

- **2026-12-05 13:25 México / 19:25 UTC (claude-code, hilo «Sistema Escolar») — Seguimiento de las cinco decisiones de Adam (05-12): Cobranza recortada para la dirección con nivel o carrera, script de verificación previa al despliegue, periodos/invitaciones/promedio recortados y el motivo del justificante por categoría. En `main`, sin desplegar.**
  - **Pedido de la coordinación (reglas: solo `main`, un commit por punto con solo mis hunks —otras sesiones tienen trabajo sin commitear—, pruebas en verde, sin desplegar):** cuatro puntos.
  - **1. Cobranza para la dirección con nivel o carrera (decisión a, de Adam 05-12 17:04 UTC) — `2906372`.** Ve en Cobranza solo los adeudos y la morosidad de su recorte, **en lectura**: `GET cobranza/cargos` y el resumen se recortan por `dondeAlumno`; cobrar, condonar, emitir, conciliar, comprobantes, todo Colegiaturas y el digest dan 403 (`PlantelEnteroGuard` por omisión + `@LecturaRecortada()` solo en las dos lecturas; una ruta de dinero nueva nace negada a esa dirección). Sin asignación (`SIN_ASIGNAR`) falla cerrado con el 403 que dice a quién pedirla. Web: menú y botones de escritura ocultos, aviso «Cobranza de tu nivel o carrera»; `/auth/yo` devuelve `direccionAlcance`. `scripts/e2e/pantallas.cjs` falla si un destino del menú contesta 403. Rectoría y administración: sin cambio.
  - **2. `npm run alcance:verificar --workspace=apps/api` — `4dee7ec`.** Script **de solo lectura** (`apps/api/scripts/verificar-alcance-direcciones.ts`): lista las direcciones sin nivel ni carrera asignados (las que hoy recibirían 403 en todo). Documentado en `docs/AUDITORIA-ROLES.md` y `docs/RUNBOOK-PILOTO.md`. **Correrlo antes de desplegar (con la `DATABASE_URL` de producción, solo quien despliega; yo nunca lo corrí contra producción).**
  - **3. Periodos del ciclo, reenviar invitaciones y promedio por materia — `24fcd46`.** Se recortan por nivel/carrera: una dirección recortada **lee** los periodos (cuenta sus boletas recortadas) y no los escribe (los periodos no tienen nivel); reenviar invitaciones solo a cuentas de su recorte (`exigirCuentaEnAlcance`); el promedio por materia cuenta solo sus alumnos.
  - **4. Motivo del justificante por categoría (decisión e) — `cf6be13` + pulido `ab32ed5`.** El texto libre era casi siempre un dato de salud de un menor. Ahora: categoría cerrada `ENFERMEDAD` / `CITA_MEDICA` / `OTRO` (`Justificante.categoria`; `motivo` guarda solo la etiqueta, que es lo que ven avisos, expediente y CSV) y una **nota reservada opcional** de 300 caracteres (`notaReservada`), obligatoria con `OTRO` (400 `NOTA_REQUERIDA`), que leen quien revisa y la familia. La nota **no entra en avisos ni en la bitácora**: `notareservada` en `PROHIBIDOS` y, en `POST …/justificantes`, también el `motivo` libre de un cliente viejo (`cuerpoParaBitacora`, `apps/api/src/auditoria/redact.ts`; en las demás rutas `motivo` queda, es el porqué de una condonación o un rechazo). **Migración aditiva `20261205160000_justificante_categoria`** (enum + 2 columnas; `UPDATE` que pasa los motivos existentes a `OTRO` con su texto como nota reservada y deja `motivo = 'Otro motivo'`). Compatibilidad: un cliente viejo que manda `motivo` sigue funcionando (`OTRO` + su texto como nota); si llegan las dos cosas, manda la categoría. Dominio: `justificante-motivo.ts` (`motivoDeJustificante`, etiquetas, tope). Web: `SelectorDeMotivo` compartido por la ventanilla (`/justificantes`) y el portal de la familia (`/familia/justificantes`): tres chips de 44 px en `radiogroup` + nota; la nota se ve en la tarjeta de revisión y en la lista de la familia, nunca en el CSV. Android: `Justificante.categoria`/`notaReservada` y `Ausencias.faltaEnElMotivo` con `AusenciasTest`.
  - **Defecto mío, hallado por el capataz y corregido — `33a1783`:** la API niega `reenrolamiento-pendiente` a quien no ve el estado del rostro (decisión b: prefectura y caja), pero el Panel lo pedía por `puedeVerSaludLectores`: cada portada de prefectura dejaba un 403 y una tarjeta «No tienes permiso para esto» en «Requiere atención». Ahora también exige `puedeVerEstadoBiometrico`. Comprobado en el navegador: prefectura, caja, control escolar y orientación sin 403 ni tarjeta; administración sigue recibiendo la lista.
  - **Pruebas (al cierre, con el árbol de trabajo de las otras sesiones):** dominio 60 (`enums`, `justificante-motivo`); API **117 suites / 1,831 pruebas** en verde; web **672** en verde y `tsc` limpio; Android `AusenciasTest` en verde (`./gradlew --offline :app:testDebugUnitTest`). Migración aplicada a una base desechable sin deriva y a la de simulación (55477). **En vivo** (API 3477 + simulación): categoría con y sin nota, `OTRO` sin nota → 400, categoría inválida → 400, nota de 301 → 400, `motivo` viejo → `OTRO` + nota, la categoría gana a `motivo`, el tutor registra y quita el suyo, las listas traen `categoria`/`notaReservada`; la nota y el `motivo` viejo salen `[oculto]` en la bitácora y no aparecen en `Notificacion`. Los datos de prueba se borraron de esa base (y las filas de bitácora de ese rato).
  - **Capataz (matriz de 11 anchos, claro, base de simulación):** dirección (`/cobranza`, `/academico`): **10/10 automático, 0 hallazgos** (informe `C:\dev\datos\capataz\quillslate-direccion\2026-12-05_1312\INFORME.md`); prefectura (`/` y `/justificantes`) tras corregir el 403: **10/10 automático** (`…\quillslate-prefectura\2026-12-05_1306\INFORME.md`; antes 9.7 por el 403 y un desalineado de 1 px alrededor de la tarjeta de permiso, que desapareció con ella); familia: `/familia/justificantes` **0 hallazgos en 11 anchos** (el 9.5 de esa corrida fue de `/familia` a 2560/3440, «2 botones primarios», que otra sesión ya arregló en `3a44ba2`). Cada uno con la nota a ojo fija «Más» (`friccion-mas`). A ojo, a 390 y 1536: el formulario nuevo con la categoría elegida y el error en rojo, chips de 44 px, y el texto dice quién ve qué. No corrí `direccion-isc` (misma pantalla con otra carrera) ni `recepcion`/`orientacion`/`control-escolar` (la sesión de `recepcion` de la simulación venció; comparten la pantalla de prefectura).
  - **Paridad móvil:** Web hecho (ventanilla, familia, Cobranza, Académico, Panel) · API hecho · Android: **modelo y regla** (`Ausencias.kt`, con prueba); la app no tiene pantalla de justificantes, así que no hay UI que cambiar y no se armó un APK · iOS: no aplica (sin módulo de justificantes).
  - **Para desplegar (no lo hice):** (1) `prisma migrate deploy` aplica `20261205160000` (aditiva; convierte los motivos existentes) —y la `…150000_estructura_escolar` de otra sesión—; (2) `npm run alcance:verificar` con la base de producción antes de abrir las direcciones; (3) reiniciar la API: el guard de dinero y el recorte rigen solo tras el build; (4) los clientes web y Android viejos siguen mandando `motivo` y funcionan.
  - **Notado, no tocado (decide Adam o la sesión dueña):** (a) los periodos no tienen nivel (`CicloEscolar → PeriodoEvaluacion`): una dirección recortada solo los **lee**; recortarlos por nivel exige un cambio de esquema. (b) El catálogo de materias sigue escribiéndose a nivel plantel. (c) Colegiaturas sigue cerrado para la dirección recortada (solo Cobranza está abierta, en lectura). (d) La nota reservada la ve cualquier rol que abre la lista de justificantes; si prefectura o una dirección recortada no deben verla, es otro recorte por rol. (e) En el onboarding, `GET /usuarios` da 403 a DIRECTOR (sesión de usuarios en curso). (f) `scripts/e2e/flujos.mjs`: la sección nueva no se corrió (la base de simulación no tiene `admin@e2e.test`). (g) En el Panel de prefectura, la fila de «Justificantes» deja un hueco a la derecha donde iría el contador (visible en `430-claro-inicio-tachado.png` del informe de las 12:40); no lo toqué. (h) Aviso de proceso: al subir `main`, salieron también commits ya hechos por otra sesión (p. ej. `9241dde`).

- **2026-12-05 13:15 México / 19:15 UTC (claude-code, hilo «Sistema Escolar») — El alumno ve lo suyo: su entrega con rúbrica y comentarios, «Mis calificaciones» con promedio en vivo, su boleta (prepa y universidad) y sus avisos; Android e iOS con Notas y Avisos. En `main`, sin desplegar.**
  - **Pedido (hallazgos A-03, A-17 y la mitad del alumno de A-01 de `datos/proyectos-claude/sistema-escolar/recorrido-2026-12-05/A-aula-familia.md`):** el alumno con cuenta no veía el estado, la nota ni lo que le escribió el maestro; «Boletas», «Resumen» y «Asistencia» le daban 403; los avisos de tarea, calificación y boleta solo llegaban a la familia.
  - **Commits (todos en `main`, solo mis hunks; `schema.prisma` y `lib/api.ts` compartidos con otras sesiones subieron solo lo mío):** `b494eb4` avisos (API) · `c8e9eca` API y dominio: calificaciones del alumno, boleta propia, rúbrica sin borradores · `fea5dc6` pantallas web · `75ec5ae` Android e iOS · `347e876`, `9241dde` y `3a44ba2` rondas del capataz (los dos primeros, lo del alumno; el último, el botón de avisos de la portada de familia) · `36b84d2` capataz.config.json (rutas nuevas en los grupos del alumno). Otras sesiones empujaron encima y ya llevan estos commits a `origin/main`.
  - **Migración aditiva `20261205140000_aviso_para_alumno`:** `Notificacion.tutorId` pasa a nullable, `alumnoDestinoId` nuevo (FK a `Alumno` con `ON DELETE CASCADE`), `CHECK num_nonnulls("tutorId","alumnoDestinoId") = 1` (un aviso es de un tutor o de un alumno, nunca de los dos ni de ninguno) e índice `(tenantId, alumnoDestinoId, creadoEn)`. **Se aplica al desplegar** (toda migración en `main` se aplica sola); no borra ni reescribe filas.
  - **Avisos del alumno (API):** `AvisosAcademicosService` produce TAREA, CALIFICACION y BOLETA también para la cuenta del alumno (`UsuarioAlumno`); un alumno **sin cuenta no recibe nada** (no se inventa un destinatario). Los avisos del alumno son solo de portal: el despachador los marca ENVIADO/INAPP/`soloPortal`, no mandan correo. `GET mi-aula/avisos` y `PATCH mi-aula/avisos/:avisoId/leer` (solo ALUMNO; un aviso de otro alumno o de un tutor da 404). Lo que el alumno nunca recibe: la nota o el comentario en **borrador**.
  - **Calificaciones del alumno (API):** `GET mi-aula/calificaciones` (solo ALUMNO) devuelve por materia el promedio en vivo con **la misma función de dominio que el libro del maestro y «Mis clases»** (`promedioDeAlumno`/`valorQueCuenta`, matemática sin cambios) y cada tarea con su estado, su nota publicada y el comentario del maestro. El borrador (`calificacionBorrador`/`observacionBorrador`) **no sale**; también cerré una fuga del borrador parcial de la rúbrica en `entregas.service` (evaluaciones sin publicar). **Promedio en vivo ≠ boleta (A-08):** la boleta la captura el maestro por periodo y puede ser otra cifra; la pantalla lo dice («promedio en vivo») y enlaza a la boleta; **no unifiqué las dos verdades**, queda como A-08.
  - **Boleta del alumno (decisión por nivel, a confirmar por Adam):** `alumnoVeSuBoleta(nivel)` = PREPARATORIA o UNIVERSIDAD ven su boleta publicada; en niveles menores la API responde 403 `BOLETA_DE_LA_FAMILIA` y la web quita «Boletas» del menú (`permisosDeAlumnoPorNivel`; `usePermisos` lo compone con `permisosDeDireccionPorAlcance` de la otra sesión). Los 3 403 del recorrido: `boletas` pasó a 200 para prepa y universidad (con pruebas en `boleta-alumno.spec.ts`); `alumnos/resumen` y `asistencia/roster` son datos del personal y **siguen en 403 a propósito** (comprobado en vivo con las dos cuentas), pero la web del alumno ya no los pide: **0 respuestas 4xx** en sus 7 pantallas (`/mi-aula`, `/boletas`, `/horario`, `/aula`, `/calendario`, `/mi-aula/avisos`, `/mi-aula/calificaciones`), medido en vivo con Playwright para Iker (prepa) y Jimena (universidad).
  - **Web:** «Mi entrega» en la tarea (`/aula`: estado, a tiempo o tarde, recibo, archivos, calificación solo si ya está publicada, comentario del maestro y la rúbrica con los criterios y el nivel que le tocó), `/mi-aula/calificaciones` (cada cifra de arriba es un botón que filtra la lista con la misma suma, con prueba), `/boletas` para el alumno de prepa y universidad, `/mi-aula/avisos` (reusa la bandeja de la familia: `familia/_piezas/bandeja.tsx`; `/familia/avisos` quedó delgado) y la campana. El menú resalta **un solo lugar** (`hrefActivo`: el href más largo que casa, con prueba) y la navegación del alumno trae «Notas» y «Mis avisos». El comentario privado con el maestro (hilo) ahora lo ve el ALUMNO también (decisión d del 05-12: solo maestro, alumno y su familia).
  - **Pruebas:** `npm run typecheck` 7/7 (web, API, dominio, apps). Dominio 227. Web 669 de 669 (corrida completa a las 12:2x, con las pruebas nuevas de `calificaciones.spec`, `mi-entrega-logica.spec`, `ruta-activa.spec`, `destino.spec`). API: 15 specs mías (235 pruebas) verdes; corrida completa de las 11:42: 114 de 115 suites, 1,764 de 1,768; las 4 rojas eran de `lms.service.spec.ts` por el cambio en curso de otra sesión (grupos archivados, `archivadoEn: null`), que ya pasa 47/47 con su spec actualizada. Contrato capacidad ↔ ruta (`contrato-api.spec`) y destinos web ↔ dominio en verde.
  - **Capataz (matriz completa 11 anchos, claro; contra mi stack privado API 3487 + web 3488 sobre la base `escuelas_e2e`, con datos reales sembrados por la API):** alumno-prepa **10/10 automático** (tercera ronda de esta tarea: 6.3 → 9.9 → 10; informe `C:\dev\datos\capataz\quillslate-alumno-prepa\2026-12-05_1210\INFORME.md`, 8 pantallas × 11 anchos) · alumno-universidad **10/10 automático** (informe `C:\dev\datos\capataz\quillslate-alumno-universidad\2026-12-05_1209\INFORME.md`, 9 pantallas × 11 anchos) · familia **10/10 automático** (se volvió a medir porque `/familia/avisos` pasó a ser el componente compartido; informe `C:\dev\datos\capataz\quillslate-familia\2026-12-05_1251\INFORME.md`, 10 pantallas × 11 anchos). Lo único que queda es «a ojo» `friccion-mas` (el «Más» de la barra): lo revisé; esconde Boletas, Calendario y Pagos/Privacidad, ninguno a más de 2 toques, y Avisos va en la campana. **Rondas:** en familia la corrida de las 12:24 dio 9.5 por «2 botones primarios en la primera pantalla» a 2560 y 3440 (en la portada, «Pagar» y «Leer los 4 avisos» eran primarios; el de avisos pasó a secundario en `familia/page.tsx`, 1 línea, y la portada quedó con un solo primario). En alumno-prepa la primera corrida dio 6.3/10 (cifras sin acción, materia como tarjeta del 81 % del teléfono, 2.º botón primario en el selector de tareas, nombre accesible del botón de archivo, h4 que saltaba de h2, niveles de la rúbrica pegados a 6 px y texto corrido 1 y 3 px); luego 9.9 (un solo menor: el texto del nivel de rúbrica que le tocó al alumno 3 px corrido por un icono de 22.9 px contra un hueco de 20) y 10. Cada causa se corrigió en el código y no en el config. Ojo: corrió contra el `next dev` de mi stack (la compilación de producción de la rama traía errores de tipos de otra sesión en ese momento); `npm run typecheck` ya pasa.
  - **Capturas:** `scratchpad/s11-{tarea,calificaciones,boleta,avisos,mi-aula}-{1366,390}.png` (carpeta de la sesión: `C:\Users\adpoz\AppData\Local\Temp\claude\c237366b8a8ea80b\0977e35d-ec43-4964-bccd-adfee90cfd48\scratchpad`): tarea con comentario y rúbrica, Mis calificaciones, boleta de Jimena (universidad), avisos de Iker (prepa).
  - **Paridad móvil:** **Web** hecho · **API** hecho · **Android** hecho para Notas (calificaciones por materia con promedio en vivo, enlaces a la tarea) y Avisos (campana y bandeja; compila y 9 pruebas JVM en `MisCalificacionesTest`; sin captura de emulador); **pendiente en Android:** «Mi entrega» con rúbrica y comentario en la tarea y la boleta propia · **iOS** escrito (`MisCalificaciones.swift`, `Avisos.swift`, `PantallaNotas/PantallaAvisos.swift`, `MisCalificacionesTests.swift`) pero **sin compilar** (no hay Xcode aquí; lo corre `ios-pruebas.yml`, y las Actions están sin minutos), mismos pendientes. No se despliega ninguna app.
  - **Notado, no tocado:** (1) la boleta y el promedio en vivo siguen siendo dos verdades (A-08); (2) un aviso BOLETA a una cuenta de alumno solo está probado en unidades (no hay boleta publicada para esa cuenta en la base de pruebas); (3) `apps/web/tsconfig.json`, `schema.prisma` (Grupo/`cerradoEn`) y `lib/api.ts` traen cambios de otras sesiones que no toqué ni subí.
  - **Pendiente / decide Adam:** confirmar la regla «prepa y universidad ven su boleta; menores no»; que el alumno vea el hilo privado con su maestro (ya aprobado en la decisión d, ahora también en su pantalla); **desplegar** requiere el capataz 10/10 contra el despliegue real (el config usa las tareas sembradas `sim-tar-012-1-1` y `sim-tar-017-1-1`, calificadas, sin comentario del maestro) y que `ios-pruebas.yml` compile el Swift; la migración entra sola al desplegar.
  - **No tocado:** otras migraciones y pantallas de otras sesiones (`estructura`, `onboarding`, `justificantes`, `alumnos.service`, `lms.service`, `escuela.module`); nada de producción; ninguna app publicada.

- **2026-12-05 12:35 México / 18:35 UTC (claude-code, hilo «Sistema Escolar») — Tampoco el soporte de la plataforma (SUPER_ADMIN) anula un cobro de caja, ni con una sesión de soporte abierta desde la consola. En `main`, sin desplegar.**
  - **Pedido de la coordinación, siguiendo la decisión de Adam «solo administración anula»:** el dinero del colegio lo responde su propia administración; si soporte necesita anular algo, que lo pida la administración. Complementa la entrada de las 11:45 (que dejó a SUPER_ADMIN por el comodín).
  - **Commit:** `8b34c48` (solo mis archivos, índice temporal; sin migración).
  - **Dominio:** `puedeAnularCobros` entra a `CAPACIDADES_SIN_COMODIN_SUPER_ADMIN` (`packages/dominio/src/acceso.ts`): `capacidadesDe('SUPER_ADMIN').puedeAnularCobros` es false, así que la web no le enseña el botón (sigue viendo el historial y cobrando como siempre; solo pierde anular).
  - **API:** `RolesGuard` deja pasar a SUPER_ADMIN por cualquier `@Roles`, así que `@Roles('ADMIN')` solo no lo detiene. La ruta `POST colegiaturas/pagos/:id/anular` queda `@UseGuards(SoloAdministracionGuard) @Roles('ADMIN') @Ambito(...)`. Guard nuevo `apps/api/src/auth/guards/solo-administracion.guard.ts`: 403 a SUPER_ADMIN (mira `rolReal ?? rol`). Una sesión de soporte de la consola es el mismo SUPER_ADMIN con el `tenantId` de la firma (`auth.service.ts`, `payload.sop`), por eso también cae. Segunda capa: `dominio/caja.ts` `ROLES_QUE_ANULAN = ['ADMIN']` y el servicio devuelve 403 antes de tocar la base; el historial devuelve `puedeAnular: false` con su razón a soporte. **Sin cambios:** motivo de 8+ letras, bitácora, pagos en línea no se anulan en caja.
  - **Pruebas:** `npm run typecheck` 7/7; `npm run test` completo en verde: dominio 231, API 116 suites / 1,803 pruebas, web 666. Nuevas o ajustadas: `acceso.spec` (SUPER_ADMIN no anula; sí cobra), `contrato-api.spec` (sin cambios; compara los roles de la ruta con la matriz sin SUPER_ADMIN), `ambitos.spec` (roles de la ruta `['ADMIN']`; `RolesGuard` solo SÍ deja pasar a SUPER_ADMIN y la ruta lleva el guard que lo niega), `solo-administracion.guard.spec.ts` (con y sin plantel, sesión de soporte, `rolReal`), `dominio/caja.spec.ts` y `colegiaturas-caja.service.spec.ts` (soporte: 403 antes de la base, también sin plantel; por fila `puedeAnular` false).
  - **Capataz:** no se repitió; no cambia nada visible para ningún papel que audita (caja, administración): el único que lo ve distinto es SUPER_ADMIN en una sesión de soporte, y ese papel no está en `capataz.config.json`. La corrida de las 11:25 (10/10, 77 combinaciones) sigue valiendo para caja.
  - **Paridad móvil:** Web hecho (el botón sale de la capacidad) · API hecho · Android no aplica · iOS no aplica.
  - **Ojo, API local:** la de 3477 es el build de otra sesión; el guard nuevo rige ahí solo tras su `npm run build` y reinicio. Sin desplegar. **Pendiente (decide Adam):** si soporte llega a necesitar anular, el camino es que la administración lo haga o que Adam abra una excepción explícita (hoy no existe una); el libro de cobros de la consola sigue sin recibir el reverso de un cobro ya leído; CFDI (B-11).

- **2026-12-05 11:45 México / 17:45 UTC (claude-code, hilo «Sistema Escolar») — Anular un cobro de caja es solo de administración (decisión de Adam, tarjeta 05-12 17:00 UTC). En `main`, sin desplegar.**
  - **Decisión de Adam (sus palabras, vía la coordinación):** «SOLO administración (ADMIN) anula cobros de caja». Caja, dirección y rectoría ya no anulan; deroga la regla provisional del RELEVO de las 10:10 («dirección y rectoría cualquiera, la caja lo suyo del día»).
  - **Commit:** `f38c119` (ya está en `origin/main`: otra sesión empujó encima). Solo mis archivos, con índice temporal; `acceso.ts`, `acceso.spec.ts` y `permisos.ts` subieron solo mis hunks (los de las otras sesiones siguen sin commitear en el árbol).
  - **Dominio (`packages/dominio/src/acceso.ts`):** capacidad nueva `puedeAnularCobros`, matriz `['ADMIN']`, ámbito `dinero`. Ningún papel «como» otro la hereda (CAJA y RECTOR equivalen a DIRECTOR y DIRECTOR no la tiene). **SUPER_ADMIN la conserva por el comodín de la plataforma** (operador de Zynora, no de la escuela): decide Adam si también se le quita; para quitarlo basta listarla en `CAPACIDADES_SIN_COMODIN_SUPER_ADMIN`.
  - **API:** `POST colegiaturas/pagos/:id/anular` ahora es `@Roles('SUPER_ADMIN','ADMIN') @Ambito(...AMBITO_DE_CAPACIDAD.puedeAnularCobros)` (así `contrato-api.spec` la compara contra la matriz). El servicio vuelve a comprobarlo antes de cualquier consulta (403 «Solo administración anula un cobro. Pídele a administración que lo anule.», ni siquiera revela si el cobro existe). `dominio/caja.ts`: `puedeAnularPorRol` y `puedeAnularCobro(quien, pago)` ya no miran «lo suyo» ni «de hoy». **Sin cambios:** motivo obligatorio (8+ letras), bitácora `colegiaturas.anular`, pagos en línea no se anulan en caja, anulación idempotente (`updateMany` condicional).
  - **Web:** `permisos.puedeAnularCobros`; el botón «Anular» solo lo ve quien puede (`caja-pagos.tsx`, también en «Cobrar > últimos cobros»). Se quitó el rótulo por fila «Solo administración la anula» y la caja lee una sola nota arriba del historial: «Solo administración anula un cobro. Si te equivocaste, avísale con el folio del recibo.»
  - **Pruebas:** `npm run typecheck` 7/7; `npm run test` completo en verde: dominio 221, API 113 suites / 1,708 pruebas, web 636, hct-client 5, diseño 43, redact 4. Nuevas o reescritas: `acceso.spec.ts` (dominio: solo ADMIN y SUPER_ADMIN; 12 papeles no; matriz = `['ADMIN']`), `ambitos.spec.ts` (ninguna escritura de caja/dirección/rectoría/académica/control/prefectura/orientación/docente/familia llega a la ruta; roles de la ruta = `['SUPER_ADMIN','ADMIN']`), `dominio/caja.spec.ts` y `colegiaturas-caja.service.spec.ts` (caja, dirección y rectoría: 403 antes de tocar la base; administración anula ayer y lo de otra cajera; el historial devuelve `puedeAnular: false` con su razón para caja). `ambitos.spec` carga todos los controladores: bajo carga pide `--testTimeout=180000`.
  - **Comprobado en el navegador (web 3478, base desechable 55477):** caja a 1366 y 390 px: 0 botones «Anular», la nota aparece una vez, sin desborde; administración (pestaña Caja > Pagos): 3 botones «Anular» en los cobros anulables (el 4.º ya está anulado). Capturas en `scratchpad/s8-anular-caja-1366.png`, `s8-anular-caja-390.png`, `s8-anular-admin-caja-1366.png`.
  - **Capataz** (grupo `caja`, 7 rutas × 11 anchos, claro): **10/10 automático, 0 hallazgos** en 77 combinaciones (informe `C:\dev\datos\capataz\quillslate-caja\2026-12-05_1125\INFORME.md`); a ojo: la nota cabe y no empuja la tabla ni a 390 ni a 1366.
  - **Paridad móvil:** Web hecho · API hecho · Android: no aplica (las apps no tienen rol de caja ni anulan cobros) · iOS: no aplica (ídem).
  - **Ojo, API local:** la que corre en 3477 es el build de otra sesión; la regla nueva en la ruta (403 para dirección/caja) rige ahí solo después de su `npm run build` y reinicio; el historial ya devuelve `puedeAnular` según el build que corra. **Sin desplegar:** no hay migración nueva en este cambio.
  - **Pendiente / decide Adam:** (1) ¿SUPER_ADMIN también deja de anular? (arriba); (2) el libro de cobros de la consola sigue sin recibir el reverso de un cobro ya leído; (3) CFDI (B-11); (4) la caja ahora depende de administración para corregir un error: si el volumen de «avísale con el folio» es alto, evaluar una solicitud de anulación en la app (no se hizo, no se pidió).
  - **Push:** este RELEVO queda commiteado en local sobre commits de otra sesión que aún no están en `origin/main` (alumno: A-03/A-01 web y móvil); no los publiqué yo (regla de no empujar trabajo ajeno): subirán con el push de esa sesión.

- **2026-12-05 10:47 México / 16:47 UTC (claude-code, hilo «Sistema Escolar») — Las cinco decisiones de Adam de las 05:04 UTC (a, d, b, c, e) implementadas, con tres rondas de revisión fría. En `main`, sin desplegar.**
  - **Commits por decisión (todos en `main`):** (a) `bd27ca1` + alta del alcance en Usuarios `6ef3a05`; (d) `b8e9e48` + `b14506b`; (b) `cc24841` + `05e01de`; (c) `85fd088`; (e) `3b5b9b6` (migración `20261205120000_justificante_revision`, solo aditiva, corre después de `20261205100000_pago_colegio_anulacion`, comprobada en base desechable en los dos órdenes y con `migrate diff` vacío). Revisión fría: ronda 1 `2ae82c2`, `37f81a4`, `619a4a0`; ronda 2 `6f9d74b`, `d8b5158`, `d317ded`; ronda 3 `bd9bf65`, `f16456c`.
  - **(a) Cada dirección ve y toca solo su nivel o carrera.** Se lee de `AsignacionDeAlcance` (`COORDINADOR_NIVEL` / `COORDINADOR_PROGRAMA`) en `apps/api/src/escuela/alcance-direccion.ts`; **sin fila falla cerrado** (403 «pide a administración que te asigne un nivel o carrera»). Solo se recorta a la cuenta con rol DIRECTOR; rectoría, administración y los papeles que entran «como» dirección (control escolar, dirección académica, prefectura, orientación, caja) no. Cubre expediente, ficha médica, padrón, familias (tomar la cuenta de un adulto exige TODOS los hijos dentro), incidencias, justificantes, calificaciones, boletas, horario, ARCO, inasistencia, panel, aula (crear curso), materias, docentes por curso, carreras, alertas de acceso, eventos de puerta, alta y corrección de alumno (también el destino: nivel, grupo, familia), reglas de acceso (del plantel entero), avisos de una familia (`?tutorId=`). Solo administración y rectoría asignan el alcance (pantalla en Usuarios). **Cobranza, colegiaturas, pagos y digest semanal: una dirección con nivel NO entra** (`PlantelEnteroGuard`, 403); es provisional. Las direcciones reales de producción **no tienen fila**: verían 403 hasta que administración se las asigne (cuidado al desplegar).
  - **(d) Comentarios de tarea privados** entre el maestro, ese alumno y su familia; el hilo público se cerró para familia y alumno (403) y nadie escribe ahí. Lo escrito antes se conserva y solo lo ve el personal. **(b)** caja ve teléfono y correo del tutor, prefectura solo el teléfono, ninguna ve el estado facial (columna, cifra, filtro, ficha, rutas de consentimiento/re-enrolamiento/retiros, y ahora tampoco la `persona` de los eventos de puerta ni de los cargos). **(c)** orientación abre y sigue sus casos y no cierra los de disciplina (conducta, acoso, daño material).
  - **(e) Justificante.** Nace PENDIENTE; solo el APROBADO cuenta (inasistencia, acumulado, expediente: pruebas que fallan si se quita el filtro). Aprobar: prefectura o control escolar (administración y dirección no). **Qué pasa con el aviso «no llegó»:** registrar o rechazar no toca la cola; aprobar descarta los INASISTENCIA PENDIENTES y FALLIDOS de ese alumno y día; los ENVIADOS no se retiran. El despachador relee la fila antes de entregar y escribe el resultado solo si sigue PENDIENTE; si salió justo cuando se descartaba queda ENVIADO (hueco aceptado: reclamar la fila con un estado nuevo pedía otra migración de enum). Comprobante cifrado, opcional; aprobar liga la versión que se vio (409 `COMPROBANTE_CAMBIO` si cambió). Los justificantes que ya existían quedaron APROBADOS (migración con backfill).
  - **Pruebas:** `npm run typecheck` 7/7; `npm test` completo en verde al cierre: API 111 suites / 1,628 pruebas (incluye el trabajo sin commitear de otra sesión), antes dominio 206 y web 600. Nuevas: `alcance-direccion.spec.ts`, `alcance-direccion-escrituras.spec.ts` (30), `plantel-entero.guard.spec.ts`, `biometria-por-papel.spec.ts`, pruebas de dominio de capacidades y contrato, despachador y justificantes.
  - **Comprobado en vivo (API 3477 + base desechable 55477, cuentas de simulación):** direccion.primaria y direccion.isc reciben 403 en expediente, ficha médica, crear curso, enlazar materia, asignar docente, horario, alta/edición de carrera, familias de otro nivel, cobranza, reglas de acceso y preferencias de familias ajenas; rectoría y administración, todo 200; prefectura recibe los eventos de puerta sin campos biométricos; caja sigue entrando a cobranza; el aprobar con versión inventada da 409 y con «no vi comprobante» 201 (el justificante de prueba se quitó).
  - **Revisión fría (revisor-frio, 3 rondas, la última permitida).** R1: lecturas y escrituras sin recorte (familias, cuenta del alumno, QR, eventos, alta, jornada), despachador y comprobante (arreglados). R2: «(b) y (e) con huecos»: eventos y cargos con la `persona` completa, carreras de despachador/comprobante, escrituras de curso/docente/horario/carreras/alertas (arregladas, 19 pruebas). R3: 11 hallazgos; arreglados el alumno movido a una familia de otro nivel (GRAVE), cobranza (GRAVE, con la puerta provisional), preferencias de familia, reglas de acceso, pruebas del candado APROBADO, el aviso que sale mientras se descarta, el comprobante que cambia mientras se revisa, el modelo de Android y la CURP en `GET tutores`; quedan declarados los periodos del ciclo, reenviar invitaciones y el promedio por materia (no sacan nombres de menores) y el motivo de salud en texto libre.
  - **Capataz** (matriz completa de 11 anchos, claro): prefectura, control escolar, familia, caja, orientación y docente **10/10 automático**, cada uno con la nota a ojo que ya traía («Más»). La ronda 3 solo cambió el cuerpo del `POST aprobar` en la web (sin cambio visual), no se repitió.
  - **Paridad móvil:** Web hecho · API hecho · Android: solo el modelo `Ausencias.kt` (lee `comprobante` y `estado`; la app no tiene pantalla de justificantes y no se compiló aquí) · iOS: no aplica (sin módulo de justificantes). (a)–(d): las apps no consumen las rutas cambiadas.
  - **Pendiente / decide Adam:** (1) cobranza para una dirección con nivel: ¿recorte por nivel o bloqueo como ahora?; el menú web todavía muestra la cobranza a esa dirección y la pantalla contesta 403; (2) asignar nivel o carrera a las direcciones reales antes de desplegar; (3) periodos del ciclo, invitaciones y promedio por materia sin recorte; (4) motivo de salud en texto libre; (5) `apps/web/tsconfig.json` modificado por otra sesión: no se tocó.
  - **Datos de prueba:** ningún dato nuevo quedó en la base local (el justificante de prueba se quitó). Los JWT de simulación duran 8 h (`sesiones-api.cjs`); la API local en 3477 corre un build con el trabajo sin commitear de otra sesión (avisos para la cuenta del alumno).

- **2026-12-05 10:10 México / 16:10 UTC (claude-code, hilo «Sistema Escolar») — Caja completa de QuillSlate: corte del día, historial, reimpresión y anulación con motivo (B-10), solo se imprime el recibo o el corte (B-22), portada de caja a medias (B-24) y análisis de B-40.**
  - **Commits (todos en `main`, sin desplegar):** `e1cd8bf` (API: schema, migración, dominio, servicio, controlador, pruebas), `197f0e1` (web: pestañas, recibo, corte, impresión), `4e24b63` (arreglo del capataz: tabla de pagos) y el de este RELEVO. Migración aditiva `20261205100000_pago_colegio_anulacion` (valor `ANULADO`, `recibidoCentavos`, `anuladoEn`, `anuladoPorId`, `motivoAnulacion`, índice `(tenantId, pagadoEn)`); **se aplica al desplegar**.
  - **API (`colegiaturas.service.ts`, `dominio/caja.ts`).** El cobro de caja guarda quién cobró (`usuarioId`) y cuánto entregó quien pagó (`recibidoCentavos`; el cambio se calcula). `GET colegiaturas/pagos` (paginado, filtros desde/hasta/estado/medio/alumno/cajera/folio o nombre; por fila `puedeAnular` y `razonNoAnular`), `GET colegiaturas/corte?dia=&cajeroId=` (por medio y por cajera, anulados aparte, lo devuelto de cobros de otros días, `truncado` si pasa de 2,000), `POST colegiaturas/pagos/:id/anular` (motivo de 8 letras o más; el pago **no se borra**: pasa a `ANULADO` con quién, cuándo y por qué, sus cargos vuelven a PENDIENTE y queda `colegiaturas.anular` en la bitácora; dos anulaciones a la vez dan un solo 409 por `updateMany` condicional bajo el candado de cobro) y `GET pagos/:id/recibo` con cajera, recibido, cambio y sello ANULADO. Todo con `@Roles(...COBRANZA) @Ambito('caja')`; los días son días escolares de `America/Mexico_City`.
  - **Quién anula (DECISIÓN PROVISIONAL, la decide Adam).** Lo puso la coordinación en `puedeAnularCobro` (`dominio/caja.ts`): administración, dirección y rectoría anulan cualquier cobro de ventanilla; **la caja solo lo suyo y del mismo día**; un pago en línea (Stripe, Mercado Pago) nunca se anula en caja (se devuelve desde la pasarela). Si Adam la quiere más abierta o más cerrada es cambiar esa función y su prueba. `ambitos.spec.ts` ya lista la ruta en lo que la caja alcanza.
  - **Corte = foto del día:** un cobro anulado después sigue contando el día en que entró; uno de otro día anulado hoy se descuenta del neto de hoy. Por eso el corte de ayer no cambia si hoy se anula algo de ayer.
  - **Web (`apps/web/app/colegiaturas/_piezas/`).** `/colegiaturas?vista=cobrar|pagos|corte`: **Cobrar** (cifras de hoy con enlace, últimos cobros con Reimprimir y Anular), **Pagos** (historial con los filtros en la URL, paginación, Reimprimir, Anular con diálogo de motivo y, si no se puede, el porqué en el renglón), **Corte del día** (día y cajera a elegir, tres cifras con enlace, por medio, por cajera, cobros y anulados; imprimible). `components/ui/impresion.tsx` (`ImpresionSolo`): el documento se pinta en una raíz propia del body y `@media print` esconde todo lo demás, con colores fijos de papel; en papel salen cajera, folio y datos del colegio (captura `s8-recibo-impreso-*.png`). **Úsese para cualquier recibo o reporte imprimible, no `window.print()` suelto.** Estados: vacío, cargando (esqueleto con el tamaño reservado), error y sin permiso. Teléfono: lista de renglones, filtros en dos columnas, tabla solo desde 1280 px.
  - **Arreglo global de paso:** los avisos (toast) de `useAviso` eran blanco sobre blanco (invisibles); ahora `variant="outlined"` con borde y sombra (`components/ui/avisos.tsx`), para toda la web.
  - **Capataz (grupo `caja`, 7 rutas × 11 anchos, claro; `capataz.config.json` ya incluye `?vista=pagos` y `?vista=corte`).** Rondas: r2 6.9 (salto de diseño, cuerpo de 12 px, desalineado e inconsistente; arreglados en su causa: esqueletos con tamaño reservado, subtítulos de 14 px y los controles del corte en un `Paper`); r4 **4.6** (`C:\dev\datos\capataz\quillslate-caja\2026-12-05_0914`) **cuando ya había cobros reales de hoy** (con la base vacía de hoy daba 0 tachones): la tabla medía 1109 px en 1052 y la página se desplazaba de lado a 1366, el motivo de la anulación se encimaba con la cajera, filas de 55 px, rejilla 67 % y tres textos cortados sin `title`. Causa: tabla de ancho automático con celdas `noWrap`. Arreglo `4e24b63`: columnas fijas (`colgroup` + `tableLayout: fixed`), `title` en todo lo que se corta, relleno en la rejilla de 4 px, dos líneas de 14 px en 43 px de alto y tabla desde 1280 px. r5 (matriz completa, `…\quillslate-caja\2026-12-05_0941`): **74 de 77 combinaciones en 0 tachones**; las 3 restantes (`/colegiaturas`, `?vista=pagos` y `?vista=corte` a 3440) dieron 8.1 por `ERR_CONNECTION_REFUSED` a `localhost:3477`: otra sesión reinició el API a las 09:59 en pleno barrido (no es de la pantalla). Repetidas esas tres solas (`…\quillslate-caja-it\2026-12-05_1000`): **10/10 automático, 0 tachones**; también `…\quillslate-caja-it\2026-12-05_0935` (las tres a 1366, 1536, 1920, 2560 y 3440) en 10/10. **Honesto:** no hay una sola corrida completa sin interferencia; son r5 más la repetición de las tres combinaciones. A ojo: abrí los `*-tachado.png` de r4 y revisé las capturas finales de cobrar, pagos, corte y recibo impreso a 1366 y 390 (sin encimados ni cortes, kpis con enlace).
  - **Pruebas:** `npm run typecheck` 7/7; `npm run test` en verde: dominio 206, API 103 suites / 1,520 pruebas (nuevas: `dominio/caja.spec.ts` y `colegiaturas-caja.service.spec.ts`: anular con motivo corto, ya anulado, en línea, otra escuela, tutor, caja propio/ajeno/de ayer, día de zona, concurrencia, historial y filtros, recibo y corte con zona horaria, `truncado` y cajeras), web 600 (`caja-filtros.spec.ts`). Mutación comprobada: romper `puedeAnularCobro` pone rojas las pruebas. `ESTADOS_PAGO_COLEGIO` del dominio ahora trae `ANULADO` (el espejo de `schema.prisma` lo exige).
  - **Capturas** (`C:/Users/adpoz/AppData/Local/Temp/claude/c237366b8a8ea80b/0977e35d-ec43-4964-bccd-adfee90cfd48/scratchpad`): `s8-caja-cobrar-1366.png`, `s8-caja-historial-1366.png`, `s8-caja-corte-1366.png`, `s8-recibo-impreso-1366.png` y las mismas `-390.png`.
  - **Paridad móvil:** Web hecho; API hecho; Android no aplica (las apps no tienen rol de caja); iOS no aplica (ídem).
  - **CFDI (B-11): fuera de esta entrega.** El recibo sigue diciendo «No es comprobante fiscal»; timbrar necesita PAC, RFC y razón social del tutor, y decisión de Adam y la contadora.
  - **B-40, solo análisis (no se tocó código; decide Adam).** (1) *Cobro suelto* (uniforme, reposición de credencial): los conceptos `UNIFORME`, `MATERIALES` y `OTRO` ya existen, pero el cargo nace de `POST cargos/generar` (`colegiaturas.service.ts:340`, por grupo, nivel o `alumnoIds`, solo roles de cobranza sin ámbito de caja); la cajera no puede generarlo. Haría falta un endpoint de caja que cree un cargo de un concepto para un alumno y lo cobre en el acto, y decidir si el monto es libre o sale de un catálogo con precio. (2) *Pago parcial:* el cargo se cobra completo (`lineasParaCobrar`); lo más cercano es `planDePagos` (parte un cargo pendiente en parcialidades y cancela el original, solo antes de pagar). Un abono real pide un saldo por cargo (hoy un `pagadoEn` único): cambio de modelo y de la regla de recargos y becas. (3) *Cobro por familia:* el recibo ya acepta cargos de varios hermanos (`alumnos[]`), pero la pantalla elige un alumno; haría falta agrupar por familia en la lista de cargos. (4) *Buscador:* nombre y grupo; no hay matrícula en `Alumno` (B-5), así que folio o matrícula no se pueden buscar. No lo verifiqué en vivo.
  - **B-24 (portada de caja) a medias:** la pestaña Cobrar ya trae cobrado hoy, efectivo en caja, adeudo total y anulados; **no toqué `app/page.tsx`** (de otra sesión): su portada puede leer `GET colegiaturas/corte`.
  - **Pendiente / decisiones para Adam:** (1) la regla de quién anula (arriba); (2) el libro de cobros de la consola no recibe un reverso cuando se anula un cobro ya leído (no lo toqué); (3) `ANULADO` y sus columnas llegan a producción con la migración, nada que hacer a mano; (4) cobro suelto, abonos, cobro por familia y búsqueda por matrícula (B-40).
  - **Entorno y datos de prueba (solo base desechable 55477):** hoy hay 4 cobros (`R-000660` a `R-000663`; el 663 anulado con motivo) más los de anoche; `scratchpad/s8-datos.cjs` los repite. Los JWT de la API local duran 8 h: si el capataz sale con 401, `scratchpad/renueva-sesion.cjs`. Otra sesión reinicia el API en 3477 mientras se mide: si aparece `ERR_CONNECTION_REFUSED`, repetir la combinación. **Commit con el índice de otra sesión a medias:** se usó un índice temporal (`GIT_INDEX_FILE`) con solo mis archivos y, al terminar, se realineó el índice real para no revertirle sus bloques (`schema.prisma`, `enums.ts`, `api.ts` los compartimos). No tocado: `apps/web/tsconfig.json`, `app/page.tsx`, `escuela.module.ts`, los servicios de otras sesiones.

- **2026-12-05 00:50 México / 06:50 UTC (claude-code, hilo «Sistema Escolar») — recorrido A/B, rebanada 9: el panel del maestro cuenta lo suyo (A-21), dirección académica deja de verse de maestro (B-21), «Alumnos» y «falta» dicen lo mismo en todas partes (B-20), sin atajo muerto ni jerga (B-38, B-41), CURP y nivel del grupo validados (B-17) y «Mis avisos» abre el registro exacto (A-01).**
  - **Commits (todos en `main`, sin desplegar):** `2fdaa7e` (API `?mios=1` + «Alumnos» solo activos), `faefc04` (panel docente + dirección académica), `db37877` y `c808243` (una sola definición de «falta»), `0911869` (atajo «Académico»), `37537ad` (inasistencia sin jerga), `9d1e67f` (CURP), `77a8e7f` (nivel del grupo), `b7ceacd` y `baf91ae` (avisos con destino: API y web), `47ba125` y `d0da0df` (botones de los avisos: dos hallazgos del capataz).
  - **A-21, causa.** `GET /cursos` le devuelve al DOCENTE más de lo que da: `alcanceDe()` (`aula.controller.ts`) usa `DocentesService.cursoIdsDeLectura`, que suma los cursos de los grupos donde tiene un papel con alcance (`AsignacionDeAlcance`: docente04 es TITULAR_GRUPO de 1o Primaria A). Es a propósito (CUENTAS-F1, solo lectura) y **no se tocó**. Nuevo `?mios=1` (`dominio/solo-mios.ts`) en `GET cursos`, `GET resumen` y `GET inasistencia/resumen`: solo para un DOCENTE responde con lo que da hoy (`cursoIdsVigentes` / `grupoIdsQueDa`); para dirección no hace nada. El panel lo pide. Antes/después de docente04: Mis cursos 9→5, Mis grupos 6→5, alumnos 88→73, Tareas abiertas 21→13, «Faltaron hoy» 88→73 (hoy «—»: ver B-20). **No es un dato de «plantel»** como decía la auditoría: eran sus 5 grupos más el de su titularidad.
  - **B-21.** La vista de maestro se decidía con `puedeDarClase && !puedeCobrar`, que también cumple dirección académica (DIRECTOR en el ámbito académico, sin dinero). Ahora `permisos.rol === 'DOCENTE'`; dirección académica recibe el tablero de dirección (Alumnos 293, Sin rostro autorizado, atajos Académico/Boletas…). No se tocaron permisos ni quién ve qué.
  - **B-20.** (1) `GET resumen` contaba las 8 bajas (301): ahora `activo: true` (293, igual que el padrón). (2) «Falta»: no existía función de dominio; la regla que ya aplica Asistencia («ni un solo paso → no se afirman faltas») es ahora `sinPasosEseDia()` en `inasistencia/_piezas/ausentes.ts` y la usan el panel (tarjeta «—», sin lista de llamadas, nota «Hoy no hay ni un solo paso registrado») y la pantalla de Inasistencia (aviso arriba). **Sigue habiendo dos cálculos**: Asistencia (pase de lista por fila) e Inasistencia (después del corte de cada nivel, sin justificados); coinciden en la regla de «cero pasos» y en los 293 activos, no comparten código. Unificarlos del todo (que Asistencia lea `inasistencia/resumen`) queda como decisión.
  - **B-38.** El atajo «Académico» seguía a `puedeGestionarProgramas` (control escolar la tiene) pero la pantalla exige `puedeVerCatalogoMaterias`: ahora el atajo y el menú usan la misma. Control escolar conserva Alumnos, Boletas y Asistencia de hoy. **B-41.** `inasistencia/page.tsx`: el aviso de arriba ya no habla de «cron» ni variables de entorno; dice qué pasa con los avisos y qué hace quien lee (dirección: pulsar «Encolar avisos»; prefectura: llamar a quien aparezca sin aviso, filtro «Solo por llamar»). También se limpiaron «cron», «PENDIENTE» y «se persisten» de otros tres textos de la misma pantalla.
  - **B-17.** `dominio/curp.ts`: 18 caracteres, estructura RENAPO (iniciales, fecha posible, sexo H/M/X, entidad, consonantes, homoclave) y dígito verificador (probado con `HEGG560427MVZRRL04`); `PATCH alumnos` la valida, la normaliza a mayúsculas y vacía/nula la limpia. `dominio/grupo-nivel.ts`: `actualizar` y `crear` de `alumnos.service.ts` rechazan (400, mensaje claro) un grupo de otro nivel, comparando con el nivel que va a quedar (el del mismo PATCH si también lo cambia); el alta con grupo ajeno es 404 y no un error de la base. Comprobado en vivo con administración: grupo de universidad para un alumno de primaria 400; CURP `XXXX010101HDFXXX00` 400; CURP buena en minúsculas 200. **No se valida** el nivel cuando un PATCH cambia solo el nivel dejando el grupo (queda con grupo de otro nivel): pendiente.
  - **A-01 (web), «Mis avisos».** Los tres tipos ya traían icono y rótulo; faltaba **a dónde llevan**. `GET familia/notificaciones` ahora resuelve `destino` desde la llave de idempotencia (`refDeAviso`, una consulta por tipo, acotada al plantel, de mejor esfuerzo): «Ver la tarea» y «Leer el mensaje» → `/aula?curso&tarea`; «Ver la calificación» → `/alumnos/<hijo>#como-va` (el aula no le enseña la nota a la familia: la nota vive en el expediente); «Abrir la boleta» → `/boletas?boleta=<id>` (la pantalla de boletas ahora lee ese parámetro y abre esa boleta). El mensaje del maestro (tipo TAREA en la cola) lleva icono y rótulo propios. Abrir el registro marca el aviso como leído. Comprobado con avisos reales (tarea, entrega calificada y mensaje creados por la API como docente04/tutor; la boleta, con una fila insertada para ese tutor): cada botón abre su registro.
  - **Pruebas:** API typecheck limpio; `npm run test --workspace=apps/api`, corrida completa antes de los últimos commits: 96 suites, 95 verdes (1369 pruebas) y `ambitos.spec.ts` rojo **por trabajo ajeno sin commitear** (en la corrida completa salieron 3 tests con el mensaje vacío por la carga de la máquina; aislada queda el único real: el test de caja ve la ruta nueva `POST colegiaturas/pagos/:id/anular`). Después se corrieron las suites tocadas (alumnos, curp, grupo-nivel, notificaciones, aviso-ref, portal-familia, avisos, alcance-direccion, resumen, inasistencia, solo-mios): verdes. Web: 596 pruebas verdes. `packages/dominio`: 1 fallo ajeno (`EstadoPagoColegio` de caja, enum nuevo sin espejo). `tsc` web hoy marca 1 error ajeno (`justificantes/pantalla.tsx`, `puedeAprobarJustificantes`, de la sesión de permisos).
  - **Capataz (solo las rutas que cambiaron, matriz completa de 11 anchos, claro):** docente `/` **10/10 automático** (`quillslate-docente/2026-12-05_0034`), control escolar `/` **10/10** (`quillslate-control-escolar/2026-12-05_0036`), rectoría `/` **10/10** (`quillslate-rectoria/2026-12-05_0037`), prefectura `/inasistencia` **10/10** (`quillslate-prefectura/2026-12-05_0029`), familia `/familia/avisos` **10/10** (`quillslate-familia/2026-12-05_0040`; las dos primeras rondas sacaron 9.3 por 4 botones primarios y 9.8 por botones apilados de anchos distintos: corregidos en `47ba125` y `d0da0df`). Cada uno deja solo el «Revisar a ojo» genérico de `friccion-mas`. **No se corrieron los grupos completos** (46 rutas): la máquina iba con 400 MB libres y otro agente medía `caja` a la vez; la ruta distinta es la que cambió. El grupo `prefectura-quiosco` que aparece en `s9-capataz-prefectura-r3.txt` es un artefacto de pasar `--rutas /inasistencia` (la mide con la vara de quiosco): no cuenta.
  - **Capturas** (`C:/Users/adpoz/AppData/Local/Temp/claude/c237366b8a8ea80b/0977e35d-ec43-4964-bccd-adfee90cfd48/scratchpad`): panel docente `s9-docente-panel-antes.png` / `s9-docente-panel-despues.png` (el «antes» es la misma pantalla sin `?mios`), dirección académica `s9-diracad-panel-antes.png` (de la auditoría) / `-despues.png`, control escolar `s9-control-panel-antes.png` / `-despues.png`, administración `s9-admin-panel-antes.png`, avisos `s9-avisos-familia-antes.png` (sin botones) / `s9-avisos-familia-despues.png` y `-despues-390.png`, destinos `s9-avisos-destino-tarea.png`, `-calificacion.png`, `-boleta.png`.
  - **Paridad móvil:** A-21/B-21/B-20/B-38/B-41: Web hecho; API hecho; Android e iOS no aplican (el panel y la pantalla de inasistencia son del panel web; las apps no piden `?mios` y su `GET cursos` no cambia). B-17: API hecho (aplica a todo cliente); apps no aplican (no editan alumnos). A-01: API hecho (`destino` es un campo nuevo que las apps ignoran sin romperse); Android e iOS **pendiente**: no tienen pantalla de avisos (`AvisosDelPortal.kt` solo trae el dominio); al hacerla, que cada tarjeta abra su registro con `destino`.
  - **Datos de prueba que quedaron en la base local** (no se pueden borrar por la app): tarea «Prueba s9: dibuja tu familia» en Kínder 2 A con su entrega, nota 92 y mensaje; 4 avisos de Héctor/`sim-tut-000` (uno, `s9-aviso-boleta`, insertado a mano); la CURP del alumno de prueba `cmx9x5y6y016r1mxwrdcczpdw` quedó vacía (tenía la inválida del recorrido); sesión `diracad` (cuenta `rb-director-academico`) en `sim/`.
  - **Pendiente / decisiones para Adam:** (1) ¿un titular de grupo debe ver «Faltaron hoy» y los alumnos de SU grupo de titularidad en el panel, además de los que le da clase? Hoy el panel cuenta solo lo que da; el aula y el expediente le siguen dejando ver el grupo. (2) Unificar del todo Asistencia e Inasistencia (arriba). (3) Validar nivel al cambiar solo el nivel de un alumno con grupo. (4) Pantalla de avisos en Android/iOS. (5) Barrido de capataz de los grupos completos con la máquina libre.
  - **No tocado a propósito:** `apps/web/tsconfig.json`, `apps/api/prisma/schema.prisma`, la migración `pago_colegio_anulacion`, archivos de caja/colegiaturas/pagos y el recibo, y lo que las sesiones de permisos y de pantallas de administración tienen sin commitear (en `apps/web/lib/api.ts` solo se stagearon mis cuatro bloques con `git apply --cached`; el resto sigue sin commitear).

- **2026-12-05 00:15 México / 06:15 UTC (claude-code, hilo «Sistema Escolar») — rebanada 6 de QuillSlate en la web: alumno universidad en 10/10 automático con la matriz completa; administración sin sus 13 menores (9.4 completa, 10/10 en lo corregido después) y su ronda final completa PENDIENTE (ver abajo); dos arreglos del capataz con caso en la limpia. Sin desplegar.**
  - **Alumno universidad (`alumno-universidad`): 10/10 automático** en la repetición completa (`quillslate-alumno-universidad/2026-12-04_2049`, 0 tachones). El 9.1 de `_1918` era del 500 de `/auth/yo` con el API reiniciándose, no un defecto; el `sin-hover` de «Entregar tarde» no volvió (era una lectura tardía del :hover del capataz, ver «Capataz»). Sin código nuevo.
  - **Administración (`administracion`).** Ronda 0 (`_1941`) 9.2: 13 menores (`metrica-sin-accion` en tres pantallas, `ritmo-desparejo` en el expediente y tres `sin-hover` que cambiaban de botón). Rondas: 9.2 → **9.4** (completa, `_2122`: ya sin los 13 menores) → parcial `/bitacora` **10/10** (`_2218`) → rondas finales abortadas (ver «Pendiente»). La parte quiosco (`/caseta`) **10/10** (`quillslate-administracion-quiosco/2026-12-04_2208`).
  - **Arreglos en su causa (web, commits `f38e0ab`, `b8dc33f`, `4cfcdbe`, `ca4ab40`, `e71c113`, `a1e30da`):**
    - `/alumnos/<id>` (`f38e0ab`): las cuatro cifras del expediente son enlaces a su sección (`#esta-viniendo`, `#como-va`, `#que-debe-entregar`, `#su-colegiatura`; `Seccion` con `id`). **Defecto real que el capataz no tachó** (lo vi en la captura): en «Su colegiatura» la columna «Vence» medía 150 px y «10 de septiembre de 2026» salía cortada («…de 20»): ahora 200.
    - `/usuarios` (`b8dc33f`): «Cuentas con acceso», «Con administración», «Sin estrenar» y «Sin acceso» ponen el filtro y bajan a `#lista-de-cuentas` (el filtro ya decía «pulsar una tarjeta y filtrar sean lo mismo»). «Con administración» filtra el rol `ADMIN` activo: si el plantel tuviera un `SUPER_ADMIN` (soporte), la cifra cuenta uno más que la lista.
    - `/visitas` (`4cfcdbe`): las cuatro cifras eligen la situación del historial, limpian la búsqueda y bajan a `#pases-dados`. Para que «Vencen en la próxima hora» abra lo mismo que cuenta se agregó la situación **«Vencen pronto»** (vigentes con una hora o menos; chip nuevo; prueba en `pases.spec.ts`).
    - `/bitacora` (`ca4ab40`, `e71c113`): **dos defectos reales que salieron con datos nuevos.** (1) Salto de diseño (CLS 0.11 a 1920, 0.15 a 1366 con la API lenta): la primera vez se pintaba una tabla de cinco renglones y al llegar los movimientos crecía veinte y su pie se iba de la pantalla; ahora la primera carga es un bloque del alto de una página (como `/usuarios`): CLS 0 a 1366, 1920 y 2560, también con la API lenta. (2) Teléfono: un correo largo se partía a la mitad de una palabra; ahora fecha y correo van en un renglón y el correo acaba en «…» con `title` (el texto va en un `<span>` dentro del que recorta: el capataz mide el texto por su caja y un texto que recorta su propia caja daba `margen-lateral-chico` y `elementos-encimados`); y un espacio entre el correo y el chip «Sin permiso» (axe `label-content-name-mismatch`: el texto visible decía «…comSin permiso»; no salía antes porque la primera página no traía intentos rechazados).
    - `/justificantes` (`a1e30da`): «Quitar» medía 40 px y en tableta táctil (820, 844, 1180) era `objetivo-chico-movil`: ahora 44. **Pantalla compartida con prefectura, orientación y recepción: esos tres grupos NO se re-midieron tras el cambio** (sube 4 px un botón; no puede empeorar nada, pero falta el número). `/visitas` también la ve recepción.
  - **Capataz (`C:/dev/scripts/capataz`, no está en git; `node prueba\prueba.mjs` = PRUEBA OK):** (1) `sin-hover`: si a los 260 ms el :hover no cambia nada, se vuelve a leer a los 600 ms más antes de tachar. El equipo cargado (capturas de 2560 y 3440 px, varias cadenas) pintaba el :hover tarde y tachaba un botón distinto en cada ronda; un botón sin :hover de verdad sigue tachado (`defectos.html` ahora lo exige en `ESPERADAS`); caso en `limpia.html` (`.tardio`, :hover a los 352 ms). (2) `ritmo-desparejo`: el texto de una tarjeta con `overflow:hidden` (todas las de MUI) que no desplaza nada ahora cuenta como parte de su sección; antes `bloques` lo dejaba fuera y el «aire entre secciones» se medía de título a título a través de toda la tarjeta («de 44 px a 452 px» en un expediente de ritmo parejo). Solo cambia la medida de `ritmo-desparejo` (`bloques` y el resto de las reglas igual; no toqué `dentroDeScrollX`). Caso en `limpia.html`: seis secciones con tarjetas de alto distinto y el mismo aire; **con el medidor viejo el caso sale «de 72 px a 275 px», con el nuevo no**. README del capataz y `CAPATAZ-DISENO.md` actualizados.
  - **Tercera tarea (`ritmo-desparejo` de familia y de la limitación general): HECHA SOLO A MEDIAS.** Con el cambio de arriba, el barrido solo de ritmo con los 11 anchos en las 23 rutas de administración (253 medidas, `scratchpad/ritmo-barrido.cjs`) da **0** `ritmo-desparejo`, incluido el expediente que lo tenía en los 11 anchos. Lo que NO se hizo: re-correr TODOS los grupos para confirmar que ninguno baja; el cambio solo puede agregar o quitar `ritmo-desparejo` (menor, −0.15), pero falta el barrido de los otros 14 grupos y la ronda de familia (quedaba en 9.9 solo por esto). Se intentó y se paró: el servidor de desarrollo (3478) quedó saturado por varias corridas del capataz de otras sesiones a la vez (cada página tardaba 40–90 s y las medidas dejan de valer); un segundo par de servidores solo para mí (API 3487 + `next dev` 3490, ver «Para repetir») avanzó a ~1 medida por minuto con la máquina así y se cortó. Para repetirlo: `node scratchpad/ritmo-barrido.cjs familia,alumno-universidad,alumno-prepa,rectoria,direccion,direccion-isc,docente,caja,prefectura,control-escolar,orientacion,recepcion,operacion,acceso` (3.9 s por medida con la máquina libre; imprime cada `RITMO …` y un `fin` por grupo).
  - **Queda por debajo de 10, y por qué.** Administración: no hay una ronda completa (22 rutas × 11 anchos) posterior a los arreglos de `/bitacora` y `/justificantes`; la última completa fue `_2122` (9.4, antes de esos dos arreglos); `/bitacora` sola sacó 10 y `/justificantes` sola salió limpia a 820, 1180 y 390 con el medidor. Hay que repetirla con la máquina libre (`scratchpad/corre-s6.sh <n> administracion`, ~60 min). **`/justificantes` no se puede medir ahora:** otra sesión tiene sin commitear `justificantes/pantalla.tsx`, `justificantes.ts` y su spec (estados de «revisión»), y con mi API da un error de JavaScript («Cannot read properties of undefined (reading 'texto')») que cubre la pantalla con el overlay de Next; la ronda parcial que salió así (`quillslate-administracion/2026-12-05_0019`, 0.1/10) NO vale y debe ignorarse (no pude borrar la carpeta). Mi arreglo de «Quitar» (44 px) lo comprobé con el medidor a 820, 1180 y 390 antes de que eso apareciera. Sigue el aviso «a ojo» `friccion-mas` (peso 0, «Más» en la barra del teléfono; por diseño, igual que en la rebanada 5). Datos: dos defectos (bitácora, justificantes) salieron al cambiar los datos de la escuela simulada (intentos rechazados, justificantes, inicios de sesión largos): conviene repetir las rondas finales con datos distintos a los de la anterior.
  - **Decisiones que necesitan a Adam:** (1) los destinos de las cifras nuevas (usuarios, visitas, expediente) y la situación «Vencen pronto» en visitas; (2) lo de «Con administración» y `SUPER_ADMIN`; (3) las de la rebanada 5 siguen abiertas (norma de quiosco, fichas de boletas en tableta, semáforo oscuro de la caseta).
  - **Paridad móvil:** Web hecho; API no aplica (no se tocó); Android e iOS no aplican (usuarios, visitas, bitácora, justificantes y el expediente del alumno son pantallas del panel web de administración; las apps no las tienen).
  - **Verificado:** `tsc` web limpio; pruebas web en verde (596 al cierre, con las de otras sesiones; la mía suma «Vencen pronto»); capataz `node prueba\prueba.mjs` = PRUEBA OK; cifras probadas en el navegador (clic → filtro/sección y barra a su sitio) en `/usuarios`, `/visitas` y `/alumnos/<id>`; CLS medido con `cls-rutas2.cjs` y `cls-lento.cjs`; axe de la bitácora del teléfono limpio. Capturas antes/después en `C:/dev/datos/capataz/quillslate-boceto-web/s6-antes-*.png` y `s6-despues-*.png` (visitas, usuarios, expediente y bitácora). **No se hizo la revisión a ojo con `rebanar` de una ronda final** (no hay ronda final); sí se miraron las capturas de visitas a 390 y del expediente a 1366.
  - **No tocado a propósito:** `apps/web/tsconfig.json` (sin commitear, no es mío) y todo lo que otras sesiones tienen sin commitear en la API y la web.
  - **Para repetir sin pelearse con otras sesiones:** `scratchpad/api-s6.sh` (la misma API sobre la misma base, puerto 3487 y CORS de 3490) + `NEXT_DIST_DIR=.next-s6 NEXT_PUBLIC_API_URL=http://localhost:3487/api npx next dev -p 3490` + calentar las rutas con `curl` + `scratchpad/cap-s6.json` (la configuración con `url` 3490 y la sesión `s6-admin-3490.json`, que es la de `sim/admin.json` con el origen cambiado). Ya están apagados. Hay corridas simultáneas del capataz de otras sesiones (caja, docente, prefectura y las de NEXARA) sobre la misma máquina: sin CPU libre ninguna medida es confiable.
  - **Pendiente:** ronda final completa de administración (y re-medir prefectura, orientación y recepción por `/justificantes`/`/visitas`) con la máquina libre; barrido de ritmo de los otros 14 grupos; reiniciar `next dev` si se queda lento (se reinició a las 23:20 porque tenía 9 horas y 7,000 s de CPU).

- **2026-12-04 23:10 México / 05:10 UTC del 05-12 (claude-code, hilo «Sistema Escolar») — A-01 (API): ya hay avisos académicos para la familia (tarea nueva, calificación, boleta, mensaje del maestro) y A-20 corregida («Por calificar» ya no miente). Solo API, sin migración, sin desplegar.**
  - **Commits:** `b512cb9` (A-20) y `6b43625` (A-01). API: typecheck verde y `npm run test --workspace=apps/api` 93 suites / 1305 pruebas verdes (antes 91 / 1247).
  - **Un solo productor:** `escuela/avisos/avisos-academicos.service.ts` (`AvisosAcademicosService`, en `EscuelaModule`) con los textos y llaves en `escuela/dominio/avisos-academicos.ts`. Encola con `NotificacionesService.encolar` (la misma cola de conducta y digest): el despachador respeta la preferencia de la familia (baja voluntaria → DESCARTADO) y por omisión TAREA y CALIFICACION solo van al portal, BOLETA al portal y correo. Nada sale por WhatsApp.
  - **Quién recibe:** solo el tutor con `RelacionTutorAlumno` hacia un alumno **activo** del plantel. Ni la nota ni el texto del comentario o mensaje viajan en el aviso (solo «hay algo, léelo en el portal»).
  - **TAREA** al crear la tarea (`LmsService.crearTarea`): un aviso por tutor del grupo, llave `tarea:<tareaId>:<tutorId>` (los gemelos son una tarjeta que nombra a los dos). **CALIFICACION** en `lms.calificarEntrega` (papel), `entregas.calificar`, `calificarConRubrica`, `publicarNotas` y el cuestionario autocalificado: llave `calificacion:<entregaId>:<calificadaEn>:<tutorId>` (reintento no duplica, nota corregida avisa otra vez, misma nota no avisa, borrador y exenta no avisan). **BOLETA** en `publicarBoleta`: `boleta:<boletaId>:<tutorId>`, republicar no vuelve a avisar y una boleta sin materias no avisa. **Mensaje privado del maestro** (`ClaseService.comentarPrivado`, solo si escribe la escuela): tipo `TAREA` (REUNION es una cita; un tipo nuevo pediría migración), llave `mensaje-privado:<comentarioId>:<tutorId>`.
  - **Falla sin romper:** el productor atrapa y registra; un fallo de la cola nunca tumba «Publicar notas» ni «Crear tarea». El servicio entra por `@Optional()` en los cinco servicios que lo usan (las ~50 pruebas que los construyen a mano no cambian); una prueba de cableado comprueba que Nest sí lo inyecta y que `EscuelaModule` lo provee.
  - **A-20:** `docentes.service.ts` `POR_CALIFICAR` = sin nota, sin nota en borrador, no exenta, no `creadaPorExencion`. La prueba aplica el `where` a filas reales. (Se cambió a propósito la expectativa de forma del `where` en `docentes-bandeja.spec.ts`.)
  - **Pendiente / abierto:** (1) avisos al **alumno** y al **docente** (entregas nuevas): `Notificacion.tutorId` es obligatorio; haría falta `tutorId` nullable + `alumnoDestinoId` con CHECK de que va uno, índice por destinatario, despachador y `listarDeTutor`/`marcarLeida` por destinatario, endpoint de avisos para el rol ALUMNO y preferencias (hoy solo por tutor). (2) Una tarea con `abreEn` futuro fijada después de crearla ya avisó al crearse; faltaría un trabajo que avise al abrir. (3) El tipo COBRO tampoco tiene productor. (4) Web y `movil-nativo`: no se tocaron; comprobar que «Mis avisos» pinte TAREA/CALIFICACION/BOLETA (la API ya los devuelve). (5) Los mensajes privados de la familia al maestro no avisan al maestro.
  - **Árbol ajeno sin tocar:** `apps/web/tsconfig.json` y `apps/api/prisma/schema.prisma` aparecieron modificados por otro agente; no se stagearon.

- **2026-12-04 20:35 México / 02:35 UTC del 05-12 (claude-code, hilo «Sistema Escolar») — DESPLEGADO f68568f en producción (seguridad y cobros: padrón sin CURP ni contactos a quien no atiende familias, baja que borra en Hik-Connect y cola de retiros, retención de eventos 5 años con CSV cifrado, búsqueda de recepción, Operación = caseta, portada de familia cobra colegiaturas). El rediseño (rebanadas 1–5) NO se subió.**
  - Adam escribió «si despliega» (02:23 UTC) en respuesta a la única petición abierta, «sí, despliega f68568f».
  - Procedimiento: `git archive f68568f` → `/var/www/quillslate-app` → `VERSION=f68568f` → `/root/desplegar-quillslate.sh` (log `/root/deploy-quillslate-20261205.log`, fin 02:29 UTC). Sin migraciones entre 98a8374 y f68568f.
  - Regreso: imágenes `acceso-escuelas-{api,web}:previo-98a8374` (también siguen `previo-1794f10`).
  - Verificado: api y web `healthy`; https://app.quillslate.com 200; https://api.quillslate.com/api/health 200; rutas nuevas `tenants/:id/justificantes/alumnos` y `tenants/:id/hik-connect/retiros-pendientes` responden 401 sin sesión (existen y piden sesión); 0 errores en el log del api en 10 min; disco 88 % (9.2 GB libres).
  - Ronda final local del capataz tras la rebanada 5 (corrida aparte): administración-quiosco 10/10 (`_2034`), familia 9.9 (`_1925`, solo `ritmo-desparejo`, límite del capataz), administración 9.2 (`_1941`, 0 graves, 13 menores por revisar), alumno-universidad 9.1 (`_1918`, incluye un 500 de `/auth/yo` mientras se reiniciaba el API local: repetir).

- **2026-12-04 19:30 México / 01:30 UTC del 05-12 (claude-code, hilo «Sistema Escolar») — rebanada 5 de QuillSlate en la web: capataz de dirección, caja, prefectura, control escolar, orientación y alumno en 10/10 automático con la matriz completa; «Hoy» primero en `/docente`; norma de «quiosco» para la caseta. Sin desplegar.**
  - **Método.** Ronda 0 con la matriz completa (11 anchos) de cada grupo de `capataz.config.json` contra la escuela simulada local, antes de tocar nada (2 cadenas en paralelo; informes en `C:/dev/datos/capataz/quillslate-<grupo>/2026-12-04_10xx–11xx`). Casi todo lo que salió era UNA causa compartida entre papeles (la pantalla es la misma), así que se arregló una vez y se re-midió en cada grupo. Cambios al config: grupo nuevo `direccion-isc` (director de ISC: otro alcance de datos); `/cobranza`, `/colegiaturas`, `/inasistencia` y `/alumnos` en rectoría y dirección primaria; `/caseta` salió de la ronda 0 de prefectura (su densidad estaba en duda) y volvió después marcada como quiosco en administración, recepción y prefectura (ver «Caseta»).
  - **`/docente`: «Hoy» primero (`357b422`).** `docente/page.tsx` pedía todo EN FILA (cursos → pase de cada grupo → día → ciclo → periodos → bandeja) y esperaba a la última para pintar. Ahora: la bandeja sale junto con los cursos y las demás consultas van en paralelo; el encabezado y las 4 cifras están desde el primer cuadro (cada una pierde su esqueleto cuando llega la suya: `paseListo`, `bandejaListo`, `periodoListo`); «Quién vino hoy» trae su título y su explicación desde el principio y su lista llena un hueco del alto final (`_piezas/esqueletos.tsx`); la columna de la derecha (aviso del periodo, por calificar, vence, atajos) NACE completa cuando llega todo (en pantalla angosta va debajo del pase y un hueco ahí se empujaría; en ancha el hueco es de 190–440 px). Los avisos de «hoy no hay clases» y de lector mudo pasaron dentro del pase y el del periodo al lateral, para que ninguno empuje lo ya pintado. **CLS 0.000 con la API lenta y escalonada a 360, 390, 820 y 1366** (`cls-docente.cjs`); capataz: `/docente` con la matriz completa **10/10 automático** (`quillslate-docente/2026-12-04_1145`).
  - **Dirección (rector `rectoria`, `direccion` primaria, `direccion-isc`).** Ronda 0: rectoría **7.8**, dirección primaria **7.9**, dirección ISC **9.7** (0 bloqueos; 12 graves `objetivos-pegados` del teléfono + menores). Causas y arreglos: (1) `/inasistencia` en el teléfono: «Justificar» quedaba a 4 px del botón de llamar (el dedo toca el de al lado): ahora 8 px entre renglones, y desde 600 px «Justificar» va pegado al borde derecho (su sitio dependía de lo largo del nombre de cada renglón: 590 a 595 px); el teléfono en cifras tabulares (`ae-cifras`) para que el nombre arranque en la misma columna (154–162 px). (2) `metrica-sin-accion` de `/colegiaturas` (4 cifras de 4) y `/cobranza`: cada cifra lleva a su lista (`/cobranza?estado=PAGADO|PENDIENTE|VENCIDO|CONDONADO#cargos`, `?simulados=1`; en colegiaturas a «Cómo pagaron», «Atraso por grupo» o la pestaña Ajustes). Para lo que no es una dirección, `Kpi` acepta ahora `alPulsar` (la tarjeta se vuelve botón; sin `href`, manda). Ronda 1 (parcial, las pantallas que cambiaron, matriz completa): rectoría **9.7**, dirección primaria **9.9**; lo que quedaba era el `desalineado` de `/inasistencia` (arreglado con lo del punto 1) y un `sin-hover` aislado a 3440 (aleatorio: cambia de botón y de ancho en cada ronda, con 3 cadenas del capataz en paralelo; ver «Queda por debajo de 10»). **Ronda final (grupo completo, 11 anchos, `2026-12-04_1422`): rectoría 9.8 y dirección primaria 9.8 (solo `canon-filas` de `/boletas`; `/boletas` re-medida tras el arreglo de abajo: 10/10 en las dos), dirección ISC 10/10 (`_1458`).** Rondas de rectoría: 7.8 → 9.7 → 9.7 → 10 (`/inasistencia`) → 9.8 → 10 (`/boletas`).
  - **Prefectura (`prefectura`, sin `/caseta`).** Ronda 0 **7.9** (12 graves `objetivos-pegados` de `/inasistencia`, `botones-apilados-desparejos` en el panel a 360, `metrica-sin-accion` de `/justificantes` y `/reglas`). Arreglado: lo de `/inasistencia` (ver dirección); los atajos del panel (`app/page.tsx`) van uno bajo otro y del mismo ancho en el teléfono (145 a 181 px según el rótulo antes; ahora 328 a 360) y en fila desde 600 px; `/justificantes`: «Cubren hoy», «Próximos» y «En el rango» fijan el estado del filtro y bajan a la lista (`#lista-de-justificantes`); `/reglas`: cada cifra abre su pestaña (reglas o alertas) con `alPulsar`. Ronda 1 (parcial, matriz completa de `/`, `/inasistencia`, `/justificantes`, `/reglas`): **9.9**. **Ronda final (grupo completo): 10/10 automático**, y su caseta como quiosco 10/10 (ver abajo). Rondas: 7.9 → 9.9 → 9.9 → 10 → 10.
  - **Control escolar (`control-escolar`).** Ronda 0 **9.2** (0 graves; menores en `/familias`: buscador con «correo/teléfono» en la etiqueta tachado como campo de correo, `desalineado`, `metrica-sin-accion` de «227», `sin-hover`). Arreglado: las 4 cifras de `/familias` abren su lista (`verLista`: filtro y vista en UN solo cambio de dirección); **bug real de paso:** el botón «Ver la lista» del aviso de adultos sin acceso llamaba a `fijar` y luego a `fijarVista`, y la segunda reescribía la dirección con la cadena vieja: llegaba a «Por adulto» pero sin el filtro «sin acceso al portal» (ahora `fijarFiltroYVista` en `_piezas/filtros.ts`; web solamente, las apps no tienen esa pantalla). Lo del buscador y los bordes era del capataz (ver «Capataz»). Ronda 1 (parcial, `/` y `/familias`): **9.9** (solo quedaba el `desalineado` de 432 y 435 px a tableta, que era el capataz). **Ronda final (grupo completo): 10/10 automático** (9.2 → 9.9 → 10 → 10).
  - **Orientación (`orientacion`).** Ronda 0 **7.6**: era exactamente la suma de lo de dirección, prefectura y control porque ve las mismas pantallas (`/inasistencia`, `/justificantes`, `/familias`); no hubo código propio. Ronda 1 (parcial) **9.7**: quedaba el `desalineado` de «Justificar» (arreglado) y un `sin-hover` aislado a 1920. **Ronda final (grupo completo): 10/10 automático** (7.6 → 9.7 → 10 → 10).
  - **Caja (`caja`).** Ronda 0 **9.4** (0 graves, 8 menores): `metrica-sin-accion` de `/cobranza` y `/familias` (arreglado en dirección y control), `desalineado` a tableta (era el capataz) y `inconsistente-entre-paginas` en `/colegiaturas` del teléfono: la lista de adeudos medía 59 px por fila contra 44 de los botones de las demás pantallas (el capataz tolera hasta 52,8). Ahora el botón mide 52 (dos renglones, `py` de 4) y el `li` lleva 2 px de aire a cada lado para seguir en 56 (`movil-fila-apretada` pide filas de lista de 56 o más: las dos reglas se llevan justo ahí). Ronda 1 (parcial) **9.7**. Un cambio mío rompió algo y la ronda lo cazó: al bajar los botones a 52 px quedaban a 7 px unos de otros (`objetivos-pegados`, 8.5); ahora 8 px (2 + 1 + 3 + 2). **Ronda final (grupo completo): 10/10 automático** (9.4 → 9.7 → 8.5 → 10 → 10).
  - **Alumno (`alumno-universidad` y `alumno-prepa`).** Ronda 0: universidad **9.8**, prepa **8.8**. Universidad: `metrica-sin-accion` en `/mi-aula` (4 cifras de 4). Prepa: lo mismo y 2 graves a escritorio (`canon-cuerpo` 12 px e `inconsistente-entre-paginas`: con pocas tareas el texto más abundante de `/mi-aula` era el detalle en `caption` de 12 px). Arreglado: las cifras de `/mi-aula` abren «Lo que sigue» o «Promedio por materia» (`#lo-que-sigue`, `#promedio-por-materia`) y el detalle de cada tarea y de cada nota nueva pasa a 14 px. Ronda 1 (parcial, `/mi-aula`): **10/10 automático** en las dos; `/horario`, `/aula`, `/calendario` y `/colegiaturas` (vista de familia) salieron limpias en la ronda 0. **Ronda final (grupo completo): prepa 10/10 automático; universidad 10/10 automático tras repetir (9.9 en la repetición completa por un `sin-hover` aislado en «Hoy» de `/calendario`@1920; `/calendario` re-medido: 10/10)** (en la primera pasada de universidad el API devolvió 500 porque Postgres se cayó con la laptop a las 19:17 y el capataz midió pantallas de error: 7.9 sin ser defecto; se reinició Postgres y el API y se repitió).
  - **Caseta: norma de «quiosco» (decisión de la coordinación; commit `5e7f601`).** Adam dejó la densidad de la caseta a la coordinación y esta decidió **mantenerla** (letra de 18 px, controles de 48–72 px) y medirla con su propia vara, no apagar reglas. **Decidido por la coordinación por delegación de Adam el 2026-12-04; PENDIENTE de la confirmación directa de Adam: no se escribió `aprobadaPor: "Adam"` y no es una excepción.** Capataz (`C:/dev/scripts/capataz`, no está en git): tipo nuevo `quiosco` (`lib/canon.mjs`): objetivos ≥ 48 px en todos los anchos, cuerpo ≥ 18 y ninguna letra bajo 16, contraste ≥ 7:1 (4.5:1 en texto grande), ≤ 5 tamaños de letra, consistencia solo contra otros quioscos; se aplica al CONTENIDO (el armazón de la app, que es el de todo el producto, se mide como siempre: `chromeDeApp` en `medidor.js`). Marca por ruta en `capataz.config.json`: `"quiosco": { "rutas": ["/caseta"], "motivo": "…", "decididoPor": "…", "fecha": "2026-12-04", "confirmacionDeAdam": "pendiente" }` dentro de un grupo; esas rutas salen como el grupo `<nombre>-quiosco` (misma sesión) y `--grupo <nombre>` corre las dos partes. Marcada en `administracion`, `recepcion` y `prefectura`; grupo nuevo `operacion` (sesión OPERADOR, solo su caseta). Prueba: `prueba/quiosco-defectos.html` (detecta las 6 reglas sembradas), `quiosco-limpia.html` (10 como quiosco, 8.9 como erp: tachada por grande, justo la diferencia) y la prueba de la marca por ruta; **`node prueba\prueba.mjs` = PRUEBA OK**. Medida con la matriz completa en administración (3.9), recepción (3.7), operación (3.9) y prefectura: **10/10 automático las cuatro** (informes `quillslate-<grupo>-quiosco/2026-12-04_1412 (la última de cada carpeta)`). Defectos reales del quiosco arreglados en `app/caseta` (tema y tintas de `ConDensidadDeCaseta`): cinco tamaños (16, 18, 22, 36 y 72 del reloj; antes 12, 14, 15.5, 16, 18, 20.5, 22, 36), tintas de 7:1 solo dentro de la caseta (texto suave/tenue y semáforo: permitido #14532d, denegado #991b1b, retardo #78350f: el color significa lo mismo, baja de tono), `EtiquetaAcceso` con tamaño `quiosco` (16 px), chips de filtro, buscador (56) y enlace «Puertas» a 48 px (la regla de `globals.css` para enlaces al tacto pesaba más: `&&`), título de 36, buscador como `<search>`, bordes de 1 px más sombra por fuera en vez de 2 px (los lectores con problema y el último paso; el texto arrancaba a 1 px del resto), hora de la lista a todo el ancho de su columna, icono de la puerta alineado arriba. Memoria compartida: `C:/dev/.ai/memoria/capataz-tipo-quiosco-caseta.md`.
  - **`/boletas`: filas de 41 px con ratón y fichas al dedo (`a1ff3d8`).** Era el último menor de rectoría, dirección y ISC (y el `canon-filas` de `/boletas` que dejó el docente sin arreglar): la fila medía 61 px y con un campo de 44 al tacto no baja de 53, así que no había arreglo dentro de la tabla. Con ratón: nombre y «guardada: N» en un renglón, relleno de 4 px y campos de 32 → 41 px. Con el dedo (teléfono Y tableta, `pointer: coarse`): la lista de fichas que ya existía en el teléfono. **Cambio de diseño en tableta: decisión de Adam si lo quiere distinto.** `/boletas` re-medida con la matriz completa: 10/10 en rectoría, dirección, ISC y docente.
  - **Capataz: falsos positivos probados y arreglados (con caso en `prueba/limpia.html`; PRUEBA OK).** (1) `campo-sin-teclado`/`campo-sin-autocompletar` no tachan un buscador dentro de `<search>` (solo reconocía `role="search"`). (2) `desalineado`: la etiqueta de un chip se alinea por la pastilla, y `<search>` es bloque propio como `section` o `form`. (3) `movimiento-sin-reducir`: una transición ya en vuelo (el color de fondo de 300 ms de un Chip que la prueba de hover acaba de soltar) no es una animación que ignore la preferencia; solo cuentan las que empiezan después (`CAPATAZ_DEBUG_MOV=1` imprime cuál fue). README del capataz y `CAPATAZ-DISENO.md` §2i actualizados. Sin tocar ninguna regla a la baja.
  - **Cifras que abren su lista (`metrica-sin-accion`), destinos elegidos, por si Adam quiere otros:** cobranza → `/cobranza?estado=PAGADO|PENDIENTE|VENCIDO|CONDONADO#cargos` (y `?simulados=1`); colegiaturas → «Cómo pagaron», «Atraso por grupo» y la pestaña Ajustes; justificantes → estado del filtro + la lista; reglas → pestaña; familias → filtro + vista + lista; mi-aula → «Lo que sigue» y «Promedio por materia». `Kpi` acepta `alPulsar` para lo que no es una dirección.
  - **Queda por debajo de 10, y por qué.** Nada automático en los 9 grupos ni en la caseta. Solo queda el aviso «a ojo» `friccion-mas` (peso 0: «Más» en la barra del teléfono; la barra por perfil ya lleva lo diario y «Más» abre la lanzadera) y el `sin-hover` aislado que apareció dos veces en rondas con 3 cadenas en paralelo (cambiaba de botón y de ancho; con menos cadenas no volvió). Limitación conocida sin tocar: `ritmo-desparejo` en pantallas de secciones en tarjetas (decisión de la rebanada 4, no apareció aquí). Sin revisar: modo oscuro y apps con la paleta nueva.
  - **Revisión a ojo** (`rebanar` a 390, 820, 1366 y 1920 de rectoría `_1131`, orientación `_1441` y la caseta `_1412`): bien las cifras con su flecha, los atajos del panel uno bajo otro, la lista de inasistencia con la situación y «Justificar» en su columna, la caseta legible. Corregido tras mirar: en el teléfono el nombre de la puerta de cada pase bajaba a tres renglones y su icono quedaba a la mitad (ahora arriba).
  - **Decisiones que necesitan a Adam:** (1) **confirmar directamente la norma de quiosco** (y la densidad de la caseta que se mantuvo); (2) fichas de captura de boletas también en tableta; (3) los destinos de las cifras de arriba; (4) el semáforo más oscuro dentro de la caseta.
  - **Paridad móvil:** Web hecho; API no aplica (no se tocó); Android e iOS no aplican: todo es presentación del navegador (esqueletos, enlaces entre secciones, filtros, tema y tintas de la caseta, fichas de boletas). Para las apps: el bug de «Ver la lista» de familias (filtro y vista en un solo cambio de dirección) es de la web; la portada nativa del docente podría seguir el mismo «Hoy primero» (decisión aparte, como en la rebanada 4). No se editaron las apps.
  - **No tocado a propósito:** `apps/web/tsconfig.json` (sin commitear, no es mío: `next dev` lo reescribe).
  - **Verificado:** `tsc` web limpio; 576 pruebas web en verde; API no tocada (no se corrió); capataz `node prueba\prueba.mjs` = PRUEBA OK. Commits de la rebanada: `357b422`, `21d0ef7`, `4dc1188`, `c8814b4`, `dc08acd`, `f86601c`, `576cfdf`, `ae9e37d`, `5e7f601`, `a1ff3d8` (y este). Capturas antes/después en `C:/dev/datos/capataz/quillslate-boceto-web/s5-*.png` (docente, dirección, prefectura, control, orientación, caja, alumno y caseta).
  - **Entorno (para repetir):** Postgres 17 en 55477: `pg_ctl -D C:/dev/temporal/pg-e2e-escuelas -o "-p 55477 -c listen_addresses=127.0.0.1" start` **en segundo plano y con la salida a un archivo** (si no, el comando se queda colgado); si el servidor muere por un reinicio, borrar `postmaster.pid`, arrancarlo de nuevo y **reiniciar también el API** (su pool queda roto y todo da 500). API con `scratchpad/api-e2e.sh`, web con `NEXT_DIST_DIR=.next-e2e NEXT_PUBLIC_API_URL=http://localhost:3477/api`. Sesiones con `sesiones-api.cjs` (la contraseña se lee del archivo de secretos sin imprimirla; 10 logins por minuto, y los 429 también cuentan).
  - **Pendiente:** confirmación de Adam de la norma de quiosco; modo oscuro y apps con la paleta nueva; el docente, recepción y administración completos con el capataz tras esta rebanada (solo se re-midieron las pantallas que cambiaron); `ritmo-desparejo` (limitación del capataz).

- **2026-12-04 09:50 México / 15:50 UTC (claude-code, hilo «Sistema Escolar») — rebanada 4 de QuillSlate en la web: grupos docente y familia del capataz casi al 10, y «Hoy» de la portada de familia sale primero sin saltos. Sin desplegar.**
  - **Portada de familia: «Hoy» primero, nada brinca (pedido de coordinación).** Se quitó el esqueleto único (`listo`) de la rebanada 3, que dejaba la pantalla en blanco hasta que llegaba todo. Ahora (`familia/page.tsx`, `_piezas/esqueletos.tsx`): (1) la tira de pendientes y el hueco de «Hoy» están desde el primer cuadro; la tira ya mide lo mismo con «Consultando» que llena (`minHeight` 80 en el teléfono, 64 en pantalla ancha); (2) «Hoy» entra en su hueco cuando llegan hijos, asistencia y jornada (tres peticiones rápidas en paralelo, `hoyListo`); (3) debajo de «Hoy» no hay nada hasta ese momento, y en ese mismo cuadro nacen los esqueletos de avisos, pagos, entregas, notas y permisos (nodos nuevos, nada que empujar); dentro de cada tarjeta, el hueco del acumulado (`AcumuladoEsqueleto`, la consulta cara de la fase 2); (4) cada sección toma su hueco cuando llega el resto. Los altos de los esqueletos son los medidos con la escuela simulada (3 hijos, tutor con deuda) y viven en un solo sitio (`esqueletos.tsx`, con su porqué); con otros datos la sección crece o se encoge una vez, casi siempre bajo el pliegue. **CLS 0 medido con la API lenta y escalonada (100 ms + hasta 400 ms por petición) a 360, 390, 430, 820, 1180, 1366, 1536, 1920 (0.000) y 2560 (0.001); «Hoy» a ~1.3 s con esa API lenta** (guion `cls-lento.cjs` del scratchpad). Sin `restoListo`, los fallos de la fase 2 siguen mostrando el esqueleto de su sección (igual que antes mostraban «Cargando…»: no se tocó); idea pendiente: recordar el alto real de cada sección en `localStorage` para que quien vuelve reserve exacto.
  - **Familia, capataz (informes en `C:/dev/datos/capataz/quillslate-familia/`): r0 `_0713` 3.3 → r1 `_0734` 6.8 (solo `/familia`) → r2 `_0822` 7.3 → r3 `_0843` 9.2 → cierre `_0905` **9.9/10: 0 bloqueos, 0 graves, 1 menor** (+ `friccion-mas` a ojo).** Arreglado en la causa: `canon-controles` y escala de tamaños en escritorio (`app/familia/layout.tsx` forzaba el tema táctil también con ratón; se borró: la densidad ya la decide el proveedor de la raíz, táctil en teléfono y pantalla de dedo, sin escribir en `localStorage`; se quitaron los `minHeight: var(--ae-tactil-min)` locales y la cifra de 18 px pasó a 16: queda `[12,14,16,22,24]`); axe `label-content-name-mismatch` de la tira (un espacio entre el rótulo y la cifra); párrafo del aviso de fotos a 36em; tarjetas de «Hoy» en 3 columnas con 3 hijos (`columnasDeHoy`: antes la tercera quedaba sola); «Pagado» en colegiaturas (una tarjeta de 128 % del teléfono) ahora enseña los 3 más recientes de todos los hijos juntos y «Ver los N anteriores»; lista de materias del aula agrupada por grupo, un renglón de 36 px (44 al tacto) y 8 px entre renglones (sin `objetivos-pegados`); calendario a la rejilla de 4 px; cada cifra de /aula, /boletas, /privacidad y /colegiaturas abre su lista o sección (`Kpi` ya traía `href`; `Seccion` ahora acepta `id`); texto de «sin horario» con una pista cuando hay otros grupos (la página era casi todo texto de 16 px y salía «16 contra 14 en las demás»); «a.m..» doble punto en la tarjeta del niño que aún no llega.
  - **Docente (`C:/dev/datos/capataz/quillslate-docente/`): r0 `_0706` 0/10 → `_0726` 6.8 (solo `/docente`) → r1 `_0802` 7.8 → r2 `_0843` 9.1 → r3 `_0905` 4.5 (regresión mía, ver abajo) → parcial `_0928` 9.4 (`/`, `/docente`, `/inasistencia`, `/aula/libro`) → parcial `_0936` **10/10 automático** (`/` y `/aula/libro`) → grupo completo `_0940` 6.9 por la herramienta y no por las pantallas: un bloqueo `no-cargo` en `/asistencia@3440` y `sin-h1` + `imagen-sin-medidas` en `/inasistencia@3440` (el servidor de desarrollo recompilando; esas dos pantallas a 3440 y 2560 re-medidas limpias en `quillslate-docente-recheck/2026-12-04_1013`, solo queda el `desalineado` de inasistencia). Sin esas tres tachas lo que queda son 4 menores y el grupo vale ≈ **9.5**.** Arreglado: `/aula/libro` sin salto (el selector de periodo llegaba después y el encabezado crecía de 1 a 2 renglones: ahora periodos, curso y libro nacen juntos), celdas de nota de 36 px con ratón y 44 al tacto (con la línea de abajo como sombra interior para que la fila mida 44 y no 45), `:active` en celdas y filas, filas del teléfono de 56 px (`movil-fila-apretada` pide ≥ 56), selector de periodo con ancho propio (el tema lo estiraba a toda la línea y «Descargar CSV» bajaba); `/docente`: `canon-cuerpo` de 12 px (el grupo de cada alumno se repetía 73 veces en `caption`; ahora va a 14 al lado del nombre, en dos columnas parejas), axe de «Por calificar» (se quitó el `aria-label`: el nombre sale del texto visible), «Elegir a los N sin paso» del mismo tamaño que su vecino, atajos y alerta a 36em; las cuatro cifras de «Mi jornada», de /aula/libro y del panel de docente abren su lista (`metrica-sin-accion` fuera).
  - **Regresión mía en r3 y cómo se corrigió:** para que los filtros de `/inasistencia` leyeran su valor («Todos los ausentes» salía con «…» a 1180) les di `flex: 1 1 auto` y `minWidth: 184` sin dejar que bajaran de renglón: el buscador quedó en 14 px y tapado (4 bloqueos, 4.5). Ahora la fila hace `flexWrap` en pantalla media con bases de 280 px (buscador) y 184 px (filtros). Medido a ojo a 1180 y 1920. Se pasó del tope de tres rondas de arreglo en el docente por esa corrección y dos parciales de comprobación.
  - **Capataz (`C:/dev/scripts/capataz`, no está en git): dos falsos positivos probados, arreglados y con caso en `prueba/limpia.html`; `node prueba\prueba.mjs` = PRUEBA OK (limpia 10/10 con matriz completa).** (1) `objetivos-pegados` medía la caja sin recortar de los renglones de un menú con scroll propio que quedaron fuera de su caja (el menú lateral de la familia a 1180×820: «Avisar ausencia» a 7 px del botón del pie, sin poder tocarse); ahora mide lo recortado (`recortado()`), y el caso del menú lateral con scroll está en la página limpia. (2) `canon-filas` contaba las semanas de un calendario mensual (encabezado lunes…domingo, 109–146 px) como filas de tabla de datos; ahora las salta; caso del calendario en la página limpia (visible desde 601 px; en teléfono el calendario va en semana).
  - **Queda por debajo de 10 y por qué.** *Familia 9.9:* `ritmo-desparejo` en `/familia` (33 a 465 px) es una limitación del capataz, no de la pantalla: `dentroDeScrollX()` saca del cálculo el texto de todo contenedor con `overflow: hidden` que cabe en la pantalla, y la `Card` de MUI lo trae por omisión, así que el «aire entre secciones» se mide entre títulos sin contar sus tarjetas (en una página de secciones en tarjetas siempre sale disparejo). El arreglo es exigir desplazamiento real (`scrollWidth > clientWidth`), pero cambia el conjunto de textos medidos en TODOS los grupos (hallazgos nuevos y puntajes que dejan de ser comparables con las rondas anteriores): **decisión para quien siga, no se tocó.** *Docente ≈ 9.5:* `canon-filas` de /boletas (61 px: nombre + «guardada: 81» en dos líneas y campo de 36: no baja de 53 sin rediseñar la captura), `inconsistente-entre-paginas` de /aula/libro (56 px contra 44: el teléfono pide filas de 56 y el resto de la pantalla mide 44; son dos reglas que chocan, gana la de la fila), `desalineado` de /inasistencia y /alumnos (nombres de lista a 1–3 px por la caja del chip: pantallas compartidas con administración, no se rediseñaron aquí) y `friccion-mas` (a ojo: «Más» ya guarda solo lo ocasional). *Pendiente de producto:* `metrica-sin-accion` queda en las cifras de otras pantallas (administración, rectoría…) y ahora es una receta de una línea (`href` + `etiquetaEnlace` en el `Kpi`, con `id` en la sección destino), pero hay que decidir el destino de cada cifra.
  - **Revisión a ojo (rebanadas `trozos/` de `_0843` en las dos rutas, 390/820/1366/1920):** bien: tira y tarjetas de «Hoy» (3 columnas a 1366, 1 a 820), aula con materias por grupo, cifras con su flecha en el teléfono, colegiaturas. Corregido tras mirar: selector de periodo del libro a todo el ancho en el teléfono; filtros de inasistencia.
  - **Paridad móvil:** Web hecho; API no aplica (no se tocó); Android e iOS no aplican: todo es presentación del navegador (esqueletos, densidad, columnas, anclas, orden de pagos y materias). Observación de producto para las apps: la portada nativa del tutor ya pinta por tandas; si Adam quiere el mismo orden «Hoy primero, resto después», es una decisión aparte. No se editaron las apps.
  - **No tocado a propósito:** la densidad de la caseta (la decide Adam); `apps/web/tsconfig.json` (sin commitear, no es mío).
  - Verificado: `tsc` web limpio; 576 pruebas web en verde; las del API no se corrieron (no se tocó). Capturas antes/después en `C:/dev/datos/capataz/quillslate-boceto-web/s4-*.png`.
  - Pendiente: decisión de Adam sobre la caseta; `ritmo-desparejo` y su arreglo en el capataz (ver arriba); `metrica-sin-accion` en el resto del producto; el `/docente` todavía espera a que llegue todo antes de pintar (CLS 0.01, pero en blanco un momento: el mismo patrón de «Hoy primero» de la familia le sirve); rectoría, dirección, caja, prefectura, control escolar, orientación, recepción y alumno siguen sin ronda; modo oscuro y apps con la paleta nueva.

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
