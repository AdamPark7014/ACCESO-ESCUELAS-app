# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (P1 AuthZ + ops + enums / cursor)

## Hecho en este turno

**Paquete P1 de robustez** encima del P0 de confianza, sin tocar el WIP de
`apps/web` (sesión de tabla).

### Seguridad / AuthZ
- DOCENTE fuera de `GET /accesos/eventos`, listado de justificantes, proyección
  de asistencia, promedio de materia plantel-wide y listado de ciclos.
- Consentimiento facial y `GET /health/escuela` → solo staff operativo.
- `ResumenService`: DOCENTE acotado a alumnos de `grupoIdsVigentes`.
- `DocentesService.listarDeCurso` exige `puedeConCurso`.
- CORS allowlist (`CORS_ORIGENES` / `PUBLIC_WEB_URL`); Swagger off en prod
  salvo `SWAGGER_PUBLICO=1`.
- Enrolamiento: no llama `altaRapida` si ya hay `hctPersonId` del ciclo vigente.

### Avisos / dominio
- `packages/dominio`: orden Prisma de `TipoNotificacion` + `EstadoAviso`,
  `PapelDocente`, `TipoDiaNoLaborable` (enums.spec 26/26).
- Inbox familia: tipos nuevos + canal `CORREO`.
- Preferencias de canal auditadas; `POST …/cola/:id/reintentar` solo FALLIDO
  sin `enviadaEn`.
- Inasistencia automática: allowlist opcional `INASISTENCIA_TENANTS`.

### Ops / proyección
- P2002 en marcaje (carrera) no tumba el worker.
- Scripts `scripts/backup-postgres.{sh,ps1}`; deploy hace migrate + `backup`.

### Specs
- `periodos|materias|docentes|resumen|notificaciones|asistencia-proyeccion`
  en verde; `tsc` API limpio.

## Siguiente paso

1. **UI** (cuando libere `apps/web` tabla): cola/preferencias pantallas;
   inasistencia/justificantes; commit WIP tabla **sin** `.next-perf2` en
   tsconfig.
2. **Ops piloto:** ensayo restore de backup; Meta plantillas WA + SPF/DKIM.
3. Candados de puertas **persistidos** (hoy solo van en el DTO de ejecución).
4. e2e AuthZ HTTP (matriz de roles). No encender `INASISTENCIA_AUTOMATICA`
   sin UI de candados + allowlist de tenant.

## No tocar

- **`apps/web` de la sesión de tabla** — filtros, `tabla.tsx`, `tsconfig`.
  Sigue sucio a propósito (fuera de este commit).
- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
