-- Caja completa: anular un cobro de ventanilla (sin borrarlo) y guardar lo recibido para el recibo y el corte.
-- Solo aditiva: un valor nuevo del enum, cuatro columnas nulas y un índice. Nada se reescribe.
ALTER TYPE "EstadoPagoColegio" ADD VALUE IF NOT EXISTS 'ANULADO';

ALTER TABLE "PagoColegio"
  ADD COLUMN "recibidoCentavos" INTEGER,
  ADD COLUMN "anuladoEn" TIMESTAMP(3),
  ADD COLUMN "anuladoPorId" TEXT,
  ADD COLUMN "motivoAnulacion" TEXT;

-- El corte del día y el historial buscan por plantel y fecha de pago.
CREATE INDEX "PagoColegio_tenantId_pagadoEn_idx" ON "PagoColegio"("tenantId", "pagadoEn");
