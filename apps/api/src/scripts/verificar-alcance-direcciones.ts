/**
 * `npm run alcance:verificar --workspace=apps/api` — antes de desplegar la decisión (a) (Adam, 05-12-2026: cada
 * dirección ve solo su nivel o carrera).
 *
 * Con la decisión (a), una cuenta DIRECTOR sin nivel ni carrera vigentes **no ve a nadie** (falla cerrado: 403
 * «pide a administración que te asigne…»). Las direcciones reales de producción no tienen fila de alcance, así que
 * antes de desplegar hay que asignárselas o quedarán bloqueadas. Este script lo comprueba.
 *
 * ── Solo lee ──
 * Una consulta de lectura sobre `Usuario` y `AsignacionDeAlcance`. No escribe, no migra, no manda correos y no
 * imprime contraseñas ni tokens. Contra la base que diga `DATABASE_URL`: el script imprime a cuál (servidor y base,
 * sin credenciales) para que quien lo corre vea contra qué está. Lo corre administración o quien despliega, en el
 * servidor, antes del despliegue; los agentes de desarrollo NO lo corren contra producción.
 *
 * ── Qué cuenta como alcance vigente ──
 * Una fila `COORDINADOR_NIVEL` (nivel) o `COORDINADOR_PROGRAMA` (carrera) con `desde` ya pasado y sin `hasta` o con
 * `hasta` futuro: exactamente lo que lee `alcanceDeLaDireccion` en `escuela/alcance-direccion.ts`.
 *
 * Salida: 0 si toda dirección activa tiene alcance; 1 si alguna no (las lista, con cómo arreglarlo); 2 si no pudo
 * leer la base.
 */
import { config } from 'dotenv';
import { PrismaClient } from '@prisma/client';

export interface DireccionSinAlcance {
  usuarioId: string;
  email: string;
  tenantId: string;
  escuela: string;
}

/** Lo único que se necesita de Prisma: así la prueba arma un mock chico. */
export interface PrismaVerificacion {
  usuario: {
    findMany(args: {
      where: Record<string, unknown>;
      select: Record<string, unknown>;
      orderBy?: unknown;
    }): Promise<
      Array<{ id: string; email: string; tenantId: string | null; tenant: { nombre: string } | null }>
    >;
  };
}

/** Las cuentas DIRECTOR activas, de una escuela activa, sin ninguna asignación de nivel o carrera vigente. */
export async function direccionesSinAlcance(
  prisma: PrismaVerificacion,
  ahora: Date = new Date(),
): Promise<DireccionSinAlcance[]> {
  const filas = await prisma.usuario.findMany({
    where: {
      rol: 'DIRECTOR',
      activo: true,
      tenantId: { not: null },
      tenant: { activo: true },
      alcances: {
        none: {
          papel: { in: ['COORDINADOR_NIVEL', 'COORDINADOR_PROGRAMA'] },
          desde: { lte: ahora },
          OR: [{ hasta: null }, { hasta: { gt: ahora } }],
        },
      },
    },
    select: { id: true, email: true, tenantId: true, tenant: { select: { nombre: true } } },
    orderBy: [{ tenantId: 'asc' }, { email: 'asc' }],
  });
  return filas.map((f) => ({
    usuarioId: f.id,
    email: f.email,
    tenantId: f.tenantId ?? '',
    escuela: f.tenant?.nombre ?? '(sin nombre)',
  }));
}

/** Servidor y base de `DATABASE_URL`, sin usuario ni contraseña. */
export function destinoDeLaBase(url: string | undefined): string {
  if (!url) return '(DATABASE_URL vacío)';
  try {
    const u = new URL(url);
    return `${u.hostname}${u.port ? `:${u.port}` : ''}${u.pathname}`;
  } catch {
    return '(DATABASE_URL no se pudo leer)';
  }
}

/** El texto que se imprime y el código de salida, separados para poder probarlos. */
export function informe(sin: readonly DireccionSinAlcance[], destino: string): { texto: string; codigo: 0 | 1 } {
  const lineas = [`Base: ${destino}`];
  if (sin.length === 0) {
    lineas.push('Todas las direcciones activas tienen nivel o carrera vigente. Se puede desplegar la decisión (a).');
    return { texto: lineas.join('\n'), codigo: 0 };
  }
  lineas.push(
    `${sin.length} dirección(es) activa(s) SIN nivel ni carrera: con la decisión (a) quedarían bloqueadas (no verían a nadie).`,
    '',
  );
  for (const d of sin) lineas.push(`  - ${d.email}  (${d.escuela}, escuela ${d.tenantId})`);
  lineas.push(
    '',
    'Qué hacer antes de desplegar: administración o rectoría asigna a cada una su nivel o carrera desde',
    'Usuarios → «Alcance», o con POST /api/tenants/:tenantId/alcances { usuarioId, papel: COORDINADOR_NIVEL, nivel }',
    '(o papel COORDINADOR_PROGRAMA con programaId). Una dirección general asigna sus cinco niveles.',
    'Luego vuelve a correr este comando hasta que salga limpio.',
  );
  return { texto: lineas.join('\n'), codigo: 1 };
}

async function main(): Promise<number> {
  config({ path: '../../.env' });
  config();
  const prisma = new PrismaClient();
  try {
    const { texto, codigo } = informe(await direccionesSinAlcance(prisma as never), destinoDeLaBase(process.env.DATABASE_URL));
    console.log(texto);
    return codigo;
  } catch (e) {
    console.error(`No pude leer la base: ${(e as Error).message}`);
    return 2;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main().then((codigo) => process.exit(codigo));
}
