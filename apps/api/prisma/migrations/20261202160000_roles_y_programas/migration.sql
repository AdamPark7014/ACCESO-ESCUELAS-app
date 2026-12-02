-- Roles nuevos (prefectura, orientación, control escolar, caja, rectoría, dirección académica) y programas de universidad.

ALTER TYPE "RolUsuario" ADD VALUE 'PREFECTO';
ALTER TYPE "RolUsuario" ADD VALUE 'ORIENTADOR';
ALTER TYPE "RolUsuario" ADD VALUE 'CONTROL_ESCOLAR';
ALTER TYPE "RolUsuario" ADD VALUE 'CAJA';
ALTER TYPE "RolUsuario" ADD VALUE 'RECTOR';
ALTER TYPE "RolUsuario" ADD VALUE 'DIRECTOR_ACADEMICO';

-- AlterEnum
ALTER TYPE "PapelAlcance" ADD VALUE 'COORDINADOR_PROGRAMA';

-- AlterTable
ALTER TABLE "GrupoEscolar" ADD COLUMN     "programaId" TEXT;

-- AlterTable
ALTER TABLE "AsignacionDeAlcance" ADD COLUMN     "programaId" TEXT;

-- CreateTable
CREATE TABLE "ProgramaAcademico" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "clave" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgramaAcademico_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProgramaAcademico_tenantId_clave_key" ON "ProgramaAcademico"("tenantId", "clave");

-- AddForeignKey
ALTER TABLE "GrupoEscolar" ADD CONSTRAINT "GrupoEscolar_programaId_fkey" FOREIGN KEY ("programaId") REFERENCES "ProgramaAcademico"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AsignacionDeAlcance" ADD CONSTRAINT "AsignacionDeAlcance_programaId_fkey" FOREIGN KEY ("programaId") REFERENCES "ProgramaAcademico"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramaAcademico" ADD CONSTRAINT "ProgramaAcademico_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

