# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (avisos ya enviados → ENVIADO / cursor)

## Hecho en este turno

**El tablero de la cola dejó de mentir.** Tras los cimientos (`1f8657b`), las
filas viejas con `enviadaEn` quedaron en `PENDIENTE` por el `DEFAULT` de la
columna nueva. El despachador ya no las reenvía (`enviadaEn IS NULL` al
reclamar), pero cualquier resumen las contaba como trabajo por hacer.

- **Rescate selectivo** en `e804bdc`: los tres frentes API (avisos,
  inasistencia, periodos/materias/docentes) + migración
  `20260906150000_avisos_ya_enviados_no_son_pendientes`. **No** se metió
  `apps/web` (sesión de tabla) ni `.next-perf/`.
- **`.gitignore`:** ahora ignora `.next-perf/` y `.next-perf2/` (el patrón
  viejo `.next-perf-*/` no los cubría).
- **Migración aplicada** con `prisma migrate deploy`. Verificado:
  `PENDIENTE ∧ enviadaEn IS NOT NULL` = **0**; las 6 filas con `enviadaEn`
  quedaron en `ENVIADO`. Datos intactos: 202 alumnos, 23 189 eventos de
  acceso, 201 cargos.
- **Jest del bloque avisos:** 7 suites / 77 tests en verde
  (`avisos/*`, `notificaciones.service`, `correo`, `whatsapp-cloud`).

Estado de los tres frentes (API en master desde el rescate):

| Frente | Qué hay | Qué falta |
|---|---|---|
| S1 avisos | Despachador, cola, 3 candados, correo, preferencias, plantillas WA | UI; Meta aprueba plantillas; correo real |
| S2 inasistencia | Detección, candado puertas, justificantes, cron apagado por defecto | UI; justificante no descarta PENDIENTE ya encolado |
| S3 académico | Periodos, materias, DocenteCurso, cableado en calificaciones/aula | Specs de servicio; UI; migrar datos por tenant |

## Siguiente paso

1. **Justificante → DESCARTADO** de avisos `INASISTENCIA` ya `PENDIENTE` en
   el rango justificado (hoy solo evita detecciones nuevas).
2. Documentar `INASISTENCIA_AUTOMATICA` en `.env.example`.
3. **No tocar `apps/web`** hasta que termine la sesión de rendimiento de
   tabla (sigue sin commitear a propósito).
4. Arrancar plantillas WhatsApp en Meta y SPF/DKIM del dominio del colegio
   (no es código; bloquea producción del canal).
5. UI de cola / preferencias / inasistencia cuando la web esté libre.

## No tocar

- **`apps/web` de la sesión de tabla** — filtros, `tabla.tsx`, `tsconfig`.
  Está sucio a propósito; no lo metas en un `salvar`/`cerrar` ciego.
- **No reenviar avisos con `enviadaEn`.** El filtro del despachador y la
  migración 150000 existen para eso.
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **La bitácora:** no “corregir” `@Auditar('...')` con guiones a camello.
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
