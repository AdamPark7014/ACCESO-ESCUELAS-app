-- CreateEnum
CREATE TYPE "ClasificacionPaso" AS ENUM ('ENTRADA', 'RETARDO', 'SALIDA', 'NINGUNA');

-- AlterTable
ALTER TABLE "AsistenciaMarcaje" ADD COLUMN     "clasificacion" "ClasificacionPaso";

-- CreateTable
CREATE TABLE "JornadaEscolar" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nivel" "NivelEscolar" NOT NULL,
    "entradaDesde" TEXT NOT NULL,
    "entradaHasta" TEXT NOT NULL,
    "antiPassbackMin" INTEGER NOT NULL DEFAULT 0,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JornadaEscolar_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "JornadaEscolar_tenantId_nivel_key" ON "JornadaEscolar"("tenantId", "nivel");

-- AddForeignKey
ALTER TABLE "JornadaEscolar" ADD CONSTRAINT "JornadaEscolar_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
