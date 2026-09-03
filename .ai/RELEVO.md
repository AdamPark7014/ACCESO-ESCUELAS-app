# RELEVO

- **Último turno:** cursor
- **Fecha:** 2026-09-03
- **Rama:** master

## Hecho en este turno
- Portal familia: `PortalFamiliaController` + `PortalFamiliaService`, auth `/yo` con `tutorId`/`nombre`, seed tutor+docente, UI `/familia` y `/familia/avisos`, nav filtrada por TUTOR, specs de aislamiento.

## A medias - CUIDADO
- nada de F1-PADRES

## Siguiente paso
- Correr seed en DB local y smoke login `tutor@acceso-escuelas.mx`. Otros agentes: registrar Notificaciones/Calificaciones en module si faltan.

## No tocar
- `schema.prisma`, pagos/lms/hct-client (ownership F2/F3/F1-ACCESO)
