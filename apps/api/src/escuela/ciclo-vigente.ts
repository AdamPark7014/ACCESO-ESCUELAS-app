/**
 * El ciclo vigente ya no es uno por plantel sino uno por calendario (`docs/SPEC-CALENDARIOS.md`): un colegio con
 * básica y universidad tiene dos ciclos vigentes a la vez, cada uno con sus fechas, periodos, boletas y cargos.
 *
 * Toda búsqueda del ciclo vigente pasa por aquí para no repetir la regla:
 * - con nivel, se busca el ciclo de su calendario (`calendarioDeNivel`);
 * - sin nivel (pantallas generales), gana el escolar y, si el plantel solo tiene universidad, el superior.
 */
import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { calendarioDeNivel, type Calendario } from '@escuela/dominio';

/** Orden con el que se elige «el» ciclo vigente cuando no hay nivel: el escolar primero, luego el más reciente. */
export const ORDEN_CICLO_VIGENTE: Prisma.CicloEscolarOrderByWithRelationInput[] = [
  { calendario: 'asc' },
  { inicia: 'desc' },
];

/** El `where` del ciclo vigente. Con `nivel` (aunque sea null) se limita a su calendario; sin él, cualquiera. */
export function dondeCicloVigente(tenantId: string, nivel?: string | null): Prisma.CicloEscolarWhereInput {
  return nivel === undefined
    ? { tenantId, vigente: true }
    : { tenantId, vigente: true, calendario: calendarioDeNivel(nivel) };
}

/** El `where` del ciclo vigente de un calendario concreto (la pestaña que eligió la pantalla). */
export function dondeCicloVigenteDe(tenantId: string, calendario?: Calendario | null): Prisma.CicloEscolarWhereInput {
  return calendario ? { tenantId, vigente: true, calendario } : { tenantId, vigente: true };
}

/** Los alumnos que siguen un calendario, para filtrar por él. */
export function dondeAlumnosDeCalendario(calendario: Calendario): Prisma.AlumnoWhereInput {
  if (calendario === 'SUPERIOR') return { nivel: 'UNIVERSIDAD' };
  if (calendario === 'ESCOLAR_SEP') return { nivel: { not: 'UNIVERSIDAD' } };
  // Guardería todavía no tiene nivel propio (spec aparte): nadie la sigue.
  return { id: { in: [] } };
}

/** Lee un calendario de un query o body; lo que no sea uno válido cuenta como «sin elegir». */
export function calendarioDeEntrada(v: unknown): Calendario | undefined {
  return v === 'ESCOLAR_SEP' || v === 'SUPERIOR' || v === 'GUARDERIA' ? v : undefined;
}

/** Lo que se le agrega al nombre del ciclo escolar para nombrar al de otro calendario del mismo año. */
export const SUFIJO_CALENDARIO: Readonly<Record<Calendario, string>> = {
  ESCOLAR_SEP: '',
  SUPERIOR: ' · Universidad',
  GUARDERIA: ' · Guardería',
};

/** El candado de ciclos de un calendario: dos altas o activaciones a la vez no dejan dos vigentes. */
export function llaveCandadoCiclos(tenantId: string, calendario: Calendario): string {
  return `ciclos:${tenantId}:${calendario}`;
}

/**
 * El ciclo vigente de un calendario y, si el plantel todavía no lo tiene (abre universidad a medio año), uno nuevo
 * con las fechas y el nombre del ciclo principal. Así dar de alta grupos de universidad no pide un paso aparte.
 * Corre dentro de la transacción de quien llama.
 */
export async function asegurarCicloDeCalendario(tx: Prisma.TransactionClient, tenantId: string, calendario: Calendario) {
  const select = { id: true, nombre: true, inicia: true, calendario: true } as const;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${llaveCandadoCiclos(tenantId, calendario)}))`;
  const ya = await tx.cicloEscolar.findFirst({
    where: dondeCicloVigenteDe(tenantId, calendario),
    orderBy: { inicia: 'desc' },
    select,
  });
  if (ya) return ya;
  const base = await tx.cicloEscolar.findFirst({
    where: dondeCicloVigente(tenantId),
    orderBy: ORDEN_CICLO_VIGENTE,
    select: { nombre: true, inicia: true, termina: true },
  });
  if (!base) throw new BadRequestException('La escuela no tiene un ciclo vigente: crea el ciclo primero.');
  return tx.cicloEscolar.create({
    data: {
      tenantId,
      calendario,
      nombre: `${base.nombre}${SUFIJO_CALENDARIO[calendario]}`,
      inicia: base.inicia,
      termina: base.termina,
      vigente: true,
    },
    select,
  });
}
