/**
 * Una universidad de demostración en la base LOCAL (bloque 5), con datos ficticios.
 *
 *   npm run sembrar:universidad
 *
 * Crea, o completa si ya existe, el colegio `universidad-demo` («Universidad Demo»). Incluye:
 *   - un nivel Universidad con oferta libre (sin él, Oferta, Planes y Citas no salen en el menú);
 *   - un ciclo vigente;
 *   - dos carreras (ISC y ADM) con sus planes, prerrequisitos y precio por crédito;
 *   - el periodo «Primavera 2027», con la inscripción abierta desde hace dos días y 13 secciones publicadas: cinco
 *     materias tienen dos secciones con otro horario y otro maestro, para probar «Mejor la NRC…» cuando una choca;
 *   - 24 alumnos con plan y cita.
 *
 * Es idempotente: cada pieza se busca por su clave natural y solo se crea lo que falta. Correrlo dos veces no
 * duplica nada ni cambia las fechas del periodo que ya existe.
 *
 * Con `SEED_ADMIN_PASSWORD` (12 caracteres o más, la misma regla que `seed.ts`) también deja dos cuentas:
 *   - `direccion@universidad-demo.test` (ADMIN de este colegio);
 *   - `alumno@universidad-demo.test` (el alumno «ISC 00», con cita abierta).
 * Sin esa variable no crea cuentas.
 *
 * No corre con NODE_ENV=production: es solo para bases locales o desechables.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { CitasService } from '../src/escuela/universidad/citas.service';
import { OfertaService } from '../src/escuela/universidad/oferta.service';
import { PlanesEstudioService } from '../src/escuela/universidad/planes.service';

const SLUG = 'universidad-demo';
const DIA = 86_400_000;
const prisma = new PrismaClient();
// Los servicios reales, para que la oferta nazca con las mismas reglas que en la pantalla.
const db = prisma as never;

const MATERIAS = ['Cálculo I', 'Programación I', 'Álgebra', 'Ética', 'Cálculo II', 'Programación II', 'Contabilidad I', 'Economía', 'Contabilidad II'];
const PLAN_ISC: Array<[string, number, number, string[]]> = [
  ['Cálculo I', 1, 8, []], ['Programación I', 1, 6, []], ['Álgebra', 1, 6, []], ['Ética', 1, 4, []],
  ['Cálculo II', 2, 8, ['Cálculo I']], ['Programación II', 2, 6, ['Programación I']],
];
const PLAN_ADM: Array<[string, number, number, string[]]> = [
  ['Contabilidad I', 1, 6, []], ['Economía', 1, 6, []], ['Ética', 1, 4, []], ['Contabilidad II', 2, 6, ['Contabilidad I']],
];
// [materia, NRC, cupo, horario, maestro (0 = Mtra. Ochoa, 1 = Mtro. Ibarra)]. Programación I 1003 choca con Cálculo I
// 1001 (lunes y miércoles a las 9:00); la 1006, martes y jueves, es la salida que la app ofrece.
const SECCIONES: Array<[string, string, number, Array<{ dia: number; inicio: string; fin: string }>, number]> = [
  ['Cálculo I', '1001', 30, [{ dia: 1, inicio: '08:00', fin: '09:30' }, { dia: 3, inicio: '08:00', fin: '09:30' }], 0],
  ['Cálculo I', '1002', 30, [{ dia: 2, inicio: '16:00', fin: '17:30' }, { dia: 4, inicio: '16:00', fin: '17:30' }], 1],
  ['Programación I', '1003', 30, [{ dia: 1, inicio: '09:00', fin: '10:30' }, { dia: 3, inicio: '09:00', fin: '10:30' }], 0],
  ['Programación I', '1006', 25, [{ dia: 2, inicio: '08:00', fin: '09:30' }, { dia: 4, inicio: '08:00', fin: '09:30' }], 1],
  ['Álgebra', '1004', 30, [{ dia: 5, inicio: '08:00', fin: '10:00' }], 0],
  ['Álgebra', '1007', 30, [{ dia: 6, inicio: '09:00', fin: '11:00' }], 1],
  ['Cálculo II', '1005', 30, [{ dia: 2, inicio: '12:00', fin: '13:30' }], 0],
  ['Contabilidad I', '2001', 30, [{ dia: 2, inicio: '10:00', fin: '11:30' }], 0],
  ['Contabilidad I', '2004', 30, [{ dia: 4, inicio: '12:00', fin: '13:30' }], 1],
  ['Economía', '2002', 30, [{ dia: 4, inicio: '10:00', fin: '11:30' }], 0],
  ['Contabilidad II', '2003', 30, [{ dia: 5, inicio: '12:00', fin: '13:30' }], 0],
  ['Ética', '3001', 40, [{ dia: 5, inicio: '16:00', fin: '18:00' }], 0],
  ['Ética', '3002', 40, [{ dia: 3, inicio: '18:00', fin: '20:00' }], 1],
];

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('sembrar:universidad es solo para bases locales.');
  const oferta = new OfertaService(db);
  const planes = new PlanesEstudioService(db);
  const citas = new CitasService(db);
  const ahora = new Date();

  const tenant = await prisma.tenant.upsert({
    where: { slug: SLUG },
    update: {},
    create: { slug: SLUG, nombre: 'Universidad Demo', tipoInstitucion: 'UNIVERSIDAD' },
  });
  const t = tenant.id;

  await prisma.nivelDeEscuela.upsert({
    where: { tenantId_nivel: { tenantId: t, nivel: 'UNIVERSIDAD' } },
    update: { organizacion: 'OFERTA_LIBRE' },
    create: { tenantId: t, nivel: 'UNIVERSIDAD', organizacion: 'OFERTA_LIBRE', periodicidad: 'SEMESTRAL', grados: 9 },
  });
  await prisma.cicloEscolar.upsert({
    where: { tenantId_nombre: { tenantId: t, nombre: '2026-2027' } },
    update: {},
    create: { tenantId: t, nombre: '2026-2027', inicia: new Date(ahora.getTime() - 120 * DIA), termina: new Date(ahora.getTime() + 240 * DIA), vigente: true, calendario: 'SUPERIOR' },
  });

  // ── Carreras, materias y planes ──
  const isc = await prisma.programaAcademico.upsert({
    where: { tenantId_clave: { tenantId: t, clave: 'ISC' } }, update: {}, create: { tenantId: t, nombre: 'Ingeniería en Sistemas', clave: 'ISC' },
  });
  const adm = await prisma.programaAcademico.upsert({
    where: { tenantId_clave: { tenantId: t, clave: 'ADM' } }, update: {},
    create: { tenantId: t, nombre: 'Administración', clave: 'ADM', precioCreditoCentavos: 80_000 },
  });
  const M: Record<string, string> = {};
  for (const nombre of MATERIAS) {
    M[nombre] = (await prisma.materia.upsert({ where: { tenantId_nombre: { tenantId: t, nombre } }, update: {}, create: { tenantId: t, nombre } })).id;
  }
  const plan = async (programaId: string, clave: string, nombre: string, materias: typeof PLAN_ISC) => {
    const existe = await prisma.planEstudios.findUnique({ where: { tenantId_clave: { tenantId: t, clave } } });
    const p = existe ?? (await planes.crear(t, { programaId, clave, nombre }));
    // guardarMateria hace upsert y rehace los prerrequisitos: repetirlo deja lo mismo.
    for (const [m, semestre, creditos, pre] of materias) {
      await planes.guardarMateria(t, p.id, { materiaId: M[m], semestre, creditos, prerrequisitos: pre.map((x) => M[x]) });
    }
    return p.id;
  };
  const planIsc = await plan(isc.id, 'ISC-2024', 'Sistemas 2024', PLAN_ISC);
  const planAdm = await plan(adm.id, 'ADM-2024', 'Administración 2024', PLAN_ADM);
  await oferta.guardarPrecioCredito(t, { precioCreditoCentavos: 95_000 });

  // ── Periodo con la inscripción abierta ──
  let periodo = await prisma.periodoLectivo.findUnique({ where: { tenantId_clave: { tenantId: t, clave: '2027-1' } } });
  if (!periodo) {
    const iso = (dias: number) => new Date(ahora.getTime() + dias * DIA).toISOString();
    await oferta.crearPeriodo(t, {
      nombre: 'Primavera 2027', clave: '2027-1', inicia: iso(20), termina: iso(140),
      inscripcionAbre: iso(-2), inscripcionCierra: iso(5), altasBajasCierra: iso(10), creditosMax: 20,
    });
    periodo = await prisma.periodoLectivo.findUniqueOrThrow({ where: { tenantId_clave: { tenantId: t, clave: '2027-1' } } });
  }
  const periodoId = periodo.id;

  // Cuentas sin contraseña usable: solo dan nombre a las secciones.
  const maestro = async (email: string, nombre: string) =>
    (
      await prisma.usuario.upsert({
        where: { email },
        update: {},
        create: { email, nombre, rol: 'DOCENTE', tenantId: t, passwordHash: await bcrypt.hash(randomBytes(24).toString('base64url'), 10) },
      })
    ).id;
  const maestros = [
    await maestro('docente@universidad-demo.test', 'Mtra. Carmen Ochoa'),
    await maestro('docente2@universidad-demo.test', 'Mtro. Raúl Ibarra'),
  ];
  const existentes = new Set((await prisma.curso.findMany({ where: { tenantId: t, periodoId }, select: { nrc: true } })).map((c) => c.nrc));
  for (const [m, nrc, cupoMax, horario, quien] of SECCIONES) {
    if (!existentes.has(nrc)) await oferta.crearSeccion(t, periodoId, { materiaId: M[m], nrc, cupoMax, docenteUsuarioId: maestros[quien], horario });
  }
  await oferta.avanzar(t, periodoId, 'APROBADA');
  await oferta.avanzar(t, periodoId, 'PUBLICADA');

  // ── 24 alumnos (14 de ISC, 10 de ADM) ──
  let primerAlumno = '';
  for (let i = 0; i < 24; i++) {
    const carrera = i < 14 ? 'ISC' : 'ADM';
    const hctPersonId = `uni-demo-${String(i).padStart(2, '0')}`;
    const nombre = `Alumno ${carrera} ${String(i).padStart(2, '0')}`;
    const persona = await prisma.persona.upsert({
      where: { tenantId_hctPersonId: { tenantId: t, hctPersonId } }, update: {},
      create: { tenantId: t, hctPersonId, nombre, tipo: 'ALUMNO' },
    });
    let alumno = await prisma.alumno.findUnique({ where: { personaId: persona.id } });
    if (!alumno) {
      const familia = await prisma.familia.create({ data: { tenantId: t, nombre: `Familia ${nombre}` } });
      alumno = await prisma.alumno.create({
        data: { tenantId: t, personaId: persona.id, familiaId: familia.id, nivel: 'UNIVERSIDAD', planEstudiosId: carrera === 'ISC' ? planIsc : planAdm },
      });
    }
    if (i === 0) primerAlumno = alumno.id;
  }

  // ── Citas: solo a quien no tiene; el primer turno abre desde que abre la inscripción ──
  await citas.enLote(t, periodoId, { minutosPorTurno: 60, alumnosPorTurno: 8, desde: periodo.inscripcionAbre.toISOString(), confirmar: true });

  // ── Cuentas (solo con SEED_ADMIN_PASSWORD) ──
  const password = process.env.SEED_ADMIN_PASSWORD?.trim() ?? '';
  let cuentas = 'sin cuentas (define SEED_ADMIN_PASSWORD para crearlas)';
  if (password.length >= 12) {
    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.usuario.upsert({
      where: { email: 'direccion@universidad-demo.test' }, update: { passwordHash },
      create: { email: 'direccion@universidad-demo.test', nombre: 'Dirección de la Universidad Demo', rol: 'ADMIN', tenantId: t, passwordHash },
    });
    await prisma.usuario.upsert({
      where: { email: 'alumno@universidad-demo.test' }, update: { passwordHash },
      create: { email: 'alumno@universidad-demo.test', nombre: 'Alumno ISC 00', rol: 'ALUMNO', tenantId: t, alumnoId: primerAlumno, passwordHash },
    });
    cuentas = 'direccion@universidad-demo.test y alumno@universidad-demo.test (contraseña: SEED_ADMIN_PASSWORD)';
  }

  const [secciones, alumnos, conCita] = await Promise.all([
    prisma.curso.count({ where: { tenantId: t, periodoId } }),
    prisma.alumno.count({ where: { tenantId: t } }),
    prisma.citaInscripcion.count({ where: { periodoId } }),
  ]);
  console.log(`Universidad Demo (${t}): ${secciones} secciones, ${alumnos} alumnos, ${conCita} con cita. Cuentas: ${cuentas}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
