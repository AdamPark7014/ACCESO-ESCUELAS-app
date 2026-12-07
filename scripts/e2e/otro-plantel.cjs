/**
 * Siembra un SEGUNDO plantel mínimo en la base de pruebas, para comprobar que
 * nadie del primero alcanza sus datos. Imprime los ids en JSON.
 *
 *   DATABASE_URL=... node scripts/e2e/otro-plantel.cjs
 *
 * Solo para la base desechable de las pruebas de punta a punta.
 */
const { PrismaClient } = require('@prisma/client');

async function main() {
  if (!/127\.0\.0\.1|localhost/.test(process.env.DATABASE_URL ?? '')) {
    throw new Error('Esto solo corre contra una base local de pruebas.');
  }
  const p = new PrismaClient();
  const slug = 'e2e-otro-plantel';
  const tenant =
    (await p.tenant.findUnique({ where: { slug } })) ??
    (await p.tenant.create({ data: { slug, nombre: 'Otro plantel (pruebas)' } }));
  const familia =
    (await p.familia.findFirst({ where: { tenantId: tenant.id } })) ??
    (await p.familia.create({ data: { tenantId: tenant.id, nombre: 'Familia ajena' } }));
  let alumno = await p.alumno.findFirst({ where: { tenantId: tenant.id } });
  if (!alumno) {
    const persona = await p.persona.create({
      data: { tenantId: tenant.id, nombre: 'Alumno ajeno', hctPersonId: 'e2e-ajeno-1' },
    });
    alumno = await p.alumno.create({
      data: { tenantId: tenant.id, personaId: persona.id, familiaId: familia.id, nivel: 'PRIMARIA' },
    });
  }
  const ciclo =
    (await p.cicloEscolar.findFirst({ where: { tenantId: tenant.id } })) ??
    (await p.cicloEscolar.create({
      data: { tenantId: tenant.id, nombre: '2026-2027', inicia: new Date('2026-08-24'), termina: new Date('2027-07-09') },
    }));
  const concepto =
    (await p.conceptoCobro.findFirst({ where: { tenantId: tenant.id } })) ??
    (await p.conceptoCobro.create({
      data: { tenantId: tenant.id, nombre: 'Colegiatura ajena', tipo: 'COLEGIATURA', montoCentavos: 500000 },
    }));
  const cargo =
    (await p.cargoFamilia.findFirst({ where: { tenantId: tenant.id } })) ??
    (await p.cargoFamilia.create({
      data: {
        tenantId: tenant.id,
        alumnoId: alumno.id,
        conceptoId: concepto.id,
        cicloId: ciclo.id,
        descripcion: 'Colegiatura ajena',
        montoCentavos: 500000,
        venceEn: new Date(Date.now() + 10 * 86400000),
        periodo: '2027-01',
      },
    }));
  // Bloque 3: la regla de grupo fijo para lo sembrado directo en Prisma (cada alumno activo, en las clases de su grupo).
  await p.$executeRawUnsafe(`INSERT INTO "InscripcionSeccion" ("id", "tenantId", "alumnoId", "cursoId", "origen", "estado", "inscritoEn", "actualizadoEn") SELECT 'ins_' || replace(gen_random_uuid()::text, '-', ''), a."tenantId", a."id", c."id", 'GRUPO', 'INSCRITO', now(), now() FROM "Alumno" a JOIN "Curso" c ON c."grupoId" = a."grupoId" AND c."tenantId" = a."tenantId" WHERE a."activo" = true ON CONFLICT ("alumnoId", "cursoId") DO NOTHING`);
  console.log(JSON.stringify({ tenantId: tenant.id, alumnoId: alumno.id, cargoId: cargo.id, conceptoId: concepto.id }));
  await p.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
