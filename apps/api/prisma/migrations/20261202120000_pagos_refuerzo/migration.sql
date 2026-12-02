-- Refuerzo de pagos: sesión reutilizable, datos del cobro confirmado.
ALTER TABLE "PagoIntento" ADD COLUMN "checkoutUrl" TEXT;
ALTER TABLE "PagoIntento" ADD COLUMN "expiraEn" TIMESTAMP(3);
ALTER TABLE "PagoIntento" ADD COLUMN "montoCentavos" INTEGER;
ALTER TABLE "PagoIntento" ADD COLUMN "pagadoEn" TIMESTAMP(3);
ALTER TABLE "PagoIntento" ADD COLUMN "referenciaExterna" TEXT;
