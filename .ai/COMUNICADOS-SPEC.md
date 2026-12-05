# Comunicados, mensajes directos y «Enterado» (spec delta, 05-12-2026)

Decisión de Adam por tarjeta, 05-12 19:59 UTC («Sí, aplica las 3»). Hoy no existe nada de esto (inventario:
`C:\dev\datos\proyectos-claude\sistema-escolar\recorrido-2026-12-05\INVENTARIO-comunicados.md`). Todo es AGREGA; solo se MODIFICA
una línea de cada enumeración de `TipoNotificacion`. Nada se QUITA.

## Qué verá Adam funcionando
- Una maestra abre **Mensajes**, escribe a la mamá de un alumno de su grupo y ve las burbujas por día con «enviado / visto».
  La mamá recibe el aviso «Tienes un mensaje nuevo» (sin el contenido) y le contesta desde su teléfono o la web.
- Administración, rectoría, una dirección o una maestra redactan un **comunicado** con adjunto, eligen plantel, nivel, grupo o
  curso (según lo que su cargo permita) y marcan si piden «Enterado». Ven quién lo leyó, quién confirmó y quién no.
- La dirección ve «Conversaciones reportadas» solo si alguien de la conversación tocó **Reportar**; cada vez que la abre queda
  en la bitácora quién, cuándo y cuál.

## Roles y capacidades (`packages/dominio/src/acceso.ts`)
| Capacidad | Quién | Ámbito |
|---|---|---|
| `puedeEnviarComunicados` | ADMIN, DIRECTOR (recortada a su nivel/carrera), DOCENTE (sus grupos/cursos); RECTOR entra «como» DIRECTOR por `'*'` | `comunicacion` (nuevo) |
| `puedeVerComunicados` | TUTOR, ALUMNO (reciben) | `familia` |
| `puedeMensajearFamilias` | DOCENTE | `comunicacion` |
| `puedeMensajearDocentes` | TUTOR | `familia` |
| `puedeRevisarConversacionReportada` | DIRECTOR con alcance, RECTOR. ADMIN no (decisión abierta) | `comunicacion` |
Las cinco quedan fuera del comodín de SUPER_ADMIN (soporte no manda ni lee). CAJA, PREFECTO, RECEPCION, OPERADOR, ORIENTADOR,
CONTROL_ESCOLAR y DIRECTOR_ACADEMICO no tienen ninguna (ningún ámbito de sus equivalencias es `comunicacion`).

## Reglas (puras, en `packages/dominio/src/comunicados.ts`)
- Destinos: `PLANTEL | NIVEL | PROGRAMA | GRUPO | CURSO`. ADMIN y RECTOR: todos. DIRECTOR recortada: NIVEL si el nivel está en su
  alcance, PROGRAMA si la carrera está, GRUPO y CURSO si el grupo cae en su recorte; nunca PLANTEL; sin asignación, nada (falla
  cerrado). DOCENTE: solo GRUPO y CURSO que da o de los que es titular. Cualquier otro rol: nada.
- Llega a los **tutores** de los alumnos activos del destino y, si tienen cuenta activa, a los **alumnos**.
- Mensajes: un maestro y una familia solo conversan si la familia tiene un alumno activo en un grupo que el maestro atiende. El
  historial se conserva aunque el vínculo termine (solo se bloquea escribir).
- Revisión: solo con un reporte abierto (`REPORTE` de cualquiera de los dos lados; `ALERTA` queda modelada, sin generador). Cada
  apertura crea `RevisionConversacion` y una entrada de bitácora.
- Límites: título 160, cuerpo 5000, mensaje 2000, hasta 5 adjuntos PDF o imagen (tipo por firma de bytes, 25 MB, antivirus: el
  mismo `EntregasService.verificarArchivos`).

## Contrato de la API (`/api/tenants/:tenantId`, JWT; el cuerpo de un mensaje nunca va a la bitácora)
Comunicados (`ComunicadosController`):
- `POST comunicados` multipart: `titulo`, `cuerpo`, `pideConfirmacion` ('true'|'false'), `destinos` (JSON: `[{tipo, nivel?, programaId?, grupoId?, cursoId?}]`), `archivos` (0-5). → `{id, titulo, creadoEn, pideConfirmacion, destinatarios:{familias, alumnos, total}, adjuntos}`
- `GET comunicados/destinos` → `{puedePlantel, niveles:[{nivel, etiqueta}], programas:[{id, nombre}], grupos:[{id, nombre, nivel}], cursos:[{id, nombre, grupoId, grupoNombre}]}` (solo lo que el rol puede elegir)
- `GET comunicados/enviados?pagina=` → `{total, items:[{id, titulo, creadoEn, pideConfirmacion, destinos:[string], conteos:{total, sinLeer, leidos, enterados}}]}`
- `GET comunicados/enviados/:id?estado=SIN_LEER|LEIDO|ENTERADO&pagina=` → `{comunicado, conteos, destinatarios:{total, items:[{id, nombre, tipo:'FAMILIA'|'ALUMNO', detalle, estado, leidoEn, enteradoEn}]}}`
- `GET comunicados?pagina=` (TUTOR/ALUMNO) → `{total, sinLeer, items:[{id, titulo, extracto, autor:{nombre, etiquetaRol}, creadoEn, pideConfirmacion, leidoEn, enteradoEn, adjuntos}]}`
- `GET comunicados/:id` → `{id, titulo, cuerpo, autor, creadoEn, pideConfirmacion, destinos:[string], adjuntos:[{id, nombre, tipo, bytes}], leidoEn, enteradoEn}` (destinatario o autor)
- `POST comunicados/:id/leido` → `{leidoEn}`; `POST comunicados/:id/enterado` → `{leidoEn, enteradoEn}` (422 si no pedía confirmación); idempotentes
- `GET comunicados/:id/adjuntos/:adjuntoId` → binario con `Content-Disposition: attachment`
Conversaciones (`ConversacionesController`, DOCENTE y TUTOR):
- `GET conversaciones/contactos` → `{contactos:[{id, nombre, detalle, conversacionId}]}` (DOCENTE: tutores de sus alumnos; TUTOR: maestros de sus hijos)
- `GET conversaciones` → `{totalNoLeidos, items:[{id, contraparte:{id, nombre, detalle}, ultimo:{extracto, creadoEn, mio, visto}|null, noLeidos}]}`
- `POST conversaciones` `{contraparteId, cuerpo, clienteId?}` → `{conversacionId, mensaje}` (crea o reutiliza)
- `GET conversaciones/:id?antes=<mensajeId>&limite=` → `{conversacion:{id, contraparte, puedeEscribir, motivoBloqueo, avisoEscuela}, mensajes:[{id, mio, cuerpo, creadoEn, leidoEn}], hayMas}` (cronológico ascendente)
- `POST conversaciones/:id/mensajes` `{cuerpo, clienteId}` → mensaje (idempotente por `clienteId`); `POST conversaciones/:id/leido`; `POST conversaciones/:id/ocultar`; `POST conversaciones/:id/mensajes/:mensajeId/ocultar`; `POST conversaciones/:id/reportar` `{descripcion}`
- `GET conversaciones/resumen` → `{noLeidos}`
Revisión (`ConversacionesReportadasController`, DIRECTOR/RECTOR):
- `GET conversaciones-reportadas?estado=ABIERTO|ATENDIDO` → `{items:[{id, conversacionId, origen, reportadoPor:{nombre, lado}, descripcion, creadoEn, estado, docente, familia, revisiones}]}`
- `POST conversaciones-reportadas/:id/revisar` → `{reporte, mensajes:[todos, incluso los ocultados], revision:{id, creadoEn}}` (bitácora `conversaciones.revisar`)
- `POST conversaciones-reportadas/:id/cerrar` `{descripcion?}`
Avisos: `Notificacion.tipo` `COMUNICADO` (INAPP+CORREO por omisión) y `MENSAJE` (INAPP+CORREO sin contenido); `Notificacion.comunicadoId` /
`conversacionId` llevan al registro exacto. Por tutor y por alumno con cuenta, una vez por comunicado; un solo aviso de mensaje
mientras haya uno sin leer de esa conversación.

## Fuera de alcance / decisiones abiertas
Alerta automática que cree reportes `ALERTA` (qué la dispara); avisos al personal de dirección cuando hay un reporte (no hay
campana de personal); adjuntos dentro de mensajes directos; que ADMIN pueda revisar; comunicados a personal.
