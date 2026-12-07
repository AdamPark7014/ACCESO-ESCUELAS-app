-- Tanda 1 (07-12-2026): aviso «entró pero no está en clase» y resumen diario de las 7 pm.
ALTER TYPE "TipoNotificacion" ADD VALUE 'FALTA_A_CLASE';
ALTER TYPE "TipoNotificacion" ADD VALUE 'RESUMEN_DIARIO';

-- Alertas que no nacen de un paso por la puerta (la de falta a clase) se cuidan de duplicarse con su propia clave.
ALTER TABLE "AlertaAcceso" ADD COLUMN "claveUnica" TEXT;
CREATE UNIQUE INDEX "AlertaAcceso_tenantId_claveUnica_key" ON "AlertaAcceso"("tenantId", "claveUnica");
