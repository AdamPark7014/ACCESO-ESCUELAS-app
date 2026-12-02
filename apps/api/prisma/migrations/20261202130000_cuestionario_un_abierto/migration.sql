-- Un solo intento abierto de cuestionario por alumno y tarea: dos pestañas
-- abriendo a la vez no pueden regalar un segundo reloj.
-- Si ya hubiera duplicados (no debería: nada está desplegado), se conserva el más reciente.
UPDATE "IntentoCuestionario" a SET "enviadoEn" = a."iniciadoEn", "respuestas" = '{}'::jsonb
WHERE a."enviadoEn" IS NULL AND EXISTS (
  SELECT 1 FROM "IntentoCuestionario" b
  WHERE b."tareaId" = a."tareaId" AND b."alumnoId" = a."alumnoId"
    AND b."enviadoEn" IS NULL AND b."iniciadoEn" > a."iniciadoEn"
);
CREATE UNIQUE INDEX "IntentoCuestionario_un_abierto"
  ON "IntentoCuestionario"("tareaId", "alumnoId") WHERE "enviadoEn" IS NULL;
