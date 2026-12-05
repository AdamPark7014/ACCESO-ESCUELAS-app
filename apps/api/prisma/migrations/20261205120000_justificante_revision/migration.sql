-- Decision de Adam, 05-12-2026 (e): un justificante vale solo cuando prefectura o control escolar
-- lo aprueba, y puede llevar un comprobante opcional. SOLO ADITIVA: tipo nuevo, columnas nuevas e
-- indice nuevo. No borra ni cambia ninguna columna existente.

-- CreateEnum
CREATE TYPE "EstadoJustificante" AS ENUM ('PENDIENTE', 'APROBADO', 'RECHAZADO');

-- AlterTable
ALTER TABLE "Justificante"
  ADD COLUMN "estado" "EstadoJustificante" NOT NULL DEFAULT 'PENDIENTE',
  ADD COLUMN "revisadoPorId" TEXT,
  ADD COLUMN "revisadoEn" TIMESTAMP(3),
  ADD COLUMN "motivoRechazo" TEXT,
  ADD COLUMN "comprobanteLlave" TEXT,
  ADD COLUMN "comprobanteNombre" TEXT,
  ADD COLUMN "comprobanteTipo" TEXT,
  ADD COLUMN "comprobanteBytes" INTEGER,
  ADD COLUMN "comprobanteSha256" TEXT;

-- Los justificantes que ya existian valian (antes no habia revision): se conservan APROBADOS, para
-- que ninguna falta ya justificada vuelva a contar. Solo los nuevos nacen PENDIENTE.
UPDATE "Justificante" SET "estado" = 'APROBADO', "revisadoEn" = "creadoEn";

-- CreateIndex
CREATE INDEX "Justificante_tenantId_estado_idx" ON "Justificante"("tenantId", "estado");
