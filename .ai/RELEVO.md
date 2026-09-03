# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (F2-LMS / cursor)

## Hecho en este turno
- MVP aula profesional (no SCORM): `LmsService` con materiales URL, comentarios, rúbricas/criterios, calendario, entrega con chequeo `RelacionTutorAlumno`
- `AulaController` con TUTOR en lectura/comentarios/entregas; mutaciones curso/tarea/material/rúbrica/calendario solo staff
- Web `/aula` usable (lista, crear oculto a TUTOR, materiales, hilo) y `/calendario`; helpers `api.escuela.*` + alias `api.lms.*` sin borrar familia/cobranza
- Tests dominio: `puntosMaximosRubrica` + `tutorPuedeEntregar` (alumno ajeno) — 6/6 OK
- LMS sacado de `EscuelaController`; `AulaController` registrado en `escuela.module.ts`
- No toqué schema.prisma, portal-familia, pagos ni hikvision

## A medias - CUIDADO
- API no arranca limpio en este entorno: errores TS ajenos (`privacidad.service` / `solicitudArco` o `alumnos.service` TipoPersona) bloquean nest — no son de F2-LMS
- E2E browser: `/aula` compila y muestra login; no se pudo ejercitar flujo autenticado sin API

## Siguiente paso
- Arrancar API cuando F4-ARCO/alumnos tipen limpio; probar staff crea curso/tarea y tutor comenta/entrega solo hijos
- Commit/cerrar relevo de este fill `api.ts` si aún hay diff

## No tocar
- portal-familia controller, pagos, hikvision, schema.prisma biométricos
- No persistir photoData / plantillas
- No inventar endpoints HCT
