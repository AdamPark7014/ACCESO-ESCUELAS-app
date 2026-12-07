-- Plan de cobro ligado a la inscripción (bloque 4, 07-12-2026). Solo agrega: ninguna columna ni tabla existente cambia.

-- El plan de cobro de cada nivel en cada ciclo.
CREATE TABLE "PlanCobro" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cicloId" TEXT NOT NULL,
    "nivel" "NivelEscolar" NOT NULL,
    "inscripcionCentavos" INTEGER NOT NULL DEFAULT 0,
    "inscripcionVenceEn" TIMESTAMP(3),
    "colegiaturas" INTEGER NOT NULL DEFAULT 10,
    "colegiaturaCentavos" INTEGER NOT NULL DEFAULT 0,
    "diaVencimiento" INTEGER NOT NULL DEFAULT 10,
    "mesInicio" INTEGER NOT NULL DEFAULT 9,
    "recargoModo" "RecargoModo" NOT NULL DEFAULT 'NINGUNO',
    "recargoValor" INTEGER NOT NULL DEFAULT 0,
    "recargoDiasGracia" INTEGER NOT NULL DEFAULT 0,
    "prontoPagoBps" INTEGER NOT NULL DEFAULT 0,
    "prontoPagoDias" INTEGER NOT NULL DEFAULT 0,
    "conceptoInscripcionId" TEXT,
    "conceptoColegiaturaId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanCobro_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlanCobro_tenantId_cicloId_nivel_key" ON "PlanCobro"("tenantId", "cicloId", "nivel");

ALTER TABLE "PlanCobro" ADD CONSTRAINT "PlanCobro_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- De qué plan nació cada cargo (null en los capturados antes del plan).
ALTER TABLE "CargoFamilia" ADD COLUMN "planCobroId" TEXT;
