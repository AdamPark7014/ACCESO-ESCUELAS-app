-- Estructura del colegio (05-12-2026): crear y cerrar ciclos, crear/editar/archivar grupos con grado, letra y cupo.
-- SOLO ADITIVA: columnas nuevas y nulables; no borra ni cambia ninguna existente. Los grupos y ciclos que ya
-- estaban quedan igual (grado, letra, cupo y archivadoEn en NULL; cerradoEn en NULL).

-- AlterTable
ALTER TABLE "CicloEscolar" ADD COLUMN "cerradoEn" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "GrupoEscolar"
  ADD COLUMN "grado" INTEGER,
  ADD COLUMN "letra" TEXT,
  ADD COLUMN "cupo" INTEGER,
  ADD COLUMN "archivadoEn" TIMESTAMP(3);
