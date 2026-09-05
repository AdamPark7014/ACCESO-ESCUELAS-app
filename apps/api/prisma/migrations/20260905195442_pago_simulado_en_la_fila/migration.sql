-- AlterTable
ALTER TABLE "CargoPlataforma" ADD COLUMN     "motivoPago" TEXT,
ADD COLUMN     "pagoSimulado" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "registradoPorId" TEXT;

-- AddForeignKey
ALTER TABLE "CargoPlataforma" ADD CONSTRAINT "CargoPlataforma_registradoPorId_fkey" FOREIGN KEY ("registradoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
