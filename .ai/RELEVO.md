# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (Docker + seed + smoke HTTP / cursor)

## Hecho en este turno
- Arranqué Docker Desktop + `acceso-escuelas-db` healthy.
- `npm run prisma:seed` OK (incluye recepcion@, visita PROGRAMADA, LMS+COMUNICACIONES).
- `hik:doctor` imprime conteos locales (exit 1 solo por falta de AK/SK): 1 sitio / 2 puertas / 1 evento / 1 marcaje hoy.
- Smoke **OK** con API viva (health + login + resumen).
- Verificado walkthrough: login ADMIN/TUTOR/RECEPCION; recepción lee niveles; tutor ve asistencia y recibe **403** en proyectar.
- RUNBOOK: comandos útiles + tabla de credenciales demo.

## A medias - CUIDADO
- HCT sin AK/SK (`hikvisionConfigurado: false`).
- JWT_SECRET sigue en valor de ejemplo (aviso doctor).
- API `nest --watch` puede quedar corriendo en local tras este turno.

## Siguiente paso
- Cuenta HCT México + cotización SYSCOM + mapa puertas reales.
- No Expo / no CFDI / no webhook HCT.

## No tocar
- No persistir `photoData` / plantillas.
- No inventar endpoints HCT; no AK/SK en browser.
- No reabrir oleadas selladas salvo bug.
