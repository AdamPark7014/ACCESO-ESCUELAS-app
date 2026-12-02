-- Libro de calificaciones con categorías y ponderación; entregas exentas.
CREATE TABLE "CategoriaEvaluacion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cursoId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "peso" DOUBLE PRECISION NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "CategoriaEvaluacion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CategoriaEvaluacion_cursoId_nombre_key" ON "CategoriaEvaluacion"("cursoId", "nombre");
CREATE INDEX "CategoriaEvaluacion_tenantId_idx" ON "CategoriaEvaluacion"("tenantId");
ALTER TABLE "CategoriaEvaluacion" ADD CONSTRAINT "CategoriaEvaluacion_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "Curso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Tarea" ADD COLUMN "categoriaId" TEXT;
ALTER TABLE "Tarea" ADD CONSTRAINT "Tarea_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES "CategoriaEvaluacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Entrega" ADD COLUMN "exenta" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Entrega" ADD COLUMN "creadaPorExencion" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "Tarea_categoriaId_idx" ON "Tarea"("categoriaId");
