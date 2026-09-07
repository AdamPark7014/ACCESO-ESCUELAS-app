# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (portal: acumulado + digest + móvil + SUS / cursor)

## Hecho en este turno

Rescaté el WIP de Claude (`a99d233`) y cerré las **cuatro** intervenciones
de la evidencia Bergman/Chan / Rogers-Feller / ENDUTIH:

1. **Acumulado en el portal (P1)** — ya cableado: dominio + servicio +
   `GET /familia/acumulado` (solo TUTOR) + tarjeta con moda del grupo.
   22 specs verdes.

2. **Digest semanal (P2)** — tipo `DIGEST_SEMANAL` (Prisma + migración
   `20260906220000_digest_semanal`), plantilla Meta
   `acceso_escuelas_digest_semanal`, omisión WA+correo+portal, cron lunes
   (flag `DIGEST_SEMANAL_ACTIVO`, allowlist `DIGEST_SEMANAL_TENANTS`),
   `POST /tenants/:id/avisos/digest-semanal`. Dominio puro + specs.
   Ops actualizado en `docs/OPS-PILOTO-MENSAJERIA.md`.

3. **Portal móvil (P3)** — `familia/layout.tsx` fuerza densidad `tactil`
   sin tocar localStorage; grid 1 col hasta `lg`; CTAs full-width; quitado
   «Ver el aula»; sección **Calificaciones** (promedio por hijo).

4. **SUS (P4)** — `docs/PROTOCOLO-SUS.md` (12 por rol, tareas fijas, refs
   Orfanou/Bangor). Sin encuesta in-app.

Comprobado: tsc API/web/dominio; jest acumulado + digest + políticas de avisos.

**Humano:** `prisma generate` falló con EPERM (DLL del engine bloqueada —
   parar la API y regenerar). Luego `npm run prisma:migrate` para el enum.
   Alta de plantilla en Meta **antes** de `DIGEST_SEMANAL_ACTIVO=true`.

## Siguiente paso

1. Ops: plantilla digest en Meta + migrate + generate; no encender flags
   automáticos sin allowlist.
2. Memoizar columnas de las 7 tablas (relevo anterior de Claude).
3. NaN en KPIs de Familias si resumen vacío → «—».
4. Opcional: entregas pendientes honestas en UI (API ya las cuenta en digest).

## No tocar

- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **No encender `INASISTENCIA_AUTOMATICA` ni `DIGEST_SEMANAL_ACTIVO` sin
  allowlist + candados / plantilla Meta.**
- **Nada de objetos ni funciones sueltos en las props de `Tabla`.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
