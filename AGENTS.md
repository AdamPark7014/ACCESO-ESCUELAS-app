<!-- RELEVO:INICIO -->
# Antes de nada: protocolo de relevo

Este repo se trabaja con **Claude Code y Cursor sobre la misma rama**, en turnos
alternos. El agente que entra tiene prohibido reescribir archivos desde su
memoria: el disco y `git log` son la verdad.

**Arranque obligatorio, antes de leer codigo y antes de escribir:**

```
pwsh -File C:\dev\scripts\relevo\relevo.ps1 estado
```

Si hay archivos sin commitear son del turno anterior: `relevo.ps1 salvar` antes
de tocar nada.

**Cierre obligatorio:** actualiza `.ai/RELEVO.md` y ejecuta
`relevo.ps1 cerrar -Mensaje "..."`.

Reglas completas: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
Estado vivo del proyecto: `.ai/RELEVO.md`
<!-- RELEVO:FIN -->

# Antes de nada

Este repo es **ACCESO-ESCUELAS-app**: plataforma K-12 (México) sobre Hik-Connect for Teams.

Lee `docs/PLAN.md` y `docs/INVESTIGACION.md`. No inventes endpoints HCT: la verdad está en `C:\dev\apps\HIKVISION-apps\docs\API-DOCS\HIKVISION\HikConnect-Team\`.

Reglas duras:

1. AK/SK solo en `.env` de la API. El browser no habla con Hikvision.
2. Nunca persistir plantillas de rostro ni `photoData`.
3. No enrolar menor sin `Consentimiento` FACIAL_BIOMETRICO del tutor.
4. Webhook HCT apagado (ADR-0001).
5. Prisma se corre **desde la raíz** (`npm run prisma:*`).

Protocolo de relevo (si aplica): `pwsh -File C:\dev\scripts\relevo\relevo.ps1 estado`.

