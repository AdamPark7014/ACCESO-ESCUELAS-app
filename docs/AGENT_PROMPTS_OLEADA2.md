# Oleada 2 — lo que sigue faltando

Repo: `C:\dev\apps\ACCESO-ESCUELAS-app`

`escuela.module.ts` ya registra aula, boletas, notificaciones y pagos. **No lo reescribas entero**; solo añade tu provider/controller.

No inventar endpoints HCT. No photoData en BD. Webhook HCT apagado.

| Agente | Dueño | Prohibido |
| --- | --- | --- |
| F4-ARCO | `privacidad/**`, schema SOLO si hace falta SolicitudArco | pagos, HCT client |
| F4-RETENCION | cron purga eventos/asistencia | UI aula |
| WEB-COBRO | `apps/web/app/cobranza/**`, calendario page | schema |
| CI | `.github/workflows/ci.yml` | producto vertical |
| PANEL | dashboard KPIs `page.tsx` home | no borrar abrir puertas |
| FAMILIAS | CRUD familia/tutor staff | portal-familia.controller (extiende al final) |
| DOCS-LEGAL | contrato encargo + ADR tenancy HCT | código runtime salvo ADR md |
| DOCTOR | `scripts/doctor.ts` checks escolares | |
