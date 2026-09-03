-- AlterTable
ALTER TABLE "Persona" ADD COLUMN     "rostroCicloId" TEXT,
ADD COLUMN     "rostroEnroladoEn" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Persona_rostroCicloId_idx" ON "Persona"("rostroCicloId");

-- AddForeignKey
ALTER TABLE "Persona" ADD CONSTRAINT "Persona_rostroCicloId_fkey" FOREIGN KEY ("rostroCicloId") REFERENCES "CicloEscolar"("id") ON DELETE SET NULL ON UPDATE CASCADE;
