# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (F4-ARCO / cursor)

## Hecho en este turno
- Prisma: `SolicitudArco` + `ConstanciaCancelacion` (enums TipoArco/EstadoArco); `alumnoId`/`tutorId` SetNull
- Dominio puro `escuela/dominio/arco.ts` (`relojArco` 20+10+15) + tests fechas congeladas
- `PrivacidadService` + `privacidad.controller.ts` bajo `tenants/:tenantId/privacidad`
- Web `/privacidad` + nav ADMIN/DIRECTOR/TUTOR; disclaimer “No afirma cumplimiento LFPDPPP”
- Registro aditivo en `escuela.module.ts` (PrivacidadController/Service)

## A medias - CUIDADO
- UI privacidad no verificada en browser (API/web no levantados)
- Cancelación HCT: `borrarPersona` se intenta y se registra error; no hay photoData que exportar
- Otros agentes tocan `escuela.module`, `navegacion`, `lib/api.ts` en paralelo — no reescribir

## Siguiente paso
- `prisma migrate` / db push en entorno con Postgres
- Probar flujo ARCO e2e (presentar → prorrogar → conceder → ejecutar cancelación)
- F4-RETENCION u otros oleada 2 según priorización

## No tocar
- portal-familia, pagos, lms/aula (salvo registro aditivo de providers)
- No persistir photoData / plantillas faciales
- No inventar endpoints HCT
