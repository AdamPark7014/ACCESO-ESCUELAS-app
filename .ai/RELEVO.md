# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (tablas + justificantes + candados + AuthZ / cursor)

## Hecho en este turno

### Tablas (`eec5010` y siguientes)
- Filtros diferidos / memoizados; `Tabla` estable al teclear; **sin** `.next-perf2`.

### Justificantes
- `/justificantes` (staff) y `/familia/justificantes` (tutor, máx 5 días).
- Cliente `justificantesEscolares`; nav + permisos.

### Candados inasistencia
- `Tenant.configInasistencia` (migración `20260906153000`, aplicada).
- `GET/PUT …/inasistencia/candados`; detectar fusiona persistidas ∪ DTO.
- UI en `/inasistencia` para editar puertas ignoradas.
- Specs inasistencia en verde.

### AuthZ / ops
- `authz-smoke.spec.ts` + ajustes controllers (plataforma/sitios, jornada,
  materias, aula, calificaciones).
- `scripts/RESTORE-POSTGRES.md` ensayo restore en DB aparte.

Comprobado: jest (inasistencia, authz-smoke, materias, calificaciones, roles)
y `tsc` web limpios. `prisma generate` puede fallar EPERM si la API tiene
el DLL abierto — reiniciar API y regenerar si hace falta.

## Siguiente paso

1. Meta plantillas WA + SPF/DKIM (ops piloto).
2. e2e HTTP AuthZ si se quiere más allá del smoke de guards.
3. No encender `INASISTENCIA_AUTOMATICA` sin allowlist + candados revisados
   en UI.
4. Si `prisma generate` sigue EPERM: parar proceso API y regenerar.

## No tocar

- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
