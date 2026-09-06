# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (UI inasistencia / cursor)

## Hecho en este turno

Tras `3fcfcac` (cola/preferencias + MP):

- **`/inasistencia`**: resumen del día, motivos de retención, encolar
  (solo ADMIN/DIRECTOR). DOCENTE ve su aula vía API.
- Cliente `inasistenciaEscolar`; menú + `puedeVerInasistencia`.

## Siguiente paso

1. Commit WIP tabla **sin** `.next-perf2` en tsconfig.
2. Justificantes UI; candados de puertas persistidos.
3. Ensayo restore backup; Meta WA + SPF/DKIM.
4. e2e AuthZ. No encender `INASISTENCIA_AUTOMATICA` sin candados UI + allowlist.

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
