# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (F2-BOLETAS / cursor)

## Hecho en este turno
- `CalificacionesService` + `CalificacionesController` (upsert, listar, publicarBoleta con snapshot)
- Registro en `escuela.module.ts`; cliente web `api.escuela.*` boletas/calificaciones
- UI `apps/web/app/boletas/page.tsx` (editor staff / solo publicadas para TUTOR)
- Tests: `dominio/boleta.spec.ts` + `calificaciones.service.spec.ts` (5 OK)

## A medias - CUIDADO
- UI boletas no verificada en browser (API/web no levantados)
- `escuela.module.ts` / `lib/api.ts` / `navegacion.tsx` los tocan otros agentes en paralelo — no reescribir enteros

## Siguiente paso
- Levantar API+web y probar captura → publicar → vista tutor
- Confirmar que CalificacionesController sigue en el module tras merges paralelos

## No tocar
- `schema.prisma`, pagos, hct-client, `lms.service.ts`
- No afirmar certificación ni formato oficial SEP en copy
