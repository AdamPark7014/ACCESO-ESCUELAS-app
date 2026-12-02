-- Cuenta propia del alumno (Fase 1 del plan de cuentas jerárquicas).
-- Los valores de enum solo se agregan al final para no reescribir el tipo.
ALTER TYPE "RolUsuario" ADD VALUE 'ALUMNO';
ALTER TYPE "PropositoConsentimiento" ADD VALUE 'CUENTA_ALUMNO';

ALTER TABLE "Usuario" ADD COLUMN "alumnoId" TEXT;
CREATE UNIQUE INDEX "Usuario_alumnoId_key" ON "Usuario"("alumnoId");
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE SET NULL ON UPDATE CASCADE;
