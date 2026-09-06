# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (fix jornada resumen completo / cursor)

## Hecho en este turno

- RECEPCION en `/inasistencia` (`puedeVerInasistencia`).
- Resumen de jornada: helper sin DOCENTE + con RECEPCION; pantalla usa
  `permisos.puedeVerResumenJornada` (completa el fix a medias de `4c344cd`).

## Siguiente paso

1. Checklist `docs/OPS-PILOTO-MENSAJERIA.md` con 1 tutor real.
2. Ensayo restore staging.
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
