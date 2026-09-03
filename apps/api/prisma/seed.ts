/**
 * Seed idempotente: un tenant y un administrador para poder entrar.
 *
 * La contraseña sale de SEED_ADMIN_PASSWORD. Si no la defines usa una de
 * ejemplo y lo grita — no queremos un `admin/admin` silencioso en producción.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const SLUG = 'acceso-escuelas';
const EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@acceso-escuelas.mx';
const PASSWORD_EJEMPLO = 'CambiaEstaPassword.2026';

async function main() {
  const tenant = await prisma.tenant.upsert({
    where: { slug: SLUG },
    update: {},
    create: { slug: SLUG, nombre: SLUG },
  });
  console.log(`Tenant listo: ${tenant.slug} (${tenant.id})`);

  const password = process.env.SEED_ADMIN_PASSWORD ?? PASSWORD_EJEMPLO;
  if (password === PASSWORD_EJEMPLO) {
    console.warn(
      '\n  AVISO: usando la contraseña de ejemplo. Define SEED_ADMIN_PASSWORD\n' +
        '  o cámbiala antes de que esto toque una puerta real.\n',
    );
  }

  const usuario = await prisma.usuario.upsert({
    where: { email: EMAIL },
    update: {},
    create: {
      email: EMAIL,
      nombre: 'Administrador',
      passwordHash: await bcrypt.hash(password, 10),
      rol: 'ADMIN',
      tenantId: tenant.id,
    },
  });
  console.log(`Admin listo: ${usuario.email} (rol ${usuario.rol})`);

  const ciclo = await prisma.cicloEscolar.upsert({
    where: { tenantId_nombre: { tenantId: tenant.id, nombre: '2026-2027' } },
    update: {},
    create: {
      tenantId: tenant.id,
      nombre: '2026-2027',
      inicia: new Date('2026-08-17'),
      termina: new Date('2027-07-10'),
    },
  });

  const grupo = await prisma.grupoEscolar.upsert({
    where: { cicloId_nombre: { cicloId: ciclo.id, nombre: '1o Primaria A' } },
    update: {},
    create: {
      tenantId: tenant.id,
      cicloId: ciclo.id,
      nombre: '1o Primaria A',
      nivel: 'PRIMARIA',
    },
  });

  const avisoCuerpo =
    'Aviso de privacidad v1: el rostro del alumno se trata en Hik-Connect for Teams para control de acceso y asistencia. No almacenamos plantillas biométricas en esta plataforma.';
  const { createHash } = await import('crypto');
  const hash = createHash('sha256').update(avisoCuerpo).digest('hex');
  await prisma.avisoPrivacidad.updateMany({
    where: { tenantId: tenant.id, vigente: true, version: { not: '1' } },
    data: { vigente: false },
  });
  await prisma.avisoPrivacidad.upsert({
    where: { tenantId_version: { tenantId: tenant.id, version: '1' } },
    update: { hash, cuerpo: avisoCuerpo, vigente: true },
    create: {
      tenantId: tenant.id,
      version: '1',
      hash,
      cuerpo: avisoCuerpo,
      vigente: true,
    },
  });

  console.log(`Ciclo ${ciclo.nombre} · grupo ${grupo.nombre}`);
  console.log('');
  console.log("Probar el login:");
  console.log(
    `  curl -X POST http://localhost:3001/api/auth/login -H "Content-Type: application/json" ` +
      `-d '{"email":"${EMAIL}","password":"<la que definiste>"}'`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
