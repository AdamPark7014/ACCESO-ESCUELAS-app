/**
 * Crea (o deja como está) el SUPER_ADMIN de la plataforma en producción.
 * La semilla (prisma/seed.ts) es de demostración y NO se corre en producción.
 *
 *   docker exec -i -e SA_EMAIL=… -e SA_NOMBRE=… -e SA_PASSWORD=… acceso-escuelas-api node deploy/crear-superadmin.cjs
 *
 * Idempotente: si el correo ya existe no toca su contraseña ni su 2FA.
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

(async () => {
  const email = (process.env.SA_EMAIL || '').trim().toLowerCase();
  const nombre = (process.env.SA_NOMBRE || 'Administración QuillSlate').trim();
  const password = process.env.SA_PASSWORD || '';
  if (!email || password.length < 16) throw new Error('Faltan SA_EMAIL o SA_PASSWORD (16+ caracteres).');
  const p = new PrismaClient();
  const ya = await p.usuario.findUnique({ where: { email }, select: { id: true, rol: true } });
  if (ya) {
    console.log(`Ya existía (${ya.rol}): ${ya.id}`);
  } else {
    const u = await p.usuario.create({
      data: { email, nombre, rol: 'SUPER_ADMIN', passwordHash: await bcrypt.hash(password, 10) },
      select: { id: true },
    });
    console.log(`SUPER_ADMIN creado: ${u.id}`);
  }
  await p.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
