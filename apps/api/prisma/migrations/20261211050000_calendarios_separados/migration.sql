-- Calendarios separados (docs/SPEC-CALENDARIOS.md, decisión de Adam del 05-12-2026).
-- 1) Cada ciclo sabe a qué calendario pertenece; todos los de hoy quedan en ESCOLAR_SEP.
-- 2) Cada plantel con grupos o periodos de universidad recibe su propio ciclo SUPERIOR por cada ciclo que los tenga,
--    con las mismas fechas y estado, y se mueve ahí todo lo de universidad. Nada se borra.

CREATE TYPE "Calendario" AS ENUM ('ESCOLAR_SEP', 'SUPERIOR', 'GUARDERIA');

ALTER TABLE "CicloEscolar" ADD COLUMN "calendario" "Calendario" NOT NULL DEFAULT 'ESCOLAR_SEP';

CREATE INDEX "CicloEscolar_tenantId_calendario_vigente_idx" ON "CicloEscolar"("tenantId", "calendario", "vigente");

-- Ciclos de un colegio que solo tiene universidad: no se duplican, cambian de calendario y ya.
UPDATE "CicloEscolar" c SET "calendario" = 'SUPERIOR'
WHERE EXISTS (SELECT 1 FROM "NivelDeEscuela" n WHERE n."tenantId" = c."tenantId" AND n."nivel" = 'UNIVERSIDAD')
  AND NOT EXISTS (SELECT 1 FROM "NivelDeEscuela" n WHERE n."tenantId" = c."tenantId" AND n."nivel" <> 'UNIVERSIDAD')
  AND NOT EXISTS (SELECT 1 FROM "GrupoEscolar" g WHERE g."cicloId" = c."id" AND g."nivel" <> 'UNIVERSIDAD')
  AND NOT EXISTS (SELECT 1 FROM "PlanCobro" pc WHERE pc."cicloId" = c."id" AND pc."nivel" <> 'UNIVERSIDAD');

-- Ciclos SEP que tienen algo de universidad colgado.
CREATE TEMP TABLE _cal_origen AS
SELECT c."id" AS ciclo_sep, c."tenantId", c."nombre", c."inicia", c."termina", c."vigente", c."cerradoEn",
       'cal_' || md5(c."id" || ':SUPERIOR') AS ciclo_sup
FROM "CicloEscolar" c
WHERE c."calendario" = 'ESCOLAR_SEP' AND (EXISTS (SELECT 1 FROM "GrupoEscolar" g WHERE g."cicloId" = c."id" AND g."nivel" = 'UNIVERSIDAD')
   OR EXISTS (SELECT 1 FROM "PeriodoLectivo" p WHERE p."cicloId" = c."id" AND p."nivel" = 'UNIVERSIDAD')
   OR EXISTS (SELECT 1 FROM "PlanCobro" pc WHERE pc."cicloId" = c."id" AND pc."nivel" = 'UNIVERSIDAD')
   OR EXISTS (SELECT 1 FROM "CargoFamilia" cf JOIN "Alumno" a ON a."id" = cf."alumnoId"
              WHERE cf."cicloId" = c."id" AND a."nivel" = 'UNIVERSIDAD')
   OR EXISTS (SELECT 1 FROM "CargoPlataforma" cp JOIN "Alumno" a ON a."id" = cp."alumnoId"
              WHERE cp."cicloId" = c."id" AND a."nivel" = 'UNIVERSIDAD'));

INSERT INTO "CicloEscolar" ("id", "tenantId", "calendario", "nombre", "inicia", "termina", "vigente", "cerradoEn")
SELECT o.ciclo_sup, o."tenantId", 'SUPERIOR', o."nombre" || ' · Universidad', o."inicia", o."termina", o."vigente", o."cerradoEn"
FROM _cal_origen o;

-- Alumnos de universidad del plantel de cada ciclo origen (por su nivel; en universidad casi no hay grupo).
CREATE TEMP TABLE _cal_alumnos AS
SELECT a."id" AS alumno_id, o.ciclo_sep, o.ciclo_sup
FROM "Alumno" a
JOIN _cal_origen o ON o."tenantId" = a."tenantId"
WHERE a."nivel" = 'UNIVERSIDAD';

-- Los periodos de evaluación del ciclo origen se copian al nuevo, con el mismo orden, fechas, peso y cierre.
CREATE TEMP TABLE _cal_periodos AS
SELECT pe."id" AS viejo, 'cal_' || md5(pe."id" || ':SUPERIOR') AS nuevo, o.ciclo_sup
FROM "PeriodoEvaluacion" pe
JOIN _cal_origen o ON o.ciclo_sep = pe."cicloId";

INSERT INTO "PeriodoEvaluacion" ("id", "tenantId", "cicloId", "nombre", "orden", "inicia", "termina", "peso", "cerradoEn")
SELECT p.nuevo, pe."tenantId", p.ciclo_sup, pe."nombre", pe."orden", pe."inicia", pe."termina", pe."peso", pe."cerradoEn"
FROM _cal_periodos p JOIN "PeriodoEvaluacion" pe ON pe."id" = p.viejo;

UPDATE "GrupoEscolar" g SET "cicloId" = o.ciclo_sup
FROM _cal_origen o WHERE g."cicloId" = o.ciclo_sep AND g."nivel" = 'UNIVERSIDAD';

UPDATE "PeriodoLectivo" p SET "cicloId" = o.ciclo_sup
FROM _cal_origen o WHERE p."cicloId" = o.ciclo_sep AND p."nivel" = 'UNIVERSIDAD';

UPDATE "PlanCobro" pc SET "cicloId" = o.ciclo_sup
FROM _cal_origen o WHERE pc."cicloId" = o.ciclo_sep AND pc."nivel" = 'UNIVERSIDAD';

UPDATE "CargoPlataforma" c SET "cicloId" = x.ciclo_sup
FROM _cal_alumnos x WHERE c."alumnoId" = x.alumno_id AND c."cicloId" = x.ciclo_sep;

UPDATE "CargoFamilia" c SET "cicloId" = x.ciclo_sup
FROM _cal_alumnos x WHERE c."alumnoId" = x.alumno_id AND c."cicloId" = x.ciclo_sep;

UPDATE "Boleta" b SET "cicloId" = x.ciclo_sup,
  "periodoId" = COALESCE((SELECT p.nuevo FROM _cal_periodos p WHERE p.viejo = b."periodoId"), b."periodoId")
FROM _cal_alumnos x WHERE b."alumnoId" = x.alumno_id AND b."cicloId" = x.ciclo_sep;

DROP TABLE _cal_periodos;
DROP TABLE _cal_alumnos;
DROP TABLE _cal_origen;
