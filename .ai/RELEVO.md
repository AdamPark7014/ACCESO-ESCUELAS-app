# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (nav roles + revocar + harden lecturas / cursor)

## Hecho en este turno
- Nav por rol: RECEPCION (Panel/Familias/Visitas), OPERADOR (sin Aula/Calendario), staff full, tutor intacto.
- Revocar consentimiento: `POST …/familia/consentimientos/:id/revocar` + botón en `/familia`.
- Harden: `GET /accesos/eventos` y `/plataforma/sitios` con `@Roles` staff + filtro por `tenantId`; `conexion` ya no para TUTOR; sentido de puerta valida tenant.
- Seed: `director@acceso-escuelas.mx`. README / RUNBOOK / PLAN alineados (5 usuarios demo).
- Tests: **137/137**, typecheck api+web, seed OK.

## A medias - CUIDADO
- HCT sin AK/SK; JWT_SECRET de ejemplo.
- Si `nest --watch` quedó de turnos previos, reiniciar para cargar harden de controladores.

## Siguiente paso
- Cuenta HCT México + cotización SYSCOM. No Expo / no CFDI / no webhook HCT.

## No tocar
- No persistir `photoData` / plantillas.
- No inventar endpoints HCT; no AK/SK en browser.
- No dar Bitácora/Usuarios a DIRECTOR salvo decisión explícita.
