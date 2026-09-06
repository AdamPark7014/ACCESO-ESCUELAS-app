# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (UI cola/preferencias + MP fail-closed / cursor)

## Hecho en este turno

Segundo empujón P1 (después de `d7605fb`), sin meter el WIP de tablas.

### Web
- `/avisos` — cola para dirección (conteos, problemas, reintentar FALLIDO,
  despachar).
- `/familia/preferencias` — canales por tipo; enlace desde bandeja.
- Cliente `avisosEscolares` en `lib/api.ts`.
- Menú «Cola de avisos»; permisos alineados (DOCENTE fuera de eventos,
  proyección, familias listado, cargos; `puedeVerColaAvisos`).

### API
- Mercado Pago webhook: **fail-closed en producción** sin
  `MERCADOPAGO_WEBHOOK_SECRET` (specs en verde).

## Siguiente paso

1. Commit WIP tabla **sin** `.next-perf2` en tsconfig (sesión aparte).
2. Pantallas inasistencia/justificantes; candados de puertas persistidos.
3. Ensayo restore de backup; Meta plantillas WA + SPF/DKIM.
4. e2e AuthZ HTTP. No encender `INASISTENCIA_AUTOMATICA` sin UI + allowlist.

## No tocar

- **`apps/web` de la sesión de tabla** — filtros, `tabla.tsx`, `tsconfig`.
  Sigue sucio a propósito (fuera de este commit).
- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
