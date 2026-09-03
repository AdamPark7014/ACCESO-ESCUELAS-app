# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (integración a fondo / cursor)

## Hecho en este turno
- Rescate previo (`e000ee1`) + integración F1–F4 en disco.
- `EscuelaModule`: quitado export roto de `NotificacionesService` (vive en `AsistenciaSinkModule` @Global).
- `AlumnosService.crear`: create anidado Prisma con `connect` (typecheck API OK).
- Web: `Puerta.sentido` + `api.setSentidoPuerta`; tipos de `emitirCargos`/`checkout`; null-safe QR en `/acceso`.
- Seed OK (admin/tutor/docente + 2 alumnos + cargo $300).
- API viva: `/api/health` ok, login admin, resumen `{alumnos:2,tutores:1,cargosPendientes:1,marcajesHoy:0}`.
- Tests API **122/122**. Smoke **OK** (tolera EPERM de `prisma generate` con nest watch; health/login/resumen verdes).
- `.env` local: `EVENTOS_RETENCION_DIAS`, Stripe/MP/WhatsApp vacíos, `SEED_ADMIN_PASSWORD` demo.

## A medias - CUIDADO
- HCT en vivo **no** (`hikvisionConfigurado: false`); sin AK/SK reales.
- Trabajo de este turno aún sin `relevo cerrar` si Adam prefiere revisar el diff primero.

## Siguiente paso
- Cotización SYSCOM + cuenta HCT México + mapa de puertas reales.
- No Expo / no CFDI / no webhook HCT.

## No tocar
- No persistir `photoData` / plantillas faciales.
- No inventar endpoints HCT; no AK/SK en browser.
- No reescribir enteros `navegacion.tsx` / `api.ts` / schema biométricos.
- No dar Bitácora/Usuarios a DIRECTOR salvo decisión explícita.
