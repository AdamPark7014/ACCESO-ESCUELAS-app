-- Estructura del colegio (05-12-2026), segunda parte: los ciclos que ya terminaron antes de existir `cerradoEn`.
-- SOLO DATOS, sin cambios de esquema: un ciclo que no es vigente y ya terminó es historia. Sin esta marca la pantalla
-- lo ofrecería como «Por activar», y activarlo cerraría para siempre el ciclo vigente. No toca ciclos vigentes ni
-- los que terminan hoy o después (un ciclo futuro creado con anticipación sigue esperando a que lo activen).
UPDATE "CicloEscolar"
SET "cerradoEn" = "termina"
WHERE "vigente" = false
  AND "cerradoEn" IS NULL
  -- «hoy» del colegio (México), no el del reloj de la base: pasadas las 18:00 locales la base ya está en el día siguiente
  AND "termina" < (now() AT TIME ZONE 'America/Mexico_City')::date;
