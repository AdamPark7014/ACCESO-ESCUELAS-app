-- Alta de escuelas sin codigo, bloque 1: plantillas y alta enriquecida (propuesta aprobada por Adam, 07-12-2026).
-- SOLO ADITIVA: tres enums, tres columnas nulas en Tenant y la tabla NivelDeEscuela. No cambia ni borra datos.

-- CreateEnum
CREATE TYPE "TipoInstitucion" AS ENUM ('PREESCOLAR_PRIMARIA', 'SECUNDARIA', 'PREPA_SEMESTRAL', 'UNIVERSIDAD', 'MIXTA');

-- CreateEnum
CREATE TYPE "OrganizacionNivel" AS ENUM ('GRUPO_FIJO', 'OFERTA_LIBRE');

-- CreateEnum
CREATE TYPE "Periodicidad" AS ENUM ('ANUAL', 'SEMESTRAL', 'CUATRIMESTRAL');

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "alumnosContratados" INTEGER,
ADD COLUMN     "cct" TEXT,
ADD COLUMN     "tipoInstitucion" "TipoInstitucion";

-- CreateTable
CREATE TABLE "NivelDeEscuela" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nivel" "NivelEscolar" NOT NULL,
    "organizacion" "OrganizacionNivel" NOT NULL,
    "periodicidad" "Periodicidad" NOT NULL,
    "grados" INTEGER NOT NULL,
    "turno" TEXT NOT NULL DEFAULT 'Matutino',
    "responsableUsuarioId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NivelDeEscuela_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NivelDeEscuela_tenantId_nivel_key" ON "NivelDeEscuela"("tenantId", "nivel");

-- AddForeignKey
ALTER TABLE "NivelDeEscuela" ADD CONSTRAINT "NivelDeEscuela_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NivelDeEscuela" ADD CONSTRAINT "NivelDeEscuela_responsableUsuarioId_fkey" FOREIGN KEY ("responsableUsuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

