-- Notificacion al celular (28-12-2026). Todo aditivo.
--
-- Notificacion.pushEn: cuando salio la notificacion al telefono. La notificacion acompana al correo o al WhatsApp;
-- si el correo falla y se reintenta, con esto no vuelve a sonar el telefono.
--
-- DispositivoPush.registradoEn: ultima vez que la app se registro con sesion. Un telefono registrado antes de
-- `Usuario.sesionesValidasDesde` (cambio de contrasena) deja de recibir hasta que vuelva a entrar.

-- AlterTable
ALTER TABLE "Notificacion" ADD COLUMN "pushEn" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "DispositivoPush" ADD COLUMN "registradoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
