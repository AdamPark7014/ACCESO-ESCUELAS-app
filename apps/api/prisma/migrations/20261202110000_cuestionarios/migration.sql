-- Cuestionarios que se califican solos.
CREATE TYPE "CuandoRespuestas" AS ENUM ('AL_ENVIAR', 'AL_CERRAR', 'NUNCA');

CREATE TABLE "Cuestionario" (
    "id" TEXT NOT NULL,
    "tareaId" TEXT NOT NULL,
    "minutos" INTEGER,
    "mezclar" BOOLEAN NOT NULL DEFAULT true,
    "mostrarRespuestas" "CuandoRespuestas" NOT NULL DEFAULT 'AL_CERRAR',
    CONSTRAINT "Cuestionario_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Cuestionario_tareaId_key" ON "Cuestionario"("tareaId");
ALTER TABLE "Cuestionario" ADD CONSTRAINT "Cuestionario_tareaId_fkey" FOREIGN KEY ("tareaId") REFERENCES "Tarea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PreguntaCuestionario" (
    "id" TEXT NOT NULL,
    "cuestionarioId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "enunciado" TEXT NOT NULL,
    "puntos" DOUBLE PRECISION NOT NULL,
    "opciones" JSONB,
    "correcta" JSONB NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "PreguntaCuestionario_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PreguntaCuestionario_cuestionarioId_idx" ON "PreguntaCuestionario"("cuestionarioId");
ALTER TABLE "PreguntaCuestionario" ADD CONSTRAINT "PreguntaCuestionario_cuestionarioId_fkey" FOREIGN KEY ("cuestionarioId") REFERENCES "Cuestionario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "IntentoCuestionario" (
    "id" TEXT NOT NULL,
    "tareaId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "iniciadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "limiteEn" TIMESTAMP(3),
    "enviadoEn" TIMESTAMP(3),
    "respuestas" JSONB,
    "intentoEntregaId" TEXT,
    CONSTRAINT "IntentoCuestionario_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "IntentoCuestionario_intentoEntregaId_key" ON "IntentoCuestionario"("intentoEntregaId");
CREATE INDEX "IntentoCuestionario_tareaId_alumnoId_idx" ON "IntentoCuestionario"("tareaId", "alumnoId");
ALTER TABLE "IntentoCuestionario" ADD CONSTRAINT "IntentoCuestionario_tareaId_fkey" FOREIGN KEY ("tareaId") REFERENCES "Tarea"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IntentoCuestionario" ADD CONSTRAINT "IntentoCuestionario_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;
