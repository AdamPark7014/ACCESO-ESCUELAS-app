# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (NAV-HARDEN / cursor)

## Hecho en este turno
- Nav: `veUsuarios` y `veBitacora` separados; ambos ADMIN/SUPER_ADMIN. DIRECTOR no ve Bitácora: API `@Roles('ADMIN')` (SUPER_ADMIN pasa en el guard).
- Login: `@Throttle({ default: { limit: 10, ttl: 60_000 } })` en `AuthController.login` (global sigue 120/min).
- Swagger 7 no admite description en `@ApiTags()`: descripciones de `escuela` / `familia` / `privacidad` en `DocumentBuilder.addTag` (`main.ts`).
- Tests: throttle 10/min + RolesGuard DIRECTOR 403 en ADMIN-only (4/4 OK).
- Sin commit (misión lo pidió).

## A medias - CUIDADO
- Cambios de este turno **sin commitear**: nav, auth throttle, swagger tags, specs, este RELEVO.
- API typecheck sucio ajeno (privacidad/alumnos) según turno F2 — no toqué eso.
- DIRECTOR sigue sin Bitácora a propósito; no ampliar `@Roles` de bitácora/usuarios.

## Siguiente paso
- Commit NAV-HARDEN cuando Adam lo pida
- No dar Bitácora a DIRECTOR salvo que se abra `@Roles` en `bitacora.controller`

## No tocar
- portal-familia controller, pagos, hikvision, schema.prisma biométricos
- No persistir photoData / plantillas
- No inventar endpoints HCT
- No reescribir `navegacion.tsx` entero
