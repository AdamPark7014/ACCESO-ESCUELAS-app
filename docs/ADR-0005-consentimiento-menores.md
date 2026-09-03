# ADR-0005 — Consentimiento del tutor antes de cualquier rostro

**Estado:** aceptado · **Fecha:** 2026-09-03

## Contexto

Los alumnos son menores. Rostro = dato sensible en la práctica LFPDPPP (DOF 20-mar-2025, art. 8: expreso y por escrito). Enrolar en HCT sin prueba de consentimiento del representante legal es un riesgo de multa UMA duplicable.

## Decisión

1. `Consentimiento` es un agregado propio, ligado a aviso versionado (`avisoHash`).
2. `EnrolamientoService` es el **único** camino a `persons/quick/add` con foto.
3. Revocar apaga `Persona.consintioBiometricos`. El borrado en HCT es un paso aparte (F1).
4. Biométricos nunca se consienten “de palabra”.

## Consecuencias

Hay que reconsentir si cambia el aviso. El portal de padres (F1) debe firmar con autenticación, no un checkbox anónimo.
