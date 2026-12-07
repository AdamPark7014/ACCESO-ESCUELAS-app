-- Exámenes, fase 1 (07-12-2026): nivel de seguridad, banco de preguntas con sorteo e incidentes. Aditiva.

-- CreateEnum
CREATE TYPE "NivelExamen" AS ENUM ('ABIERTO', 'VIGILADO', 'BLOQUEADO', 'BLOQUEADO_SALON');

-- CreateEnum
CREATE TYPE "AlSalirExamen" AS ENUM ('PAUSAR', 'ANOTAR', 'ENTREGAR');

-- CreateEnum
CREATE TYPE "DificultadPregunta" AS ENUM ('FACIL', 'MEDIA', 'DIFICIL');

-- AlterTable
ALTER TABLE "Cuestionario" ADD COLUMN     "alSalir" "AlSalirExamen" NOT NULL DEFAULT 'PAUSAR',
ADD COLUMN     "anularSiIA" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "calculadora" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "nivel" "NivelExamen" NOT NULL DEFAULT 'ABIERTO',
ADD COLUMN     "sinRegresar" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "unaPorPantalla" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "IntentoCuestionario" ADD COLUMN     "anuladoEn" TIMESTAMP(3),
ADD COLUMN     "motivoAnulado" TEXT,
ADD COLUMN     "pausadoEn" TIMESTAMP(3),
ADD COLUMN     "preguntasSorteadas" JSONB;

-- CreateTable
CREATE TABLE "BancoPreguntas" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "materiaId" TEXT,
    "autorUsuarioId" TEXT NOT NULL,
    "compartido" BOOLEAN NOT NULL DEFAULT false,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BancoPreguntas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreguntaBanco" (
    "id" TEXT NOT NULL,
    "bancoId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "enunciado" TEXT NOT NULL,
    "puntos" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "opciones" JSONB,
    "correcta" JSONB NOT NULL,
    "tema" TEXT,
    "dificultad" "DificultadPregunta" NOT NULL DEFAULT 'MEDIA',
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PreguntaBanco_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReglaSorteo" (
    "id" TEXT NOT NULL,
    "cuestionarioId" TEXT NOT NULL,
    "bancoId" TEXT NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "dificultad" "DificultadPregunta",
    "tema" TEXT,
    "orden" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ReglaSorteo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncidenteExamen" (
    "id" TEXT NOT NULL,
    "intentoId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "ocurrioEn" TIMESTAMP(3) NOT NULL,
    "segundos" INTEGER,
    "detalle" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IncidenteExamen_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BancoPreguntas_tenantId_materiaId_idx" ON "BancoPreguntas"("tenantId", "materiaId");

-- CreateIndex
CREATE INDEX "BancoPreguntas_tenantId_autorUsuarioId_idx" ON "BancoPreguntas"("tenantId", "autorUsuarioId");

-- CreateIndex
CREATE INDEX "PreguntaBanco_bancoId_dificultad_idx" ON "PreguntaBanco"("bancoId", "dificultad");

-- CreateIndex
CREATE INDEX "ReglaSorteo_cuestionarioId_idx" ON "ReglaSorteo"("cuestionarioId");

-- CreateIndex
CREATE INDEX "ReglaSorteo_bancoId_idx" ON "ReglaSorteo"("bancoId");

-- CreateIndex
CREATE INDEX "IncidenteExamen_intentoId_ocurrioEn_idx" ON "IncidenteExamen"("intentoId", "ocurrioEn");

-- AddForeignKey
ALTER TABLE "PreguntaBanco" ADD CONSTRAINT "PreguntaBanco_bancoId_fkey" FOREIGN KEY ("bancoId") REFERENCES "BancoPreguntas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReglaSorteo" ADD CONSTRAINT "ReglaSorteo_cuestionarioId_fkey" FOREIGN KEY ("cuestionarioId") REFERENCES "Cuestionario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReglaSorteo" ADD CONSTRAINT "ReglaSorteo_bancoId_fkey" FOREIGN KEY ("bancoId") REFERENCES "BancoPreguntas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidenteExamen" ADD CONSTRAINT "IncidenteExamen_intentoId_fkey" FOREIGN KEY ("intentoId") REFERENCES "IntentoCuestionario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

