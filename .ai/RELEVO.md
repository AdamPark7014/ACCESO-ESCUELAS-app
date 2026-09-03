# RELEVO

- **Último turno:** cursor
- **Fecha:** 2026-09-03
- **Rama:** master

## Hecho en este turno
- `PagosService` + `PagosController` + `PagosWebhookController` (DEMO/Stripe/MP, condonar, HMAC).
- Panel `/cobranza` (emitir staff, pagar DEMO, dialog condonar). Nav Cobranza ya existía (PADRES).
- Tests Jest: DEMO idempotente, motivo condonar, TUTOR no condona. Notas F3 en `docs/PLAN.md`.

## A medias - CUIDADO
- nada (F3 cerrado en código; CFDI fuera de alcance a propósito)

## Siguiente paso
- Probar UI con API arriba: emitir → pagar DEMO → condonar. Configurar Stripe/MP keys si se quiere pasarela real.

## No tocar
- `schema.prisma` (F3 no lo editó)
- Secretos: solo `.env` / `.env.example` placeholders
