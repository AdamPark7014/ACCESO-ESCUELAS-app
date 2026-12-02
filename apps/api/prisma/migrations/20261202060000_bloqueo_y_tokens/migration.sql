-- Bloqueo por intentos fallidos y enlaces de invitación / recuperación.
ALTER TABLE "Usuario" ADD COLUMN "intentosFallidos" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Usuario" ADD COLUMN "bloqueadoHasta" TIMESTAMP(3);

CREATE TYPE "TipoTokenAcceso" AS ENUM ('INVITACION', 'RECUPERACION');

CREATE TABLE "TokenAcceso" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tipo" "TipoTokenAcceso" NOT NULL,
    "hashToken" TEXT NOT NULL,
    "expiraEn" TIMESTAMP(3) NOT NULL,
    "usadoEn" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TokenAcceso_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TokenAcceso_hashToken_key" ON "TokenAcceso"("hashToken");
CREATE INDEX "TokenAcceso_usuarioId_idx" ON "TokenAcceso"("usuarioId");
ALTER TABLE "TokenAcceso" ADD CONSTRAINT "TokenAcceso_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
