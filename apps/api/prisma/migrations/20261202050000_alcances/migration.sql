-- Papeles con alcance: coordinador de nivel y titular de grupo.
CREATE TYPE "PapelAlcance" AS ENUM ('COORDINADOR_NIVEL', 'TITULAR_GRUPO');

CREATE TABLE "AsignacionDeAlcance" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "papel" "PapelAlcance" NOT NULL,
    "nivel" "NivelEscolar",
    "grupoId" TEXT,
    "desde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hasta" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creadoPorId" TEXT,

    CONSTRAINT "AsignacionDeAlcance_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AsignacionDeAlcance_tenantId_usuarioId_idx" ON "AsignacionDeAlcance"("tenantId", "usuarioId");

ALTER TABLE "AsignacionDeAlcance" ADD CONSTRAINT "AsignacionDeAlcance_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AsignacionDeAlcance" ADD CONSTRAINT "AsignacionDeAlcance_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AsignacionDeAlcance" ADD CONSTRAINT "AsignacionDeAlcance_grupoId_fkey" FOREIGN KEY ("grupoId") REFERENCES "GrupoEscolar"("id") ON DELETE CASCADE ON UPDATE CASCADE;
