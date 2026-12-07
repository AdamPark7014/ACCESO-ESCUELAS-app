-- Asistente de estructura (alta sin código, bloque 2, 07-12-2026). Solo agrega: ninguna columna ni tabla existente cambia.

-- Tope de horas por semana del docente (solo avisa al armar la carga académica).
ALTER TABLE "Usuario" ADD COLUMN "topeHorasSemana" INTEGER;

-- El plan de materias de la escuela por nivel y grado.
CREATE TABLE "MateriaDeGrado" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "materiaId" TEXT NOT NULL,
    "nivel" "NivelEscolar" NOT NULL,
    "grado" INTEGER NOT NULL,
    "horasSemana" INTEGER,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "MateriaDeGrado_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MateriaDeGrado_materiaId_nivel_grado_key" ON "MateriaDeGrado"("materiaId", "nivel", "grado");
CREATE INDEX "MateriaDeGrado_tenantId_nivel_grado_idx" ON "MateriaDeGrado"("tenantId", "nivel", "grado");

ALTER TABLE "MateriaDeGrado" ADD CONSTRAINT "MateriaDeGrado_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MateriaDeGrado" ADD CONSTRAINT "MateriaDeGrado_materiaId_fkey" FOREIGN KEY ("materiaId") REFERENCES "Materia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
