/** Mismo valor que `SECRETO_INSEGURO` en auth.service — no importar Nest aquí. */
const JWT_SECRETO_EJEMPLO = 'cambia-esto-en-produccion';

/** Subconjunto de Prisma que usan los recuentos del doctor escolar. */
export type PrismaConteosEscuela = {
  tenant: { count: (args?: object) => Promise<number> };
  alumno: { count: (args?: object) => Promise<number> };
  avisoPrivacidad: { count: (args?: object) => Promise<number> };
  cargoPlataforma: { count: (args?: object) => Promise<number> };
};

export type ConteosEscuela = {
  tenants: number;
  alumnosSinConsentimientoFacial: number;
  avisosVigentes: number;
  cargosPendiente: number;
};

export type FiltroTenant = { tenantId?: string };

/**
 * Recuentos operativos: escuelas, menores sin consentimiento facial
 * OTORGADO, avisos vigentes y cargos PENDIENTE. Sin plantillas ni photoData.
 */
export async function contarEscuela(
  prisma: PrismaConteosEscuela,
  filtro: FiltroTenant = {},
): Promise<ConteosEscuela> {
  const tenantWhere = filtro.tenantId ? { tenantId: filtro.tenantId } : {};
  const tenantCountWhere = filtro.tenantId ? { id: filtro.tenantId } : {};

  const [tenants, alumnosSinConsentimientoFacial, avisosVigentes, cargosPendiente] =
    await Promise.all([
      prisma.tenant.count({ where: tenantCountWhere }),
      prisma.alumno.count({
        where: {
          ...tenantWhere,
          consentimientos: {
            none: { proposito: 'FACIAL_BIOMETRICO', estado: 'OTORGADO' },
          },
        },
      }),
      prisma.avisoPrivacidad.count({ where: { ...tenantWhere, vigente: true } }),
      prisma.cargoPlataforma.count({ where: { ...tenantWhere, estado: 'PENDIENTE' } }),
    ]);

  return { tenants, alumnosSinConsentimientoFacial, avisosVigentes, cargosPendiente };
}

/**
 * Advertencias de entorno. Nunca incluye el valor de JWT_SECRET ni AK/SK.
 */
export function advertenciasDoctor(env: NodeJS.Dict<string>): string[] {
  const avisos: string[] = [];
  const jwt = env.JWT_SECRET ?? '';
  if (!jwt || jwt === JWT_SECRETO_EJEMPLO) {
    avisos.push(
      'JWT_SECRET sigue en el valor de ejemplo (o vacío). Cámbialo antes de desplegar. El valor no se imprime.',
    );
  }
  if ((env.HCT_MODO_EVENTOS ?? 'polling') === 'push') {
    avisos.push(
      'HCT_MODO_EVENTOS=push: el webhook HCT está señalado pero no debe arrancarse (ADR-0001). Sigue en polling hasta un dominio HTTPS estable.',
    );
  }
  return avisos;
}

export function imprimirConteosEscuela(c: ConteosEscuela): void {
  console.log('\nEscuela:');
  console.log(`  tenants                         : ${c.tenants}`);
  console.log(`  alumnos sin consentimiento facial: ${c.alumnosSinConsentimientoFacial}`);
  console.log(`  avisos vigentes                 : ${c.avisosVigentes}`);
  console.log(`  cargos PENDIENTE                : ${c.cargosPendiente}`);
}

export function imprimirAdvertenciasDoctor(avisos: string[]): void {
  if (!avisos.length) return;
  console.log('\nAdvertencias:');
  for (const a of avisos) console.log(`  - ${a}`);
}
