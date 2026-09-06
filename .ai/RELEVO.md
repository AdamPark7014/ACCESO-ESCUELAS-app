# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (CI, timeouts env, UI OPERADOR, specs / cursor)

## Hecho en este turno

- `.env.example`: `PASARELA_TIMEOUT_MS`, `WHATSAPP_TIMEOUT_MS`.
- CI: concurrency, Node 22, build `@escuela/dominio` + `@hik/client`.
- Deploy: hints a restore + OPS mensajería.
- Web: OPERADOR fuera de boletas/aula donde API ya lo negó; permisos
  `puedeVerBoletasNoPublicadas` / catálogo materias.
- Specs: candados inasistencia + authz-smoke ampliado; `inasistencia.dto.spec`.

Comprobado: jest authz/inasistencia; tsc API y web.

## Siguiente paso

1. Checklist `docs/OPS-PILOTO-MENSAJERIA.md` con 1 tutor real (humano).
2. Ensayo restore staging (`scripts/RESTORE-POSTGRES.md`).
3. No encender `INASISTENCIA_AUTOMATICA` sin allowlist + candados.

## No tocar

- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
