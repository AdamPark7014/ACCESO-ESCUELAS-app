-- Bloque 5 (universidad): periodos lectivos, planes de estudio, citas, bloqueos y póliza por créditos.
-- Curso.periodo (texto) se conserva por ahora; se quita en un despliegue posterior.
-- CreateEnum
CREATE TYPE "MotivoBloqueoInscripcion" AS ENUM ('ADEUDO', 'DOCUMENTOS', 'ACADEMICO', 'OTRO');

-- AlterTable
ALTER TABLE "Alumno" ADD COLUMN     "planEstudiosId" TEXT;

-- AlterTable
ALTER TABLE "Curso" ADD COLUMN     "creditos" INTEGER,
ADD COLUMN     "periodoId" TEXT;

-- AlterTable
ALTER TABLE "ProgramaAcademico" ADD COLUMN     "precioCreditoCentavos" INTEGER;

-- AlterTable
ALTER TABLE "InscripcionSeccion" ADD COLUMN     "acreditada" BOOLEAN,
ADD COLUMN     "calificacionFinal" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "PlanCobro" ADD COLUMN     "conceptoCreditosId" TEXT,
ADD COLUMN     "precioCreditoCentavos" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PeriodoLectivo" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cicloId" TEXT NOT NULL,
    "nivel" "NivelEscolar" NOT NULL DEFAULT 'UNIVERSIDAD',
    "nombre" TEXT NOT NULL,
    "clave" TEXT NOT NULL,
    "inicia" TIMESTAMP(3) NOT NULL,
    "termina" TIMESTAMP(3) NOT NULL,
    "inscripcionAbre" TIMESTAMP(3) NOT NULL,
    "inscripcionCierra" TIMESTAMP(3) NOT NULL,
    "altasBajasCierra" TIMESTAMP(3) NOT NULL,
    "creditosMax" INTEGER NOT NULL DEFAULT 48,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PeriodoLectivo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanEstudios" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "programaId" TEXT NOT NULL,
    "clave" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "vigente" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanEstudios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MateriaDelPlan" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "materiaId" TEXT NOT NULL,
    "semestre" INTEGER NOT NULL,
    "creditos" INTEGER NOT NULL,
    "horasSemana" INTEGER,
    "obligatoria" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "MateriaDelPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrerrequisitoMateria" (
    "id" TEXT NOT NULL,
    "materiaDelPlanId" TEXT NOT NULL,
    "requiereMateriaId" TEXT NOT NULL,

    CONSTRAINT "PrerrequisitoMateria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CitaInscripcion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "periodoId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "abre" TIMESTAMP(3) NOT NULL,
    "cierra" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CitaInscripcion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BloqueoAlumno" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "motivo" "MotivoBloqueoInscripcion" NOT NULL,
    "descripcion" TEXT NOT NULL,
    "automatico" BOOLEAN NOT NULL DEFAULT false,
    "creadoPorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "liberadoEn" TIMESTAMP(3),
    "liberadoPorId" TEXT,

    CONSTRAINT "BloqueoAlumno_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PeriodoLectivo_tenantId_cicloId_idx" ON "PeriodoLectivo"("tenantId", "cicloId");

-- CreateIndex
CREATE UNIQUE INDEX "PeriodoLectivo_tenantId_clave_key" ON "PeriodoLectivo"("tenantId", "clave");

-- CreateIndex
CREATE INDEX "PlanEstudios_tenantId_programaId_idx" ON "PlanEstudios"("tenantId", "programaId");

-- CreateIndex
CREATE UNIQUE INDEX "PlanEstudios_tenantId_clave_key" ON "PlanEstudios"("tenantId", "clave");

-- CreateIndex
CREATE INDEX "MateriaDelPlan_tenantId_planId_idx" ON "MateriaDelPlan"("tenantId", "planId");

-- CreateIndex
CREATE UNIQUE INDEX "MateriaDelPlan_planId_materiaId_key" ON "MateriaDelPlan"("planId", "materiaId");

-- CreateIndex
CREATE UNIQUE INDEX "PrerrequisitoMateria_materiaDelPlanId_requiereMateriaId_key" ON "PrerrequisitoMateria"("materiaDelPlanId", "requiereMateriaId");

-- CreateIndex
CREATE INDEX "CitaInscripcion_tenantId_periodoId_idx" ON "CitaInscripcion"("tenantId", "periodoId");

-- CreateIndex
CREATE UNIQUE INDEX "CitaInscripcion_periodoId_alumnoId_key" ON "CitaInscripcion"("periodoId", "alumnoId");

-- CreateIndex
CREATE INDEX "BloqueoAlumno_tenantId_alumnoId_liberadoEn_idx" ON "BloqueoAlumno"("tenantId", "alumnoId", "liberadoEn");

-- CreateIndex
CREATE INDEX "Curso_tenantId_periodoId_idx" ON "Curso"("tenantId", "periodoId");

-- AddForeignKey
ALTER TABLE "Alumno" ADD CONSTRAINT "Alumno_planEstudiosId_fkey" FOREIGN KEY ("planEstudiosId") REFERENCES "PlanEstudios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Curso" ADD CONSTRAINT "Curso_periodoId_fkey" FOREIGN KEY ("periodoId") REFERENCES "PeriodoLectivo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PeriodoLectivo" ADD CONSTRAINT "PeriodoLectivo_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PeriodoLectivo" ADD CONSTRAINT "PeriodoLectivo_cicloId_fkey" FOREIGN KEY ("cicloId") REFERENCES "CicloEscolar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanEstudios" ADD CONSTRAINT "PlanEstudios_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanEstudios" ADD CONSTRAINT "PlanEstudios_programaId_fkey" FOREIGN KEY ("programaId") REFERENCES "ProgramaAcademico"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MateriaDelPlan" ADD CONSTRAINT "MateriaDelPlan_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MateriaDelPlan" ADD CONSTRAINT "MateriaDelPlan_planId_fkey" FOREIGN KEY ("planId") REFERENCES "PlanEstudios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MateriaDelPlan" ADD CONSTRAINT "MateriaDelPlan_materiaId_fkey" FOREIGN KEY ("materiaId") REFERENCES "Materia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrerrequisitoMateria" ADD CONSTRAINT "PrerrequisitoMateria_materiaDelPlanId_fkey" FOREIGN KEY ("materiaDelPlanId") REFERENCES "MateriaDelPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrerrequisitoMateria" ADD CONSTRAINT "PrerrequisitoMateria_requiereMateriaId_fkey" FOREIGN KEY ("requiereMateriaId") REFERENCES "Materia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CitaInscripcion" ADD CONSTRAINT "CitaInscripcion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CitaInscripcion" ADD CONSTRAINT "CitaInscripcion_periodoId_fkey" FOREIGN KEY ("periodoId") REFERENCES "PeriodoLectivo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CitaInscripcion" ADD CONSTRAINT "CitaInscripcion_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloqueoAlumno" ADD CONSTRAINT "BloqueoAlumno_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloqueoAlumno" ADD CONSTRAINT "BloqueoAlumno_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

