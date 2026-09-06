# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (P0 confianza API / cursor)

## Hecho en este turno

**Paquete P0 de confianza de la auditoría de robustez**, sin tocar el WIP de
`apps/web` (sesión de tabla).

### Seguridad / aislamiento
- **Bitácora:** `sanear` oculta `photoData` / `photoUrl` / `personInfo` /
  `faceData` / `faceTemplate` (ya no quedan ≥500 chars de Base64 facial).
- **Puertas:** `POST /accesos/abrir` exige tenant y solo abre puertas del
  `sitio.tenantId` del actor. `GET registros` y `GET bluetooth` → solo
  `SUPER_ADMIN` (HCT no aísla por colegio).
- **Video:** `en-vivo` exige que `resourceId`/`deviceSerial` exista en el
  inventario del tenant.
- **Webhook HCT:** fail-closed sin secreto; rechaza si `HCT_MODO_EVENTOS≠push`.
- **HCT client:** `AbortSignal.timeout` (default 15 s, `HCT_TIMEOUT_MS`).

### AuthZ DOCENTE (ya no ve el plantel entero)
- Fuera de **cobranza** y **familias** (listado).
- **Boletas / padrón / asistencia / resumen inasistencia** recortados a
  grupos vigentes vía `DocentesService`.

### Dominio avisos
- Justificante → `DESCARTADO` de `INASISTENCIA` ya `PENDIENTE` del rango
  (`claveUnica` día a día).
- `packages/dominio`: enums con `CORREO`, `INASISTENCIA`, `CALIFICACION`,
  `BOLETA`, `REUNION`.
- `.env.example`: `INASISTENCIA_AUTOMATICA`, `PUBLIC_WEB_URL`, `HCT_TIMEOUT_MS`.

### Pagos
- Checkout Stripe/MP: clave fija `stripe|mp:{cargoId}` (idempotente al
  doble-clic).
- Webhook: `updateMany` condicional en transacción (carrera de deliveries).

Comprobado: typecheck API limpio; specs justificantes / inasistencia /
calificaciones / pagos / redact en verde.

## Siguiente paso

1. **UI** (cuando libere `apps/web`): alinear inbox familia con enums nuevos;
   cola/preferencias; inasistencia/justificantes; commit WIP tabla sin
   `.next-perf2` en tsconfig.
2. **Ops piloto:** backup Postgres + restore; migrate en deploy; CORS
   allowlist; Meta plantillas + SPF/DKIM.
3. **CORS** `enableCors({ origin: true })` sigue abierto — P1 pendiente.
4. Specs de `periodos|materias|docentes.service` + e2e AuthZ.
5. No encender `INASISTENCIA_AUTOMATICA` sin UI de candados.

## No tocar

- **`apps/web` de la sesión de tabla** — filtros, `tabla.tsx`, `tsconfig`.
  Sigue sucio a propósito.
- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
