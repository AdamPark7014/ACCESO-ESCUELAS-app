-- CreateEnum
CREATE TYPE "TipoIncidencia" AS ENUM ('CONDUCTA', 'ACOSO', 'DANO_MATERIAL', 'ACADEMICA', 'SALUD', 'OTRA');

-- CreateEnum
CREATE TYPE "GravedadIncidencia" AS ENUM ('LEVE', 'MODERADA', 'GRAVE');

-- CreateEnum
CREATE TYPE "EstadoIncidencia" AS ENUM ('ABIERTA', 'EN_SEGUIMIENTO', 'CERRADA');

-- AlterEnum
ALTER TYPE "TipoNotificacion" ADD VALUE 'CONDUCTA';

-- CreateTable
CREATE TABLE "Incidencia" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "tipo" "TipoIncidencia" NOT NULL,
    "gravedad" "GravedadIncidencia" NOT NULL,
    "ocurrioEn" TIMESTAMP(3) NOT NULL,
    "lugar" TEXT NOT NULL DEFAULT '',
    "descripcion" TEXT NOT NULL,
    "medidas" TEXT NOT NULL DEFAULT '',
    "estado" "EstadoIncidencia" NOT NULL DEFAULT 'ABIERTA',
    "reportadaPorId" TEXT,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "avisadaEn" TIMESTAMP(3),
    "enteradoEn" TIMESTAMP(3),
    "enteradoPorTutorId" TEXT,
    "cerradaEn" TIMESTAMP(3),
    "cerradaPorId" TEXT,
    "cierre" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "Incidencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeguimientoIncidencia" (
    "id" TEXT NOT NULL,
    "incidenciaId" TEXT NOT NULL,
    "autorId" TEXT,
    "texto" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeguimientoIncidencia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Incidencia_tenantId_estado_ocurrioEn_idx" ON "Incidencia"("tenantId", "estado", "ocurrioEn");

-- CreateIndex
CREATE INDEX "Incidencia_alumnoId_ocurrioEn_idx" ON "Incidencia"("alumnoId", "ocurrioEn");

-- CreateIndex
CREATE INDEX "SeguimientoIncidencia_incidenciaId_creadoEn_idx" ON "SeguimientoIncidencia"("incidenciaId", "creadoEn");

-- AddForeignKey
ALTER TABLE "Incidencia" ADD CONSTRAINT "Incidencia_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incidencia" ADD CONSTRAINT "Incidencia_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incidencia" ADD CONSTRAINT "Incidencia_reportadaPorId_fkey" FOREIGN KEY ("reportadaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incidencia" ADD CONSTRAINT "Incidencia_cerradaPorId_fkey" FOREIGN KEY ("cerradaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeguimientoIncidencia" ADD CONSTRAINT "SeguimientoIncidencia_incidenciaId_fkey" FOREIGN KEY ("incidenciaId") REFERENCES "Incidencia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeguimientoIncidencia" ADD CONSTRAINT "SeguimientoIncidencia_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
