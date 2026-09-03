# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (walkthrough roles + tests / cursor)

## Hecho en este turno
- TUTOR: `GET asistencia` permitido; filtra por hijos; UI oculta «Proyectar».
- Visitas: `GET niveles-acceso` abierto a OPERADOR/RECEPCION (lectura local).
- Seed: `recepcion@`, visita PROGRAMADA, consentimientos LMS+COMUNICACIONES (primaria).
- Tests: `PrivacidadService` (presentar/tramite/cancelación HCT fail-open), pagos (tutor forbidden + firmas webhook), doctor inventarios (sitios/puertas/eventos/marcajes hoy).
- Panel: cambiar contraseña propia; `api.cambiarPassword` + `api.saludEscuela`.
- Oleadas 2/3 selladas HISTÓRICO; README smoke local (pwsh); PLAN actualizado.
- Verificado: **134/134** tests, typecheck api+web.

## A medias - CUIDADO
- Docker Desktop apagado en este turno → no se re-ejecutó `prisma:seed` ni smoke HTTP. Al volver: `docker compose up -d` + `npm run prisma:seed` + `npm run smoke`.
- HCT sin AK/SK; crear visita real → 503 hasta keys.
- Preescolar sigue sin facial (doctor muestra 1 sin consentimiento).

## Siguiente paso
- Arrancar Docker, re-seed, smoke.
- Cuenta HCT México + cotización SYSCOM. No Expo / no CFDI / no webhook HCT.

## No tocar
- No persistir `photoData` / plantillas.
- No inventar endpoints HCT; no AK/SK en browser.
- No reabrir oleadas selladas salvo bug.
- No dar Bitácora/Usuarios a DIRECTOR salvo decisión explícita.
