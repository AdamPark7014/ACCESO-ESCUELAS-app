-- Fase 2: entregas reales (intentos con archivo, prórrogas y reglas por tarea).
CREATE TYPE "CuentaIntento" AS ENUM ('ULTIMO', 'MEJOR', 'PROMEDIO');
CREATE TYPE "TipoEntrega" AS ENUM ('ARCHIVO', 'TEXTO', 'AMBOS', 'PAPEL');
CREATE TYPE "EstadoIntento" AS ENUM ('ENVIADO', 'DEVUELTO', 'CALIFICADO');
CREATE TYPE "RevisionArchivo" AS ENUM ('LIMPIO', 'SIN_REVISAR');

ALTER TABLE "Tarea" ADD COLUMN "puntos" DOUBLE PRECISION;
ALTER TABLE "Tarea" ADD COLUMN "abreEn" TIMESTAMP(3);
ALTER TABLE "Tarea" ADD COLUMN "cierraEn" TIMESTAMP(3);
ALTER TABLE "Tarea" ADD COLUMN "intentosMax" INTEGER DEFAULT 1;
ALTER TABLE "Tarea" ADD COLUMN "aceptaTarde" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Tarea" ADD COLUMN "cuentaIntento" "CuentaIntento" NOT NULL DEFAULT 'ULTIMO';
ALTER TABLE "Tarea" ADD COLUMN "tipoEntrega" "TipoEntrega" NOT NULL DEFAULT 'AMBOS';

CREATE TABLE "IntentoEntrega" (
    "id" TEXT NOT NULL,
    "tareaId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "texto" TEXT,
    "enviadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tarde" BOOLEAN NOT NULL DEFAULT false,
    "recibo" TEXT NOT NULL,
    "enviadoPorId" TEXT NOT NULL,
    "estado" "EstadoIntento" NOT NULL DEFAULT 'ENVIADO',
    "calificacion" DOUBLE PRECISION,
    "observacion" TEXT,
    "calificadoEn" TIMESTAMP(3),
    "calificadoPorId" TEXT,
    CONSTRAINT "IntentoEntrega_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "IntentoEntrega_recibo_key" ON "IntentoEntrega"("recibo");
CREATE UNIQUE INDEX "IntentoEntrega_tareaId_alumnoId_numero_key" ON "IntentoEntrega"("tareaId", "alumnoId", "numero");
CREATE INDEX "IntentoEntrega_alumnoId_idx" ON "IntentoEntrega"("alumnoId");
ALTER TABLE "IntentoEntrega" ADD CONSTRAINT "IntentoEntrega_tareaId_fkey" FOREIGN KEY ("tareaId") REFERENCES "Tarea"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IntentoEntrega" ADD CONSTRAINT "IntentoEntrega_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ArchivoEntrega" (
    "id" TEXT NOT NULL,
    "intentoId" TEXT NOT NULL,
    "llave" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "revision" "RevisionArchivo" NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ArchivoEntrega_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ArchivoEntrega_llave_key" ON "ArchivoEntrega"("llave");
ALTER TABLE "ArchivoEntrega" ADD CONSTRAINT "ArchivoEntrega_intentoId_fkey" FOREIGN KEY ("intentoId") REFERENCES "IntentoEntrega"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ExcepcionTarea" (
    "id" TEXT NOT NULL,
    "tareaId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "venceEn" TIMESTAMP(3),
    "intentosExtra" INTEGER NOT NULL DEFAULT 0,
    "motivo" TEXT NOT NULL,
    "autorizadoPorId" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExcepcionTarea_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ExcepcionTarea_tareaId_alumnoId_key" ON "ExcepcionTarea"("tareaId", "alumnoId");
ALTER TABLE "ExcepcionTarea" ADD CONSTRAINT "ExcepcionTarea_tareaId_fkey" FOREIGN KEY ("tareaId") REFERENCES "Tarea"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExcepcionTarea" ADD CONSTRAINT "ExcepcionTarea_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;
