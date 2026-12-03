-- AlterTable
ALTER TABLE "MaterialCurso" ADD COLUMN     "bytes" INTEGER,
ADD COLUMN     "llave" TEXT,
ADD COLUMN     "nombreArchivo" TEXT,
ADD COLUMN     "sha256" TEXT,
ADD COLUMN     "tipoArchivo" TEXT,
ALTER COLUMN "url" SET DEFAULT '';

-- CreateTable
CREATE TABLE "ComentarioPrivado" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "tareaId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "autorUsuarioId" TEXT,
    "cuerpo" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComentarioPrivado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ComentarioPrivado_tareaId_alumnoId_creadoEn_idx" ON "ComentarioPrivado"("tareaId", "alumnoId", "creadoEn");

-- AddForeignKey
ALTER TABLE "ComentarioPrivado" ADD CONSTRAINT "ComentarioPrivado_tareaId_fkey" FOREIGN KEY ("tareaId") REFERENCES "Tarea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComentarioPrivado" ADD CONSTRAINT "ComentarioPrivado_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComentarioPrivado" ADD CONSTRAINT "ComentarioPrivado_autorUsuarioId_fkey" FOREIGN KEY ("autorUsuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
