# Plan de construcción — ACCESO-ESCUELAS

Producto: plataforma K-12 (México) = **acceso facial/torniquete (HCT)** + **asistencia** + **aula tipo Classroom/Blackboard (propia)** + **cobro $300 MXN/año/alumno en modo híbrido**.

Investigación: [INVESTIGACION.md](./INVESTIGACION.md). Objeciones de privacidad para la junta de padres: [OBJECIONES.md](./OBJECIONES.md). Evacuación: [ADR-0010](./ADR-0010-evacuacion-y-fail-safe.md).

## Arquitectura

```
Padres / docentes / dirección     Terminal MinMoe + torniquete
        │                                    │
   apps/web (Next 14)              Hik-Connect for Teams (nube MX)
        │                                    │
   apps/api (Nest 10)  ── AK/SK, 5 req/s ──►  OpenAPI hccgw
        │
   Postgres (Prisma)   ← solo personId, eventos, consentimientos
                         NUNCA plantilla de rostro
```

- Un **Tenant** = un colegio (o red, si aíslan por `Sitio`/área HCT).
- HCT **no es multi-tenant**: el aislamiento es nuestro (`TenantGuard`).
- Enrolar rostro: `ConsentimientoService.exigirEnrolamiento` → `EnrolamientoService` → `persons/quick/add`.
- Asistencia: worker HCT (`EventosService`, polling) → `AsistenciaService.proyectarDesdeEventos`.
- Aula: `LmsService` + `AulaController` (materiales URL, rúbricas, calendario; no SCORM).
- Cobro: `PagosService` + `CargoPlataforma` a $300.00 (`30000` centavos).

## Fases

### F0 — Hecho en este scaffold

- Monorepo desde `hct-monorepo` (auth JWT, bitácora, HCT client, Docker).
- Dominio escolar en Prisma + API `/tenants/:id/{alumnos,asistencia,cobranza,cursos}`.
- Puerta de consentimiento + motor de acceso (tests Jest).
- Panel: Alumnos, Asistencia, Aula.
- Seed: ciclo 2026-2027, grupo, aviso de privacidad v1.

### F1 — Piloto de un plantel (acceso + papás) — HECHO en gran parte

Inventario entregado:

- Portal familia API + web (`/familia`, `/familia/avisos`) con rol `TUTOR`.
- Consentimientos en portal (`FACIAL_BIOMETRICO`, comunicaciones, LMS).
- Enrolamiento con foto **solo** tras consentimiento; UI `/acceso` + QR preescolar.
- Niveles de acceso (espejo local) + sync sitios desde onboarding.
- Onboarding plantel (`/onboarding`): diagnóstico HCT → sync → niveles → recordatorios.
- Avisos INAPP + puerto WhatsApp Cloud (`WHATSAPP_*`; vacío = solo INAPP).
- Seed: admin / docente / tutor demo + familia + alumno.
- `hik:doctor` y runbook día 1: [RUNBOOK-PILOTO.md](./RUNBOOK-PILOTO.md).

Pendiente operativo (no código):

- Cuenta HCT región México **en vivo** + `hik:doctor` en verde contra hardware real.
- Mapa de puertas reales → `Sitio`/`Puerta` en el plantel piloto.
- App Expo nativa: **aplazada** (el portal web cubre el piloto).

### F2 — Aula profesional — HECHO en gran parte

Inventario entregado:

- `LmsService` + `AulaController`: cursos, tareas, materiales (URL), comentarios, entregas.
- Rúbricas / criterios + `puntosMaximosRubrica` (tests dominio).
- Calendario escolar (API + web `/calendario`).
- Rol DOCENTE/staff muta; TUTOR lee / comenta / entrega solo hijos (`RelacionTutorAlumno`).
- Panel `/aula` usable; helpers `api.escuela.*` / `api.lms.*`.
- Boletas / calificaciones (snapshot JSON; **no** afirma SEP) — `/boletas`.

Huecos menores: SCORM no; e2e browser del flujo tutor autenticado pendiente de entorno limpio.

### F3 — Dinero — HECHO (API + panel; sin CFDI)

- `PagosService.checkout`: DEMO / Stripe Checkout Session / MP Preference. Sin `STRIPE_SECRET_KEY` o `MERCADOPAGO_ACCESS_TOKEN` → DEMO (marca `PAGADO`, `idempotencyKey=demo:{cargoId}`). Nunca llama Stripe sin key.
- Webhooks `@Publico`: `POST /api/webhooks/pagos/stripe` (Stripe-Signature + rawBody) y `…/mercadopago` (HMAC si hay `MERCADOPAGO_WEBHOOK_SECRET`; si no, exige `x-signature` y loguea el gap).
- Condonar: ADMIN/DIRECTOR, motivo ≥ 8. TUTOR solo checkout de cargos FAMILIA/PENDIENTE de sus hijos.
- Panel `/cobranza`: resumen + emitir (staff), pagar DEMO, dialog condonar. Nav ya incluye Cobranza para staff y tutor.
- CFDI/IEDU: **no** (dictamen SAT aparte) — gap explícito.

### F4 — Privacidad de verdad — HECHO en gran parte

Inventario entregado:

- Runtime ARCO: `SolicitudArco`, reloj 20+15 días, `PrivacidadService`, API + web `/privacidad`.
- Aviso de privacidad versionado (seed v1) + hash.
- Cancelación con huella en flujo ARCO (best-effort hacia HCT).
- Contrato de encargo escuela ↔ nosotros ↔ Hikvision: [CONTRATO-ENCARGO.md](./CONTRATO-ENCARGO.md) (**no es asesoría legal**).
- Retención de eventos: `EVENTOS_RETENCION_DIAS` (1825 = 5 años por omisión) + cron a las 4 AM. Antes de borrar exporta a CSV cifrado por plantel y ciclo (`retencion/<plantel>/<ciclo>/`); si la subida falla, ese plantel no se purga.
- Runbook piloto: [RUNBOOK-PILOTO.md](./RUNBOOK-PILOTO.md).

Huecos: UI privacidad sin e2e formal; cancelación HCT sigue best-effort.

### F5 — Escala — decisión tenancy HCT documentada

- **Una cuenta HCT por colegio** en producción hasta confirmación SYSCOM de aislamiento por área: [ADR-0009](./ADR-0009-cuenta-hct-por-colegio.md) (cierra el hueco abierto en ADR-0002). Costo extra típico: `HCT-ACCESO-1P-1A`. No compartir AK/SK entre tenants.
- HikGateway **solo** si un colegio prohíbe biométricos en nube.
- No activar webhook HCT sin ticket de soporte.

## Gaps abiertos (producto / ops)

| Gap | Nota |
| --- | --- |
| **CFDI / IEDU** | Fuera de F3; dictamen SAT aparte |
| **App Expo** | Aplazada; portal web cubre piloto |
| **Cuenta HCT en vivo** | Credenciales reales + plantel con `hik:doctor` verde |
| **Cotización SYSCOM** | Hardware (MinMoe, torniquete) **antes** de firmar; precios web ≠ lista |

## Hardware de referencia (piloto)

| Uso | Pieza | Precio de reventa (2026-09-03) | Nota |
| --- | --- | ---: | --- |
| Primaria+ | Terminal MinMoe DS-K1T343MWX | $2,018 – $3,158 | 1,500 rostros, QR, WiFi; altura de rostro 1.40–1.90 m |
| Preescolar | Misma terminal en pedestal bajo **o** QR del tutor | — | `credencialAlterna=true` |
| Carril | Torniquete trípode DS-K3G411LXR | $12,896 – $15,278 | >35 personas/min; **entrada de alarma de incendio que deja caer los brazos** |
| Licencia | HCT-ACCESO-1P-1A | $507 – $815 / año | Por puerta; el plan gratuito solo cubre 100 personas y 10 puertas |
| Nube | HCT Teams | — | Polling 500 ms |

**Carril completo: $15,421 – $19,251 MXN**, sin instalación ni obra civil.

Una versión previa cotizaba el speed gate DS-K3B801SX en ~$249,612 (fuente única, agotada). Ese equipo es de vestíbulo corporativo; con el trípode el carril baja un orden de magnitud. Detalle y fuentes en [INVESTIGACION.md](./INVESTIGACION.md) §3.

Cotización SYSCOM **antes** de firmar. Precios de internet de torniquetes no son lista.

## No hacer

- Guardar `photoData` / templates en Postgres o S3 “por si acaso”.
- Llamar HCT desde el browser.
- Inventar endpoints.
- Encender webhook “para probar”.
- Copiar PRODUCTOS-apps con el árbol sucio de ClinicOS.
- Prometer certificación SEP o cumplimiento LFPDPPP en copy de marketing.

## Cómo correr

```bash
cd C:\dev\apps\ACCESO-ESCUELAS-app
npm install
# llena HCT_APP_KEY y HCT_SECRET_KEY en .env
docker compose up -d
npm run local:setup
npm test
npm run hik:doctor
npm run dev
```

Panel http://localhost:3000 · Swagger http://localhost:3001/api/docs

Smoke local: `npm run smoke` (build hct-client + tests; si la API ya escucha en 3001, también health/login/resumen). Con `nest --watch` abierto, `prisma generate` puede dar EPERM en Windows — el script lo tolera si el client ya existe.

Usuarios demo del seed: `admin@` / `director@` / `docente@` / `tutor@` / `recepcion@acceso-escuelas.mx` (misma contraseña: `SEED_ADMIN_PASSWORD` o `CambiaEstaPassword.2026`). Detalle en [README.md](../README.md).

### Estado integración (2026-09-03)

- Dominio F1–F4 + sink asistencia + sentido de puerta + panel/nav endurecido: **en disco y verificado**.
- Piloto offline: seed rico, enrol `hctPersonId`, Visitas UI, ventanilla, entrega tutor, doctor/CI.
- Walkthrough roles: TUTOR ve asistencia de hijos; RECEPCION/OPERADOR leen niveles para Visitas; seed `recepcion@` + visita PROGRAMADA.
- Huecos ops: HCT AK/SK reales, cotización SYSCOM, Expo/CFDI aplazados. Docker debe estar arriba para seed/smoke HTTP.
