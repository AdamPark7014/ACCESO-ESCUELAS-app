# ADR-0011 — Orquestación de acceso: reglas parametrizables por plantel

**Estado:** propuesto (pendiente de visto bueno de Adam) · **Fecha:** 2026-11-22

## Contexto

Adam pidió «una orquestación súper multifactorial, parametrizada y compleja» para el acceso. El
motor de acceso (`escuela/dominio/acceso.ts`) ya contestaba una pregunta fija —¿este paso cuenta, y
cómo?— con la jornada por nivel como único parámetro. Pero cada colegio tiene casos que la jornada
no cubre: el taller que entra tarde los martes, la niña con terapia que llega tarde con permiso, la
preparatoria cuyas familias no quieren un aviso por cada salida, la alerta que dirección quiere ver
cuando un niño de primaria cruza la salida a media mañana, el docente que pasa a las 23:00.

**Lectura de la petición** (a confirmar): reglas de acceso configurables por plantel, con ámbito
(quién, por dónde, cuándo) y efecto, más alertas de puerta que la caseta atiende, y un simulador
para probar una regla antes de prenderla.

## Decisión

1. **Una regla = ámbito × calendario × efecto.** Ámbito: tipo de persona, nivel, grupo, personas
   concretas, puertas, sentido. Calendario: días de la semana, franja horaria (puede cruzar
   medianoche), vigencia por fechas, y días de clase / sin clases (lee `DiaNoLaborable`). Listas
   vacías significan «todos».
2. **Seis efectos, lista cerrada:** `TOLERANCIA_ENTRADA` (minutos), `EXIMIR_RETARDO`,
   `ALERTA_SALIDA`, `AUTORIZAR_SALIDA`, `ALERTA_PASO`, `SILENCIAR_AVISO_TUTOR`. **No existe un
   efecto de bloqueo** (ADR-0010). Un efecto nuevo es una decisión de producto, no un parámetro.
3. **Las reglas solo relajan la puntualidad, nunca la endurecen.** Pueden convertir un RETARDO en
   ENTRADA; jamás lo contrario, ni dar por presente a quien el motor dijo NINGUNA.
4. **Combinación independiente del orden de alta:** el permiso de salida gana a la alerta de salida;
   el permiso de retardo gana a la tolerancia; entre tolerancias manda la más generosa; silenciar
   apaga el aviso a la familia pero no la alerta interna.
5. **Todo dictamen se explica:** cada regla deja una línea de traza (aplicó / por qué no).
6. **Un solo evaluador puro** (`escuela/dominio/orquestacion.ts`) para la proyección en vivo, la
   reclasificación del pasado y el simulador del panel. `OrquestacionService` es el único puente con
   la base.
7. **Falla abierta.** Si la tabla de reglas no responde, el paso se proyecta como antes: asistencia,
   aviso de siempre, sin alertas. Una tabla de configuración caída nunca borra la asistencia de un
   niño que sí llegó.
8. **Alertas que se atienden, no se borran** (`AlertaAcceso`): quién, cuándo y con qué nota.
   Idempotentes por (evento, regla). Las reglas borradas dejan sus alertas con el nombre congelado.
9. **Docentes y personal** no hacen asistencia, pero sus pasos sí pasan por las reglas (solo
   alertas).
10. **Permisos:** configurar, ADMIN y DIRECTOR (auditado); ver y simular, además OPERADOR; alertas,
    además RECEPCIÓN.

## Consecuencias

- Reclasificar aplica las reglas de HOY, igual que ya aplicaba la jornada de hoy. La vigencia por
  fechas acota el efecto de una regla temporal.
- La caché de reglas vive 60 s por plantel y se invalida en cada escritura del mismo proceso; con
  varias réplicas, una regla nueva tarda hasta un minuto en llegar a las demás.
- La app nativa no necesita espejo: la clasificación ya llega resuelta del servidor.
- Endpoints: `GET/POST/PATCH/DELETE /tenants/:id/reglas-acceso`, `GET /reglas-acceso/plantillas`,
  `POST /reglas-acceso/plantillas/:clave`, `POST /reglas-acceso/simular`,
  `GET /alertas-acceso`, `GET /alertas-acceso/resumen`, `PATCH /alertas-acceso/:id`,
  `POST /alertas-acceso/atender-todas`.
