# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (commit WIP tablas / cursor)

## Hecho en este turno

- **WIP de tablas cerrado**: filtros memoizados + `useBusquedaDiferida`,
  `Tabla` con refs estables para overlay vacío y clic de fila (deja de
  rehecer el DataGrid por tecla). `tsconfig` **sin** `.next-perf2`.

## En vuelo (agentes paralelos)

- UI justificantes
- Candados de puertas persistidos (Prisma + API + UI inasistencia)
- AuthZ gaps restantes + docs restore backup

## Siguiente paso

1. Integrar entregas de agentes / justificar / candados.
2. Meta WA + SPF/DKIM; e2e AuthZ si falta.
3. No encender `INASISTENCIA_AUTOMATICA` sin candados + allowlist.

## No tocar

- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez (ahora: agente de candados).
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
