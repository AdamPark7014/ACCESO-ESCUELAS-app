-- Códigos de respaldo de la verificación en dos pasos (05-12-2026). SOLO AGREGA una tabla; no toca datos ni columnas.
-- Se guarda la huella (HMAC-SHA-256) de cada código, nunca el código; `usadoEn` lo vuelve de un solo uso.
CREATE TABLE "CodigoRespaldoDosPasos" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "huella" TEXT NOT NULL,
    "usadoEn" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CodigoRespaldoDosPasos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CodigoRespaldoDosPasos_usuarioId_huella_key" ON "CodigoRespaldoDosPasos"("usuarioId", "huella");
CREATE INDEX "CodigoRespaldoDosPasos_usuarioId_idx" ON "CodigoRespaldoDosPasos"("usuarioId");
ALTER TABLE "CodigoRespaldoDosPasos" ADD CONSTRAINT "CodigoRespaldoDosPasos_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
