# ADR-0007 — $300 MXN al año, cobro híbrido

**Estado:** aceptado · **Fecha:** 2026-09-03

## Contexto

Precio de lista: **300 pesos mexicanos por alumno por año**. La escuela decide si lo absorbe, lo cobra a familias, o mezcla.

El mercado de control escolar en México publica ~$1–2 MXN/alumno/mes (Kárdex). Este precio no compite ahí; compite como plataforma de acceso + aula + avisos.

## Decisión

1. `Tenant.montoAnualCentavos = 30000`, `moneda = MXN`.
2. `politicaCobro`: `ESCUELA` | `FAMILIA` | `HIBRIDO` (default).
3. Un `CargoPlataforma` por alumno por ciclo. Pasarela (Stripe/MP) en F3.
4. Nosotros **no** imponemos el cobro al papá si la escuela elige absorberlo.

## Consecuencias

Facturación fiscal (IEDU vs servicios digitales) queda fuera de F0. No mezclar este cargo con colegiatura sin dictamen.
