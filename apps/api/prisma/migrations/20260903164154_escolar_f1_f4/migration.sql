-- CreateEnum
CREATE TYPE "PoliticaCobro" AS ENUM ('ESCUELA', 'FAMILIA', 'HIBRIDO');

-- CreateEnum
CREATE TYPE "RolUsuario" AS ENUM ('SUPER_ADMIN', 'ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'OPERADOR', 'RECEPCION');

-- CreateEnum
CREATE TYPE "TipoPersona" AS ENUM ('ALUMNO', 'DOCENTE', 'STAFF');

-- CreateEnum
CREATE TYPE "EstadoVisita" AS ENUM ('PROGRAMADA', 'ACTIVA', 'CONSUMIDA', 'CANCELADA', 'EXPIRADA');

-- CreateEnum
CREATE TYPE "NivelEscolar" AS ENUM ('PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA');

-- CreateEnum
CREATE TYPE "PropositoConsentimiento" AS ENUM ('FACIAL_BIOMETRICO', 'IMAGEN_ALUMNO', 'COMUNICACIONES', 'LMS', 'ANALITICA');

-- CreateEnum
CREATE TYPE "EstadoConsentimiento" AS ENUM ('OTORGADO', 'REVOCADO');

-- CreateEnum
CREATE TYPE "MedioConsentimiento" AS ENUM ('FIRMA_ELECTRONICA', 'FIRMA_AUTOGRAFA', 'PORTAL_TUTOR');

-- CreateEnum
CREATE TYPE "EstadoCargo" AS ENUM ('PENDIENTE', 'PAGADO', 'CONDONADO', 'VENCIDO');

-- CreateEnum
CREATE TYPE "QuienPaga" AS ENUM ('ESCUELA', 'FAMILIA');

-- CreateEnum
CREATE TYPE "SentidoPaso" AS ENUM ('ENTRADA', 'SALIDA', 'DESCONOCIDO');

-- CreateEnum
CREATE TYPE "TipoArco" AS ENUM ('ACCESO', 'RECTIFICACION', 'CANCELACION', 'OPOSICION');

-- CreateEnum
CREATE TYPE "EstadoArco" AS ENUM ('RECIBIDA', 'EN_TRAMITE', 'CONCEDIDA', 'NEGADA', 'EJECUTADA');

-- CreateEnum
CREATE TYPE "CanalNotificacion" AS ENUM ('INAPP', 'WHATSAPP', 'SMS');

-- CreateEnum
CREATE TYPE "TipoNotificacion" AS ENUM ('ENTRADA', 'SALIDA', 'TAREA', 'COBRO', 'CONSENTIMIENTO');

-- CreateEnum
CREATE TYPE "ProveedorPago" AS ENUM ('STRIPE', 'MERCADOPAGO', 'DEMO');

-- CreateEnum
CREATE TYPE "EstadoPagoIntento" AS ENUM ('CREADO', 'PENDIENTE', 'PAGADO', 'FALLIDO', 'CANCELADO');

-- CreateTable
CREATE TABLE "Tenant" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "politicaCobro" "PoliticaCobro" NOT NULL DEFAULT 'HIBRIDO',
    "montoAnualCentavos" INTEGER NOT NULL DEFAULT 30000,
    "moneda" TEXT NOT NULL DEFAULT 'MXN',

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Usuario" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "rol" "RolUsuario" NOT NULL DEFAULT 'OPERADOR',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "ultimoAcceso" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT,
    "tutorId" TEXT,

    CONSTRAINT "Usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bitacora" (
    "id" TEXT NOT NULL,
    "ocurrioEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuarioId" TEXT,
    "usuarioEmail" TEXT,
    "usuarioRol" TEXT,
    "tenantId" TEXT,
    "accion" TEXT NOT NULL,
    "metodo" TEXT NOT NULL,
    "ruta" TEXT NOT NULL,
    "exito" BOOLEAN NOT NULL,
    "codigo" INTEGER NOT NULL,
    "duracionMs" INTEGER NOT NULL,
    "detalle" JSONB,
    "ip" TEXT,
    "userAgent" TEXT,

    CONSTRAINT "Bitacora_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sitio" (
    "id" TEXT NOT NULL,
    "hctAreaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "sincronizado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sitio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Puerta" (
    "id" TEXT NOT NULL,
    "hctResourceId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "deviceSerial" TEXT,
    "sitioId" TEXT NOT NULL,
    "sentido" "SentidoPaso" NOT NULL DEFAULT 'DESCONOCIDO',
    "sincronizado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Puerta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Persona" (
    "id" TEXT NOT NULL,
    "hctPersonId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "email" TEXT,
    "telefono" TEXT,
    "tenantId" TEXT NOT NULL,
    "tipo" "TipoPersona" NOT NULL DEFAULT 'STAFF',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consintioBiometricos" BOOLEAN NOT NULL DEFAULT false,
    "consintioBiometricosEn" TIMESTAMP(3),

    CONSTRAINT "Persona_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Visita" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "telefono" TEXT,
    "email" TEXT,
    "desde" TIMESTAMP(3) NOT NULL,
    "hasta" TIMESTAMP(3) NOT NULL,
    "aperturas" INTEGER NOT NULL DEFAULT 4,
    "estado" "EstadoVisita" NOT NULL DEFAULT 'PROGRAMADA',
    "hctTempAuthId" TEXT,
    "respaldoPin" TEXT,
    "tenantId" TEXT NOT NULL,
    "anfitrionId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Visita_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventoAcceso" (
    "id" TEXT NOT NULL,
    "hctEventId" TEXT NOT NULL,
    "ocurrioEn" TIMESTAMP(3) NOT NULL,
    "tipo" INTEGER,
    "exitoso" BOOLEAN NOT NULL DEFAULT true,
    "personaId" TEXT,
    "puertaId" TEXT,
    "personaNombre" TEXT,
    "puertaNombre" TEXT,
    "crudo" JSONB,
    "recibidoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventoAcceso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CicloEscolar" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "inicia" TIMESTAMP(3) NOT NULL,
    "termina" TIMESTAMP(3) NOT NULL,
    "vigente" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "CicloEscolar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GrupoEscolar" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cicloId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "nivel" "NivelEscolar" NOT NULL,

    CONSTRAINT "GrupoEscolar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Familia" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,

    CONSTRAINT "Familia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tutor" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "familiaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "telefono" TEXT,

    CONSTRAINT "Tutor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alumno" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "personaId" TEXT NOT NULL,
    "familiaId" TEXT NOT NULL,
    "grupoId" TEXT,
    "nivel" "NivelEscolar" NOT NULL,
    "curp" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "credencialAlterna" BOOLEAN NOT NULL DEFAULT false,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alumno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RelacionTutorAlumno" (
    "id" TEXT NOT NULL,
    "tutorId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "parentesco" TEXT NOT NULL,
    "puedeConsentir" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "RelacionTutorAlumno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AvisoPrivacidad" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "cuerpo" TEXT NOT NULL,
    "publicadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vigente" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "AvisoPrivacidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Consentimiento" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "tutorId" TEXT NOT NULL,
    "avisoId" TEXT NOT NULL,
    "avisoHash" TEXT NOT NULL,
    "proposito" "PropositoConsentimiento" NOT NULL,
    "estado" "EstadoConsentimiento" NOT NULL DEFAULT 'OTORGADO',
    "medio" "MedioConsentimiento" NOT NULL,
    "otorgadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revocadoEn" TIMESTAMP(3),

    CONSTRAINT "Consentimiento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SolicitudArco" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT,
    "tutorId" TEXT,
    "tipo" "TipoArco" NOT NULL,
    "estado" "EstadoArco" NOT NULL DEFAULT 'RECIBIDA',
    "recibidaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondidaEn" TIMESTAMP(3),
    "ejecutadaEn" TIMESTAMP(3),
    "prorrogaUsada" BOOLEAN NOT NULL DEFAULT false,
    "motivoResolucion" TEXT,

    CONSTRAINT "SolicitudArco_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConstanciaCancelacion" (
    "id" TEXT NOT NULL,
    "solicitudId" TEXT NOT NULL,
    "huellaSha256" TEXT NOT NULL,
    "inventario" JSONB NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConstanciaCancelacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CargoPlataforma" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "cicloId" TEXT NOT NULL,
    "quienPaga" "QuienPaga" NOT NULL,
    "montoCentavos" INTEGER NOT NULL,
    "moneda" TEXT NOT NULL DEFAULT 'MXN',
    "estado" "EstadoCargo" NOT NULL DEFAULT 'PENDIENTE',
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pagadoEn" TIMESTAMP(3),
    "motivoCondonacion" TEXT,
    "condonadoEn" TIMESTAMP(3),
    "condonadoPorId" TEXT,

    CONSTRAINT "CargoPlataforma_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AsistenciaMarcaje" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "eventoAccesoId" TEXT,
    "ocurrioEn" TIMESTAMP(3) NOT NULL,
    "sentido" "SentidoPaso" NOT NULL DEFAULT 'DESCONOCIDO',
    "exitoso" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "AsistenciaMarcaje_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Curso" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "grupoId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "docenteUsuarioId" TEXT,

    CONSTRAINT "Curso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tarea" (
    "id" TEXT NOT NULL,
    "cursoId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "venceEn" TIMESTAMP(3),
    "rubricaId" TEXT,

    CONSTRAINT "Tarea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Entrega" (
    "id" TEXT NOT NULL,
    "tareaId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "enviadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calificacion" DOUBLE PRECISION,

    CONSTRAINT "Entrega_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notificacion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "tutorId" TEXT NOT NULL,
    "canal" "CanalNotificacion" NOT NULL DEFAULT 'INAPP',
    "tipo" "TipoNotificacion" NOT NULL,
    "titulo" TEXT NOT NULL,
    "cuerpo" TEXT NOT NULL,
    "leidaEn" TIMESTAMP(3),
    "enviadaEn" TIMESTAMP(3),
    "error" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NivelAccesoLocal" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "hctAccessLevelId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,

    CONSTRAINT "NivelAccesoLocal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NivelAccesoAsignacion" (
    "id" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "nivelId" TEXT NOT NULL,

    CONSTRAINT "NivelAccesoAsignacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PagoIntento" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cargoId" TEXT NOT NULL,
    "proveedor" "ProveedorPago" NOT NULL,
    "estado" "EstadoPagoIntento" NOT NULL DEFAULT 'CREADO',
    "idExterno" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PagoIntento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialCurso" (
    "id" TEXT NOT NULL,
    "cursoId" TEXT NOT NULL,
    "tareaId" TEXT,
    "titulo" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MaterialCurso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComentarioTarea" (
    "id" TEXT NOT NULL,
    "tareaId" TEXT NOT NULL,
    "cuerpo" TEXT NOT NULL,
    "autorUsuarioId" TEXT,
    "autorTutorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComentarioTarea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rubrica" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cursoId" TEXT,
    "nombre" TEXT NOT NULL,

    CONSTRAINT "Rubrica_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CriterioRubrica" (
    "id" TEXT NOT NULL,
    "rubricaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "maxPuntos" INTEGER NOT NULL,

    CONSTRAINT "CriterioRubrica_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventoCalendario" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cursoId" TEXT,
    "titulo" TEXT NOT NULL,
    "inicia" TIMESTAMP(3) NOT NULL,
    "termina" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventoCalendario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Calificacion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "cursoId" TEXT NOT NULL,
    "periodo" TEXT NOT NULL,
    "valor" DOUBLE PRECISION NOT NULL,
    "comentario" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "Calificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Boleta" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,
    "cicloId" TEXT NOT NULL,
    "periodo" TEXT NOT NULL,
    "publicada" BOOLEAN NOT NULL DEFAULT false,
    "publicadaEn" TIMESTAMP(3),
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "Boleta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_email_key" ON "Usuario"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_tutorId_key" ON "Usuario"("tutorId");

-- CreateIndex
CREATE INDEX "Usuario_tenantId_idx" ON "Usuario"("tenantId");

-- CreateIndex
CREATE INDEX "Bitacora_tenantId_ocurrioEn_idx" ON "Bitacora"("tenantId", "ocurrioEn");

-- CreateIndex
CREATE INDEX "Bitacora_usuarioId_ocurrioEn_idx" ON "Bitacora"("usuarioId", "ocurrioEn");

-- CreateIndex
CREATE INDEX "Bitacora_accion_ocurrioEn_idx" ON "Bitacora"("accion", "ocurrioEn");

-- CreateIndex
CREATE INDEX "Sitio_tenantId_idx" ON "Sitio"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Sitio_tenantId_hctAreaId_key" ON "Sitio"("tenantId", "hctAreaId");

-- CreateIndex
CREATE INDEX "Puerta_sitioId_idx" ON "Puerta"("sitioId");

-- CreateIndex
CREATE UNIQUE INDEX "Puerta_sitioId_hctResourceId_key" ON "Puerta"("sitioId", "hctResourceId");

-- CreateIndex
CREATE INDEX "Persona_tenantId_idx" ON "Persona"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Persona_tenantId_hctPersonId_key" ON "Persona"("tenantId", "hctPersonId");

-- CreateIndex
CREATE INDEX "Visita_tenantId_estado_idx" ON "Visita"("tenantId", "estado");

-- CreateIndex
CREATE INDEX "Visita_hctTempAuthId_idx" ON "Visita"("hctTempAuthId");

-- CreateIndex
CREATE UNIQUE INDEX "EventoAcceso_hctEventId_key" ON "EventoAcceso"("hctEventId");

-- CreateIndex
CREATE INDEX "EventoAcceso_ocurrioEn_idx" ON "EventoAcceso"("ocurrioEn");

-- CreateIndex
CREATE INDEX "EventoAcceso_personaId_idx" ON "EventoAcceso"("personaId");

-- CreateIndex
CREATE INDEX "EventoAcceso_puertaId_idx" ON "EventoAcceso"("puertaId");

-- CreateIndex
CREATE UNIQUE INDEX "CicloEscolar_tenantId_nombre_key" ON "CicloEscolar"("tenantId", "nombre");

-- CreateIndex
CREATE INDEX "GrupoEscolar_tenantId_idx" ON "GrupoEscolar"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "GrupoEscolar_cicloId_nombre_key" ON "GrupoEscolar"("cicloId", "nombre");

-- CreateIndex
CREATE INDEX "Familia_tenantId_idx" ON "Familia"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Tutor_tenantId_email_key" ON "Tutor"("tenantId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "Alumno_personaId_key" ON "Alumno"("personaId");

-- CreateIndex
CREATE INDEX "Alumno_tenantId_idx" ON "Alumno"("tenantId");

-- CreateIndex
CREATE INDEX "Alumno_familiaId_idx" ON "Alumno"("familiaId");

-- CreateIndex
CREATE UNIQUE INDEX "RelacionTutorAlumno_tutorId_alumnoId_key" ON "RelacionTutorAlumno"("tutorId", "alumnoId");

-- CreateIndex
CREATE UNIQUE INDEX "AvisoPrivacidad_tenantId_version_key" ON "AvisoPrivacidad"("tenantId", "version");

-- CreateIndex
CREATE INDEX "Consentimiento_tenantId_alumnoId_proposito_idx" ON "Consentimiento"("tenantId", "alumnoId", "proposito");

-- CreateIndex
CREATE INDEX "SolicitudArco_tenantId_recibidaEn_idx" ON "SolicitudArco"("tenantId", "recibidaEn");

-- CreateIndex
CREATE INDEX "SolicitudArco_tenantId_estado_idx" ON "SolicitudArco"("tenantId", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "ConstanciaCancelacion_solicitudId_key" ON "ConstanciaCancelacion"("solicitudId");

-- CreateIndex
CREATE UNIQUE INDEX "CargoPlataforma_alumnoId_cicloId_key" ON "CargoPlataforma"("alumnoId", "cicloId");

-- CreateIndex
CREATE UNIQUE INDEX "AsistenciaMarcaje_eventoAccesoId_key" ON "AsistenciaMarcaje"("eventoAccesoId");

-- CreateIndex
CREATE INDEX "AsistenciaMarcaje_tenantId_ocurrioEn_idx" ON "AsistenciaMarcaje"("tenantId", "ocurrioEn");

-- CreateIndex
CREATE INDEX "AsistenciaMarcaje_alumnoId_ocurrioEn_idx" ON "AsistenciaMarcaje"("alumnoId", "ocurrioEn");

-- CreateIndex
CREATE INDEX "Curso_tenantId_idx" ON "Curso"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Entrega_tareaId_alumnoId_key" ON "Entrega"("tareaId", "alumnoId");

-- CreateIndex
CREATE INDEX "Notificacion_tenantId_tutorId_creadoEn_idx" ON "Notificacion"("tenantId", "tutorId", "creadoEn");

-- CreateIndex
CREATE UNIQUE INDEX "NivelAccesoLocal_tenantId_hctAccessLevelId_key" ON "NivelAccesoLocal"("tenantId", "hctAccessLevelId");

-- CreateIndex
CREATE UNIQUE INDEX "NivelAccesoAsignacion_alumnoId_nivelId_key" ON "NivelAccesoAsignacion"("alumnoId", "nivelId");

-- CreateIndex
CREATE UNIQUE INDEX "PagoIntento_idempotencyKey_key" ON "PagoIntento"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PagoIntento_cargoId_idx" ON "PagoIntento"("cargoId");

-- CreateIndex
CREATE INDEX "EventoCalendario_tenantId_inicia_idx" ON "EventoCalendario"("tenantId", "inicia");

-- CreateIndex
CREATE UNIQUE INDEX "Calificacion_alumnoId_cursoId_periodo_key" ON "Calificacion"("alumnoId", "cursoId", "periodo");

-- CreateIndex
CREATE UNIQUE INDEX "Boleta_alumnoId_cicloId_periodo_key" ON "Boleta"("alumnoId", "cicloId", "periodo");

-- AddForeignKey
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "Tutor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bitacora" ADD CONSTRAINT "Bitacora_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bitacora" ADD CONSTRAINT "Bitacora_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sitio" ADD CONSTRAINT "Sitio_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Puerta" ADD CONSTRAINT "Puerta_sitioId_fkey" FOREIGN KEY ("sitioId") REFERENCES "Sitio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Persona" ADD CONSTRAINT "Persona_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visita" ADD CONSTRAINT "Visita_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoAcceso" ADD CONSTRAINT "EventoAcceso_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "Persona"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoAcceso" ADD CONSTRAINT "EventoAcceso_puertaId_fkey" FOREIGN KEY ("puertaId") REFERENCES "Puerta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CicloEscolar" ADD CONSTRAINT "CicloEscolar_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrupoEscolar" ADD CONSTRAINT "GrupoEscolar_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrupoEscolar" ADD CONSTRAINT "GrupoEscolar_cicloId_fkey" FOREIGN KEY ("cicloId") REFERENCES "CicloEscolar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Familia" ADD CONSTRAINT "Familia_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tutor" ADD CONSTRAINT "Tutor_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tutor" ADD CONSTRAINT "Tutor_familiaId_fkey" FOREIGN KEY ("familiaId") REFERENCES "Familia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alumno" ADD CONSTRAINT "Alumno_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alumno" ADD CONSTRAINT "Alumno_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "Persona"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alumno" ADD CONSTRAINT "Alumno_familiaId_fkey" FOREIGN KEY ("familiaId") REFERENCES "Familia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alumno" ADD CONSTRAINT "Alumno_grupoId_fkey" FOREIGN KEY ("grupoId") REFERENCES "GrupoEscolar"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RelacionTutorAlumno" ADD CONSTRAINT "RelacionTutorAlumno_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "Tutor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RelacionTutorAlumno" ADD CONSTRAINT "RelacionTutorAlumno_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AvisoPrivacidad" ADD CONSTRAINT "AvisoPrivacidad_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consentimiento" ADD CONSTRAINT "Consentimiento_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consentimiento" ADD CONSTRAINT "Consentimiento_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consentimiento" ADD CONSTRAINT "Consentimiento_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "Tutor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consentimiento" ADD CONSTRAINT "Consentimiento_avisoId_fkey" FOREIGN KEY ("avisoId") REFERENCES "AvisoPrivacidad"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudArco" ADD CONSTRAINT "SolicitudArco_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudArco" ADD CONSTRAINT "SolicitudArco_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudArco" ADD CONSTRAINT "SolicitudArco_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "Tutor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConstanciaCancelacion" ADD CONSTRAINT "ConstanciaCancelacion_solicitudId_fkey" FOREIGN KEY ("solicitudId") REFERENCES "SolicitudArco"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CargoPlataforma" ADD CONSTRAINT "CargoPlataforma_condonadoPorId_fkey" FOREIGN KEY ("condonadoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CargoPlataforma" ADD CONSTRAINT "CargoPlataforma_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CargoPlataforma" ADD CONSTRAINT "CargoPlataforma_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CargoPlataforma" ADD CONSTRAINT "CargoPlataforma_cicloId_fkey" FOREIGN KEY ("cicloId") REFERENCES "CicloEscolar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AsistenciaMarcaje" ADD CONSTRAINT "AsistenciaMarcaje_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AsistenciaMarcaje" ADD CONSTRAINT "AsistenciaMarcaje_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AsistenciaMarcaje" ADD CONSTRAINT "AsistenciaMarcaje_eventoAccesoId_fkey" FOREIGN KEY ("eventoAccesoId") REFERENCES "EventoAcceso"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Curso" ADD CONSTRAINT "Curso_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Curso" ADD CONSTRAINT "Curso_grupoId_fkey" FOREIGN KEY ("grupoId") REFERENCES "GrupoEscolar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Curso" ADD CONSTRAINT "Curso_docenteUsuarioId_fkey" FOREIGN KEY ("docenteUsuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tarea" ADD CONSTRAINT "Tarea_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "Curso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tarea" ADD CONSTRAINT "Tarea_rubricaId_fkey" FOREIGN KEY ("rubricaId") REFERENCES "Rubrica"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entrega" ADD CONSTRAINT "Entrega_tareaId_fkey" FOREIGN KEY ("tareaId") REFERENCES "Tarea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entrega" ADD CONSTRAINT "Entrega_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacion" ADD CONSTRAINT "Notificacion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacion" ADD CONSTRAINT "Notificacion_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "Tutor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NivelAccesoLocal" ADD CONSTRAINT "NivelAccesoLocal_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NivelAccesoAsignacion" ADD CONSTRAINT "NivelAccesoAsignacion_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NivelAccesoAsignacion" ADD CONSTRAINT "NivelAccesoAsignacion_nivelId_fkey" FOREIGN KEY ("nivelId") REFERENCES "NivelAccesoLocal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PagoIntento" ADD CONSTRAINT "PagoIntento_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PagoIntento" ADD CONSTRAINT "PagoIntento_cargoId_fkey" FOREIGN KEY ("cargoId") REFERENCES "CargoPlataforma"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialCurso" ADD CONSTRAINT "MaterialCurso_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "Curso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialCurso" ADD CONSTRAINT "MaterialCurso_tareaId_fkey" FOREIGN KEY ("tareaId") REFERENCES "Tarea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComentarioTarea" ADD CONSTRAINT "ComentarioTarea_tareaId_fkey" FOREIGN KEY ("tareaId") REFERENCES "Tarea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComentarioTarea" ADD CONSTRAINT "ComentarioTarea_autorUsuarioId_fkey" FOREIGN KEY ("autorUsuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComentarioTarea" ADD CONSTRAINT "ComentarioTarea_autorTutorId_fkey" FOREIGN KEY ("autorTutorId") REFERENCES "Tutor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rubrica" ADD CONSTRAINT "Rubrica_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rubrica" ADD CONSTRAINT "Rubrica_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "Curso"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CriterioRubrica" ADD CONSTRAINT "CriterioRubrica_rubricaId_fkey" FOREIGN KEY ("rubricaId") REFERENCES "Rubrica"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoCalendario" ADD CONSTRAINT "EventoCalendario_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoCalendario" ADD CONSTRAINT "EventoCalendario_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "Curso"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Calificacion" ADD CONSTRAINT "Calificacion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Calificacion" ADD CONSTRAINT "Calificacion_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Calificacion" ADD CONSTRAINT "Calificacion_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "Curso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Boleta" ADD CONSTRAINT "Boleta_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Boleta" ADD CONSTRAINT "Boleta_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "Alumno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Boleta" ADD CONSTRAINT "Boleta_cicloId_fkey" FOREIGN KEY ("cicloId") REFERENCES "CicloEscolar"("id") ON DELETE CASCADE ON UPDATE CASCADE;
