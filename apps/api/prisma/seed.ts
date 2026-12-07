/**
 * Seed idempotente en dos capas.
 *
 * La primera es la de siempre: tenant, admin, la familia demo (tutor +
 * primaria + preescolar), docente, curso, cargo y evento de calendario. Son
 * las cuentas con las que se entra a la demo y NO se tocan — están escritas
 * en el runbook y en más de un guion de prueba.
 *
 * La segunda la agrega `seed-escala.ts`: 200 alumnos, 90 días de accesos,
 * cobranza en los cuatro estados, aula completa y ARCO en distintos puntos
 * del reloj. Sin ella cualquier tabla se ve vacía y quien diseña pantallas
 * diseña contra datos que mienten.
 *
 * La contraseña sale de SEED_ADMIN_PASSWORD. Si no la defines usa una de
 * ejemplo y lo grita — no queremos un `admin/admin` silencioso en producción.
 * No persiste photoData ni plantillas biométricas.
 */
import { PrismaClient, type NivelEscolar } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { JORNADA_POR_OMISION } from '../src/escuela/jornada.dominio';
import { sembrarEscala } from './seed-escala';

/**
 * La jornada del colegio demo. Sale de `JORNADA_POR_OMISION` para que el dato
 * sembrado y el valor de fábrica del servidor no se puedan desincronizar: si
 * mañana se cambia el horario de fábrica, el seed lo sigue solo.
 */
const JORNADA_DEMO = JORNADA_POR_OMISION;

const prisma = new PrismaClient();

const SLUG = 'acceso-escuelas';
const EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@acceso-escuelas.mx';
const EMAIL_TUTOR = 'tutor@acceso-escuelas.mx';
const EMAIL_DOCENTE = 'docente@acceso-escuelas.mx';

/**
 * Marca de ejemplo. El logo va como data URI a propósito: es la prueba de que
 * un colegio puede traer el suyo sin que montemos almacenamiento de archivos.
 * Se pinta con <img>, nunca incrustando el SVG en el DOM.
 */
const MARCA_DEMO = {
  color: '#1b4d3e',
  nombreCorto: 'Xicoténcatl',
  logo:
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Escudo del colegio">' +
        '<rect width="64" height="64" rx="12" fill="#1b4d3e"/>' +
        '<path d="M32 14 L46 22 V34 C46 43 39 49 32 51 C25 49 18 43 18 34 V22 Z" fill="#f4f1e8"/>' +
        '<text x="32" y="40" font-family="Georgia,serif" font-size="20" font-weight="700" ' +
        'text-anchor="middle" fill="#1b4d3e">X</text>' +
        '</svg>',
    ),
} as const;

async function main() {
  // La marca se siembra como ejemplo de white-label: la interfaz debe poder
  // pintarse con los colores del colegio desde el primer arranque. `update`
  // solo rellena lo que esté vacío, para no pisar la marca de un cliente que
  // ya la configuró y luego vuelve a correr el seed.
  const tenant = await prisma.tenant.upsert({
    where: { slug: SLUG },
    update: {},
    create: {
      slug: SLUG,
      nombre: SLUG,
      marcaColorPrimario: MARCA_DEMO.color,
      marcaLogoUrl: MARCA_DEMO.logo,
      marcaNombreCorto: MARCA_DEMO.nombreCorto,
    },
  });
  if (!tenant.marcaColorPrimario && !tenant.marcaLogoUrl && !tenant.marcaNombreCorto) {
    await prisma.tenant.update({
      where: { id: tenant.id },
      data: {
        marcaColorPrimario: MARCA_DEMO.color,
        marcaLogoUrl: MARCA_DEMO.logo,
        marcaNombreCorto: MARCA_DEMO.nombreCorto,
      },
    });
  }
  console.log(`Tenant listo: ${tenant.slug} (${tenant.id})`);

  // La jornada por nivel: la política de puntualidad del plantel. Se siembra
  // con `create` y sin `update` a propósito — si un colegio ya movió su hora
  // de entrada, volver a correr el seed no se la puede pisar. El anti-passback
  // lógico nace apagado: el torniquete ya trae el suyo.
  for (const [nivel, horas] of Object.entries(JORNADA_DEMO)) {
    await prisma.jornadaEscolar.upsert({
      where: {
        tenantId_nivel: { tenantId: tenant.id, nivel: nivel as NivelEscolar },
      },
      update: {},
      create: { tenantId: tenant.id, nivel: nivel as NivelEscolar, ...horas },
    });
  }
  console.log(
    'Jornada sembrada: ' +
      Object.entries(JORNADA_DEMO)
        .map(([n, h]) => `${n} ${h.entradaDesde}-${h.entradaHasta}`)
        .join(' · '),
  );

  const password = process.env.SEED_ADMIN_PASSWORD?.trim() ?? '';
  if (password.length < 12) {
    // Estas cuentas abren puertas: no hay contraseña por omisión.
    throw new Error('Define SEED_ADMIN_PASSWORD (12 caracteres o más).');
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

  // Quién da el curso demo. Es UNA fila y sin ella la cuenta con la que se
  // entra a la demo —docente@acceso-escuelas.mx— ve cero grupos y cero
  // alumnos: `alcanceDe()` resuelve el alcance de un DOCENTE contra
  // `DocenteCurso` y no tiene respaldo al campo `Curso.docenteUsuarioId`, que
  // se queda puesto solo como testigo de la migración.
  await prisma.docenteCurso.upsert({
    where: { id: 'seed-docentecurso-matematicas-1o' },
    update: {
      cursoId: curso.id,
      usuarioId: usuarioDocente.id,
      papel: 'TITULAR',
      hasta: null,
    },
    create: {
      id: 'seed-docentecurso-matematicas-1o',
      tenantId: tenant.id,
      cursoId: curso.id,
      usuarioId: usuarioDocente.id,
      papel: 'TITULAR',
      // Desde que empezó el ciclo, no desde ahora: con `now()` cualquier
      // consulta con fecha anterior lo vería como que no daba el curso.
      desde: ciclo.inicia,
      hasta: null,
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
  const puertaSalida = await prisma.puerta.upsert({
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

  const directorDemo = await prisma.usuario.upsert({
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
  // Una dirección ve solo su nivel o carrera (decisión de Adam, 05-12-2026, a) y sin
  // asignación no ve nada. La demo base es la dirección general del colegio de demostración:
  // coordina los cinco niveles. (En un plantel real, administración asigna nivel o carrera
  // a cada dirección con `POST tenants/:id/alcances`.)
  for (const nivel of ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'] as const) {
    await prisma.asignacionDeAlcance.upsert({
      where: { id: `seed-alc-director-${nivel.toLowerCase()}` },
      update: {},
      create: {
        id: `seed-alc-director-${nivel.toLowerCase()}`,
        tenantId: tenant.id,
        usuarioId: directorDemo.id,
        papel: 'COORDINADOR_NIVEL',
        nivel,
      },
    });
  }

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

  // --- Avisos sin leer para el tutor demo ---
  // El badge del portal familia necesita algo que contar, y cada aviso es de
  // un tipo distinto para que la lista no se vea como cinco copias.
  const avisosTutor: Array<{
    id: string;
    tipo: 'ENTRADA' | 'SALIDA' | 'TAREA' | 'COBRO' | 'CONSENTIMIENTO';
    titulo: string;
    cuerpo: string;
    haceHoras: number;
  }> = [
    {
      id: 'seed-notif-entrada',
      tipo: 'ENTRADA',
      titulo: 'Entrada al plantel',
      cuerpo: 'Tu hijo/a Alumno Demo Primaria registró un acceso a las 07:45.',
      haceHoras: 6,
    },
    {
      id: 'seed-notif-tarea',
      tipo: 'TAREA',
      titulo: 'Nueva tarea en Matemáticas 1o',
      cuerpo: 'Se publicó «Suma hasta 20». Vence el 15 de septiembre.',
      haceHoras: 26,
    },
    {
      id: 'seed-notif-cobro',
      tipo: 'COBRO',
      titulo: 'Cargo anual pendiente',
      cuerpo: 'Queda pendiente el cargo de $300.00 MXN del ciclo 2026-2027.',
      haceHoras: 50,
    },
    {
      id: 'seed-notif-salida',
      tipo: 'SALIDA',
      titulo: 'Salida del plantel',
      cuerpo: 'Tu hijo/a Alumno Demo Primaria registró una salida a las 14:12.',
      haceHoras: 30,
    },
  ];
  let sinLeer = 0;
  for (const a of avisosTutor) {
    const creadoEn = new Date(Date.now() - a.haceHoras * 3_600_000);
    await prisma.notificacion.upsert({
      where: { id: a.id },
      update: { titulo: a.titulo, cuerpo: a.cuerpo, leidaEn: null },
      create: {
        id: a.id,
        tenantId: tenant.id,
        tutorId: tutor.id,
        canal: 'INAPP',
        tipo: a.tipo,
        titulo: a.titulo,
        cuerpo: a.cuerpo,
        enviadaEn: creadoEn,
        creadoEn,
      },
    });
    sinLeer++;
  }
  // El de bienvenida también queda sin leer (arriba se fuerza leidaEn: null).
  sinLeer++;

  // --- Sembrado a escala: el plantel completo ---
  const escala = await sembrarEscala(prisma, {
    tenantId: tenant.id,
    cicloId: ciclo.id,
    avisoId: aviso.id,
    avisoHash: aviso.hash,
    sitioId: sitio.id,
    puertaEntradaId: puertaEntrada.id,
    puertaSalidaId: puertaSalida.id,
    passwordHash,
    // Los dos hijos de la familia demo entran al sembrado para que el portal
    // del tutor tenga asistencia y boletas propias, no un expediente vacío
    // rodeado de 200 alumnos con datos.
    alumnosDemo: [
      {
        id: alumno.id,
        personaId: personaAlumno.id,
        nombre: personaAlumno.nombre,
        nivel: 'PRIMARIA',
        grupoNombre: grupo.nombre,
      },
      {
        id: alumnoPreescolar.id,
        personaId: personaPreescolar.id,
        nombre: personaPreescolar.nombre,
        nivel: 'PREESCOLAR',
        grupoNombre: grupoPreescolar.nombre,
      },
    ],
  });

  const passwordDemo = '<SEED_ADMIN_PASSWORD>';

  console.log(`Ciclo ${ciclo.nombre} · grupos: ${grupo.nombre}, ${grupoPreescolar.nombre}`);
  console.log(
    `Familia demo: ${familia.nombre} · ${personaAlumno.nombre} + ${personaPreescolar.nombre} (credencialAlterna)`,
  );
  console.log(`Curso ${curso.nombre} · docente ${usuarioDocente.email}`);
  console.log(`Cargo PENDIENTE $300.00 MXN (FAMILIA) · alumno primaria`);
  console.log(
    `Consentimiento FACIAL+LMS+COMUNICACIONES (primaria) · sitio/puertas · evento entrada · visita PROGRAMADA · recepcion@`,
  );

  const fila = (etiqueta: string, valor: number | string) =>
    console.log(`  ${etiqueta.padEnd(34, '.')} ${valor}`);

  console.log('');
  console.log('=== Sembrado a escala (prefijo sd-) ===');
  fila('grupos', escala.grupos);
  fila('alumnos', escala.alumnos);
  fila('familias / tutores', `${escala.familias} / ${escala.tutores}`);
  fila('consentimientos', escala.consentimientos);
  fila('cargos / intentos de pago', `${escala.cargos} / ${escala.intentosPago}`);
  fila('cursos / tareas / entregas', `${escala.cursos} / ${escala.tareas} / ${escala.entregas}`);
  fila('calificaciones / boletas', `${escala.calificaciones} / ${escala.boletas}`);
  fila('materias (cursos enlazados)', `${escala.materias} (${escala.cursosConMateria})`);
  fila('periodos · suma de pesos', `${escala.periodos} · ${escala.pesoTotal}`);
  fila(
    'asignaciones docente (vigentes)',
    `${escala.asignacionesDocente} (${escala.asignacionesVigentes})`,
  );
  fila('días no laborables del ciclo', escala.diasNoLaborables);
  fila('días hábiles sembrados', escala.diasHabiles);
  fila('eventos de acceso', escala.eventos);
  fila('marcajes de asistencia', escala.marcajes);
  fila('solicitudes ARCO', escala.arco);
  fila('puertas extra (salud mixta)', escala.puertasNuevas);
  fila('avisos sin leer del tutor demo', sinLeer);
  fila('marca del plantel', `${MARCA_DEMO.nombreCorto} ${MARCA_DEMO.color}`);
  console.log('');
  console.log('=== Credenciales demo ===');
  console.log(`  ADMIN     ${EMAIL} / ${passwordDemo}`);
  console.log(`  DIRECTOR  director@acceso-escuelas.mx / ${passwordDemo}`);
  console.log(`  TUTOR     ${EMAIL_TUTOR} / ${passwordDemo}`);
  console.log(`  DOCENTE   ${EMAIL_DOCENTE} / ${passwordDemo}`);
  console.log(`  RECEPCION recepcion@acceso-escuelas.mx / ${passwordDemo}`);
  console.log('');
  console.log('=== Dónde comprobar los papeles de docente ===');
  console.log('  (mismo password que las demás cuentas demo)');
  console.log(`  AUXILIAR en curso ajeno .......... ${escala.cuentasDeMuestra.auxiliar}`);
  console.log(`  SUPLENTE vigente, con fin puesto . ${escala.cuentasDeMuestra.suplenteVigente}`);
  console.log(
    `  SUPLENCIA VENCIDA (ya no lo ve) .. ${escala.cuentasDeMuestra.suplenteVencida}`,
  );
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
  // Bloque 3: la regla de grupo fijo para lo sembrado directo en Prisma (cada alumno activo, en las clases de su grupo).
  await prisma.$executeRawUnsafe(`INSERT INTO "InscripcionSeccion" ("id", "tenantId", "alumnoId", "cursoId", "origen", "estado", "inscritoEn", "actualizadoEn") SELECT 'ins_' || replace(gen_random_uuid()::text, '-', ''), a."tenantId", a."id", c."id", 'GRUPO', 'INSCRITO', now(), now() FROM "Alumno" a JOIN "Curso" c ON c."grupoId" = a."grupoId" AND c."tenantId" = a."tenantId" WHERE a."activo" = true ON CONFLICT ("alumnoId", "cursoId") DO NOTHING`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
