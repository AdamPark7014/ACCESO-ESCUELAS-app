-- Rúbrica por niveles: niveles de desempeño por criterio y evaluación criterio por criterio.
CREATE TABLE "NivelRubrica" (
    "id" TEXT NOT NULL,
    "criterioId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "puntos" DOUBLE PRECISION NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "orden" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "NivelRubrica_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "NivelRubrica_criterioId_idx" ON "NivelRubrica"("criterioId");
ALTER TABLE "NivelRubrica" ADD CONSTRAINT "NivelRubrica_criterioId_fkey" FOREIGN KEY ("criterioId") REFERENCES "CriterioRubrica"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EvaluacionCriterio" (
    "id" TEXT NOT NULL,
    "intentoId" TEXT NOT NULL,
    "criterioId" TEXT NOT NULL,
    "nivelId" TEXT,
    "puntos" DOUBLE PRECISION NOT NULL,
    "comentario" TEXT,
    CONSTRAINT "EvaluacionCriterio_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EvaluacionCriterio_intentoId_criterioId_key" ON "EvaluacionCriterio"("intentoId", "criterioId");
CREATE INDEX "EvaluacionCriterio_criterioId_idx" ON "EvaluacionCriterio"("criterioId");
ALTER TABLE "EvaluacionCriterio" ADD CONSTRAINT "EvaluacionCriterio_intentoId_fkey" FOREIGN KEY ("intentoId") REFERENCES "IntentoEntrega"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EvaluacionCriterio" ADD CONSTRAINT "EvaluacionCriterio_criterioId_fkey" FOREIGN KEY ("criterioId") REFERENCES "CriterioRubrica"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EvaluacionCriterio" ADD CONSTRAINT "EvaluacionCriterio_nivelId_fkey" FOREIGN KEY ("nivelId") REFERENCES "NivelRubrica"("id") ON DELETE SET NULL ON UPDATE CASCADE;
