-- CreateEnum
CREATE TYPE "EstadoAviso" AS ENUM ('PENDIENTE', 'ENVIADO', 'FALLIDO', 'DESCARTADO');

-- CreateEnum
CREATE TYPE "TipoDiaNoLaborable" AS ENUM ('FESTIVO_OFICIAL', 'VACACIONES', 'CONSEJO_TECNICO', 'SUSPENSION', 'ASUETO_DEL_PLANTEL');

-- CreateEnum
CREATE TYPE "PapelDocente" AS ENUM ('TITULAR', 'AUXILIAR', 'SUPLENTE');

-- AlterEnum
ALTER TYPE "CanalNotificacion" ADD VALUE 'CORREO';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TipoNotificacion" ADD VALUE 'INASISTENCIA';
ALTER TYPE "TipoNotificacion" ADD VALUE 'CALIFICACION';
ALTER TYPE "TipoNotificacion" ADD VALUE 'BOLETA';
ALTER TYPE "TipoNotificacion" ADD VALUE 'REUNION';

-- AlterTable
ALTER TABLE "Boleta" ADD COLUMN     "periodoId" TEXT;

-- AlterTable
ALTER TABLE "Curso" ADD COLUMN     "materiaId" TEXT;

-- AlterTable
ALTER TABLE "Notificacion" ADD COLUMN     "alumnoId" TEXT,
ADD COLUMN     "claveUnica" TEXT,
ADD COLUMN     "estado" "EstadoAviso" NOT NULL DEFAULT 'PENDIENTE',
ADD COLUMN     "intentos" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "proximoIntentoEn" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PeriodoEvaluacion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cicloId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "orden" INTEGER NOT NULL,
    "inicia" TIMESTAMP(3) NOT NULL,
    "termina" TIMESTAMP(3) NOT NULL,
    "peso" DECIMAL(4,3) NOT NULL DEFAULT 0,
    "cerradoEn" TIMESTAMP(3),

    CONSTRAINT "PeriodoEvaluacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Materia" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "clave" TEXT,
    "nivel" "NivelEscolar",
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Materia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocenteCurso" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cursoId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "papel" "PapelDocente" NOT NULL DEFAULT 'TITULAR',
    "desde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hasta" TIMESTAMP(3),

    CONSTRAINT "DocenteCurso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiaNoLaborable" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "tipo" "TipoDiaNoLaborable" NOT NULL,
    "motivo" TEXT NOT NULL,
    "nivel" "NivelEscolar",

    CONSTRAINT "DiaNoLaborable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Justificante" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "desde" DATE NOT NULL,
    "hasta" DATE NOT NULL,
    "motivo" TEXT NOT NULL,
    "registradoPorId" TEXT,
    "tutorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Justificante_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreferenciaDeAviso" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "tutorId" TEXT NOT NULL,
    "tipo" "TipoNotificacion" NOT NULL,
    "canales" "CanalNotificacion"[],

    CONSTRAINT "PreferenciaDeAviso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PeriodoEvaluacion_tenantId_cicloId_idx" ON "PeriodoEvaluacion"("tenantId", "cicloId");

-- CreateIndex
CREATE UNIQUE INDEX "PeriodoEvaluacion_cicloId_orden_key" ON "PeriodoEvaluacion"("cicloId", "orden");

-- CreateIndex
CREATE INDEX "Materia_tenantId_activa_idx" ON "Materia"("tenantId", "activa");

-- CreateIndex
CREATE UNIQUE INDEX "Materia_tenantId_nombre_key" ON "Materia"("tenantId", "nombre");

-- CreateIndex
CREATE INDEX "DocenteCurso_tenantId_usuarioId_idx" ON "DocenteCurso"("tenantId", "usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "DocenteCurso_cursoId_usuarioId_papel_key" ON "DocenteCurso"("cursoId", "usuarioId", "papel");

-- CreateIndex
CREATE INDEX "DiaNoLaborable_tenantId_fecha_idx" ON "DiaNoLaborable"("tenantId", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "DiaNoLaborable_tenantId_fecha_nivel_key" ON "DiaNoLaborable"("tenantId", "fecha", "nivel");

-- CreateIndex
CREATE INDEX "Justificante_tenantId_alumnoId_desde_idx" ON "Justificante"("tenantId", "alumnoId", "desde");

-- CreateIndex
CREATE INDEX "PreferenciaDeAviso_tenantId_tutorId_idx" ON "PreferenciaDeAviso"("tenantId", "tutorId");

-- CreateIndex
CREATE UNIQUE INDEX "PreferenciaDeAviso_tutorId_tipo_key" ON "PreferenciaDeAviso"("tutorId", "tipo");

-- CreateIndex
CREATE INDEX "Notificacion_estado_proximoIntentoEn_idx" ON "Notificacion"("estado", "proximoIntentoEn");

-- CreateIndex
CREATE UNIQUE INDEX "Notificacion_tenantId_claveUnica_key" ON "Notificacion"("tenantId", "claveUnica");

-- AddForeignKey
ALTER TABLE "Curso" ADD CONSTRAINT "Curso_materiaId_fkey" FOREIGN KEY ("materiaId") REFERENCES "Materia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacion" ADD CONSTRAINT "Notificacion_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Boleta" ADD CONSTRAINT "Boleta_periodoId_fkey" FOREIGN KEY ("periodoId") REFERENCES "PeriodoEvaluacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PeriodoEvaluacion" ADD CONSTRAINT "PeriodoEvaluacion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PeriodoEvaluacion" ADD CONSTRAINT "PeriodoEvaluacion_cicloId_fkey" FOREIGN KEY ("cicloId") REFERENCES "CicloEscolar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Materia" ADD CONSTRAINT "Materia_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocenteCurso" ADD CONSTRAINT "DocenteCurso_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocenteCurso" ADD CONSTRAINT "DocenteCurso_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "Curso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocenteCurso" ADD CONSTRAINT "DocenteCurso_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiaNoLaborable" ADD CONSTRAINT "DiaNoLaborable_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Justificante" ADD CONSTRAINT "Justificante_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Justificante" ADD CONSTRAINT "Justificante_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Justificante" ADD CONSTRAINT "Justificante_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "Tutor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreferenciaDeAviso" ADD CONSTRAINT "PreferenciaDeAviso_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreferenciaDeAviso" ADD CONSTRAINT "PreferenciaDeAviso_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "Tutor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

