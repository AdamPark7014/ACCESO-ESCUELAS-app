# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (ops mensajería + AuthZ web + timeouts / cursor)

## Hecho en este turno

- **`docs/OPS-PILOTO-MENSAJERIA.md`**: plantillas Meta exactas, SPF/DKIM/DMARC,
  orden de encendido; enlace desde `.env.example`.
- **Permisos web** alineados: DOCENTE fuera de Acceso/sitios/eventos (y nav).
- **AuthZ API** (lote agentes): más smoke, timeouts WA/pasarelas, ajustes
  docentes/materias/aula/calificaciones/webhooks.
- **UI**: cola `/avisos`, preferencias familia, aviso cron apagado en
  `/inasistencia`.

Comprobado: authz-smoke + pagos + calificaciones + whatsapp-cloud; tsc web.

## Siguiente paso

1. Ejecutar checklist OPS-PILOTO con 1 tutor real (plantillas aprobadas).
2. Ensayo restore (`scripts/RESTORE-POSTGRES.md`) en staging.
3. No encender `INASISTENCIA_AUTOMATICA` sin `INASISTENCIA_TENANTS` + candados.
4. Si `prisma generate` EPERM: reiniciar proceso API.

## No tocar

- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
