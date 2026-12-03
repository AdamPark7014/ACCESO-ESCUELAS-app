-- CreateEnum
CREATE TYPE "EstadoAsistenciaClase" AS ENUM ('PRESENTE', 'RETARDO', 'FALTA', 'JUSTIFICADA');

-- CreateTable
CREATE TABLE "BloqueHorario" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cursoId" TEXT NOT NULL,
    "dia" INTEGER NOT NULL,
    "inicio" TEXT NOT NULL,
    "fin" TEXT NOT NULL,
    "aula" TEXT NOT NULL DEFAULT '',
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BloqueHorario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AsistenciaClase" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cursoId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "fecha" TEXT NOT NULL,
    "estado" "EstadoAsistenciaClase" NOT NULL,
    "tomadaPorId" TEXT,
    "actualizadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AsistenciaClase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BloqueHorario_tenantId_dia_idx" ON "BloqueHorario"("tenantId", "dia");

-- CreateIndex
CREATE INDEX "BloqueHorario_cursoId_idx" ON "BloqueHorario"("cursoId");

-- CreateIndex
CREATE INDEX "AsistenciaClase_tenantId_fecha_idx" ON "AsistenciaClase"("tenantId", "fecha");

-- CreateIndex
CREATE INDEX "AsistenciaClase_alumnoId_fecha_idx" ON "AsistenciaClase"("alumnoId", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "AsistenciaClase_cursoId_alumnoId_fecha_key" ON "AsistenciaClase"("cursoId", "alumnoId", "fecha");

-- AddForeignKey
ALTER TABLE "BloqueHorario" ADD CONSTRAINT "BloqueHorario_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloqueHorario" ADD CONSTRAINT "BloqueHorario_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "Curso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AsistenciaClase" ADD CONSTRAINT "AsistenciaClase_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AsistenciaClase" ADD CONSTRAINT "AsistenciaClase_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "Curso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AsistenciaClase" ADD CONSTRAINT "AsistenciaClase_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AsistenciaClase" ADD CONSTRAINT "AsistenciaClase_tomadaPorId_fkey" FOREIGN KEY ("tomadaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
