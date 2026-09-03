# ADR-0008 — LMS propio, no un skin de Classroom

**Estado:** aceptado · **Fecha:** 2026-09-03

## Contexto

Classroom y ClassDojo son gratis. Blackboard es otro mercado (universidades). El diferenciador es la misma cuenta que abre el torniquete.

Ningún producto de `PRODUCTOS-apps/education` tiene LMS completo. Copiar SchoolOS no da Classroom.

## Decisión

1. Modelo mínimo `Curso` / `Tarea` / `Entrega` en este repo.
2. No integrar Google Classroom en el piloto (evita un segundo dueño de la tarea).
3. Profesionalizar el aula en F2 (rúbricas, materiales, comentarios, calendario).

## Consecuencias

El primer valor vendible es **acceso + aviso de entrada**. El aula se ve vacía hasta F2; el panel ya existe para no pintar un callejón sin salida.
