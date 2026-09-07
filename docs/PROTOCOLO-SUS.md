# Protocolo SUS — usabilidad por rol

Cómo medimos si el panel es usable, con un número comparable al sector
educativo. Sin esto, «mejor experiencia» es opinión.

## Referencia

| Fuente | Resultado |
|--------|-----------|
| Orfanou, Tselios & Katsanos (IRRODL 16(2), 2015) — Moodle/eClass, 11 estudios, 769 alumnos | media SUS **76.27** |
| Bangor et al. (2008) — 2,300+ encuestas de software | media **70.14**; &gt;85 «muy usable»; 70–85 «bueno a excelente»; 50–70 «aceptable con problemas» |

El SUS es fiable con **≈12 participantes** por cohorte (Bangor). Medir por rol
está al alcance de un piloto.

## Instrumento

System Usability Scale (Brooke, 1996): **10 ítems**, escala Likert 1–5,
puntuación 0–100. Usar la versión en español ya validada que elija el piloto
(no inventar ítems).

Aplicación: **después de completar las tareas fijas**, no al entrar en frío.

## Cohortes (mínimo 12 cada una)

| Rol | Ruta / contexto |
|-----|-----------------|
| Tutor (familia) | `/familia` en teléfono (~375 px) |
| Dirección | panel: alumnos, inasistencia, cobranza |
| Docente | asistencia / calificaciones de su grupo |
| Caseta / recepción | `/caseta` o visitas |

No mezclar roles en un solo promedio: el SUS de caseta no explica el del papá.

## Tareas fijas — tutor (las que miden el producto)

1. Ver si su hijo **llegó hoy** y a qué hora.
2. Leer las **faltas acumuladas** del periodo (y la comparación del salón, si aparece).
3. Abrir un **aviso** y marcarlo leído.
4. Cambiar la **preferencia de canal** de un tipo de aviso.
5. **Avisar una ausencia** (justificante) para un día próximo.

Éxito = completa sin ayuda del encuestador. Anotar dónde se trabó (cualitativo).

## Cómo puntuar y reportar

1. Calcular SUS por participante (fórmula estándar).
2. Reportar **media, mediana y n** por rol.
3. Comparar tutores contra **76.27** (sector) y **70.14** (software en general).
4. Guardar resultados en la bitácora del piloto (`docs/RUNBOOK-PILOTO.md`), no
   en una pantalla del producto —hasta que Adam pida encuesta in-app—.

## Qué no hacer

- No usar SUS para decidir features nuevas a ciegas: mide usabilidad de lo que
  ya existe.
- No lanzar app nativa «para subir el SUS»: WhatsApp + portal web móvil es la
  apuesta del producto (ver evidencia en `dominio/acumulado.ts`).
- No promediar roles distintos.

## Relacionado

- Acumulado en portal: `apps/api/src/escuela/dominio/acumulado.ts`
- Digest semanal: `apps/api/src/escuela/dominio/digest-semanal.ts`
- Ops mensajería: `docs/OPS-PILOTO-MENSAJERIA.md`
