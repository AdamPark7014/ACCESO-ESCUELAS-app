# Plan de construcción — ACCESO-ESCUELAS

Producto: plataforma K-12 (México) = **acceso facial/torniquete (HCT)** + **asistencia** + **aula tipo Classroom/Blackboard (propia)** + **cobro $300 MXN/año/alumno en modo híbrido**.

Investigación: [INVESTIGACION.md](./INVESTIGACION.md).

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
- Aula: `Curso` / `Tarea` / `Entrega` (esqueleto; no SCORM todavía).
- Cobro: `politicaCobro` + `CargoPlataforma` a $300.00 (`30000` centavos).

## Fases

### F0 — Hecho en este scaffold

- Monorepo desde `hct-monorepo` (auth JWT, bitácora, HCT client, Docker).
- Dominio escolar en Prisma + API `/tenants/:id/{alumnos,asistencia,cobranza,cursos}`.
- Puerta de consentimiento + motor de acceso (tests Jest).
- Panel: Alumnos, Asistencia, Aula.
- Seed: ciclo 2026-2027, grupo, aviso de privacidad v1.

### F1 — Piloto de un plantel (acceso + papás) — EN CURSO

1. Cuenta HCT región México + `hik:doctor` en verde.
2. Mapa de puertas reales → `Sitio`/`Puerta`.
3. Niveles de acceso por turno/edificio (espejo local + API `accesslevel`).
4. Enrolamiento con foto **solo** tras consentimiento del tutor (UI + QR preescolar).
5. Portal familia (rol `TUTOR`) + consentimiento en el portal.
6. Avisos INAPP / WhatsApp / SMS (puerto; WA opcional por env).
7. App Expo nativa: **aplazada** (el portal web cubre el piloto).

### F2 — Aula profesional — EN CURSO

- Tareas, rúbricas, calendario, materiales (URL), comentarios.
- Rol DOCENTE vs TUTOR (mismo JWT, nav distinta).
- Calificaciones / boleta (snapshot JSON; **no** afirma SEP).

### F3 — Dinero — HECHO (API + panel; sin CFDI)

- `PagosService.checkout`: DEMO / Stripe Checkout Session / MP Preference. Sin `STRIPE_SECRET_KEY` o `MERCADOPAGO_ACCESS_TOKEN` → DEMO (marca `PAGADO`, `idempotencyKey=demo:{cargoId}`). Nunca llama Stripe sin key.
- Webhooks `@Publico`: `POST /api/webhooks/pagos/stripe` (Stripe-Signature + rawBody) y `…/mercadopago` (HMAC si hay `MERCADOPAGO_WEBHOOK_SECRET`; si no, exige `x-signature` y loguea el gap).
- Condonar: ADMIN/DIRECTOR, motivo ≥ 8. TUTOR solo checkout de cargos FAMILIA/PENDIENTE de sus hijos.
- Panel `/cobranza`: resumen + emitir (staff), pagar DEMO, dialog condonar. Nav ya incluye Cobranza para staff y tutor.
- CFDI/IEDU: **no** (dictamen SAT aparte).

### F4 — Privacidad de verdad — EN CURSO (docs + runtime ARCO)

- Clonar patrón ClinicOS ARCO (reloj 20+15 días, aviso versionado, cancelación con huella) — runtime: agente F4-ARCO.
- Contrato de encargo escuela ↔ nosotros ↔ Hikvision (subencargado/nube): plantilla [CONTRATO-ENCARGO.md](./CONTRATO-ENCARGO.md) (**no es asesoría legal**).
- Runbook día 1 piloto: [RUNBOOK-PILOTO.md](./RUNBOOK-PILOTO.md).
- Retención mínima de eventos de acceso; purga alineada a `BITACORA_RETENCION_DIAS` (F4-RETENCION).

### F5 — Escala — decisión tenancy HCT documentada

- **Una cuenta HCT por colegio** en producción hasta confirmación SYSCOM de aislamiento por área: [ADR-0009](./ADR-0009-cuenta-hct-por-colegio.md) (cierra el hueco abierto en ADR-0002). Costo extra típico: `HCT-ACCESO-1P-1A`. No compartir AK/SK entre tenants.
- HikGateway **solo** si un colegio prohíbe biométricos en nube.
- No activar webhook HCT sin ticket de soporte.

## Hardware de referencia (piloto)

| Uso | Pieza | Nota |
| --- | --- | --- |
| Primaria+ | MinMoe DS-K1T673 / DS-K1T342 + pedestal | Altura efectiva 1.40–1.90 m |
| Preescolar | Misma terminal más baja **o** QR tutor | `credencialAlterna=true` |
| Carril | DS-K3B801SX (L+R+C) | Lectores aparte; anti-passback HW |
| Nube | HCT Teams | Polling 500 ms |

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
