# ADR-0006 — K-12 y altura de las terminales

**Estado:** aceptado · **Fecha:** 2026-09-03

## Contexto

Hikvision documenta altura sugerida de reconocimiento **1.40–1.90 m** (manual DS-K1T673). Preescolar y primaria baja quedan fuera de ese rango en un montaje de adulto.

## Decisión

1. Cubrir **todo K-12**, incluido preescolar.
2. `Alumno.credencialAlterna` (QR/tarjeta) es **true por defecto en PREESCOLAR**.
3. El motor `evaluarAccesoEscolar` niega “solo facial” en preescolar sin credencial alterna.
4. El montaje físico (pedestal bajo / doble terminal) es parte del proyecto de instalación, no de la API.

## Consecuencias

El piloto debe incluir prueba con niños reales antes de vender “100% facial”.
