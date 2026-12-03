-- AlterTable
ALTER TABLE "Entrega" ADD COLUMN     "calificacionBorrador" DOUBLE PRECISION,
ADD COLUMN     "observacionBorrador" TEXT;

-- AlterTable
ALTER TABLE "IntentoEntrega" ADD COLUMN     "calificacionBorrador" DOUBLE PRECISION,
ADD COLUMN     "observacionBorrador" TEXT;

-- AlterTable
ALTER TABLE "Tarea" ADD COLUMN     "notasEnBorrador" BOOLEAN NOT NULL DEFAULT false;
