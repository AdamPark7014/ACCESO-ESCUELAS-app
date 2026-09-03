/**
 * `npm run hik:doctor` — verifica la conexión con Hikvision sin levantar la API.
 * Es lo primero que hay que correr cuando algo "no jala".
 */
import { config } from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { crearApi, HctClient } from '@hik/client';
import {
  advertenciasDoctor,
  contarEscuela,
  imprimirAdvertenciasDoctor,
  imprimirConteosEscuela,
} from '../health/escuela-salud';

config({ path: '../../.env' });
config();

async function main() {
  const appKey = process.env.HCT_APP_KEY ?? '';
  const secretKey = process.env.HCT_SECRET_KEY ?? '';
  const serverAddress = process.env.HCT_SERVER_ADDRESS ?? 'https://ius.hikcentralconnect.com';

  console.log(`Servidor : ${serverAddress}`);
  console.log(`AppKey   : ${appKey ? appKey.slice(0, 6) + '…' : '(vacío)'}`);

  if (!appKey || !secretKey) {
    console.error('\nFaltan HCT_APP_KEY / HCT_SECRET_KEY en el .env.');
    console.error('Se generan en el portal HCT con usuario super admin:');
    console.error('  Team Management > Team Configuration > API Integration > Apply Now');
    console.error('\nSigo con recuentos locales (sin pegarle a Hikvision).');
    await informarEscuela();
    process.exit(1);
  }

  const cliente = new HctClient({ serverAddress, appKey, secretKey });
  const api = crearApi(cliente);

  const sesion = await cliente.sesionActiva();
  console.log(`\nAutenticado.`);
  console.log(`  areaDomain : ${sesion.areaDomain}`);
  console.log(`  userId     : ${sesion.userId}`);
  console.log(`  token vence: ${new Date(sesion.renovarEn).toISOString()} (renovación)`);

  const paquete: any = await api.paqueteDeServicio();
  const resumen = paquete?.packageOverview?.servicePackageOverview ?? [];
  if (resumen.length) {
    console.log('\nLicencias:');
    for (const s of resumen) {
      console.log(
        `  ${s.serviceType.padEnd(16)} usadas ${s.usingAmount}/${s.totalAmount}  (quedan ${s.remainingAmount})`,
      );
    }
  }

  const areas: any = await api.areas(1, 5);
  console.log(`\nÁreas visibles: ${areas?.total ?? areas?.totalCount ?? 0}`);
  for (const a of areas?.list ?? []) console.log(`  - ${a.areaName}`);

  console.log('\nTodo en orden.');

  await informarEscuela();
}

/** Recuentos locales y avisos de entorno. No imprime secretos ni arranca webhook. */
async function informarEscuela() {
  const prisma = new PrismaClient();
  try {
    const conteos = await contarEscuela(prisma);
    imprimirConteosEscuela(conteos);
  } catch (e) {
    console.error(`\nNo se pudo leer la BD escolar: ${(e as Error).message}`);
  } finally {
    await prisma.$disconnect();
  }
  imprimirAdvertenciasDoctor(advertenciasDoctor(process.env));
}

main().catch((e) => {
  console.error(`\nFalló: ${e.message}`);
  process.exit(1);
});
