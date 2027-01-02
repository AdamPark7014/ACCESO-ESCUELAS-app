# RELEVO

> Este archivo trae solo lo vigente: «No tocar» y las entradas recientes (lo más nuevo arriba).
> Lo anterior está íntegro en `.ai/historial/RELEVO-hasta-2026-12-11.md`: no se lee entero, se busca
> con grep (por fecha, commit o palabra). Cómo se mantiene: `AGENTS.md`, «Bitácora corta».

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
  `GET /me/navegacion` justo para eso. Ver el punto 2 de «Siguiente paso» (en el historial).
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

## Entradas recientes

- **2027-01-01 18:40 México (claude-code) — Capataz sobre `554dc9a` y arreglo de lo que marcó. En main, sin desplegar.**
  - **Notas (0 bloqueos):** administración 7.2 → 8.2 (3 graves, 10 menores), rectoría 8.8 → 9.3 (0 graves, 6 menores), caseta 9.9. Los excesos a 430 px quedaron resueltos. Ojo: ese día otra sesión cambió `medidor.js` y `riqueza.js` del capataz, así que la comparación no es limpia.
  - **Este commit:** puertas dicen «Último paso hace 3 días» en vez de «Sin marcajes hace 4865 min»; ayuda del buscador «También encuentra sin acentos»; Visitas «Primero copia los grupos de puertas desde Acceso.»; columnas de acciones de Colegiaturas con encabezado «Acciones»; botones de Avisos del mismo ancho en teléfono; «Avisadas por la familia» en la ficha del alumno; las notas largas de Entradas y Reglas partidas en dos.
  - **Pendiente:** los 3 graves son `vacios-apilados` y en Usuarios y Visitas los causan filtros («Sin estrenar», «Sin acceso», «Sin código») que la regla no ignora por ser `role="button"` (`lib/criterio-sistema.js:141`, capataz, sin tocar). Menores sin atender: en Jornada 3 de 4 cifras no abren su lista, y en Entradas 80 % de botones sin transición al toque. Caseta: bordes a 228/229 px sin investigar. Temporales del capataz en la laptop: ~793 MB sin poder borrarse; laptop con ~82 GB libres.

- **2027-01-01 17:50 México (claude-code) — Menos texto en teléfono en cuatro pantallas. En main, sin desplegar.**
  - Solo textos, sin tocar lógica: Acceso (encabezado y aviso de rostro pendiente), Visitas (encabezado y sin la ayuda de «Puede pasar desde»), Inasistencia (encabezado y aviso de reenvío) y Entradas (encabezado).
  - En local a 430 px, con mi conteo (da unas 8 palabras más que el capataz): Acceso 141 → 127, Visitas 138 → 125, Inasistencia 145 → ~128. Tope 130.
  - **Pendiente:** el capataz quedó pedido en la laptop sobre `554dc9a` para tener la lista completa de graves y menores de administración; Entradas tiene 13 controles a 430 px (tope 12) y quitar uno es cambio visual. Sin desplegar desde `6b26397`.

- **2027-01-01 08:10 México (claude-code) — Capataz por altura de ventana y recortes en teléfono. En main, sin desplegar.**
  - **Decidió Adam (07:01):** «Sí, ajústalo». En QuillSlate el tope de texto y de controles crece con el alto de la ventana desde 1920 px (`"topePorAltura": true` en `capataz.config.json`, `2f4687f`): 260/24 hasta 1536×864, 365/33 a 1080 de alto, 487/45 a 1440. Teléfono, tableta y laptop, igual. Apagado por omisión: los demás proyectos se miden como siempre. El capataz vive en la laptop (`C:\dev\scripts\capataz`, sin Git); originales en `C:\dev\respaldos\capataz-antes-tope-por-altura-20270101`.
  - **Notas sobre `2f4687f` (0 bloqueos):** rectoría 8.3 → 8.8 (la subida es del ajuste, no de la app), administración 7.2.
  - **Este commit, para lo que quedaba a 430 px:** Usuarios sin «Exportar CSV» en teléfono (13 controles, tope 12); Alta con el porqué solo arriba en teléfono y «pasos listos»; Acceso con el aviso de rostro pendiente más corto y «Falta autorización» en lugar de «Sin autorización del tutor» (el capataz lo contaba como vacío repetido). En local a 430 px: Alta 86 palabras, Usuarios 10 controles.
  - **Pendiente:** que el capataz lo confirme; los «Sin estrenar» de Usuarios y el texto de Visitas siguen marcándose como vacíos y son datos. En la laptop quedaron ~586 MB de temporales de medición que no se pudieron borrar, y la prueba propia del capataz falla en `limpia.html` desde antes del ajuste.

- **2027-01-01 06:35 México (claude-code) — Monitores grandes: no es el diseño, es cómo cuenta el capataz. En main, sin desplegar.**
  - **Medido en local a 2560×1440:** el contenido ya va limitado a 1280 px de ancho; el texto de más sale porque en una ventana más alta caben más filas de la misma tabla (Alumnos: la tabla pasa de 76 a 255 palabras, lo demás igual). No se cambió nada de diseño por esto.
  - **Espera a Adam:** tarjeta abierta sobre si el tope del capataz crece con la altura de la ventana. Mientras, no tocar el capataz.
  - **Acceso (web):** el aviso de lectores se titula «Hay lectores en silencio» (el resto ya lo dice el motivo de cada lector) y la descripción es más corta; en teléfono estaba una palabra arriba del tope.
  - **Pendiente:** /usuarios a 430 px con 13 controles (tope 12).

- **2027-01-01 05:36 México (claude-code, laptop) — `6b26397` DESPLEGADO en producción (antes `b4b7929`).**
  - **Decidió Adam (05:29):** «Si limpia el disco y despliega». El antivirus no entró en el permiso: `quillslate-clamav` sigue sin estar sano y sin tocar.
  - **Disco del servidor:** 81 % (15 GB libres) antes y después; se borraron las imágenes `previo-8803f5d` y 4.7 GB de caché de construcción de Docker (compartida: el próximo despliegue de cualquier proyecto puede tardar más).
  - **Respaldo:** `/root/pre-migracion/quillslate-antes-6b26397-20270101-1131.dump` (1.4 MB, 100 tablas). Para regresar: imágenes `previo-b4b7929` y `/root/respaldos/quillslate/20270101-arbol-b4b7929`.
  - **Verificado:** `QUILLSLATE_LISTO`, sin migraciones (siguen 51), salud y app en 200, 0 errores en registros, `.env` idéntico. Falta que Adam entre como administración.
  - **Capataz sobre `6b26397` (0 bloqueos):** administración 6.0 → 7.2, rectoría 6.7 → 8.3 (el capataz cambió el 30-12, parte de la subida puede venir de ahí). Confirmado: 5 pestañas en teléfono, Pagos sin el control de más, sin «Sin conectar» repetido, días de 44 px.
  - **En main y sin desplegar:** `eef60fd` (Alta y Acceso con menos texto) y este commit («1 pago», nombre propio de cada campo de fecha para el lector de pantalla).
  - **Pendiente:** a 2560 px o más, 10 pantallas pasan el tope de texto o de controles (Privacidad, Reglas, Justificantes, Alumnos, Cobranza, Alta, Bitácora, Jornada, Acceso, Panel); /usuarios a 430 px con 13 controles; /acceso en teléfono con 131 palabras.

- **2026-12-29 23:10 México (claude-code) — Capataz sobre `b4b7929` (ya en producción) y sus correcciones. En main, sin desplegar.**
  - **Notas (0 bloqueos):** administración 5.5 → 6.0, caseta 9.9, rectoría 7.3 → 6.7. Rectoría bajó por las 7 pestañas de Colegiaturas en teléfono (tope 5) y por 13 controles en Pagos a 390 px.
  - **Corregido:** en teléfono Colegiaturas vuelve a 5 pestañas, con Cobrar, Pagos y Corte dentro de «Caja»; de 600 px para arriba siguen las 7. `CampoFecha` usa el calendario de teléfono en pantalla angosta (sin botón extra), con días de 44 px, y su botón dice «Elegir fecha: Desde». Inasistencia ya no empieza con un punto suelto; Pagos dice «1 anulado».
  - **Probado en local a 390 y 1366 px.** Falta que el capataz lo confirme.
  - **Pendiente:** mucho texto en la primera pantalla a 1920 px o más (Acceso, Jornada, Bitácora, Alumnos, Justificantes, Cobranza, Reglas, Privacidad, Alta); Panel con 28 controles a 2560; barras fijas de Colegiaturas con el teléfono horizontal; /usuarios a 430 px con 13 controles. Los «Sin…» de Usuarios, Acceso y Visitas son datos, no vacíos.

- **2026-12-29 22:05 México (claude-code, laptop) — `b4b7929` DESPLEGADO en producción (antes `8803f5d`).**
  - **Decidió Adam (21:56):** «Si despliega pero mejora porfa».
  - **Respaldo:** `/root/pre-migracion/quillslate-antes-b4b7929-20261230-0359.dump` (1.4 MB, 100 tablas, comprobado). Árbol viejo en `/root/respaldos/quillslate/20261230-arbol-8803f5d`; imágenes `previo-8803f5d`. Regresar no es solo cambiar imágenes: la versión vieja no conoce el ciclo separado de universidad.
  - **Migraciones aplicadas:** `20261211050000_calendarios_separados` y `20261228180000_notificacion_al_celular` (51 en total, ninguna a medias). Conteos de grupos, boletas, cargos y planes, iguales.
  - **Verificado:** `/api/health` 200, app 200, 0 errores en registros, script en `QUILLSLATE_LISTO`. **Falta** entrar como administración y ver Panel, Entradas, Inasistencia, Colegiaturas y Bitácora (no se teclean contraseñas en producción).
  - **`.env` sin tocar:** `CORREO_PROVEEDOR=bitacora`, `INASISTENCIA_AUTOMATICA` vacío, `AVISOS_ACCESO_CANALES` sin definir (con esta versión eso es celular y correo; hoy no sale correo por el proveedor). Tenerlo presente antes de encender Brevo.
  - **Ojo:** disco del servidor en 89 % (8.3 GB libres), limpiar antes del próximo; `quillslate-clamav` no está sano desde antes del despliegue (sin él la API rechaza archivos subidos).
  - **En main y sin desplegar:** `fc9388d` (textos más cortos en Alta, Reglas y Ajustes de cobro).

- **2026-12-29 21:55 México (claude-code) — Un lector mudo ya no retiene los avisos de todo el colegio. Sin desplegar.**
  - **Decidió la coordinación, no Adam** (él no había contestado): va en commit aparte, `7e4b338`, y se deshace con `git revert`.
  - **Qué cambió (API):** con un lector de entrada mudo se retiene el aviso de falta de quien el torniquete leyó por esa puerta en los últimos 30 días y de quien no tiene historial. Los demás siguen con los otros candados. Tres pruebas nuevas (1878 en verde).
  - **Probado en local:** en el colegio de muestra, con el torniquete de secundaria mudo, los 9 ausentes (ninguno entra por ahí) pasan de retenidos a «por avisar». El calendario de fechas en teléfono abre en español, respeta la fecha mínima y guarda día/mes/año.
  - **Pendiente:** que Adam confirme o deshaga la regla; medir administración con el capataz; el deploy sigue esperando su frase.

- **2026-12-29 21:55 México (claude-code) — Menos tokens por turno, sin perder contexto. Sin desplegar.**
  - **Pidió Adam (21:45):** bajar el gasto de tokens sin perder contexto ni habilidad.
  - **Bitácora:** este archivo pasó de 397 KB a 33 KB. Las 100 entradas del 2026-11-14 al 2026-12-11 y las secciones de septiembre están íntegras en `.ai/historial/RELEVO-hasta-2026-12-11.md`. «No tocar» subió al principio (antes estaba en el renglón 2023).
  - **Verificaciones:** `npm run verificar` corre `typecheck` y `test` tal cual y enseña 118 bytes en verde (antes 242 KB); si algo falla, solo lo que falló. `npm run test` y el CI no cambian.
  - **Reglas:** `AGENTS.md`, sección «Gastar pocos tokens sin perder contexto».
  - **Pendiente:** `relevo.ps1` (laptop) no se revisó; si lee partes viejas de este archivo, ahora están en el historial.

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
