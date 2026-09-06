# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (eficiencia padrón/asistencia/familias / cursor)

## Hecho en este turno

Rendimiento de uso (ya no se tragan el plantel entero al abrir pantallas):

- API: `GET /alumnos/resumen`, `?pendiente=`, buscador `q` también mira tutores
  (acentos), `GET /asistencia/roster` (select mínimo).
- API: `GET /familias/resumen`, `?falta=`, listado con grupo + vínculos
  tutor–alumno embebidos.
- Web alumnos: página paginada + resumen; familias del alta bajo demanda.
- Web asistencia: roster ligero (no padrón gordo).
- Web familias: KPIs vía resumen; censo completo solo al cambiar a vista
  Adultos.

Comprobado: jest `alumnos.service.spec`; tsc API, dominio y web.

## Siguiente paso

1. Checklist ops mensajería / restore (humano).
2. Opcional: `GET /tutores` paginado (vista adultos sin censo entero).
3. Opcional: boletas sin `gobiernoPadron.alumnos()` completo.
4. No encender `INASISTENCIA_AUTOMATICA` sin allowlist + candados.

## No tocar

- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
