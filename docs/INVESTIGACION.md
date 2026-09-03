# Investigación — plataforma escolar (facial + LMS) en México

Fecha de esta síntesis: **2026-09-03**. Una fuente no es un hecho: cada cifra que mueve precio, multa o hardware lleva fuente y fecha. Donde no hay dos independientes, se marca **sin confirmar**.

## Respuesta corta

El producto correcto **no es un wrapper de Classroom**. Es un SIS + LMS propio, con HCT como actuador de puertas, **sin plantillas biométricas en nuestra base**, consentimiento escrito del tutor por cada menor, y cobro **$300 MXN / alumno / año** en modo híbrido. El facial **no cubre solo** preescolar (altura sugerida de terminal 1.40–1.90 m). El precio queda en el extremo alto del mercado escolar mexicano (de $15.60 a $90 por alumno al año en software puro) y el competidor directo, Skolable, **ya vende facial más avisos a padres**. Se justifica por el paquete completo — puerta, aula y expediente de privacidad en un solo login — no por la asistencia.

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
- **Terminal recomendada para colegio: DS-K1T343MWX** (serie Value MinMoe): 1,500 rostros, 3,000 tarjetas, lectura de QR, WiFi, reconocimiento en 0.3–1.5 m, altura de instalación sugerida 1.45 m. Precio de reventa **$2,018 – $3,158 MXN** (marketplace Hikvision México y Sanborns, consultados 2026-09-03). La DS-K1T673 del manual citado arriba es la referencia de altura, pero es de gama alta para un carril escolar.
- **Torniquete: DS-K3G411LXR**, trípode, **$12,896 – $15,278 MXN** ([Grupo Reysa](https://gruporeysa.com); [Relematic](https://relematic.mx) con IVA incluido, ambos consultados 2026-09-03; dos fuentes independientes). Más de 35 personas por minuto, **una entrada de alarma de incendio que deja caer los brazos**, dos botones de salida, ciclo medio entre fallos > 3 millones.
- **Corrección de una cifra que estaba fuera de rango**: una versión previa de esta investigación cotizó el **DS-K3B801SX** en ~$249,612 MXN (una sola fuente, agotada). Ese equipo es un *speed gate* de vestíbulo corporativo, no lo que lleva un colegio. Con el trípode, el carril completo baja **un orden de magnitud**.

**Costo por carril (reventa, 2026-09-03; falta cotización SYSCOM):**

| Concepto | Mínimo | Máximo |
| --- | ---: | ---: |
| Torniquete trípode DS-K3G411LXR | $12,896 | $15,278 |
| Terminal facial DS-K1T343MWX | $2,018 | $3,158 |
| Licencia HCT-ACCESO-1P-1A (1 año) | $507 | $815 |
| **Total por carril** | **$15,421** | **$19,251** |

No incluye instalación, obra civil, pedestal bajo de preescolar ni el segundo lector si se quiere sentido de entrada y salida por hardware.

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

**Corrección al costeo del plan gratuito.** Una versión previa de este documento decía que un colegio de 400 alumnos «cabe en el free tier de personas». No cabe: el plan gratuito es de **100 usuarios** ([blog SYSCOM](https://www.syscom.pro/blog/hikconnect-teams-lo-que-es-gratis-en-cada-modulo-y-como-escalar-con-licencias), artículo fechado 7-ago-2026), y un colegio de 400 alumnos más tutores y personal ronda las **1,200 personas**, doce veces el tope. Se topan los dos límites, no solo el de puertas.

El golpe económico parece menor, porque las fichas de los SKU de acceso describen la licencia como «1 puerta, 50,000 personas»: al licenciar la puerta, el límite de personas dejaría de morder. **Sin confirmar** — es exactamente lo que hay que preguntarle a SYSCOM antes de cotizar, porque de ahí depende si el costo de licencia escala por puerta (barato) o por alumno (caro).

Con el supuesto de licencia por puerta, un plantel de 400 alumnos con 4 carriles paga del orden de **$2,000 – $3,300 MXN al año** en licencias, entre $5 y $8 por alumno. Sobre los $300 de ingreso anual por alumno es cerca del 2 %.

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
- **Skolable** (skolable.com, consultado 2026-09-03): plataforma mexicana de control de entradas y salidas escolares. **Ya hace reconocimiento facial**, no solo QR: su propio material describe el acceso de «alumnos, colaboradores, tutores y visitantes mediante un código QR o reconocimiento facial», con aviso a los padres, pases de salida y control de aforo. Se contrata por la escuela y el precio va por número de alumnos; **la tarifa no es pública** (hay que pedirla). Cubierta por Forbes México y El Universal.
- **Classentia** (consultado 2026-09-03): $599 / $1,199 / $1,999 MXN al mes según tramo (≤80, ≤200, ≤500 alumnos) ≈ **$48 a $90 por alumno al año**.

**Corrección al posicionamiento.** Una versión previa de esta investigación comparaba solo contra plataformas sin hardware y concluía que el precio era «~19× un control escolar barato». Eso mide contra el competidor equivocado. El rango real del mercado escolar mexicano va de **$15.60** (Kárdex) a **$90** (Classentia) por alumno al año en software puro, y arriba está Skolable, que **ya vende justo lo que aquí se propone** — facial más avisos a padres — sin publicar precio.

Entonces la pregunta comercial no es «por qué cobras más que Kárdex», sino **«en qué eres mejor que Skolable»**. Las tres respuestas defendibles:

1. **Un solo login para el papá**: entrada, tarea, boleta, cobro y aviso en el mismo lugar. Skolable resuelve la puerta; no es el aula.
2. **El expediente de privacidad como producto**: aviso versionado, consentimiento sellado por menor, reloj ARCO y constancia de cancelación. Es lo que un colegio necesita para defender el proyecto ante los padres y ante la autoridad, y casi nadie lo vende hecho.
3. **La escuela decide quién paga** (política de cobro por colegio), en vez de imponer el modelo.

$300 MXN al año por niño son $25 al mes. Es el extremo alto del rango, y solo se sostiene si el paquete incluye el aula y el expediente de privacidad. Vendido como «control de acceso», es caro.

**Nota fiscal para el material de venta:** la cuota de plataforma **no es deducible** para el papá. Solo la colegiatura con complemento educativo lo es, y con topes anuales por nivel. Si la escuela mete los $300 dentro del mismo comprobante de la colegiatura, contamina la deducción de la familia. Debe ir en un concepto aparte.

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
- [SYSCOM blog: qué es gratis en cada módulo de HCT](https://www.syscom.pro/blog/hikconnect-teams-lo-que-es-gratis-en-cada-modulo-y-como-escalar-con-licencias) (7-ago-2026) — 100 usuarios y 10 puertas en el plan gratuito
- Fichas y precios de reventa DS-K3G411LXR (Grupo Reysa, Relematic) y DS-K1T343MWX (Hikvision México, Sanborns), consultados 2026-09-03
- [Skolable](https://skolable.com/) — competidor directo con QR y reconocimiento facial
- [Classentia](https://classentia.com/) — precios por tramo de alumnos

**Secundarias**

- [SYSCOM blog HCT gratis vs licencia](https://www.syscom.pro/blog/hikconnect-teams-lo-que-es-gratis-en-cada-modulo-y-como-escalar-con-licencias)
- Mercax / Fiixcom / Protecno (reventa)
- Basham / GT / Littler (comentarios a la ley 2025)
- ClassDojo schools FAQ
