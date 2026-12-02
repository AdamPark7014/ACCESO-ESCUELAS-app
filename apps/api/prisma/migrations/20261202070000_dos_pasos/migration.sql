-- Verificación en dos pasos (TOTP) y cierre de sesiones anteriores.
ALTER TABLE "Usuario" ADD COLUMN "totpSecreto" TEXT;
ALTER TABLE "Usuario" ADD COLUMN "totpActivo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Usuario" ADD COLUMN "sesionesValidasDesde" TIMESTAMP(3);
