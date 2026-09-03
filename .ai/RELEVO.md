# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (CI workflow / cursor)

## Hecho en este turno
- Añadido `.github/workflows/ci.yml`: push/PR, Node 20, `npm ci`, build `@hik/client`, `prisma generate`, `npm test` (gate duro), `typecheck` con `continue-on-error`
- Env dummy: `JWT_SECRET` ≥32 chars, `DATABASE_URL` postgres dummy, HCT keys vacías
- Sin secrets de deploy

## A medias - CUIDADO
- UI boletas del turno F2 aún sin verificar en browser (API/web no levantados)
- `escuela.module.ts` / `lib/api.ts` / `navegacion.tsx` los tocan otros agentes en paralelo — no reescribir enteros
- Typecheck en CI puede fallar por deuda preexistente; tests son el gate requerido

## Siguiente paso
- Confirmar que el workflow pasa en GitHub Actions tras el primer push
- Levantar API+web y probar captura → publicar → vista tutor (F2 boletas)

## No tocar
- `schema.prisma`, pagos, hct-client, `lms.service.ts`
- No afirmar certificación ni formato oficial SEP en copy
