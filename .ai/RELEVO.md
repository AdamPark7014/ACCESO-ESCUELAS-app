# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (trust proxy, grupos OPERADOR, health throttle / cursor)

## Hecho en este turno

- API `main.ts`: `TRUST_PROXY_HOPS` → Express trust proxy; cabeceras
  `nosniff` / `DENY` / `no-referrer` (sin helmet).
- `GET /health` con `@Throttle` 30/min (público).
- Web: alumnos y asistencia no llaman `GET /grupos` si `!puedeVerAula`
  (OPERADOR deja de generar 403 ruidosos).
- `.env.example`: `TRUST_PROXY_HOPS`. Deploy validate exige `JWT_SECRET`
  y rechaza el valor de ejemplo.
- Comentario proyectar alineado: ADMIN/DIRECTOR/OPERADOR (no DOCENTE).

Comprobado: tsc API y web.

## Siguiente paso

1. Checklist `docs/OPS-PILOTO-MENSAJERIA.md` con 1 tutor real (humano).
2. Ensayo restore staging (`scripts/RESTORE-POSTGRES.md`).
3. No encender `INASISTENCIA_AUTOMATICA` sin allowlist + candados.
4. Docs drift opcional: PLAN justificantes / RUNBOOK inasistencia.

## No tocar

- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
