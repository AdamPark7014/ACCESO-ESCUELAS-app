-- Canal PUSH, registro de dispositivos y sesion larga de telefono.
--
-- Todo aditivo: dos tablas nuevas y un valor mas en un enum. Ni una columna
-- se borra, ni una se vuelve obligatoria, y ninguna fila existente se toca.
--
-- Sobre el ALTER TYPE: en Postgres 12+ agregar un valor a un enum dentro de
-- una transaccion es legal mientras no se USE ese valor en la misma
-- transaccion. Aqui no se usa: solo se declara. Las filas de Notificacion
-- siguen con su canal de siempre.
--
-- DispositivoPush.token es UNICO en toda la plataforma, no por usuario: un
-- telefono heredado o una cuenta compartida en casa se REASIGNAN al entrar
-- (cambia usuarioId) en vez de duplicar el renglon. Sin eso, el aviso de una
-- familia acaba en el telefono de otra.
--
-- SesionUsuario guarda el SHA-256 del refresh token, nunca el token: filtrar
-- esta tabla no permite iniciar sesion con ella.

-- AlterEnum
ALTER TYPE "CanalNotificacion" ADD VALUE 'PUSH';

-- CreateTable
CREATE TABLE "DispositivoPush" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "plataforma" TEXT NOT NULL DEFAULT 'DESCONOCIDA',
    "modelo" TEXT,
    "appVersion" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "ultimoUsoEn" TIMESTAMP(3),
    "retiradoEn" TIMESTAMP(3),
    "motivoRetiro" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DispositivoPush_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SesionUsuario" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "usuarioId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "familiaId" TEXT NOT NULL,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiraEn" TIMESTAMP(3) NOT NULL,
    "ultimoUsoEn" TIMESTAMP(3),
    "revocadaEn" TIMESTAMP(3),
    "motivoRevocacion" TEXT,
    "plataforma" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,

    CONSTRAINT "SesionUsuario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DispositivoPush_token_key" ON "DispositivoPush"("token");

-- CreateIndex
CREATE INDEX "DispositivoPush_usuarioId_activo_idx" ON "DispositivoPush"("usuarioId", "activo");

-- CreateIndex
CREATE INDEX "DispositivoPush_tenantId_activo_idx" ON "DispositivoPush"("tenantId", "activo");

-- CreateIndex
CREATE INDEX "DispositivoPush_activo_ultimoUsoEn_idx" ON "DispositivoPush"("activo", "ultimoUsoEn");

-- CreateIndex
CREATE UNIQUE INDEX "SesionUsuario_tokenHash_key" ON "SesionUsuario"("tokenHash");

-- CreateIndex
CREATE INDEX "SesionUsuario_usuarioId_revocadaEn_idx" ON "SesionUsuario"("usuarioId", "revocadaEn");

-- CreateIndex
CREATE INDEX "SesionUsuario_familiaId_idx" ON "SesionUsuario"("familiaId");

-- CreateIndex
CREATE INDEX "SesionUsuario_expiraEn_idx" ON "SesionUsuario"("expiraEn");

-- AddForeignKey
ALTER TABLE "DispositivoPush" ADD CONSTRAINT "DispositivoPush_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispositivoPush" ADD CONSTRAINT "DispositivoPush_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SesionUsuario" ADD CONSTRAINT "SesionUsuario_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

