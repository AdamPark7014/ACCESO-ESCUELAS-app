# Ops piloto — WhatsApp Cloud (Meta) y correo

Checklist operativo para encender avisos externos en un plantel piloto. Complementa [RUNBOOK-PILOTO.md](./RUNBOOK-PILOTO.md) (día 1) y el código en `apps/api/src/escuela/mensajeria/` y `apps/api/src/escuela/avisos/`.

**Fuente de verdad del catálogo:** `apps/api/src/escuela/mensajeria/plantillas-whatsapp.ts`.

**Antes del piloto en prod:** respaldo Postgres (`bash deploy/acceso-escuelas.sh backup`) y ensayo de restore documentado en [`scripts/RESTORE-POSTGRES.md`](../scripts/RESTORE-POSTGRES.md).

---

## 1. Orden de encendido seguro

No saltarse pasos. El orden evita spam, facturas sorpresa de Meta y colas llenas de `FALLIDO`.

| # | Qué | Por qué |
|---|-----|---------|
| 1 | **DNS del dominio de correo** (SPF, DKIM, DMARC) | Sin esto el correo cae en spam o rebota; `CORREO_DOMINIOS_VERIFICADOS` bloquea el envío si falta. |
| 2 | **Variables de correo** (`CORREO_*`) en modo `bitacora` o `resend` | Validar remitente y dominio antes de tutores reales. |
| 3 | **Plantillas WhatsApp en Meta** (ver §2) | La Cloud API **no acepta texto libre** fuera de la ventana de 24 h; sin plantilla aprobada el tipo no sale por WhatsApp. |
| 4 | **Credenciales WhatsApp** (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, opc. `WHATSAPP_TIMEOUT_MS`) | Vacías = canal omitido (`skipped`), no bloquea el piloto. Timeout: omisión 15 s por llamada a Graph API. |
| 5 | **Preferencias de canal** (portal familia o API) | Por omisión solo `INASISTENCIA` incluye WhatsApp; el resto va a portal y/o correo. |
| 6 | **Prueba con 1 tutor** | Un aviso manual encolado y despachado; revisar bitácora y cola. |
| 7 | **Tope diario** (`WHATSAPP_TOPE_DIARIO`, omisión 200) | Rebasado el tope, el despachador prueba el siguiente canal de la preferencia (normalmente correo). |

**No encender en piloto:** `INASISTENCIA_AUTOMATICA=true`. La inasistencia se dispara a mano con `POST /tenants/:id/inasistencia/ejecutar` (tras previsualizar con `GET /tenants/:id/inasistencia`).

---

## 2. Plantillas que el código espera (Meta)

Todas comparten: **categoría `UTILITY`**, **idioma `es_MX`**, **tres variables de cuerpo** en este orden:

| Variable Meta | Significado en código |
|---------------|----------------------|
| `{{1}}` | Plantel (`marcaNombreCorto` o nombre del tenant) |
| `{{2}}` | Alumno (solo nombre de pila; sin CURP ni teléfono) |
| `{{3}}` | Detalle del aviso (`cuerpo`, aplanado y recortado a 900 caracteres) |

Meta rechaza parámetros con saltos de línea, tabuladores o cuatro espacios seguidos. El cuerpo de la plantilla **no debe empezar ni terminar** en una variable (todas abren con «Aviso de» y cierran con frase fija).

### Catálogo (nombre exacto → tipo de aviso)

| Nombre en Meta | Tipo | Texto para aprobación |
|----------------|------|------------------------|
| `acceso_escuelas_inasistencia` | INASISTENCIA | Aviso de {{1}}: {{2}} no registró entrada al plantel hoy. {{3}} Si ya reportaste la falta, puedes ignorar este mensaje. |
| `acceso_escuelas_entrada` | ENTRADA | Aviso de {{1}}: {{2}} registró su entrada al plantel. {{3}} Consulta el detalle en el portal familia. |
| `acceso_escuelas_salida` | SALIDA | Aviso de {{1}}: {{2}} registró su salida del plantel. {{3}} Consulta el detalle en el portal familia. |
| `acceso_escuelas_cobro` | COBRO | Aviso de {{1}}: hay un cargo pendiente de {{2}}. {{3}} Consulta el detalle en el portal familia. |
| `acceso_escuelas_consentimiento` | CONSENTIMIENTO | Aviso de {{1}}: falta tu autorización para {{2}}. {{3}} Puedes firmarla en el portal familia. |
| `acceso_escuelas_reunion` | REUNION | Aviso de {{1}}: hay una reunión relacionada con {{2}}. {{3}} Consulta el detalle en el portal familia. |
| `acceso_escuelas_digest_semanal` | DIGEST_SEMANAL | Aviso de {{1}}: resumen semanal de {{2}}. {{3}} Consulta el detalle en el portal familia. |

### Inasistencia v2: pendiente de alta en Meta (decisión de Adam, 06-12-2026)

La puerta (torniquete) solo sabe que **no hubo registro de entrada**; la falta la decide el maestro al pasar lista. Por eso la plantilla de inasistencia deja de decir «si ya reportaste la falta». Una plantilla aprobada no se edita, así que va una nueva:

| Campo en Meta | Valor |
|---|---|
| Nombre | `acceso_escuelas_inasistencia_v2` |
| Categoría | **Utilidad** (UTILITY) |
| Idioma | Español (México), `es_MX` |
| Encabezado, pie y botones | Ninguno |
| Cuerpo | `Aviso de {{1}}: hoy no tenemos registro de entrada de {{2}} al plantel. {{3}} Si ya avisaste a la escuela, puedes ignorar este mensaje.` |
| Ejemplo de {{1}} | `Colegio Ejemplo` |
| Ejemplo de {{2}} | `Diego` |
| Ejemplo de {{3}} | `Al corte de las 08:15 no tenemos registro de entrada de Diego (Kínder 1 A).` |

Cuando Meta la marque **Activa**, en el `.env` de producción: `WHATSAPP_PLANTILLAS_APROBADAS=acceso_escuelas_inasistencia_v2` y reiniciar la API. Sin eso se sigue mandando `acceso_escuelas_inasistencia`, que ya está aprobada; nada se rompe mientras tanto. Código: `PLANTILLAS_EN_REVISION` en `apps/api/src/escuela/mensajeria/plantillas-whatsapp.ts`.

### Tanda 1: falta a clase y resumen diario (pendientes de alta en Meta, 07-12-2026)

Dos plantillas nuevas, mismas reglas (Utilidad, `es_MX`, sin encabezado ni botones):

| Nombre | Cuerpo | Ejemplo de {{3}} |
|---|---|---|
| `acceso_escuelas_falta_a_clase` | `Aviso de {{1}}: {{2}} registró su entrada al plantel, pero no está en una de sus clases. {{3}} La prefectura ya está enterada.` | `Sofía entró a la escuela a las 07:21, pero tiene falta en su clase de Matemáticas de hoy. La prefectura ya está enterada.` |
| `acceso_escuelas_resumen_diario` | `Aviso de {{1}}: resumen del día de {{2}}. {{3}} Consulta el detalle en el portal familia.` | `Sofía: entró 07:21, salió 14:05; asistió a 6 de 6 clases; mañana entrega 3 tareas (Matemáticas, Ciencias, Inglés); nueva calificación: Historia 9.` |

Cuando Meta las marque **Activas**, agregarlas a `WHATSAPP_PLANTILLAS_APROBADAS` (separadas por coma) y reiniciar la API. Mientras tanto la falta a clase sale por correo y portal, y el resumen por portal y correo. El resumen **no** va por WhatsApp por omisión (uno al día por familia ≈ 20 al mes); la familia lo puede pedir en sus preferencias.

| Variable / ruta | Uso |
|---|---|
| `FALTA_A_CLASE_ACTIVO=true` (+ `FALTA_A_CLASE_TENANTS`) | Cada 5 min: faltas del pase de lista de hoy con 10 min de gracia × torniquete. Alerta en el panel de alertas de puerta (prefectura) y aviso `FALTA_A_CLASE` a cada tutor. |
| `RESUMEN_DIARIO_ACTIVO=true` (+ `RESUMEN_DIARIO_TENANTS`) | Lunes a viernes 19:00 CDMX: aviso `RESUMEN_DIARIO` por tutor. Se calla si el plantel no tuvo pasos ni pases ese día. |
| `POST /tenants/:id/avisos/falta-a-clase` | Disparo manual (ADMIN/DIRECTOR, plantel entero). Idempotente. |
| `POST /tenants/:id/avisos/resumen-diario` | Disparo manual del resumen de hoy. Idempotente. |

### Tipos sin plantilla (no van por WhatsApp)

`TAREA`, `CALIFICACION`, `BOLETA` → `null` en el catálogo. La API rechaza guardar preferencia con WhatsApp para esos tipos; la cola marca `FALLIDO` permanente si se intentara.

### Digest semanal (Bergman & Chan)

Un aviso por tutor y semana con faltas del periodo, promedio y entregas pendientes. **Apagado por omisión.**

| Variable / ruta | Uso |
|-----------------|-----|
| `DIGEST_SEMANAL_ACTIVO=true` | Enciende el cron (lunes ~13:00 UTC). |
| `DIGEST_SEMANAL_TENANTS=id1,id2` | Allowlist opcional; vacío = todos los tenants (peligroso en staging). |
| `POST /tenants/:id/avisos/digest-semanal` | Disparo manual (ADMIN/DIRECTOR/SUPER_ADMIN). |

Dar de alta la plantilla en Meta **antes** de encender el flag en prod.

### Canales por omisión (sin preferencia del tutor)

Definidos en `apps/api/src/escuela/avisos/politica-canal.ts`:

| Tipo | Canales por omisión |
|------|---------------------|
| INASISTENCIA | INAPP, WHATSAPP, CORREO |
| DIGEST_SEMANAL | INAPP, WHATSAPP, CORREO |
| BOLETA, REUNION, COBRO, CONSENTIMIENTO | INAPP, CORREO |
| ENTRADA, SALIDA, TAREA, CALIFICACION | INAPP |

ENTRADA y SALIDA tienen plantilla en Meta pero **no** salen por WhatsApp salvo que el tutor lo pida explícitamente (costo: ~2 mensajes/día/alumno).

---

## 3. Pasos en Meta Business / WhatsApp Cloud

1. **Cuenta:** Meta Business Suite con app de WhatsApp Cloud API; número de teléfono verificado y `PHONE_NUMBER_ID` anotado para `.env`.
2. **Token:** token de acceso de larga duración (System User o app) con permiso `whatsapp_business_messaging` → `WHATSAPP_TOKEN`.
3. **Plantillas:** Administrador de WhatsApp → **Herramientas** → **Plantillas de mensajes** → **Crear plantilla**.
   - Categoría: **Utilidad** (UTILITY).
   - Idioma: **Español (MEX)** (`es_MX`).
   - Nombre: **exactamente** como en la tabla §2 (minúsculas, guion bajo).
   - Cuerpo: copiar el `textoParaAprobacion` del repo; las tres variables van en el orden indicado.
   - Sin encabezado, pie ni botones (el adaptador solo manda `components: [{ type: 'body', parameters: [...] }]`).
4. **Enviar a revisión** por cada plantilla. La aprobación tarda **horas a días**; empezar **antes** del piloto.
5. **Verificar estado** «Aprobada» antes de poner credenciales en producción. Nombre o idioma distinto → HTTP 400 permanente en cola.

Referencia API usada por el adaptador: `POST https://graph.facebook.com/v21.0/{PHONE_NUMBER_ID}/messages` con `type: "template"`.

---

## 4. Límites y comportamiento

### Ventana de 24 horas

Meta solo permite **texto libre** si la familia escribió al número en las últimas 24 h. Un aviso escolar saliente **nunca** cae en esa ventana → **todo** aviso externo por WhatsApp debe ser plantilla aprobada. El código no intenta texto libre.

### Tope diario `WHATSAPP_TOPE_DIARIO`

- Variable de entorno; **omisión: 200** mensajes WhatsApp **por plantel y por día escolar** (zona horaria del colegio, no UTC).
- Cuenta filas `Notificacion` con `canal = WHATSAPP` y `enviadaEn` en el día.
- Rebasado el tope: el despachador **no** usa WhatsApp y prueba el siguiente canal de la preferencia del tutor (p. ej. CORREO).
- Motivo de costo (`.env.example`): 200 familias × 1 aviso/día ≈ 4 000 mensajes/mes vs. ingreso ~$300 MXN/alumno/año.

### Cola y reintentos

- Los avisos se encolan (`Notificacion` PENDIENTE); el despachador corre cada minuto (`AVISOS_DESPACHO_ACTIVO=1`).
- Forzar una pasada: `POST /tenants/:id/avisos/cola/despachar`.
- Preferencias tutor: `GET/PUT /tenants/:id/avisos/preferencias/:tipo`.

### Errores permanentes (no reintenta)

Plantilla inexistente, token inválido (401/403), número sin WhatsApp, parámetros inválidos (400). Revisar columna `error` de la notificación.

---

## 5. Correo — SPF, DKIM, DMARC

El dominio que importa es el de **`CORREO_REMITENTE`** (p. ej. `avisos@colegio.mx`), no necesariamente el host de `PUBLIC_WEB_URL` (portal web). Si ambos comparten dominio, un solo set DNS sirve; si el correo sale de un subdominio distinto, verificar **ese** dominio en el proveedor.

Proveedores soportados hoy: **`resend`** (producción) y **`bitacora`** (solo log, piloto local). Ver `apps/api/src/escuela/mensajeria/correo.ts`.

### Variables `.env`

| Variable | Uso |
|----------|-----|
| `CORREO_PROVEEDOR` | `bitacora` (dev) o `resend`. Vacío + `CORREO_API_KEY` → asume `resend`. |
| `CORREO_API_KEY` | Llave del proveedor (nunca en repo). |
| `CORREO_REMITENTE` | Ej. `Colegio X <avisos@tu-dominio.mx>` |
| `CORREO_RESPONDER_A` | Opcional; buzón humano para respuestas. |
| `CORREO_DOMINIOS_VERIFICADOS` | Lista separada por comas; **obligatoria** para enviar. El dominio del remitente debe estar en la lista. |

### Checklist DNS (genérico)

Publicar en el DNS del dominio del remitente **antes** del primer correo real:

| Registro | Tipo | Nombre / host | Valor (orientativo) |
|----------|------|---------------|---------------------|
| **SPF** | TXT | `@` (raíz del dominio) | `v=spf1 include:<mecanismo-del-proveedor> ~all` — un solo registro SPF; si ya existe, **añadir** el `include`, no duplicar. |
| **DKIM** | CNAME o TXT | Lo indica el proveedor al verificar el dominio (p. ej. selector `_domainkey`) | Copiar los registros exactos del panel de verificación. |
| **DMARC** | TXT | `_dmarc` | Empezar con `v=DMARC1; p=none; rua=mailto:dmarc@tu-dominio.mx` para observar informes; subir a `p=quarantine` cuando SPF/DKIM pasen limpio. |

Pasos operativos:

1. Alta del dominio en el proveedor de correo transaccional.
2. Copiar registros SPF y DKIM al DNS (registrar del dominio o Cloudflare).
3. Esperar propagación (minutos a 48 h).
4. Confirmar verificación en el panel del proveedor.
5. Poner el dominio en `CORREO_DOMINIOS_VERIFICADOS`.
6. Prueba: un aviso de tipo `BOLETA` o `COBRO` a un tutor con correo real y `CORREO_PROVEEDOR=resend`.

Sin `CORREO_DOMINIOS_VERIFICADOS` la cola marca **FALLIDO** permanente con el motivo escrito (fail-closed a propósito).

---

## 6. Prueba controlada (1 tutor)

1. Tutor piloto con **teléfono** (WhatsApp) y **correo** válidos en expediente.
2. Opcional: `PUT /tenants/:id/avisos/preferencias/INASISTENCIA` con `["INAPP","WHATSAPP","CORREO"]` (es la omisión).
3. **No** activar `INASISTENCIA_AUTOMATICA`.
4. `GET /tenants/:id/inasistencia` — revisar lista antes de encolar.
5. `POST /tenants/:id/inasistencia/ejecutar` — encola notificaciones PENDIENTE.
6. Esperar despacho (~1 min) o `POST /tenants/:id/avisos/cola/despachar`.
7. Confirmar: mensaje WhatsApp con plantilla `acceso_escuelas_inasistencia`, fila `ENVIADO`, portal familia con el aviso INAPP.

Para probar solo correo sin WhatsApp: dejar `WHATSAPP_TOKEN` vacío o quitar WHATSAPP de la preferencia del tutor.

---

## 7. Referencias en repo

- Plantillas: `apps/api/src/escuela/mensajeria/plantillas-whatsapp.ts`
- Adaptador WhatsApp: `apps/api/src/escuela/mensajeria/whatsapp-cloud.ts`
- Política de canales: `apps/api/src/escuela/avisos/politica-canal.ts`
- Preferencias: `apps/api/src/escuela/avisos/preferencias.service.ts`
- Despachador y tope: `apps/api/src/escuela/avisos/despachador.service.ts`
- Correo: `apps/api/src/escuela/mensajeria/correo.ts`
- Variables: `.env.example` (secciones Avisos, WhatsApp, Correo, Pagos con `PASARELA_TIMEOUT_MS`)
- Backup / restore: `deploy/acceso-escuelas.sh backup`, `scripts/RESTORE-POSTGRES.md`
