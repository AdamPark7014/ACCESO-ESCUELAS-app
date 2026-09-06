# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (Acceso/Cobranza/Boletas/delDia slim / cursor)

## Hecho en este turno

Segunda pasada de eficiencia (lo que quedó de la auditoría):

- **Acceso:** `listasPaginadas` + `alumnos/resumen` + pendientes; ya no
  `GET /alumnos` entero al entrar. Paginación server en vistas normales.
- **Cobranza:** cargos incluyen `alumno.familia.nombre`; se deja de pedir el
  censo de familias solo para la columna.
- **Boletas:** grupos vía resumen; mapa grupo vía roster ligero; captura carga
  solo el grupo elegido.
- **API:** `delDia` select slim; resumen de alumnos con `nivel` en grupos;
  `listarCargos` embed familia.

Comprobado: tsc dominio/API/web.

## Siguiente paso

1. Ops mensajería / restore (humano).
2. Opcional: `GET /asistencia/pase` paginado; `GET /tutores` paginado.
3. Opcional: cobranza `q`/`cicloId` en servidor (hoy tope 500 + filtro local).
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
