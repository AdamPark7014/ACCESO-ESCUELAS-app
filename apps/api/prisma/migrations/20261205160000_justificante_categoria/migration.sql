-- Decision de Adam, 05-12-2026 (e): el motivo de un justificante es una categoria de lista cerrada y,
-- aparte, una nota reservada opcional que no entra en la bitacora ni en los avisos. ADITIVA: un tipo nuevo y dos
-- columnas nuevas; ninguna columna se borra ni cambia de tipo.

-- CreateEnum
CREATE TYPE "CategoriaJustificante" AS ENUM ('ENFERMEDAD', 'CITA_MEDICA', 'OTRO');

-- AlterTable
ALTER TABLE "Justificante"
  ADD COLUMN "categoria" "CategoriaJustificante" NOT NULL DEFAULT 'OTRO',
  ADD COLUMN "notaReservada" TEXT;

-- Los motivos que ya existian son texto libre y suelen ser datos de salud de un menor: pasan enteros a la nota
-- reservada (nada se pierde), la categoria queda en OTRO (el DEFAULT) y `motivo` se queda con la etiqueta, que es lo
-- que lee el expediente. Una sola vez: la migracion no se repite.
UPDATE "Justificante" SET "notaReservada" = "motivo", "motivo" = 'Otro motivo';
