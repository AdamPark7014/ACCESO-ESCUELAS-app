# ADR-0001 — Modo de ingesta de eventos: polling por defecto

**Estado:** aceptado · **Fecha:** al crear el proyecto

## Contexto

Hik-Connect for Teams entrega eventos de dos maneras y **son excluyentes**:

- **Sondeo (polling):** te suscribes, pides mensajes cada ~500 ms y los confirmas.
- **Webhook (push):** HCT hace POST a una URL HTTPS pública tuya.

La documentación oficial advierte que después de configurar el webhook **las APIs
de sondeo pueden dejar de recibir mensajes**, y que cambiar de modo requiere
contactar a soporte técnico de Hikvision. Además solo se admite **una**
configuración de webhook por cuenta de HCT.

## Decisión

Arrancamos en **polling** (`HCT_MODO_EVENTOS=polling`). El webhook queda
implementado (`POST /api/webhooks/hikvision`, con verificación de firma HMAC)
pero apagado hasta que haya un dominio HTTPS estable y una razón real.

## Consecuencias

- El worker de sondeo consume cuota del límite de 5 req/s de forma constante.
  Con 2 req/s dedicados al sondeo quedan 3 para el resto: tenlo en cuenta antes
  de agregar réplicas de la API.
- Hay que **confirmar** todos los mensajes (`messages/complete`). Si no, se
  reentregan para siempre. Si no consumes nada en 2 días, la suscripción se
  cancela sola y pierdes eventos.
- En cuanto se pase a `push`, volver a `polling` no es un cambio de variable de
  entorno: es una llamada a soporte. Decidirlo en serio antes de tocarlo.
