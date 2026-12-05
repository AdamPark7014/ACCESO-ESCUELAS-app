-- Comunicados, mensajes directos y «Enterado» (decision de Adam por tarjeta, 05-12-2026 19:59 UTC).
-- SOLO ADITIVA: cuatro enums, dos valores al final de TipoNotificacion, dos columnas nulas en Notificacion y
-- ocho tablas nuevas. No cambia ni borra ningun dato existente. Spec: .ai/COMUNICADOS-SPEC.md

-- CreateEnum
CREATE TYPE "TipoDestinoComunicado" AS ENUM ('PLANTEL', 'NIVEL', 'PROGRAMA', 'GRUPO', 'CURSO');

-- CreateEnum
CREATE TYPE "LadoConversacion" AS ENUM ('DOCENTE', 'TUTOR');

-- CreateEnum
CREATE TYPE "OrigenReporteConversacion" AS ENUM ('REPORTE', 'ALERTA');

-- CreateEnum
CREATE TYPE "EstadoReporteConversacion" AS ENUM ('ABIERTO', 'ATENDIDO');

-- AlterEnum


ALTER TYPE "TipoNotificacion" ADD VALUE 'COMUNICADO';
ALTER TYPE "TipoNotificacion" ADD VALUE 'MENSAJE';

-- AlterTable
ALTER TABLE "Notificacion" ADD COLUMN     "comunicadoId" TEXT,
ADD COLUMN     "conversacionId" TEXT;

-- CreateTable
CREATE TABLE "Comunicado" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "autorId" TEXT,
    "autorNombre" TEXT NOT NULL,
    "autorRol" "RolUsuario" NOT NULL,
    "titulo" TEXT NOT NULL,
    "cuerpo" TEXT NOT NULL,
    "pideConfirmacion" BOOLEAN NOT NULL DEFAULT false,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Comunicado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DestinoComunicado" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "comunicadoId" TEXT NOT NULL,
    "tipo" "TipoDestinoComunicado" NOT NULL,
    "nivel" "NivelEscolar",
    "programaId" TEXT,
    "grupoId" TEXT,
    "cursoId" TEXT,
    "etiqueta" TEXT NOT NULL,

    CONSTRAINT "DestinoComunicado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DestinatarioComunicado" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "comunicadoId" TEXT NOT NULL,
    "tutorId" TEXT,
    "alumnoId" TEXT,
    "leidoEn" TIMESTAMP(3),
    "enteradoEn" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DestinatarioComunicado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdjuntoComunicado" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "comunicadoId" TEXT NOT NULL,
    "llave" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "revision" "RevisionArchivo" NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdjuntoComunicado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversacion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "docenteId" TEXT NOT NULL,
    "tutorId" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimoMensajeEn" TIMESTAMP(3),
    "docenteOcultaHasta" TIMESTAMP(3),
    "tutorOcultaHasta" TIMESTAMP(3),

    CONSTRAINT "Conversacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mensaje" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversacionId" TEXT NOT NULL,
    "lado" "LadoConversacion" NOT NULL,
    "autorId" TEXT,
    "cuerpo" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leidoEn" TIMESTAMP(3),
    "ocultoDocenteEn" TIMESTAMP(3),
    "ocultoTutorEn" TIMESTAMP(3),
    "clienteId" TEXT,

    CONSTRAINT "Mensaje_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReporteConversacion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversacionId" TEXT NOT NULL,
    "origen" "OrigenReporteConversacion" NOT NULL DEFAULT 'REPORTE',
    "lado" "LadoConversacion",
    "reportadoPorId" TEXT,
    "descripcion" TEXT NOT NULL,
    "estado" "EstadoReporteConversacion" NOT NULL DEFAULT 'ABIERTO',
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atendidoEn" TIMESTAMP(3),
    "atendidoPorId" TEXT,
    "resolucion" TEXT,

    CONSTRAINT "ReporteConversacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RevisionConversacion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "reporteId" TEXT NOT NULL,
    "conversacionId" TEXT NOT NULL,
    "revisorId" TEXT,
    "revisorNombre" TEXT NOT NULL,
    "revisorRol" "RolUsuario" NOT NULL,
    "mensajesVistos" INTEGER NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevisionConversacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Comunicado_tenantId_autorId_creadoEn_idx" ON "Comunicado"("tenantId", "autorId", "creadoEn");

-- CreateIndex
CREATE INDEX "DestinoComunicado_comunicadoId_idx" ON "DestinoComunicado"("comunicadoId");

-- CreateIndex
CREATE INDEX "DestinatarioComunicado_tenantId_tutorId_creadoEn_idx" ON "DestinatarioComunicado"("tenantId", "tutorId", "creadoEn");

-- CreateIndex
CREATE INDEX "DestinatarioComunicado_tenantId_alumnoId_creadoEn_idx" ON "DestinatarioComunicado"("tenantId", "alumnoId", "creadoEn");

-- CreateIndex
CREATE INDEX "DestinatarioComunicado_comunicadoId_idx" ON "DestinatarioComunicado"("comunicadoId");

-- CreateIndex
CREATE UNIQUE INDEX "DestinatarioComunicado_comunicadoId_tutorId_key" ON "DestinatarioComunicado"("comunicadoId", "tutorId");

-- CreateIndex
CREATE UNIQUE INDEX "DestinatarioComunicado_comunicadoId_alumnoId_key" ON "DestinatarioComunicado"("comunicadoId", "alumnoId");

-- CreateIndex
CREATE UNIQUE INDEX "AdjuntoComunicado_llave_key" ON "AdjuntoComunicado"("llave");

-- CreateIndex
CREATE INDEX "AdjuntoComunicado_comunicadoId_idx" ON "AdjuntoComunicado"("comunicadoId");

-- CreateIndex
CREATE INDEX "Conversacion_tenantId_docenteId_ultimoMensajeEn_idx" ON "Conversacion"("tenantId", "docenteId", "ultimoMensajeEn");

-- CreateIndex
CREATE INDEX "Conversacion_tenantId_tutorId_ultimoMensajeEn_idx" ON "Conversacion"("tenantId", "tutorId", "ultimoMensajeEn");

-- CreateIndex
CREATE UNIQUE INDEX "Conversacion_tenantId_docenteId_tutorId_key" ON "Conversacion"("tenantId", "docenteId", "tutorId");

-- CreateIndex
CREATE INDEX "Mensaje_conversacionId_creadoEn_idx" ON "Mensaje"("conversacionId", "creadoEn");

-- CreateIndex
CREATE UNIQUE INDEX "Mensaje_conversacionId_clienteId_key" ON "Mensaje"("conversacionId", "clienteId");

-- CreateIndex
CREATE INDEX "ReporteConversacion_tenantId_estado_creadoEn_idx" ON "ReporteConversacion"("tenantId", "estado", "creadoEn");

-- CreateIndex
CREATE INDEX "ReporteConversacion_conversacionId_idx" ON "ReporteConversacion"("conversacionId");

-- CreateIndex
CREATE INDEX "RevisionConversacion_reporteId_creadoEn_idx" ON "RevisionConversacion"("reporteId", "creadoEn");

-- CreateIndex
CREATE INDEX "RevisionConversacion_tenantId_creadoEn_idx" ON "RevisionConversacion"("tenantId", "creadoEn");

-- AddForeignKey
ALTER TABLE "Notificacion" ADD CONSTRAINT "Notificacion_comunicadoId_fkey" FOREIGN KEY ("comunicadoId") REFERENCES "Comunicado"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacion" ADD CONSTRAINT "Notificacion_conversacionId_fkey" FOREIGN KEY ("conversacionId") REFERENCES "Conversacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comunicado" ADD CONSTRAINT "Comunicado_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comunicado" ADD CONSTRAINT "Comunicado_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DestinoComunicado" ADD CONSTRAINT "DestinoComunicado_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DestinoComunicado" ADD CONSTRAINT "DestinoComunicado_comunicadoId_fkey" FOREIGN KEY ("comunicadoId") REFERENCES "Comunicado"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DestinatarioComunicado" ADD CONSTRAINT "DestinatarioComunicado_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DestinatarioComunicado" ADD CONSTRAINT "DestinatarioComunicado_comunicadoId_fkey" FOREIGN KEY ("comunicadoId") REFERENCES "Comunicado"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DestinatarioComunicado" ADD CONSTRAINT "DestinatarioComunicado_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "Tutor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DestinatarioComunicado" ADD CONSTRAINT "DestinatarioComunicado_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdjuntoComunicado" ADD CONSTRAINT "AdjuntoComunicado_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdjuntoComunicado" ADD CONSTRAINT "AdjuntoComunicado_comunicadoId_fkey" FOREIGN KEY ("comunicadoId") REFERENCES "Comunicado"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversacion" ADD CONSTRAINT "Conversacion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversacion" ADD CONSTRAINT "Conversacion_docenteId_fkey" FOREIGN KEY ("docenteId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversacion" ADD CONSTRAINT "Conversacion_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "Tutor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mensaje" ADD CONSTRAINT "Mensaje_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mensaje" ADD CONSTRAINT "Mensaje_conversacionId_fkey" FOREIGN KEY ("conversacionId") REFERENCES "Conversacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mensaje" ADD CONSTRAINT "Mensaje_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReporteConversacion" ADD CONSTRAINT "ReporteConversacion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReporteConversacion" ADD CONSTRAINT "ReporteConversacion_conversacionId_fkey" FOREIGN KEY ("conversacionId") REFERENCES "Conversacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReporteConversacion" ADD CONSTRAINT "ReporteConversacion_reportadoPorId_fkey" FOREIGN KEY ("reportadoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReporteConversacion" ADD CONSTRAINT "ReporteConversacion_atendidoPorId_fkey" FOREIGN KEY ("atendidoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevisionConversacion" ADD CONSTRAINT "RevisionConversacion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevisionConversacion" ADD CONSTRAINT "RevisionConversacion_reporteId_fkey" FOREIGN KEY ("reporteId") REFERENCES "ReporteConversacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevisionConversacion" ADD CONSTRAINT "RevisionConversacion_revisorId_fkey" FOREIGN KEY ("revisorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Un destinatario es un tutor O un alumno con cuenta: exactamente uno de los dos (como `Notificacion_un_destinatario`).
-- Sin esto una fila sin destinatario, o con dos, seria un acuse que nadie puede dar o que se cuenta doble.
ALTER TABLE "DestinatarioComunicado"
  ADD CONSTRAINT "DestinatarioComunicado_uno"
  CHECK (num_nonnulls("tutorId", "alumnoId") = 1);
