-- Tandas 2 y 3 (07-12-2026): unidades de curso, plantilla de la coordinación y autoría honesta.
-- SOLO ADITIVA: dos enums, columnas nulas o con valor por omisión en Curso, Tarea y MaterialCurso, y seis tablas nuevas.
-- No cambia ni borra datos: lo que ya existe queda en «Sin unidad» y sin regla de IA.

-- CreateEnum
CREATE TYPE "NivelIA" AS ENUM ('SIN_IA', 'IDEAS', 'EDICION', 'LIBRE');

-- CreateEnum
CREATE TYPE "EstadoDefensa" AS ENUM ('PROPUESTA', 'PEDIDA_AUDIO', 'RESPONDIDA', 'HECHA_EN_CLASE');

-- AlterTable
ALTER TABLE "Curso" ADD COLUMN     "plantillaId" TEXT;

-- AlterTable
ALTER TABLE "Tarea" ADD COLUMN     "nivelIA" "NivelIA",
ADD COLUMN     "orden" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "unidadId" TEXT;

-- AlterTable
ALTER TABLE "MaterialCurso" ADD COLUMN     "orden" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "unidadId" TEXT;

-- CreateTable
CREATE TABLE "UnidadCurso" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cursoId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "iniciaEn" TIMESTAMP(3),
    "terminaEn" TIMESTAMP(3),
    "pesoPct" DOUBLE PRECISION,
    "publicaEn" TIMESTAMP(3),
    "avisadaEn" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UnidadCurso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlantillaCurso" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "materiaId" TEXT,
    "unidades" JSONB NOT NULL,
    "creadoPorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlantillaCurso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RedaccionEntrega" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "tareaId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "texto" TEXT NOT NULL DEFAULT '',
    "declaracionIA" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RedaccionEntrega_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InstantaneaRedaccion" (
    "id" TEXT NOT NULL,
    "redaccionId" TEXT NOT NULL,
    "en" TIMESTAMP(3) NOT NULL,
    "texto" TEXT NOT NULL,
    "tecleados" INTEGER NOT NULL DEFAULT 0,
    "pegados" INTEGER NOT NULL DEFAULT 0,
    "pegado" TEXT,

    CONSTRAINT "InstantaneaRedaccion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DefensaOral" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "tareaId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "preguntas" JSONB NOT NULL,
    "origen" TEXT NOT NULL,
    "estado" "EstadoDefensa" NOT NULL DEFAULT 'PROPUESTA',
    "audioLlave" TEXT,
    "audioTipo" TEXT,
    "audioBytes" INTEGER,
    "respondidaEn" TIMESTAMP(3),
    "nota" TEXT,
    "creadoPorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DefensaOral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversacionTutor" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "tareaId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "mensajes" JSONB NOT NULL DEFAULT '[]',
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConversacionTutor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UnidadCurso_cursoId_orden_idx" ON "UnidadCurso"("cursoId", "orden");

-- CreateIndex
CREATE INDEX "UnidadCurso_tenantId_publicaEn_idx" ON "UnidadCurso"("tenantId", "publicaEn");

-- CreateIndex
CREATE INDEX "PlantillaCurso_tenantId_idx" ON "PlantillaCurso"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "PlantillaCurso_tenantId_nombre_key" ON "PlantillaCurso"("tenantId", "nombre");

-- CreateIndex
CREATE INDEX "RedaccionEntrega_tenantId_idx" ON "RedaccionEntrega"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "RedaccionEntrega_tareaId_alumnoId_key" ON "RedaccionEntrega"("tareaId", "alumnoId");

-- CreateIndex
CREATE INDEX "InstantaneaRedaccion_redaccionId_en_idx" ON "InstantaneaRedaccion"("redaccionId", "en");

-- CreateIndex
CREATE UNIQUE INDEX "DefensaOral_audioLlave_key" ON "DefensaOral"("audioLlave");

-- CreateIndex
CREATE INDEX "DefensaOral_tenantId_idx" ON "DefensaOral"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "DefensaOral_tareaId_alumnoId_key" ON "DefensaOral"("tareaId", "alumnoId");

-- CreateIndex
CREATE INDEX "ConversacionTutor_tenantId_idx" ON "ConversacionTutor"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ConversacionTutor_tareaId_alumnoId_key" ON "ConversacionTutor"("tareaId", "alumnoId");

-- CreateIndex
CREATE INDEX "Tarea_unidadId_orden_idx" ON "Tarea"("unidadId", "orden");

-- CreateIndex
CREATE INDEX "MaterialCurso_unidadId_orden_idx" ON "MaterialCurso"("unidadId", "orden");

-- AddForeignKey
ALTER TABLE "Curso" ADD CONSTRAINT "Curso_plantillaId_fkey" FOREIGN KEY ("plantillaId") REFERENCES "PlantillaCurso"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tarea" ADD CONSTRAINT "Tarea_unidadId_fkey" FOREIGN KEY ("unidadId") REFERENCES "UnidadCurso"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialCurso" ADD CONSTRAINT "MaterialCurso_unidadId_fkey" FOREIGN KEY ("unidadId") REFERENCES "UnidadCurso"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnidadCurso" ADD CONSTRAINT "UnidadCurso_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "Curso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlantillaCurso" ADD CONSTRAINT "PlantillaCurso_materiaId_fkey" FOREIGN KEY ("materiaId") REFERENCES "Materia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RedaccionEntrega" ADD CONSTRAINT "RedaccionEntrega_tareaId_fkey" FOREIGN KEY ("tareaId") REFERENCES "Tarea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RedaccionEntrega" ADD CONSTRAINT "RedaccionEntrega_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstantaneaRedaccion" ADD CONSTRAINT "InstantaneaRedaccion_redaccionId_fkey" FOREIGN KEY ("redaccionId") REFERENCES "RedaccionEntrega"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DefensaOral" ADD CONSTRAINT "DefensaOral_tareaId_fkey" FOREIGN KEY ("tareaId") REFERENCES "Tarea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DefensaOral" ADD CONSTRAINT "DefensaOral_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversacionTutor" ADD CONSTRAINT "ConversacionTutor_tareaId_fkey" FOREIGN KEY ("tareaId") REFERENCES "Tarea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversacionTutor" ADD CONSTRAINT "ConversacionTutor_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

