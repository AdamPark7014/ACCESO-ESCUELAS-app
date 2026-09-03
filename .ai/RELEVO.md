# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (WEB-COBRO / cursor)

## Hecho en este turno
- `GET tenants/:id/ciclos` al final de `escuela.controller` (comentario WEB-COBRO) + `CobranzaService.listarCiclos`
- Cliente `api.escuela.ciclos`; panel `/cobranza` con loading/error/vacío, selector de ciclo, emitir (staff), checkout DEMO, condonar (staff); tutor solo paga FAMILIA/PENDIENTE
- `/calendario` page (usa GET/POST ya en `AulaController`/`LmsService` — no hizo falta `calendario.controller`)
- Nav: botón Calendario en staff + tutor (sin reescribir `navegacion.tsx`)

## A medias - CUIDADO
- UI no verificada en browser (API/web no levantados)
- Swarm paralelo dejó WIP sin commit (familias, doctor, health, docs, schema, aula) — **no reescribir** esos archivos; no se metieron en este commit

## Siguiente paso
- Levantar API+web y probar cobranza (emitir→DEMO→condonar) y calendario (crear/listar)
- Otros agentes: salvar/cerrar su propio WIP (familias, F4, DOCS-LEGAL, etc.)

## No tocar
- `schema.prisma`, `pagos.service.ts`, `lms.service.ts` (calendario ya cubierto)
- No crear `calendario.controller` duplicado
