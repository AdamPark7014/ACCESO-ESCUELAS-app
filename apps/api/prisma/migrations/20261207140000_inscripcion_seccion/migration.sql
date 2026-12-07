-- Bloque 3 (07-12-2026): inscripción por sección. Aditiva salvo Curso.grupoId, que deja de ser obligatorio.

-- CreateEnum
CREATE TYPE "EstadoCurso" AS ENUM ('PROPUESTA', 'APROBADA', 'PUBLICADA', 'CERRADA', 'CANCELADA');
CREATE TYPE "OrigenInscripcion" AS ENUM ('GRUPO', 'ALUMNO', 'CONTROL_ESCOLAR');
CREATE TYPE "EstadoInscripcion" AS ENUM ('INSCRITO', 'BAJA', 'LISTA_ESPERA');

-- AlterTable
ALTER TABLE "Curso" ALTER COLUMN "grupoId" DROP NOT NULL,
ADD COLUMN "periodo" TEXT,
ADD COLUMN "nrc" TEXT,
ADD COLUMN "cupoMin" INTEGER,
ADD COLUMN "cupoMax" INTEGER,
ADD COLUMN "estado" "EstadoCurso" NOT NULL DEFAULT 'PUBLICADA';

-- CreateTable
CREATE TABLE "InscripcionSeccion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "cursoId" TEXT NOT NULL,
    "origen" "OrigenInscripcion" NOT NULL DEFAULT 'GRUPO',
    "estado" "EstadoInscripcion" NOT NULL DEFAULT 'INSCRITO',
    "inscritoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bajaEn" TIMESTAMP(3),
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InscripcionSeccion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InscripcionSeccion_alumnoId_cursoId_key" ON "InscripcionSeccion"("alumnoId", "cursoId");
CREATE INDEX "InscripcionSeccion_tenantId_cursoId_estado_idx" ON "InscripcionSeccion"("tenantId", "cursoId", "estado");
CREATE INDEX "InscripcionSeccion_alumnoId_estado_idx" ON "InscripcionSeccion"("alumnoId", "estado");

-- AddForeignKey
ALTER TABLE "InscripcionSeccion" ADD CONSTRAINT "InscripcionSeccion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InscripcionSeccion" ADD CONSTRAINT "InscripcionSeccion_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InscripcionSeccion" ADD CONSTRAINT "InscripcionSeccion_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "Curso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: la regla de grupo fijo aplicada a lo que ya existe. Cada alumno activo queda inscrito (origen GRUPO) en
-- cada curso de su grupo. Así «alumnos del curso» da exactamente lo mismo que antes de leer de esta tabla.
INSERT INTO "InscripcionSeccion" ("id", "tenantId", "alumnoId", "cursoId", "origen", "estado", "inscritoEn", "actualizadoEn")
SELECT 'ins_' || replace(gen_random_uuid()::text, '-', ''), a."tenantId", a."id", c."id", 'GRUPO', 'INSCRITO',
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Alumno" a
JOIN "Curso" c ON c."grupoId" = a."grupoId" AND c."tenantId" = a."tenantId"
WHERE a."activo" = true
ON CONFLICT ("alumnoId", "cursoId") DO NOTHING;
