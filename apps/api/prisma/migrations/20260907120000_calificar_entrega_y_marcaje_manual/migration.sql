-- Calificar una entrega, y marcar asistencia a mano sin ensuciar el informe.
--
-- Todo aditivo y todo nulable: hay 1 640 entregas y 23 188 marcajes vivos y
-- ninguno se toca. `origen` nace con DEFAULT 'TORNIQUETE' porque las filas que
-- ya existen salieron todas de la proyeccion del torniquete: el valor por
-- omision las deja correctas sin un solo UPDATE.

-- CreateEnum
CREATE TYPE "OrigenMarcaje" AS ENUM ('TORNIQUETE', 'MANUAL', 'IMPORTADO');

-- AlterTable
ALTER TABLE "AsistenciaMarcaje" ADD COLUMN     "motivo" TEXT,
ADD COLUMN     "origen" "OrigenMarcaje" NOT NULL DEFAULT 'TORNIQUETE',
ADD COLUMN     "registradoPorId" TEXT;

-- AlterTable
ALTER TABLE "Entrega" ADD COLUMN     "calificadaEn" TIMESTAMP(3),
ADD COLUMN     "calificadaPorId" TEXT,
ADD COLUMN     "observacion" TEXT,
ADD COLUMN     "registradaPorId" TEXT;

-- CreateIndex
CREATE INDEX "AsistenciaMarcaje_tenantId_origen_ocurrioEn_idx" ON "AsistenciaMarcaje"("tenantId", "origen", "ocurrioEn");

-- CreateIndex
CREATE INDEX "Entrega_tareaId_calificadaEn_idx" ON "Entrega"("tareaId", "calificadaEn");

-- AddForeignKey
ALTER TABLE "AsistenciaMarcaje" ADD CONSTRAINT "AsistenciaMarcaje_registradoPorId_fkey" FOREIGN KEY ("registradoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entrega" ADD CONSTRAINT "Entrega_calificadaPorId_fkey" FOREIGN KEY ("calificadaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entrega" ADD CONSTRAINT "Entrega_registradaPorId_fkey" FOREIGN KEY ("registradaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
