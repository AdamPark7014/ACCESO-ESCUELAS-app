# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (eficiencia tutores/cobranza/caseta / cursor)

## Hecho en este turno

Tercera pasada de eficiencia (hotpaths que seguían bajando el plantel entero):

- **Familias → Adultos:** `GET /tutores` paginado (`q` + `sinPortal` con AND); UI
  con server pagination; ficha desde adulto sin depender de la página de censo.
- **Cobranza:** `cicloId` + `q` ya van al servidor (25/página); aviso DEMO solo
  cuando el chip local miente; textos alineados.
- **Asistencia:** `grupoId` en roster/`delDia` (ya en WIP salvado `d3e15b5`).
- **Caseta:** enriquece pases con `asistencia/roster`, no `GET /alumnos` gordo.
- **Privacidad ARCO:** elegibles staff vía `listasPaginadas.alumnos` (páginas de
  500 activos), no el padrón completo de un golpe.
- Spec roster: `persona.id` en el select.

Comprobado: tsc API/web; jest `alumnos.service.spec`.

## Siguiente paso

1. Ops mensajería / restore (humano).
2. Opcional: enrolamiento facial sin `GET /alumnos` entero; onboarding sin
   `gobiernoFamilias.listar` completo; `GET /asistencia/pase` agregado+paginado.
3. Cobranza: `q` con fold de acentos (hoy `contains` insensitive).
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
