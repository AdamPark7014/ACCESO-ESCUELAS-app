-- CreateEnum
CREATE TYPE "EfectoReglaAcceso" AS ENUM ('TOLERANCIA_ENTRADA', 'EXIMIR_RETARDO', 'ALERTA_SALIDA', 'AUTORIZAR_SALIDA', 'ALERTA_PASO', 'SILENCIAR_AVISO_TUTOR');

-- CreateEnum
CREATE TYPE "SentidoReglaAcceso" AS ENUM ('ENTRADA', 'SALIDA', 'CUALQUIERA');

-- CreateEnum
CREATE TYPE "CalendarioReglaAcceso" AS ENUM ('SIEMPRE', 'SOLO_LABORABLES', 'SOLO_NO_LABORABLES');

-- CreateEnum
CREATE TYPE "SeveridadAlerta" AS ENUM ('INFO', 'ATENCION', 'URGENTE');

-- CreateEnum
CREATE TYPE "EstadoAlertaAcceso" AS ENUM ('ABIERTA', 'ATENDIDA', 'DESCARTADA');

-- CreateTable
CREATE TABLE "ReglaAcceso" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "prioridad" INTEGER NOT NULL DEFAULT 0,
    "efecto" "EfectoReglaAcceso" NOT NULL,
    "tiposPersona" "TipoPersona"[],
    "niveles" "NivelEscolar"[],
    "grupoIds" TEXT[],
    "personaIds" TEXT[],
    "puertaIds" TEXT[],
    "sentido" "SentidoReglaAcceso" NOT NULL DEFAULT 'CUALQUIERA',
    "diasSemana" INTEGER[],
    "horaDesde" TEXT,
    "horaHasta" TEXT,
    "vigenteDesde" TEXT,
    "vigenteHasta" TEXT,
    "calendario" "CalendarioReglaAcceso" NOT NULL DEFAULT 'SIEMPRE',
    "toleranciaMin" INTEGER,
    "severidad" "SeveridadAlerta" NOT NULL DEFAULT 'ATENCION',
    "mensaje" TEXT,
    "plantilla" TEXT,
    "creadoPorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReglaAcceso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertaAcceso" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "eventoAccesoId" TEXT,
    "personaId" TEXT,
    "reglaId" TEXT,
    "personaNombre" TEXT,
    "puertaNombre" TEXT,
    "reglaNombre" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "severidad" "SeveridadAlerta" NOT NULL,
    "mensaje" TEXT NOT NULL,
    "ocurrioEn" TIMESTAMP(3) NOT NULL,
    "estado" "EstadoAlertaAcceso" NOT NULL DEFAULT 'ABIERTA',
    "atendidaEn" TIMESTAMP(3),
    "atendidaPorId" TEXT,
    "atendidaPorNombre" TEXT,
    "nota" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlertaAcceso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReglaAcceso_tenantId_activa_idx" ON "ReglaAcceso"("tenantId", "activa");

-- CreateIndex
CREATE INDEX "AlertaAcceso_tenantId_estado_ocurrioEn_idx" ON "AlertaAcceso"("tenantId", "estado", "ocurrioEn");

-- CreateIndex
CREATE INDEX "AlertaAcceso_personaId_ocurrioEn_idx" ON "AlertaAcceso"("personaId", "ocurrioEn");

-- CreateIndex
CREATE UNIQUE INDEX "AlertaAcceso_eventoAccesoId_reglaId_key" ON "AlertaAcceso"("eventoAccesoId", "reglaId");

-- AddForeignKey
ALTER TABLE "ReglaAcceso" ADD CONSTRAINT "ReglaAcceso_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertaAcceso" ADD CONSTRAINT "AlertaAcceso_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertaAcceso" ADD CONSTRAINT "AlertaAcceso_eventoAccesoId_fkey" FOREIGN KEY ("eventoAccesoId") REFERENCES "EventoAcceso"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertaAcceso" ADD CONSTRAINT "AlertaAcceso_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "Persona"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertaAcceso" ADD CONSTRAINT "AlertaAcceso_reglaId_fkey" FOREIGN KEY ("reglaId") REFERENCES "ReglaAcceso"("id") ON DELETE SET NULL ON UPDATE CASCADE;
