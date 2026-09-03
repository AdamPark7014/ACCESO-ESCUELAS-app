# Agentes F1–F3 — ACCESO-ESCUELAS

Repo: `C:\dev\apps\ACCESO-ESCUELAS-app`  
Plan: `docs/PLAN.md` · Investigación: `docs/INVESTIGACION.md`

**Prisma ya está extendido. NO editen `schema.prisma` salvo bug de relación que bloquea el compile.** Corran `npx prisma generate` si hace falta.

Reglas duras: no inventar endpoints HCT; no persistir `photoData`/QR/templates; webhook HCT apagado; browser nunca habla con Hikvision; tests Jest en `apps/api`; UI en español.

## Ownership (no pisarse)

| Agente | Archivos | Prohibido |
| --- | --- | --- |
| F1-PADRES | `portal-familia.*`, `apps/web/app/familia/**`, `navegacion.tsx` (filtro rol), seed tutores | pagos, LMS profundo, hct-client |
| F1-ACCESO | `niveles.service.ts`, enrolar UI `apps/web/app/acceso/**`, `hct-client` solo endpoints ya documentados, alumnos enrolar | portal familia, stripe |
| F1-COMMS | `mensajeria/**`, `notificaciones.service.ts`, hook en `asistencia.service.ts` | schema, web LMS |
| F2-LMS | `lms.service.ts`, rutas aula en controller, `apps/web/app/aula/**`, `calendario` | cobro, HCT |
| F2-BOLETAS | `calificaciones.service.ts`, `apps/web/app/boletas/**` | enrolamiento |
| F3-PAGOS | `pagos.service.ts`, webhooks `@Publico` HMAC, `apps/web/app/cobranza/**`, `.env.example` keys | no guardar secretos en git |

`escuela.controller.ts` es compartido: cada agente **añade rutas al final** con comentario `// F1-PADRES` etc. No reescribir el archivo entero.
