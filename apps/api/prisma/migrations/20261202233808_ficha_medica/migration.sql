-- Ficha médica y de emergencia del alumno (dato sensible) y su consentimiento DATOS_SALUD.
-- AlterEnum
ALTER TYPE "PropositoConsentimiento" ADD VALUE 'DATOS_SALUD';

-- CreateTable
CREATE TABLE "FichaMedica" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "tipoSangre" TEXT,
    "alergias" JSONB NOT NULL DEFAULT '[]',
    "padecimientos" TEXT NOT NULL DEFAULT '',
    "medicamentos" JSONB NOT NULL DEFAULT '[]',
    "indicaciones" TEXT NOT NULL DEFAULT '',
    "contactos" JSONB NOT NULL DEFAULT '[]',
    "seguroAseguradora" TEXT,
    "seguroPoliza" TEXT,
    "medicoNombre" TEXT,
    "medicoTelefono" TEXT,
    "actualizadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadaPorId" TEXT,

    CONSTRAINT "FichaMedica_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FichaMedica_alumnoId_key" ON "FichaMedica"("alumnoId");

-- CreateIndex
CREATE INDEX "FichaMedica_tenantId_idx" ON "FichaMedica"("tenantId");

-- AddForeignKey
ALTER TABLE "FichaMedica" ADD CONSTRAINT "FichaMedica_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FichaMedica" ADD CONSTRAINT "FichaMedica_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FichaMedica" ADD CONSTRAINT "FichaMedica_actualizadaPorId_fkey" FOREIGN KEY ("actualizadaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
