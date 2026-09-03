# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (F2-LMS / cursor — relaunch)

## Hecho en este turno
- Auditoría F2-LMS: casi todo ya existía (LmsService, AulaController, dominio+tests, web `/aula`, registro en module, `/calendario`)
- Completé helpers faltantes en `apps/web/lib/api.ts`: `escuela.agregarCriterio` / `escuela.puntosMaximos` y en `api.lms.*` (entregar, rubricas, criterios, puntosMaximos)
- Tests dominio LMS: 6/6 OK (`puntosMaximosRubrica` + `tutorPuedeEntregar` alumno ajeno)
- No toqué schema.prisma, privacidad, pagos ni familias
- Sin commit (misión pidió no commitear)

## A medias - CUIDADO
- Cambios de este turno **sin commitear**: solo `apps/web/lib/api.ts` (+ este RELEVO)
- UI aula/calendario no verificada en browser
- F4-ARCO: UI privacidad sigue sin e2e; cancelación HCT best-effort

## Siguiente paso
- Commit del fill `api.ts` + RELEVO cuando Adam lo pida
- Probar `/aula` y `/calendario` con seed (staff crea, tutor solo lee/comenta)
- `prisma migrate` / db push si falta en el entorno

## No tocar
- portal-familia, pagos, privacidad (salvo registro aditivo)
- No persistir photoData / plantillas faciales
- No inventar endpoints HCT
- No reescribir `escuela.module.ts` wholesale
