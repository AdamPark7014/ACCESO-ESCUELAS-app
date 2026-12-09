# ACCESO-ESCUELAS

Plataforma K-12 (México): **torniquete + reconocimiento facial (Hik-Connect for Teams)**,
asistencia, aula propia y cobro **$300 MXN / alumno / año** (la escuela decide quién paga).

Plan: [docs/PLAN.md](docs/PLAN.md) · Investigación: [docs/INVESTIGACION.md](docs/INVESTIGACION.md).

## Stack

| Pieza | Tecnología |
| --- | --- |
| API | NestJS 10 + Prisma + Postgres |
| Web | Next 14 + MUI |
| Acceso | Hik-Connect for Teams (`packages/hct-client`) |
| Pagos | Stripe Checkout / Mercado Pago (o DEMO sin keys) |
| Avisos | INAPP + WhatsApp Cloud opcional |
| Deploy | Docker / Traefik (`deploy/`) |

```
apps/api              Nest — auth, bitácora, HCT, dominio escolar
apps/web              Next — panel staff + portal familia
packages/hct-client   Cliente HCT (token, límite 5 req/s, errores)
deploy/               Docker / Traefik
docs/                 ADRs + investigación + runbook
```

## Cómo correr

```bash
npm install
cp .env.example .env          # llena HCT_APP_KEY y HCT_SECRET_KEY si vas a hablar con Hikvision
docker compose up -d          # Postgres en DB_PORT (55432)
npm run local:setup           # hct-client + prisma generate/migrate + seed
npm run hik:doctor            # ¿conecta con Hikvision? ¿cuánta licencia queda?
npm test                      # Jest API (+ typecheck en CI)
npm run smoke                 # hct-client + tests; si la API escucha en 3001, también health/login (pwsh)
npm run dev                   # api :3001 · web :3000
```

Smoke es local (`pwsh`); CI corre `npm test` + `npm run typecheck` (typecheck bloqueante).

- Panel: http://localhost:3000
- Swagger: http://localhost:3001/api/docs (botón **Authorize**)

Prisma siempre desde la **raíz** (`npm run prisma:*`): el `.env` vive ahí.

## Usuarios demo (seed)

Misma contraseña para todos: `SEED_ADMIN_PASSWORD` o, si no la defines,
`CambiaEstaPassword.2026` (el seed lo avisa).

| Email | Rol | Para qué |
| --- | --- | --- |
| `admin@acceso-escuelas.mx` | `ADMIN` | Panel completo del plantel |
| `director@acceso-escuelas.mx` | `DIRECTOR` | Acceso, cobranza, ARCO, onboarding (sin Usuarios/Bitácora) |
| `docente@acceso-escuelas.mx` | `DOCENTE` | Aula, asistencia, calendario |
| `tutor@acceso-escuelas.mx` | `TUTOR` | Portal familia, consentimientos, cobro de hijos |
| `recepcion@acceso-escuelas.mx` | `RECEPCION` | Visitas + lectura de familias |

```bash
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"tutor@acceso-escuelas.mx","password":"CambiaEstaPassword.2026"}'
```

El JWT va como `Authorization: Bearer <token>`.

## Universidad de demostración (bloque 5)

`npm run local:setup` siembra un colegio K-12. Para probar Oferta, Planes de estudio, Citas y la inscripción del alumno
(web, Android e iOS) hace falta un colegio con nivel Universidad de oferta libre:

```bash
SEED_ADMIN_PASSWORD='12-o-más-caracteres' npm run sembrar:universidad
```

En PowerShell: `$env:SEED_ADMIN_PASSWORD='…'; npm run sembrar:universidad`.

Crea o completa el colegio `universidad-demo`, siempre con datos ficticios:

- el nivel Universidad con oferta libre y un ciclo vigente;
- dos carreras con planes y prerrequisitos (Cálculo II pide Cálculo I) y precio por crédito;
- el periodo «Primavera 2027», con la inscripción abierta, 13 secciones publicadas (cinco materias con dos secciones, para probar la alternativa cuando una choca) y 24 alumnos con cita.

Es idempotente: se puede correr las veces que haga falta y solo agrega lo que falta. No corre con
`NODE_ENV=production`. Con `SEED_ADMIN_PASSWORD` deja `direccion@universidad-demo.test` (ADMIN) y
`alumno@universidad-demo.test` (alumno con cita abierta); sin esa variable no crea cuentas. Usa `DATABASE_URL`
del `.env`.

## Rutas clave del panel

| Ruta | Quién | Qué hace |
| --- | --- | --- |
| `/familia` | Tutor | Hijos, consentimientos (facial / comunicaciones / LMS) |
| `/familia/avisos` | Tutor | Notificaciones INAPP |
| `/acceso` | Staff | Sitios, niveles, enrolamiento (solo con consentimiento), QR preescolar |
| `/aula` | Staff crea · tutor lee/comenta/entrega | Cursos, tareas, materiales URL, rúbricas |
| `/calendario` | Staff / tutor | Eventos de calendario escolar |
| `/cobranza` | Staff emite · tutor paga | Cargos $300, checkout DEMO/Stripe/MP, condonar |
| `/privacidad` | Tutor / ADMIN / DIRECTOR | Aviso vigente + solicitudes ARCO |
| `/onboarding` | ADMIN / DIRECTOR | Diagnóstico HCT → sync sitios → niveles → recordatorios |

Otras pantallas: `/alumnos`, `/familias`, `/asistencia`, `/visitas`, `/boletas`, `/usuarios`, `/bitacora`.

## Variables de entorno

Copia `.env.example`. Las sensibles **solo en la API** (nunca `NEXT_PUBLIC_*` con secretos).

| Variable | Uso |
| --- | --- |
| `HCT_SERVER_ADDRESS` | Entrada HCT (MX → `https://ius.hikcentralconnect.com`) |
| `HCT_APP_KEY` / `HCT_SECRET_KEY` | AK/SK del portal HCT |
| `HCT_REQ_POR_SEGUNDO` | Límite cuenta (default 5) |
| `HCT_MODO_EVENTOS` | `polling` (default) · `push` no activar sin soporte |
| `HCT_WEBHOOK_URL` / `HCT_WEBHOOK_SECRET` | Solo si algún día se enciende push |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Checkout real; vacío = DEMO |
| `MERCADOPAGO_ACCESS_TOKEN` / `MERCADOPAGO_WEBHOOK_SECRET` | Alternativa MP |
| `WHATSAPP_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` | Cloud API; vacío = solo INAPP |
| `EVENTOS_RETENCION_DIAS` | Purga `EventoAcceso` + marcajes (default 365; `0` = off) |
| `BITACORA_RETENCION_DIAS` | Purga bitácora (default 365) |
| `DATABASE_URL` / `DB_PORT` | Postgres local (55432) |
| `JWT_SECRET` / `JWT_EXPIRA_EN` | Auth; en production no arranca con el valor de ejemplo |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Admin + misma pass para tutor/docente demo |
| `NEXT_PUBLIC_API_URL` | Base del browser hacia la API |

## Reglas duras

1. **Nunca persistir `photoData` ni plantillas de rostro** en Postgres ni S3.
2. **El browser no habla con Hikvision.** AK/SK solo en `.env` de la API.
3. **Webhook HCT apagado** (`HCT_MODO_EVENTOS=polling`). Encenderlo apaga el sondeo y volver atrás pide soporte (ADR-0001).
4. No enrolar menor sin `Consentimiento` `FACIAL_BIOMETRICO` del tutor.
5. No inventar endpoints HCT: verdad en `HIKVISION-apps/docs/API-DOCS/HikConnect-Team/`.
6. Prisma desde la raíz del monorepo.

## Autenticación

**JWT global:** todo exige token salvo `@Publico()` (`GET /api/health` y webhooks de pago/HCT). Ver [ADR-0003](docs/ADR-0003-autenticacion.md).

| Rol | Puede |
| --- | --- |
| `SUPER_ADMIN` | Todo, todos los tenants |
| `ADMIN` | Su colegio: HCT, usuarios, cobro, enrolamiento |
| `DIRECTOR` | Académico + consentimientos + cobro; no crea SUPER_ADMIN |
| `DOCENTE` | Cursos, tareas, asistencia |
| `TUTOR` | Portal familia, consentimientos, cobro de hijos, aula lectura/entrega |
| `OPERADOR` | Abrir puertas, eventos, video |
| `RECEPCION` | Visitas |

- **`TenantGuard`**: el `:tenantId` de la URL debe coincidir con el del token.
- El token se **revalida contra la BD** en cada request (desactivar = salida inmediata).

## Bitácora

Interceptor global + filtro de guards. No entran credenciales (`sanear()`). Purga con `BITACORA_RETENCION_DIAS`. Ver [ADR-0004](docs/ADR-0004-bitacora.md).

## Módulo Hikvision

`apps/api/src/hikvision/` — `HctService` (singleton, límite compartido), sync de sitios, worker de eventos 500 ms, visitas QR, webhook HMAC **apagado**. Un error HCT es **502**, no 500 nuestro.

## API (resumen)

| Método | Ruta | Rol | Para qué |
| --- | --- | --- | --- |
| POST | `/api/auth/login` | público | JWT |
| GET | `/api/auth/yo` | cualquiera | Sesión activa |
| GET | `/api/health` | público | Vida del servicio |
| GET | `/api/health/escuela` | autenticado | Recuentos del tenant |
| GET | `/api/plataforma/conexion` | cualquiera | `areaDomain` |
| GET | `/api/plataforma/paquete` | ADMIN | Licencias |
| POST | `/api/plataforma/sitios/:tenantId/sincronizar` | ADMIN | Espejo HCT → Postgres |
| POST | `/api/accesos/abrir` | ADMIN · OPERADOR | Apertura remota |
| GET | `/api/accesos/eventos` | cualquiera | Eventos ingeridos |
| POST | `/api/tenants/:tenantId/visitas` | ADMIN · OPERADOR · RECEPCION | Pase visitante |
| GET · POST | `/api/tenants/:tenantId/usuarios` | ADMIN | ABM usuarios |
| GET | `/api/bitacora` | ADMIN | Quién hizo qué |

Dominio escolar (familia, aula, cobranza, privacidad, onboarding) bajo `/api/tenants/:tenantId/...` — ver Swagger.

## Desplegar

```bash
npm run deploy:up        # valida .env y red proxy
npm run deploy:migrate
npm run deploy:logs
```

Requiere red externa `proxy` (Traefik) y `POSTGRES_PASSWORD`, `API_HOST`, `WEB_HOST`.

## Antes de agregar un endpoint HCT

**No lo inventes.** Búscalo en
`HIKVISION-apps/docs/API-DOCS/HIKVISION/HikConnect-Team/README.md`.
Agrégalo primero a `packages/hct-client/src/api.ts`.

## Trampas

- Webhook y sondeo son **excluyentes** (ADR-0001).
- Fechas ISO 8601 con offset local (`2026-08-19T10:00:00-06:00`); `Z` a secas → listas vacías.
- EZOPEN necesita JS SDK + COEP/COOP/CORP; no abre en VLC/`<video>`.
- Huella y tarjeta se capturan en el equipo físico.
- Nunca biométricos en esta base (ADR-0002).
- Campos sensibles nuevos → lista `PROHIBIDOS` de `bitacora.service.ts` antes del endpoint.
