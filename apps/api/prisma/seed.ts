/**
 * Seed idempotente: tenant, admin, familia (tutor + primaria + preescolar),
 * docente, curso/tarea LMS, cargo PENDIENTE y evento de calendario.
 *
 * La contraseña sale de SEED_ADMIN_PASSWORD. Si no la defines usa una de
 * ejemplo y lo grita — no queremos un `admin/admin` silencioso en producción.
 * No persiste photoData ni plantillas biométricas.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const SLUG = 'acceso-escuelas';
const EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@acceso-escuelas.mx';
const EMAIL_TUTOR = 'tutor@acceso-escuelas.mx';
const EMAIL_DOCENTE = 'docente@acceso-escuelas.mx';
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
  const passwordHash = await bcrypt.hash(password, 10);

  const usuario = await prisma.usuario.upsert({
    where: { email: EMAIL },
    update: {},
    create: {
      email: EMAIL,
      nombre: 'Administrador',
      passwordHash,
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
  const aviso = await prisma.avisoPrivacidad.upsert({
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

  // --- Familia demo (portal tutor) ---
  const familia = await prisma.familia.upsert({
    where: { id: 'seed-familia-demo' },
    update: { nombre: 'Familia Demo' },
    create: {
      id: 'seed-familia-demo',
      tenantId: tenant.id,
      nombre: 'Familia Demo',
    },
  });

  const tutor = await prisma.tutor.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: EMAIL_TUTOR } },
    update: { nombre: 'Tutor Demo', familiaId: familia.id },
    create: {
      tenantId: tenant.id,
      familiaId: familia.id,
      nombre: 'Tutor Demo',
      email: EMAIL_TUTOR,
      telefono: '5550000000',
    },
  });

  const personaAlumno = await prisma.persona.upsert({
    where: { tenantId_hctPersonId: { tenantId: tenant.id, hctPersonId: 'seed-alumno-primaria' } },
    update: { nombre: 'Alumno Demo Primaria' },
    create: {
      tenantId: tenant.id,
      hctPersonId: 'seed-alumno-primaria',
      nombre: 'Alumno Demo Primaria',
      tipo: 'ALUMNO',
    },
  });

  let alumno = await prisma.alumno.findUnique({ where: { personaId: personaAlumno.id } });
  if (!alumno) {
    alumno = await prisma.alumno.create({
      data: {
        tenantId: tenant.id,
        personaId: personaAlumno.id,
        familiaId: familia.id,
        grupoId: grupo.id,
        nivel: 'PRIMARIA',
      },
    });
  } else {
    alumno = await prisma.alumno.update({
      where: { id: alumno.id },
      data: { familiaId: familia.id, grupoId: grupo.id, nivel: 'PRIMARIA', activo: true },
    });
  }

  await prisma.relacionTutorAlumno.upsert({
    where: { tutorId_alumnoId: { tutorId: tutor.id, alumnoId: alumno.id } },
    update: { parentesco: 'madre/padre', puedeConsentir: true },
    create: {
      tutorId: tutor.id,
      alumnoId: alumno.id,
      parentesco: 'madre/padre',
      puedeConsentir: true,
    },
  });

  await prisma.usuario.upsert({
    where: { email: EMAIL_TUTOR },
    update: {
      nombre: 'Tutor Demo',
      rol: 'TUTOR',
      tenantId: tenant.id,
      tutorId: tutor.id,
      activo: true,
    },
    create: {
      email: EMAIL_TUTOR,
      nombre: 'Tutor Demo',
      passwordHash,
      rol: 'TUTOR',
      tenantId: tenant.id,
      tutorId: tutor.id,
    },
  });

  const usuarioDocente = await prisma.usuario.upsert({
    where: { email: EMAIL_DOCENTE },
    update: { nombre: 'Docente Demo', rol: 'DOCENTE', tenantId: tenant.id, activo: true },
    create: {
      email: EMAIL_DOCENTE,
      nombre: 'Docente Demo',
      passwordHash,
      rol: 'DOCENTE',
      tenantId: tenant.id,
    },
  });

  // --- Preescolar (misma familia; credencial alterna / QR) ---
  const grupoPreescolar = await prisma.grupoEscolar.upsert({
    where: { cicloId_nombre: { cicloId: ciclo.id, nombre: 'Maternal A' } },
    update: { nivel: 'PREESCOLAR' },
    create: {
      tenantId: tenant.id,
      cicloId: ciclo.id,
      nombre: 'Maternal A',
      nivel: 'PREESCOLAR',
    },
  });

  const personaPreescolar = await prisma.persona.upsert({
    where: { tenantId_hctPersonId: { tenantId: tenant.id, hctPersonId: 'seed-preescolar-1' } },
    update: { nombre: 'Alumno Demo Preescolar' },
    create: {
      tenantId: tenant.id,
      hctPersonId: 'seed-preescolar-1',
      nombre: 'Alumno Demo Preescolar',
      tipo: 'ALUMNO',
    },
  });

  let alumnoPreescolar = await prisma.alumno.findUnique({
    where: { personaId: personaPreescolar.id },
  });
  if (!alumnoPreescolar) {
    alumnoPreescolar = await prisma.alumno.create({
      data: {
        tenantId: tenant.id,
        personaId: personaPreescolar.id,
        familiaId: familia.id,
        grupoId: grupoPreescolar.id,
        nivel: 'PREESCOLAR',
        credencialAlterna: true,
      },
    });
  } else {
    alumnoPreescolar = await prisma.alumno.update({
      where: { id: alumnoPreescolar.id },
      data: {
        familiaId: familia.id,
        grupoId: grupoPreescolar.id,
        nivel: 'PREESCOLAR',
        credencialAlterna: true,
        activo: true,
      },
    });
  }

  await prisma.relacionTutorAlumno.upsert({
    where: { tutorId_alumnoId: { tutorId: tutor.id, alumnoId: alumnoPreescolar.id } },
    update: { parentesco: 'madre/padre', puedeConsentir: true },
    create: {
      tutorId: tutor.id,
      alumnoId: alumnoPreescolar.id,
      parentesco: 'madre/padre',
      puedeConsentir: true,
    },
  });

  // --- LMS demo: curso + tarea ---
  const curso = await prisma.curso.upsert({
    where: { id: 'seed-curso-matematicas-1o' },
    update: {
      nombre: 'Matemáticas 1o',
      grupoId: grupo.id,
      docenteUsuarioId: usuarioDocente.id,
    },
    create: {
      id: 'seed-curso-matematicas-1o',
      tenantId: tenant.id,
      grupoId: grupo.id,
      nombre: 'Matemáticas 1o',
      docenteUsuarioId: usuarioDocente.id,
    },
  });

  await prisma.tarea.upsert({
    where: { id: 'seed-tarea-matematicas-1' },
    update: {
      cursoId: curso.id,
      titulo: 'Suma hasta 20',
      descripcion: 'Resuelve las sumas del cuadernillo (páginas 1–3).',
      venceEn: new Date('2026-09-15T23:59:00'),
    },
    create: {
      id: 'seed-tarea-matematicas-1',
      cursoId: curso.id,
      titulo: 'Suma hasta 20',
      descripcion: 'Resuelve las sumas del cuadernillo (páginas 1–3).',
      venceEn: new Date('2026-09-15T23:59:00'),
    },
  });

  // --- Cobro: cargo pendiente del alumno de primaria (quienPaga FAMILIA) ---
  await prisma.cargoPlataforma.upsert({
    where: { alumnoId_cicloId: { alumnoId: alumno.id, cicloId: ciclo.id } },
    update: {
      quienPaga: 'FAMILIA',
      montoCentavos: 30000,
      moneda: 'MXN',
      estado: 'PENDIENTE',
      pagadoEn: null,
      motivoCondonacion: null,
      condonadoEn: null,
      condonadoPorId: null,
    },
    create: {
      tenantId: tenant.id,
      alumnoId: alumno.id,
      cicloId: ciclo.id,
      quienPaga: 'FAMILIA',
      montoCentavos: 30000,
      moneda: 'MXN',
      estado: 'PENDIENTE',
    },
  });

  // --- Calendario ---
  await prisma.eventoCalendario.upsert({
    where: { id: 'seed-evento-calendario-1' },
    update: {
      titulo: 'Junta de padres 1o Primaria',
      cursoId: curso.id,
      inicia: new Date('2026-09-20T18:00:00'),
      termina: new Date('2026-09-20T19:30:00'),
    },
    create: {
      id: 'seed-evento-calendario-1',
      tenantId: tenant.id,
      cursoId: curso.id,
      titulo: 'Junta de padres 1o Primaria',
      inicia: new Date('2026-09-20T18:00:00'),
      termina: new Date('2026-09-20T19:30:00'),
    },
  });

  // --- Consentimiento facial OTORGADO (primaria) — walkthrough Acceso sin HCT ---
  const consentimientoExistente = await prisma.consentimiento.findFirst({
    where: {
      tenantId: tenant.id,
      alumnoId: alumno.id,
      proposito: 'FACIAL_BIOMETRICO',
      estado: 'OTORGADO',
    },
  });
  if (!consentimientoExistente) {
    await prisma.consentimiento.create({
      data: {
        tenantId: tenant.id,
        alumnoId: alumno.id,
        tutorId: tutor.id,
        avisoId: aviso.id,
        avisoHash: aviso.hash,
        proposito: 'FACIAL_BIOMETRICO',
        medio: 'PORTAL_TUTOR',
        estado: 'OTORGADO',
      },
    });
  }
  await prisma.persona.update({
    where: { id: personaAlumno.id },
    data: { consintioBiometricos: true, consintioBiometricosEn: new Date() },
  });

  // --- Sitio/puertas locales (sin sync HCT) para sentido + proyección ---
  const sitio = await prisma.sitio.upsert({
    where: { tenantId_hctAreaId: { tenantId: tenant.id, hctAreaId: 'seed-area-demo' } },
    update: { nombre: 'Plantel demo' },
    create: {
      tenantId: tenant.id,
      hctAreaId: 'seed-area-demo',
      nombre: 'Plantel demo',
    },
  });
  const puertaEntrada = await prisma.puerta.upsert({
    where: { sitioId_hctResourceId: { sitioId: sitio.id, hctResourceId: 'seed-door-in' } },
    update: { nombre: 'Torniquete entrada', sentido: 'ENTRADA' },
    create: {
      sitioId: sitio.id,
      hctResourceId: 'seed-door-in',
      nombre: 'Torniquete entrada',
      sentido: 'ENTRADA',
    },
  });
  await prisma.puerta.upsert({
    where: { sitioId_hctResourceId: { sitioId: sitio.id, hctResourceId: 'seed-door-out' } },
    update: { nombre: 'Torniquete salida', sentido: 'SALIDA' },
    create: {
      sitioId: sitio.id,
      hctResourceId: 'seed-door-out',
      nombre: 'Torniquete salida',
      sentido: 'SALIDA',
    },
  });

  const hoyManana = new Date();
  hoyManana.setHours(7, 45, 0, 0);
  await prisma.eventoAcceso.upsert({
    where: { hctEventId: 'seed-evento-entrada-primaria' },
    update: {
      ocurrioEn: hoyManana,
      personaId: personaAlumno.id,
      puertaId: puertaEntrada.id,
      personaNombre: personaAlumno.nombre,
      puertaNombre: puertaEntrada.nombre,
      exitoso: true,
    },
    create: {
      hctEventId: 'seed-evento-entrada-primaria',
      ocurrioEn: hoyManana,
      tipo: 1,
      exitoso: true,
      personaId: personaAlumno.id,
      puertaId: puertaEntrada.id,
      personaNombre: personaAlumno.nombre,
      puertaNombre: puertaEntrada.nombre,
    },
  });

  // Nivel local demo (espejo; sin pegar HCT) + asignación placeholder
  await prisma.nivelAccesoLocal.upsert({
    where: {
      tenantId_hctAccessLevelId: {
        tenantId: tenant.id,
        hctAccessLevelId: 'seed-al-plantel',
      },
    },
    update: { nombre: 'Plantel completo (demo)' },
    create: {
      tenantId: tenant.id,
      hctAccessLevelId: 'seed-al-plantel',
      nombre: 'Plantel completo (demo)',
    },
  });

  await prisma.notificacion.upsert({
    where: { id: 'seed-notif-aviso-tutor' },
    update: {
      titulo: 'Bienvenida al portal familia',
      cuerpo:
        'Revisa consentimiento facial, avisos de acceso y el cargo anual de $300 MXN. Este aviso es INAPP (sin WhatsApp).',
      leidaEn: null,
    },
    create: {
      id: 'seed-notif-aviso-tutor',
      tenantId: tenant.id,
      tutorId: tutor.id,
      canal: 'INAPP',
      tipo: 'CONSENTIMIENTO',
      titulo: 'Bienvenida al portal familia',
      cuerpo:
        'Revisa consentimiento facial, avisos de acceso y el cargo anual de $300 MXN. Este aviso es INAPP (sin WhatsApp).',
      enviadaEn: new Date(),
    },
  });

  // Consentimientos LMS + comunicaciones (primaria) para chips del portal
  for (const proposito of ['LMS', 'COMUNICACIONES'] as const) {
    const ya = await prisma.consentimiento.findFirst({
      where: {
        tenantId: tenant.id,
        alumnoId: alumno.id,
        proposito,
        estado: 'OTORGADO',
      },
    });
    if (!ya) {
      await prisma.consentimiento.create({
        data: {
          tenantId: tenant.id,
          alumnoId: alumno.id,
          tutorId: tutor.id,
          avisoId: aviso.id,
          avisoHash: aviso.hash,
          proposito,
          medio: 'PORTAL_TUTOR',
          estado: 'OTORGADO',
        },
      });
    }
  }

  // RECEPCION demo + visita PROGRAMADA local (sin HCT)
  await prisma.usuario.upsert({
    where: { email: 'recepcion@acceso-escuelas.mx' },
    update: {
      nombre: 'Recepción Demo',
      rol: 'RECEPCION',
      tenantId: tenant.id,
      activo: true,
    },
    create: {
      email: 'recepcion@acceso-escuelas.mx',
      nombre: 'Recepción Demo',
      passwordHash,
      rol: 'RECEPCION',
      tenantId: tenant.id,
    },
  });

  await prisma.usuario.upsert({
    where: { email: 'director@acceso-escuelas.mx' },
    update: {
      nombre: 'Director Demo',
      rol: 'DIRECTOR',
      tenantId: tenant.id,
      activo: true,
    },
    create: {
      email: 'director@acceso-escuelas.mx',
      nombre: 'Director Demo',
      passwordHash,
      rol: 'DIRECTOR',
      tenantId: tenant.id,
    },
  });

  const desdeVisita = new Date();
  desdeVisita.setHours(desdeVisita.getHours() + 1);
  const hastaVisita = new Date(desdeVisita);
  hastaVisita.setHours(hastaVisita.getHours() + 3);
  await prisma.visita.upsert({
    where: { id: 'seed-visita-programada' },
    update: {
      nombre: 'Visitante Demo',
      estado: 'PROGRAMADA',
      desde: desdeVisita,
      hasta: hastaVisita,
      aperturas: 4,
      hctTempAuthId: null,
      respaldoPin: null,
    },
    create: {
      id: 'seed-visita-programada',
      tenantId: tenant.id,
      nombre: 'Visitante Demo',
      telefono: '5551112233',
      desde: desdeVisita,
      hasta: hastaVisita,
      aperturas: 4,
      estado: 'PROGRAMADA',
    },
  });

  const passwordDemo =
    password === PASSWORD_EJEMPLO ? PASSWORD_EJEMPLO : '<SEED_ADMIN_PASSWORD>';

  console.log(`Ciclo ${ciclo.nombre} · grupos: ${grupo.nombre}, ${grupoPreescolar.nombre}`);
  console.log(
    `Familia demo: ${familia.nombre} · ${personaAlumno.nombre} + ${personaPreescolar.nombre} (credencialAlterna)`,
  );
  console.log(`Curso ${curso.nombre} · docente ${usuarioDocente.email}`);
  console.log(`Cargo PENDIENTE $300.00 MXN (FAMILIA) · alumno primaria`);
  console.log(
    `Consentimiento FACIAL+LMS+COMUNICACIONES (primaria) · sitio/puertas · evento entrada · aviso INAPP · visita PROGRAMADA · recepcion@`,
  );
  console.log('');
  console.log('=== Credenciales demo ===');
  console.log(`  ADMIN     ${EMAIL} / ${passwordDemo}`);
  console.log(`  DIRECTOR  director@acceso-escuelas.mx / ${passwordDemo}`);
  console.log(`  TUTOR     ${EMAIL_TUTOR} / ${passwordDemo}`);
  console.log(`  DOCENTE   ${EMAIL_DOCENTE} / ${passwordDemo}`);
  console.log(`  RECEPCION recepcion@acceso-escuelas.mx / ${passwordDemo}`);
  console.log('');
  console.log('Probar el login:');
  console.log(
    `  curl -X POST http://localhost:3001/api/auth/login -H "Content-Type: application/json" ` +
      `-d '{"email":"${EMAIL}","password":"${passwordDemo}"}'`,
  );
  console.log(
    `  curl -X POST http://localhost:3001/api/auth/login -H "Content-Type: application/json" ` +
      `-d '{"email":"${EMAIL_TUTOR}","password":"${passwordDemo}"}'`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
