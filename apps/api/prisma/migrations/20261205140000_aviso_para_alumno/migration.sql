-- A-01, mitad del alumno (05-12-2026): el alumno con cuenta propia tambien recibe avisos (tarea nueva,
-- calificacion, boleta). Hasta hoy `Notificacion.tutorId` era obligatorio y solo la familia podia
-- recibirlos. SOLO ADITIVA: `tutorId` pasa a admitir NULL, una columna nueva, su llave foranea, un
-- indice y un CHECK. No borra ni cambia ningun dato: todas las filas que existen tienen tutor.

-- AlterTable
ALTER TABLE "Notificacion" ALTER COLUMN "tutorId" DROP NOT NULL;
ALTER TABLE "Notificacion" ADD COLUMN "alumnoDestinoId" TEXT;

-- Un aviso va a un tutor O a un alumno: exactamente uno de los dos. Sin esto una fila sin
-- destinatario (o con dos) seria un aviso que nadie lee o que se lee dos veces.
ALTER TABLE "Notificacion"
  ADD CONSTRAINT "Notificacion_un_destinatario"
  CHECK (num_nonnulls("tutorId", "alumnoDestinoId") = 1);

-- AddForeignKey
ALTER TABLE "Notificacion"
  ADD CONSTRAINT "Notificacion_alumnoDestinoId_fkey"
  FOREIGN KEY ("alumnoDestinoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "Notificacion_tenantId_alumnoDestinoId_creadoEn_idx"
  ON "Notificacion"("tenantId", "alumnoDestinoId", "creadoEn");
