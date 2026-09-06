-- Candados de inasistencia por plantel: puertas ignoradas persistidas.
ALTER TABLE "Tenant" ADD COLUMN "configInasistencia" JSONB NOT NULL DEFAULT '{}';
