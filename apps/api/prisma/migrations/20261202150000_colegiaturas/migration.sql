-- Colegiaturas: conceptos, cargos a familias, becas, pagos en línea (Stripe Connect / MP Marketplace) y en caja.
-- CreateEnum
CREATE TYPE "TipoConcepto" AS ENUM ('COLEGIATURA', 'INSCRIPCION', 'REINSCRIPCION', 'MATERIALES', 'UNIFORME', 'TRANSPORTE', 'EXAMEN', 'OTRO');

-- CreateEnum
CREATE TYPE "EstadoCargoFamilia" AS ENUM ('PENDIENTE', 'PAGADO', 'CANCELADO', 'CONDONADO');

-- CreateEnum
CREATE TYPE "RecargoModo" AS ENUM ('NINGUNO', 'FIJO', 'PORCENTAJE');

-- CreateEnum
CREATE TYPE "MedioPagoColegio" AS ENUM ('STRIPE', 'MERCADOPAGO', 'EFECTIVO', 'TRANSFERENCIA', 'TERMINAL');

-- CreateEnum
CREATE TYPE "EstadoPagoColegio" AS ENUM ('PENDIENTE', 'PAGADO', 'CANCELADO', 'FALLIDO');

-- CreateEnum
CREATE TYPE "EstadoCuentaCobro" AS ENUM ('PENDIENTE', 'ACTIVA', 'RESTRINGIDA', 'DESCONECTADA');

-- CreateTable
CREATE TABLE "ConfigCobroColegio" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "comisionBps" INTEGER NOT NULL DEFAULT 100,
    "comisionMinCentavos" INTEGER NOT NULL DEFAULT 0,
    "recargoModo" "RecargoModo" NOT NULL DEFAULT 'NINGUNO',
    "recargoValor" INTEGER NOT NULL DEFAULT 0,
    "recargoDiasGracia" INTEGER NOT NULL DEFAULT 0,
    "recargoMensual" BOOLEAN NOT NULL DEFAULT false,
    "recargoTopeBps" INTEGER NOT NULL DEFAULT 0,
    "ultimoFolio" INTEGER NOT NULL DEFAULT 0,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConfigCobroColegio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CuentaCobroColegio" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "proveedor" "MedioPagoColegio" NOT NULL,
    "estado" "EstadoCuentaCobro" NOT NULL DEFAULT 'PENDIENTE',
    "stripeAccountId" TEXT,
    "mpUserId" TEXT,
    "mpAccessTokenCifrado" TEXT,
    "mpRefreshTokenCifrado" TEXT,
    "mpTokenExpiraEn" TIMESTAMP(3),
    "cobrosHabilitados" BOOLEAN NOT NULL DEFAULT false,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CuentaCobroColegio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConceptoCobro" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo" "TipoConcepto" NOT NULL,
    "montoCentavos" INTEGER NOT NULL,
    "moneda" TEXT NOT NULL DEFAULT 'MXN',
    "nivel" "NivelEscolar",
    "aplicaRecargo" BOOLEAN NOT NULL DEFAULT true,
    "becable" BOOLEAN NOT NULL DEFAULT true,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConceptoCobro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CargoFamilia" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "conceptoId" TEXT NOT NULL,
    "cicloId" TEXT,
    "descripcion" TEXT NOT NULL,
    "periodo" TEXT NOT NULL DEFAULT '',
    "montoCentavos" INTEGER NOT NULL,
    "descuentoCentavos" INTEGER NOT NULL DEFAULT 0,
    "becaId" TEXT,
    "moneda" TEXT NOT NULL DEFAULT 'MXN',
    "venceEn" TIMESTAMP(3) NOT NULL,
    "estado" "EstadoCargoFamilia" NOT NULL DEFAULT 'PENDIENTE',
    "pagadoEn" TIMESTAMP(3),
    "planId" TEXT,
    "parcialidad" INTEGER,
    "origenId" TEXT,
    "motivoCondonacion" TEXT,
    "condonadoPorId" TEXT,
    "creadoPorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CargoFamilia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Beca" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "valor" INTEGER NOT NULL,
    "tipos" "TipoConcepto"[],
    "desde" TIMESTAMP(3) NOT NULL,
    "hasta" TIMESTAMP(3),
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "motivo" TEXT,
    "aprobadaPorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Beca_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PagoColegio" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "medio" "MedioPagoColegio" NOT NULL,
    "estado" "EstadoPagoColegio" NOT NULL DEFAULT 'PENDIENTE',
    "montoCentavos" INTEGER NOT NULL,
    "comisionCentavos" INTEGER NOT NULL DEFAULT 0,
    "moneda" TEXT NOT NULL DEFAULT 'MXN',
    "usuarioId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "idExterno" TEXT,
    "checkoutUrl" TEXT,
    "expiraEn" TIMESTAMP(3),
    "referenciaExterna" TEXT,
    "pagadoEn" TIMESTAMP(3),
    "folio" INTEGER,
    "requiereDevolucion" BOOLEAN NOT NULL DEFAULT false,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PagoColegio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PagoColegioLinea" (
    "id" TEXT NOT NULL,
    "pagoId" TEXT NOT NULL,
    "cargoId" TEXT NOT NULL,
    "baseCentavos" INTEGER NOT NULL,
    "descuentoCentavos" INTEGER NOT NULL,
    "recargoCentavos" INTEGER NOT NULL,
    "totalCentavos" INTEGER NOT NULL,

    CONSTRAINT "PagoColegioLinea_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ConfigCobroColegio_tenantId_key" ON "ConfigCobroColegio"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "CuentaCobroColegio_stripeAccountId_key" ON "CuentaCobroColegio"("stripeAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "CuentaCobroColegio_tenantId_proveedor_key" ON "CuentaCobroColegio"("tenantId", "proveedor");

-- CreateIndex
CREATE INDEX "ConceptoCobro_tenantId_idx" ON "ConceptoCobro"("tenantId");

-- CreateIndex
CREATE INDEX "CargoFamilia_tenantId_estado_idx" ON "CargoFamilia"("tenantId", "estado");

-- CreateIndex
CREATE INDEX "CargoFamilia_tenantId_venceEn_idx" ON "CargoFamilia"("tenantId", "venceEn");

-- CreateIndex
CREATE UNIQUE INDEX "CargoFamilia_alumnoId_conceptoId_periodo_key" ON "CargoFamilia"("alumnoId", "conceptoId", "periodo");

-- CreateIndex
CREATE INDEX "Beca_tenantId_alumnoId_idx" ON "Beca"("tenantId", "alumnoId");

-- CreateIndex
CREATE UNIQUE INDEX "PagoColegio_idempotencyKey_key" ON "PagoColegio"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PagoColegio_tenantId_estado_idx" ON "PagoColegio"("tenantId", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "PagoColegio_tenantId_folio_key" ON "PagoColegio"("tenantId", "folio");

-- CreateIndex
CREATE INDEX "PagoColegioLinea_cargoId_idx" ON "PagoColegioLinea"("cargoId");

-- CreateIndex
CREATE UNIQUE INDEX "PagoColegioLinea_pagoId_cargoId_key" ON "PagoColegioLinea"("pagoId", "cargoId");

-- AddForeignKey
ALTER TABLE "ConfigCobroColegio" ADD CONSTRAINT "ConfigCobroColegio_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CuentaCobroColegio" ADD CONSTRAINT "CuentaCobroColegio_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConceptoCobro" ADD CONSTRAINT "ConceptoCobro_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CargoFamilia" ADD CONSTRAINT "CargoFamilia_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CargoFamilia" ADD CONSTRAINT "CargoFamilia_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CargoFamilia" ADD CONSTRAINT "CargoFamilia_conceptoId_fkey" FOREIGN KEY ("conceptoId") REFERENCES "ConceptoCobro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Beca" ADD CONSTRAINT "Beca_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Beca" ADD CONSTRAINT "Beca_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PagoColegio" ADD CONSTRAINT "PagoColegio_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PagoColegioLinea" ADD CONSTRAINT "PagoColegioLinea_pagoId_fkey" FOREIGN KEY ("pagoId") REFERENCES "PagoColegio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PagoColegioLinea" ADD CONSTRAINT "PagoColegioLinea_cargoId_fkey" FOREIGN KEY ("cargoId") REFERENCES "CargoFamilia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

