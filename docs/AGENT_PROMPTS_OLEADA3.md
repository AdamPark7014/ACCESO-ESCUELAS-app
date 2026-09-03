# Oleada 3 — huecos reales (2026-09-03)

Repo: `C:\dev\apps\ACCESO-ESCUELAS-app`

**Ya existe (NO rehacer):** portal familia, acceso/enrolar, WhatsApp, boletas, pagos, cobranza UI, calendario, familias CRUD, ARCO, retención, doctor, CI, onboarding, panel KPIs, docs legales. LMS está en relanzamiento (`d8107326`) — no pisar `aula.controller` / `lms.service` salvo bugs.

**Reglas:** no inventar endpoints HCT; no photoData; no webhook HCT; no CFDI; no Expo; **NO `git commit`** (varios agentes ya commitearon sin permiso — tú no). Ediciones aditivas a `escuela.module.ts`.

| Agente | Dueño | Prohibido |
| --- | --- | --- |
| FIX-API-TS | `apps/web/lib/api.ts` dedupe | backend |
| MIGRATE | `prisma/migrations` + validate | UI |
| ALUMNOS-UI | `apps/web/app/alumnos/**` form create | LMS |
| AUTO-ASIST | hook eventos→asistencia+notif | web |
| SEED-RICH | `seed.ts` demo completo | schema salvo enums ya existen |
| SENTIDO | Puerta.sentido + proyección | pagos |
| README | README + PLAN status F1-F4 HECHO | runtime |
| SMOKE | `scripts/smoke-piloto.ps1` | producto |
| NAV-FIX | navegacion DIRECTOR + roles | |
| HARDEN | throttler login, swagger tags | |
