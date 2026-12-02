-- Los cargos de colegiatura no se borran en cascada con el alumno (obligación fiscal) y el ciclo entra en la llave.
-- DropForeignKey
ALTER TABLE "CargoFamilia" DROP CONSTRAINT "CargoFamilia_alumnoId_fkey";

-- DropIndex
DROP INDEX "CargoFamilia_alumnoId_conceptoId_periodo_key";

-- AlterTable
ALTER TABLE "CargoFamilia" ALTER COLUMN "cicloId" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "CargoFamilia_alumnoId_conceptoId_cicloId_periodo_key" ON "CargoFamilia"("alumnoId", "conceptoId", "cicloId", "periodo");

-- AddForeignKey
ALTER TABLE "CargoFamilia" ADD CONSTRAINT "CargoFamilia_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

