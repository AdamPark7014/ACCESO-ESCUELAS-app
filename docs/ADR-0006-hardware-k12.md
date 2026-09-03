# ADR-0006 — K-12 y altura de las terminales

**Estado:** aceptado · **Fecha:** 2026-09-03

## Contexto

Hikvision documenta altura sugerida de reconocimiento **1.40–1.90 m** (manual DS-K1T673). Preescolar y primaria baja quedan fuera de ese rango en un montaje de adulto.

## Decisión

1. Cubrir **todo K-12**, incluido preescolar.
2. `Alumno.credencialAlterna` (QR/tarjeta) es **true por defecto en PREESCOLAR**.
3. El motor `evaluarAccesoEscolar` niega “solo facial” en preescolar sin credencial alterna.
4. El montaje físico (pedestal bajo / doble terminal) es parte del proyecto de instalación, no de la API.

## Decisión complementaria (2026-09-03): el rostro caduca por ciclo

Un rostro infantil no es una credencial permanente. La literatura sobre
reconocimiento facial en menores reporta que el acierto cae con los meses
transcurridos desde el enrolamiento, y en series longitudinales de niños llega a
rangos del 44 al 78 %.

Sin nada que lo vigile, la degradación es **silenciosa**: el rostro de un niño de
primaria deja de reconocerse a media marcha del ciclo y la asistencia se llena de
faltas que nadie sabe explicar.

5. `Persona.rostroEnroladoEn` y `Persona.rostroCicloId` sellan el enrolamiento con
   el ciclo vigente **al momento de enrolar**. No guardan plantilla ni foto: una
   fecha y una referencia.
6. El motor de acceso niega el método facial cuando el enrolamiento es de un ciclo
   anterior (`REENROLAMIENTO_REQUERIDO`). La credencial alterna sigue funcionando,
   así que nadie se queda fuera mientras se re-enrola.
7. La consola muestra la lista de pendientes en la pantalla de acceso. Es una lista
   de trabajo para la escuela al arrancar el ciclo, no una alarma.
8. Si el dato falta (enrolamientos previos a este campo), **no se bloquea a nadie**:
   se listan como pendientes y ya.

## Consecuencias

El piloto debe incluir prueba con niños reales antes de vender “100% facial”.

Re-enrolar es trabajo operativo recurrente para el colegio al inicio de cada ciclo,
y hay que decirlo en la venta: no es un sistema que se instala y se olvida.
