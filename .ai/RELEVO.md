# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (piloto offline a fondo / cursor)

## Hecho en este turno
- Enrol: tras `altaRapidaPersona` persiste `Persona.hctPersonId` (nunca photoData). Spec flujo actualizado.
- Seed rico: consentimiento FACIAL OTORGADO (primaria), sitio+puertas ENTRADA/SALIDA, EventoAcceso hoy, nivel local demo, notificación INAPP tutor.
- Visitas UI real (`api.visitas` + nav filtrado ADMIN/OPERADOR/RECEPCION/SUPER).
- Acceso: botón ventanilla consentimiento (FIRMA_ELECTRONICA + tutor vinculado).
- Aula: entrega de tarea para TUTOR (hijos del portal).
- Asistencia: date picker + Alert + proyectar con feedback.
- Doctor: sin AK/SK igual imprime conteos escolares luego exit 1.
- CI: typecheck ya no es `continue-on-error`.
- Verificado: 122 tests, typecheck api+web, seed, proyectar→1 marcaje ENTRADA hoy.

## A medias - CUIDADO
- HCT en vivo sigue sin AK/SK; crear visita real fallará 503 hasta tener keys.
- Preescolar del seed sigue sin consentimiento facial (a propósito: 1 alumno sin facial en doctor).

## Siguiente paso
- Cuenta HCT México + `hik:doctor` verde + mapa puertas reales.
- Cotización SYSCOM. No Expo / no CFDI / no webhook HCT.

## No tocar
- No persistir `photoData` / plantillas.
- No inventar endpoints HCT; no AK/SK en browser.
- No reescribir enteros `navegacion.tsx` / `api.ts` / schema biométricos.
- No dar Bitácora/Usuarios a DIRECTOR salvo decisión explícita.
