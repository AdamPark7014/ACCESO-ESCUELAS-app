# Investigación — plataforma escolar (facial + LMS) en México

Fecha de esta síntesis: **2026-09-03**. Una fuente no es un hecho: cada cifra que mueve precio, multa o hardware lleva fuente y fecha. Donde no hay dos independientes, se marca **sin confirmar**.

## Respuesta corta

El producto correcto **no es un wrapper de Classroom**. Es un SIS + LMS propio, con HCT como actuador de puertas, **sin plantillas biométricas en nuestra base**, consentimiento escrito del tutor por cada menor, y cobro **$300 MXN / alumno / año** en modo híbrido. El facial **no cubre solo** preescolar (altura sugerida de terminal 1.40–1.90 m). El precio es ~19× un control escolar barato de México: se justifica por acceso físico + avisos a padres + aula, no por “asistencia en Excel”.

## Decisiones de producto ya tomadas

| Tema | Decisión |
| --- | --- |
| Precio | **$300 MXN al año por niño** (no USD, no mensual) |
| Niveles | **K-12 completo, incluido preescolar** |
| Nube Hikvision | **Hik-Connect for Teams** primero (no HikGateway en el piloto) |
| Quién cobra a papás | **Híbrido: la escuela decide** (`ESCUELA` / `FAMILIA` / `HIBRIDO`) |

## Hallazgos

### 1. Qué hay en el disco (código propio)

**HIKVISION-apps** (`C:\dev\apps\HIKVISION-apps`): plantilla `hct-monorepo` (NestJS 10 + Prisma + Next 14 + `@hik/client`), worker de eventos con idempotencia, JWT + TenantGuard, bitácora, ADRs 0001–0004. El script `nuevo-proyecto.ps1` **solo** escribe en `HIKVISION-apps\projects\<nombre>`; este repo vive en `C:\dev\apps\ACCESO-ESCUELAS-app` copiado de esa plantilla (no de `smoke-mono-a8b`, que está desactualizado).

**PRODUCTOS-apps**: no hay facial escolar. SchoolOS = pase de lista **manual** + `purpose: student_image`. ClinicOS = ARCO versionado. GymOS = motor fail-closed de torniquete (`evaluateAccess`, anti-passback) **sin** Hikvision. WhatsApp Cloud ya está en el core SaaS; **no** se copió el core de 60 productos a este repo para no arrastrar ClinicOS sucio ni el factory.

**NEXARA**: el producto Hikvision más maduro del taller; misma forma que la plantilla. Este scaffold arranca de la plantilla actual, no de un fork de NEXARA.

### 2. HCT — integración (documentación local SYSCOM, no inventada)

Reglas que mandan (`docs/API-DOCS/HIKVISION/HikConnect-Team/llms.txt` en el taller):

- Auth: `POST /api/hccgw/platform/v1/token/get`. Token 7 días. Base URL = `areaDomain` de la respuesta.
- México → `https://ius.hikcentralconnect.com`. Licencias SYSCOM **solo** en cuentas creadas en región México.
- Rate limit: **5 req/s** por cuenta.
- AK/SK **nunca** en el navegador.
- Alta de persona + rostro: `POST /api/hccgw/person/v1/persons/quick/add` (`photoData` Base64; si > ~200K HCT comprime) o `persons/add` + foto.
- Niveles: `acspm/v1/accesslevel/*`. Lista vacía de recursos **borra** el nivel.
- Marcajes: `acs/v1/event/certificaterecords/search`. Time card: `attendance/v1/report/totaltimecard/list` (turnos se configuran **en el portal**, no por API).
- Eventos: polling `mq/v1/rawmsg/{subscribe,messages,complete}` cada ~500 ms **o** webhook. **Excluyentes**; revertir webhook exige soporte Hikvision (ADR-0001).
- Cuotas: `platform/v1/servicepackage`.

Este repo **no inventa endpoints**. Enrolamiento pasa por `EnrolamientoService` → `altaRapidaPersona`.

### 3. Hardware (primario: manuales Hikvision)

- **DS-K1T673**: “Suggested height for face recognition: **between 1.4 m and 1.9 m**”; distancia 0.3–3 m. Fuente: user manual serie DS-K1T673, p.ej. [megateh.eu PDF](https://www.megateh.eu/files/hikvision/ud24660b-c_baseline_ds-k1t673-series-face-recognition-terminal_user-manual_v1.0_20221128.pdf) (manual fechado 2022-11-28 en el nombre de archivo).
- Estatura típica de un niño de ~6 años ~1.15 m (OMS/CDC; **no** es un dato del datasheet). Conclusión de ingeniería: **preescolar no se diseña “solo facial a 1.5 m de muro”**. Pedestal bajo + QR/tarjeta (`credencialAlterna`) es obligatorio en dominio.
- **Torniquetes** DS-K3B801SX: pedestal con perforación para terminal facial; lectores **no incluidos**; anti-passback en el hardware. Precios de reventa vistos (sin IVA, un solo vendedor): central ~$249,612 MXN y derecho ~$167,563 MXN en jambo.mx — **una sola fuente, agotado, sin confirmar** frente a lista SYSCOM (login). No cotizar instalación con esos números.

HCT OpenAPI **no lista** modelos DS-K3 en `llms.txt`. El torniquete se controla como recurso de acceso (`abrirPuerta` / evento de paso), no como SKU en la API.

### 4. Licencias HCT (México)

Plan gratis documentado por SYSCOM (blog, sin fecha de artículo en el fetch; consultado 2026-09-03): **100 usuarios y 10 puertas/dispositivos** de acceso/asistencia; extra = `HCT-ACCESO-1P-1A` (1 puerta, 50,000 personas, 1 año, **solo región México**). Video gratis 32 canales; extra `HCT-VIDEO-1C-1A`.

Precios de reventa (IVA incl. donde se indica), **no lista SYSCOM** (SYSCOM exige login):

| SKU | Fuente | Fecha en fuente | Precio |
| --- | --- | --- | --- |
| HCT-VIDEO-1C-1A | [Mercax](https://www.mercax.com/p/226154.html) | 23 ago 2026 | $269.67 MXN |
| HCT-VIDEO-1C-1A | [Fiixcom](https://store.fiixcom.mx/product/licencia-hik-connect-teams-gestion-y-monitoreo-de-video-sin-interrupciones-video-en-vivo-y-grabaciones-1-canal-de-video-1-ano/) | sin fecha clara | $341.76 MXN |
| HCT-ACCESO-1P-1A | [Protecno](https://protecno.mx/videovigilancia/243944-hctacceso1p1a-hikvision-hikvision.html) | 30 ago 2026 | $591.21 MXN |
| HCT-ACCESO-1P-1A | [Monitoreadosys](https://monitoreadosys.com/software-vms-y-analiticas-hikvision/hikvision-hctacceso1p1a-hct-acceso-1p-1a-licencia-hik-connect-teams-control-de-acce.html) | sin confirmar fecha | $577.55 MXN |

Contradicción: ~$270 vs ~$342 en video; ~$578 vs ~$591 en acceso. **Cotizar SYSCOM con cuenta de distribuidor** antes de costear un plantel de >10 torniquetes/terminales.

Un colegio de 400 alumnos y 4 torniquetes (8 lectores si IN+OUT) cabe en el free tier de **personas**, no necesariamente de **puertas** (tope 10).

### 5. LFPDPPP 2025 (primario)

- Nueva ley: DOF **20 mar 2025**, vigencia **21 mar 2025**. PDF de trabajo: [SEP/DGESUI](https://dgesui.ses.sep.gob.mx/sites/default/files/2026-01/LFPDPPP.pdf) (espejo; el texto original es el DOF).
- Art. 8: datos **sensibles** → consentimiento **expreso y por escrito** (firma autógrafa, electrónica o mecanismo de autenticación).
- Art. 12: minimización; en sensibles, periodo mínimo indispensable.
- Art. 59 fr. IV: reiteración → 100 a 320,000 **UMA**; en sensibles se puede **duplicar**.
- Art. 64: penas por delitos con sensibles se **duplican**.
- Autoridad: Secretaría Anticorrupción y Buen Gobierno (ya no INAI).
- Definición de “sensibles” en el PDF 2025 **no enumera “biométricos” en la lista enunciativa** (sí genética/salud). La reforma de 2013 y la doctrina tratan rostro/huella como sensibles; **el diseño de este producto los trata como sensibles de todas formas** (fail-closed). Artículo específico de menores en el PDF 2025 revisado: consentimiento vía **representante legal** (ARCO arts. 21/27), no un capítulo largo de niñez. Blogs (Peralta 2025-04-29) afirman interés superior y consentimiento del tutor — **útil, no primario**.

**UMA 2026** (primario DOF 09-ene-2026, vigencia 1-feb-2026): **$117.31** diarios ([nota DOF](https://www.dof.gob.mx/nota_detalle.php?codigo=5778072&fecha=09%2F01%2F2026)).

Multa ilustrativa (no es asesoría legal): 100 UMA ≈ $11,731; 320,000 UMA ≈ $37.5 millones; **×2 si sensibles** en el supuesto del 59-IV. Verificación: abogado de privacidad antes de firmar con un colegio.

### 6. Mercado y precio de $300/año

- **Kárdex.mx** (consultado 2026-09-03): plan Básico **$1,300 / mes** hasta 1,000 alumnos ≈ **$1.30 / alumno / mes** ≈ **$15.60 / año**. Extra $1/alumno/mes. Control de acceso facial es **hardware cotizado aparte**.
- Google Classroom / ClassDojo: **gratis** para escuelas en el núcleo (ClassDojo lo declara “free forever” para schools; Classroom via Workspace for Education).
- RexoCampus: marketing de SIS + biométricos; **precio no publicado**.

$300 MXN/año/niño = $25/mes. Frente a Kárdex software-only es un orden de magnitud más caro; frente a “Classroom gratis + torniquete SYSCOM” el software es el margen. La venta es **seguridad del menor + un solo login para papá** (entrada, tarea, cobro, aviso), no “somos más baratos que Classroom”.

## Contradicciones y huecos

1. HCT **no publica** en OpenAPI el SKU del torniquete; el catálogo SYSCOM y la API no se cruzan solos.
2. Lista de precios SYSCOM **no es pública**; reventa discrepa 20%+.
3. LFPDPPP 2025 no dice “biométrico” en el art. de sensibles; praxis sí. Hueco legal a cerrar con dictamen.
4. Altura 1.40–1.90 m vs K-12: el fabricante no ofrece un modo “niños” documentado en los PDFs citados.
5. SchoolOS de PRODUCTOS-apps **no** se fusionó: CFDI-IEDU y WhatsApp hay que reimplantar o extraer con calma, no copiar un árbol sucio.
6. Webhook HCT sigue **apagado** a propósito.

## Qué verificar antes de vender un piloto

1. Cotización SYSCOM: terminales (2 alturas), torniquetes, `HCT-ACCESO-1P-1A` extras, cuenta HCT región México.
2. Prueba física con niños de preescolar (1.10–1.25 m) y primaria baja en el plantel.
3. Dictamen LFPDPPP: aviso, encargado vs responsable (escuela vs nosotros vs Hikvision), transferencias a HCT (EE.UU./nube).
4. Quién es el **responsable** de datos: casi siempre la escuela; nosotros encargados. Contrato de encargo.
5. PAC / IEDU si se cobra colegiatura + plataforma en el mismo CFDI — **no** está en este scaffold.
6. Stripe vs Mercado Pago para el brazo `FAMILIA` (el core SaaS ya tiene ambos; aquí aún no).

## Fuentes

**Primarias**

- [LFPDPPP PDF (espejo SEP, texto 2025)](https://dgesui.ses.sep.gob.mx/sites/default/files/2026-01/LFPDPPP.pdf)
- [UMA 2026 DOF 09-ene-2026](https://www.dof.gob.mx/nota_detalle.php?codigo=5778072&fecha=09%2F01%2F2026)
- Manual DS-K1T673 (altura 1.4–1.9 m) — PDF Hikvision vía distribuidores
- Taller local: `C:\dev\apps\HIKVISION-apps\docs\API-DOCS\HIKVISION\HikConnect-Team\`
- [Ficha SYSCOM HCT-ACCESO-1P-1A](https://syscom.pro/products/226163) (alcance; no precio)
- [Kárdex precios](https://kardex.mx/)

**Secundarias**

- [SYSCOM blog HCT gratis vs licencia](https://www.syscom.pro/blog/hikconnect-teams-lo-que-es-gratis-en-cada-modulo-y-como-escalar-con-licencias)
- Mercax / Fiixcom / Protecno (reventa)
- Basham / GT / Littler (comentarios a la ley 2025)
- ClassDojo schools FAQ
