import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { puedeVerMotivoDeJustificante, type NivelEscolar } from '@escuela/dominio';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import { ConsentimientoService } from './consentimiento.service';
import { alcanceDeLaDireccion, exigirAlumnoEnAlcance } from './alcance-direccion';
import { vistaDeContactos } from './dominio/padron-visible';
import { DocentesService } from './docentes.service';
import { PortalFamiliaService } from './portal-familia.service';
import {
  acumularAlumno,
  diasHabilesDe,
  modaDeFaltas,
  type AlumnoParaAcumular,
  type DiaNoLaborableRef,
} from './dominio/acumulado';
import { esAprobatoria, promedioDePeriodo } from './dominio/boleta';
import type { Veredicto } from './dominio/consentimiento';
import { fechaEnZona, hoyEnZona, inicioDelDiaEnZona, zonaEscolar } from './dominio/zona-escolar';
import { cursosDe } from './inscripcion-seccion';
import { dondeCicloVigente, ORDEN_CICLO_VIGENTE } from './ciclo-vigente';

/* ══════════════════════════════════════════════════════════════════════════
   EL EXPEDIENTE DEL ALUMNO

   ── Por qué existe ──

   Del alumno había trozos: `/alumnos/:id/calificaciones`, `/boletas`,
   `/consentimiento-facial`, `/qr`, `/ciclos/:c/alumnos/:a/promedios`. Nadie
   los juntaba, así que la pregunta que una directora hace todos los días
   —«cuéntame de este niño»— se contestaba abriendo cinco pantallas y sumando
   con la cabeza. Y ninguno de esos trozos contestaba «¿debe dinero?» ni
   «¿entregó la tarea?».

   Un endpoint, no ocho: `GET /tenants/:t/alumnos/:a/expediente`.

   ── Presupuesto de consultas ──

   Quince, y ninguna dentro de un bucle sobre alumnos. Es el patrón de
   `acumulado.service.ts`, que ya evitó aquí un N+1 de mil consultas: los
   compañeros de grupo —que hacen falta para saber qué es «lo normal en su
   salón»— entran en las MISMAS consultas de marcajes y justificantes,
   filtrando por `grupoId`, no una consulta por cabeza.

   ── Qué NO devuelve, y no es un olvido ──

   · **La CURP.** Es dato personal del menor y no se exporta sin ARCO
     (`schema.prisma`, `Alumno.curp`). Un expediente que se abre por URL no es
     el sitio para sacarla.
   · **Nada biométrico.** Ni `photoData` ni plantilla ni la foto (ADR-0005).
     Del rostro solo consta si hay autorización y qué la bloquea.
   · **`hctPersonId`.** Es el identificador del alumno en el sistema del
     fabricante del torniquete. No le dice nada a nadie que lea esta pantalla.
   ══════════════════════════════════════════════════════════════════════════ */

/** Hasta dónde llega quien pregunta. Lo decide el rol, no la pantalla. */
export type AlcanceDelExpediente = 'PLANTEL' | 'MIS_GRUPOS' | 'MIS_HIJOS';

const ROLES_PLANTEL = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

/**
 * Cuántas tareas viajan con el expediente.
 *
 * Los contadores se calculan sobre TODAS; la lista se corta porque un grupo de
 * secundaria acumula ocho materias por trimestre y nadie lee ochenta filas en
 * un teléfono. El corte se dice en la respuesta (`tareas.listadas`) para que la
 * pantalla no insinúe que están todas.
 */
export const TAREAS_EN_EL_EXPEDIENTE = 40;

export interface TutorDelExpediente {
  id: string;
  nombre: string;
  /** `null` para quien no ve el correo de los tutores (prefectura; 05-12-2026, b). */
  email: string | null;
  telefono: string | null;
  parentesco: string;
  /** Solo quien puede firmar por el menor (patria potestad o tutela legal). */
  puedeConsentir: boolean;
}

export interface MateriaDelPeriodo {
  cursoId: string;
  curso: string;
  /** Del catálogo (`Materia`). `null` = el curso todavía no está enlazado. */
  materia: string | null;
  valor: number;
  aprobatoria: boolean;
  comentario: string;
}

export interface TareaDelExpediente {
  id: string;
  titulo: string;
  curso: string;
  materia: string | null;
  venceEn: Date | null;
  entregada: boolean;
  enviadaEn: Date | null;
  /** `null` = entregada y todavía sin revisar. */
  calificacion: number | null;
  observacion: string | null;
  calificadaEn: Date | null;
  /** Venció y no hay entrega. Es la lista de «lo que le falta». */
  vencidaSinEntregar: boolean;
}

export interface CargoDelExpediente {
  id: string;
  ciclo: string;
  estado: string;
  quienPaga: string;
  montoCentavos: number;
  moneda: string;
  pagadoEn: Date | null;
  condonadoEn: Date | null;
  motivoCondonacion: string | null;
  /** Se dio por pagado sin que entrara dinero. Hecho contable, no detalle. */
  pagoSimulado: boolean;
}

export interface ConsentimientoDelExpediente {
  id: string;
  proposito: string;
  estado: string;
  medio: string;
  otorgadoEn: Date;
  revocadoEn: Date | null;
  tutor: { id: string; nombre: string };
  avisoVersion: string;
}

/** Una colegiatura en el expediente. `VENCIDO` = pendiente con fecha pasada. */
export interface CargoColegiaturaDelExpediente {
  id: string;
  descripcion: string;
  periodo: string;
  venceEn: Date;
  estado: 'PENDIENTE' | 'VENCIDO' | 'PAGADO' | 'CONDONADO';
  montoCentavos: number;
  pagadoEn: Date | null;
}

/** Las últimas colegiaturas que viajan en el expediente (un ciclo de mensualidades y la inscripción). */
const COLEGIATURAS_EN_EL_EXPEDIENTE = 24;

export interface ExpedienteDelAlumno {
  alumno: {
    id: string;
    nombre: string;
    nivel: NivelEscolar;
    activo: boolean;
    /** QR o tarjeta además del rostro (preescolar y quien lo necesite). */
    credencialAlterna: boolean;
    grupo: { id: string; nombre: string } | null;
    ciclo: { id: string; nombre: string } | null;
    inscritoEn: Date;
  };

  quienPregunta: {
    rol: string;
    alcance: AlcanceDelExpediente;
    /**
     * Por qué falta un apartado, en una frase que se pueda pintar. `null` =
     * el apartado viene completo. Un hueco mudo se lee como un fallo.
     */
    omitido: { dinero: string | null; privacidad: string | null };
  };

  /** El tramo al que se refieren las faltas Y el promedio. Es el mismo. */
  periodo: { nombre: string; clave: string | null; desde: string; hasta: string };

  asistencia: {
    diasHabiles: number;
    presentes: number;
    faltas: number;
    /** Aparte de `faltas`, no dentro: quien avisó no puede salir castigado. */
    faltasJustificadas: number;
    /** Un retardo NO es una falta. Van separados a propósito. */
    retardos: number;
    /** Lo normal en su salón. `null` = no se compara; nunca es cero. */
    faltasTipicasDelGrupo: number | null;
    /**
     * Días hábiles cuya única prueba de que vino la tecleó una persona.
     * Cuentan como asistencia y NO cuentan para la puntualidad: no se
     * descartan en silencio, se dicen.
     */
    diasSoloConMarcajeManual: number;
    /**
     * `motivo` es la etiqueta de la categoría del justificante («Enfermedad»…): dato de salud de un menor. Solo lo
     * traen prefectura, control escolar, administración, la familia y el propio alumno; para los demás roles es `null`
     * y el justificante llega con fechas nada más (pedido de la coordinación, 05-12-2026).
     */
    justificantes: Array<{ id: string; desde: string; hasta: string; motivo: string | null }>;
  };

  academico: {
    /** Promedio de las materias capturadas en el tramo de arriba. */
    promedioDelPeriodo: number | null;
    materias: MateriaDelPeriodo[];
    /** Todo lo capturado, agrupado por la clave del periodo. */
    porPeriodo: Array<{ periodo: string; materias: number; promedio: number | null }>;
    boletas: Array<{
      id: string;
      periodo: string;
      publicada: boolean;
      publicadaEn: Date | null;
      promedio: number | null;
      materias: number;
    }>;
  };

  tareas: {
    total: number;
    entregadas: number;
    sinEntregar: number;
    vencidasSinEntregar: number;
    /** Entregadas y todavía sin nota. Es la cola del maestro. */
    sinCalificar: number;
    /** Cuántas de las `total` viajan en `lista`. */
    listadas: number;
    lista: TareaDelExpediente[];
  };

  dinero: {
    /**
     * Las colegiaturas: lo que el colegio cobra a la familia (`CargoFamilia`). Es lo que se lee como
     * «Su colegiatura». Antes este bloque solo traía la cuota de la plataforma y un alumno con cinco
     * mensualidades vencidas salía «sin nada pendiente» (auditoría 04-12-2026).
     */
    colegiaturas: {
      /** Neto de beca, sin recargos; vencido = pendiente con fecha pasada. */
      vencidoCentavos: number;
      porVencerCentavos: number;
      vencidos: number;
      cargos: CargoColegiaturaDelExpediente[];
    };
    /** La cuota anual de la plataforma (`CargoPlataforma`), aparte. */
    saldoPendienteCentavos: number;
    moneda: string;
    pendientes: number;
    pagados: number;
    cargos: CargoDelExpediente[];
  } | null;

  familia: {
    id: string;
    nombre: string;
    tutores: TutorDelExpediente[];
    /** Nadie a quien avisar en una urgencia. */
    sinTutor: boolean;
    /** Hay adultos, pero ninguno con facultad para autorizar el rostro. */
    sinQuienAutorice: boolean;
  };

  privacidad: {
    /** El espejo rápido (`Persona.consintioBiometricos`). Suele acertar. */
    autorizacionRegistrada: boolean;
    /** El veredicto razonado: avisos caducados, medios que no valen, facultad. */
    veredictoFacial: Veredicto;
    consentimientos: ConsentimientoDelExpediente[];
    /**
     * `true` cuando quien pregunta es un TUTOR: solo ve las firmas suyas, no
     * las del otro progenitor. Mismo criterio que
     * `GET /familia/consentimientos`, para no tener dos respuestas distintas
     * a la misma pregunta.
     */
    soloLosTuyos: boolean;
  } | null;
}

@Injectable()
export class ExpedienteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
    private readonly familia: PortalFamiliaService,
    private readonly consentimiento: ConsentimientoService,
  ) {}

  /**
   * Quién puede abrir el expediente de este niño.
   *
   * No se inventa nada aquí: cada rama llama a la misma pieza que ya decide
   * ese recorte en el resto del producto.
   *
   * · **TUTOR** → `PortalFamiliaService`: `resolverTutorId` y la relación
   *   `RelacionTutorAlumno`. Es el mismo camino del portal, así que un tutor
   *   no puede ver por esta puerta nada que no viera por la otra.
   * · **DOCENTE** → `DocentesService.grupoIdsVigentes()`, que lee
   *   `DocenteCurso` con su vigencia. **Nunca `Curso.docenteUsuarioId`**: ese
   *   campo es un testigo de migración congelado, admite un solo titular para
   *   siempre y dejaría a una suplente vencida viendo a sus exalumnos.
   * · **ADMIN / DIRECTOR / SUPER_ADMIN** → el plantel.
   * · **OPERADOR y RECEPCION** → no. Operación abre puertas y recepción da de
   *   alta visitas; ninguno de los dos necesita las calificaciones, las
   *   faltas ni la deuda de un menor para hacer su trabajo.
   */
  private async alcanceSobre(
    tenantId: string,
    quien: UsuarioActual,
    alumno: {
      id: string;
      grupoId: string | null;
      nombre: string;
      nivel: string;
      grupo?: { programaId: string | null } | null;
    },
  ): Promise<AlcanceDelExpediente> {
    if (ROLES_PLANTEL.has(quien.rol)) {
      // Dirección (de verdad) solo ve su nivel o carrera; rectoría y administración, todo.
      exigirAlumnoEnAlcance(await alcanceDeLaDireccion(this.prisma, tenantId, quien), alumno);
      return 'PLANTEL';
    }

    if (quien.rol === 'TUTOR') {
      const tutorId = this.familia.resolverTutorId(quien);
      // Lanza 403 «Ese alumno no pertenece a tu familia» si no hay vínculo.
      await this.familia.exigirAlumnoDelTutor(tenantId, tutorId, alumno.id);
      return 'MIS_HIJOS';
    }

    if (quien.rol === 'DOCENTE') {
      const grupoIds = await this.docentes.grupoIdsVigentes(tenantId, quien.id);
      if (!alumno.grupoId || !grupoIds.includes(alumno.grupoId)) {
        throw new ForbiddenException(
          'Este alumno no está en ninguno de los grupos que das actualmente, así que su expediente no es tuyo.',
        );
      }
      return 'MIS_GRUPOS';
    }

    throw new ForbiddenException(
      'El expediente de un alumno lo consultan dirección, administración, su maestro y su familia. Tu cuenta no entra ahí.',
    );
  }

  async delAlumno(
    tenantId: string,
    alumnoId: string,
    quien: UsuarioActual,
  ): Promise<ExpedienteDelAlumno> {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
      select: {
        id: true,
        nivel: true,
        activo: true,
        credencialAlterna: true,
        grupoId: true,
        creadoEn: true,
        persona: { select: { nombre: true, consintioBiometricos: true } },
        familia: { select: { id: true, nombre: true } },
        grupo: {
          select: {
            id: true,
            nombre: true,
            programaId: true,
            ciclo: { select: { id: true, nombre: true } },
          },
        },
        tutores: {
          select: {
            parentesco: true,
            puedeConsentir: true,
            tutor: { select: { id: true, nombre: true, email: true, telefono: true } },
          },
        },
      },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado en este plantel');

    const alcance = await this.alcanceSobre(tenantId, quien, {
      id: alumno.id,
      grupoId: alumno.grupoId,
      nombre: alumno.persona.nombre,
      nivel: alumno.nivel,
      grupo: alumno.grupo,
    });

    const zona = zonaEscolar();
    const hoy = hoyEnZona({ zona });
    const periodo = await this.tramo(tenantId, hoy, zona);

    // Los papeles que entran «como dirección» por su ámbito no ven el dinero
    // de la familia (prefectura, orientación, control escolar, dirección
    // académica), y prefectura y orientación tampoco los consentimientos.
    const rolReal = quien.rolReal ?? quien.rol;
    const sinDinero = ['PREFECTO', 'ORIENTADOR', 'CONTROL_ESCOLAR', 'DIRECTOR_ACADEMICO'].includes(
      rolReal,
    );
    const sinPrivacidad = ['PREFECTO', 'ORIENTADOR'].includes(rolReal);
    const [asistencia, academico, tareas, dinero, privacidad] = await Promise.all([
      this.asistenciaDelTramo(tenantId, alumno, periodo, zona, puedeVerMotivoDeJustificante(quien, alumno.id)),
      this.academico(tenantId, alumnoId, periodo, quien.rol === 'TUTOR'),
      this.tareas(tenantId, alumnoId, alumno.grupoId),
      alcance === 'MIS_GRUPOS' || sinDinero
        ? Promise.resolve(null)
        : this.dinero(tenantId, alumnoId),
      alcance === 'MIS_GRUPOS' || sinPrivacidad
        ? Promise.resolve(null)
        : this.privacidad(tenantId, alumnoId, quien),
    ]);

    // Decisión de Adam, 05-12-2026 (b): prefectura ve el teléfono del tutor para llamar, no su
    // correo. Solo se recorta a quien entra al plantel «como dirección»; la familia (sus propios
    // adultos) y el maestro (sus grupos) siguen igual.
    const verCorreo = alcance !== 'PLANTEL' || vistaDeContactos(quien).correo;
    const verTelefono = alcance !== 'PLANTEL' || vistaDeContactos(quien).telefono;
    const tutores: TutorDelExpediente[] = alumno.tutores
      .map((r) => ({
        id: r.tutor.id,
        nombre: r.tutor.nombre,
        email: verCorreo ? r.tutor.email : null,
        telefono: verTelefono ? r.tutor.telefono : null,
        parentesco: r.parentesco,
        puedeConsentir: r.puedeConsentir,
      }))
      .sort(
        (a, b) =>
          Number(b.puedeConsentir) - Number(a.puedeConsentir) ||
          a.nombre.localeCompare(b.nombre, 'es'),
      );

    return {
      alumno: {
        id: alumno.id,
        nombre: alumno.persona.nombre,
        nivel: alumno.nivel as NivelEscolar,
        activo: alumno.activo,
        credencialAlterna: alumno.credencialAlterna,
        grupo: alumno.grupo ? { id: alumno.grupo.id, nombre: alumno.grupo.nombre } : null,
        ciclo: alumno.grupo?.ciclo ?? null,
        inscritoEn: alumno.creadoEn,
      },
      quienPregunta: {
        rol: quien.rol,
        alcance,
        omitido: {
          dinero:
            alcance === 'MIS_GRUPOS'
              ? 'La colegiatura no se enseña al personal docente. Quien la lleva es administración.'
              : null,
          privacidad:
            alcance === 'MIS_GRUPOS'
              ? 'Las firmas de los tutores y el veredicto del rostro los revisan dirección y control escolar.'
              : null,
        },
      },
      periodo,
      asistencia,
      academico,
      tareas,
      dinero,
      familia: {
        id: alumno.familia.id,
        nombre: alumno.familia.nombre,
        tutores,
        // Universidad: mayores de edad, sin tutor por diseño.
        sinTutor: alumno.nivel !== 'UNIVERSIDAD' && tutores.length === 0,
        sinQuienAutorice:
          alumno.nivel !== 'UNIVERSIDAD' && tutores.length > 0 && !tutores.some((t) => t.puedeConsentir),
      },
      privacidad,
    };
  }

  /* ── Asistencia ───────────────────────────────────────────────────────── */

  /**
   * Las faltas del tramo, y lo que lleva su salón.
   *
   * Reutiliza el dominio de `dominio/acumulado.ts` —`acumularAlumno`,
   * `diasHabilesDe`, `modaDeFaltas`— para que la cifra de esta pantalla y la
   * del portal del papá salgan de la misma regla y no de dos copias que se
   * separan en seis meses.
   *
   * Lo que aquí sí es distinto de `AcumuladoService`, y a propósito:
   *
   * 1. **El universo son él y sus compañeros**, no el plantel entero. Aquel
   *    servicio contesta por todos los hijos de un tutor o por el colegio
   *    completo (el digest); esto contesta por uno.
   * 2. **Funciona con un alumno dado de baja.** `AcumuladoService` filtra
   *    `activo: true` porque el portal no enseña bajas; un expediente sí
   *    tiene que abrirse para quien ya no está —es justo cuando alguien va a
   *    pedir sus papeles—.
   * 3. **Los retardos solo cuentan del torniquete.** La asistencia (¿vino?)
   *    se cuenta con todos los orígenes; la puntualidad (¿a qué hora?) solo
   *    con TORNIQUETE, y se dice cuántos días quedaron fuera de esa lectura.
   */
  private async asistenciaDelTramo(
    tenantId: string,
    alumno: { id: string; nivel: string; grupoId: string | null },
    periodo: { desde: string; hasta: string },
    zona: string,
    veMotivoDeJustificantes: boolean,
  ): Promise<ExpedienteDelAlumno['asistencia']> {
    const inicio = inicioDelDiaEnZona(periodo.desde, zona);
    const finInclusivo = inicioDelDiaEnZona(periodo.hasta, zona);
    const finExclusivo = new Date(finInclusivo.getTime() + 86_400_000);

    /* El salón entra para poder decir «lo normal en su salón», y solo para
       eso: de ellos sale una moda, nunca un nombre. */
    const delGrupo = alumno.grupoId
      ? await this.prisma.alumno.findMany({
          where: { tenantId, activo: true, grupoId: alumno.grupoId },
          select: { id: true, nivel: true },
        })
      : [];
    // Él siempre está, aunque esté de baja y no salga en la consulta de
    // arriba: un expediente se abre justo cuando alguien pide sus papeles.
    const ids = [...new Set([alumno.id, ...delGrupo.map((c) => c.id)])];

    const [noLaborables, marcajes, justificantes] = await Promise.all([
      this.prisma.diaNoLaborable.findMany({
        where: { tenantId, fecha: { gte: inicio, lte: finInclusivo } },
        select: { fecha: true, nivel: true },
      }),
      this.prisma.asistenciaMarcaje.findMany({
        where: {
          tenantId,
          alumnoId: { in: ids },
          ocurrioEn: { gte: inicio, lt: finExclusivo },
          // Solo entradas: una salida sin entrada no prueba que vino.
          sentido: 'ENTRADA',
        },
        select: { alumnoId: true, ocurrioEn: true, clasificacion: true, origen: true },
      }),
      this.prisma.justificante.findMany({
        where: {
          tenantId,
          // Solo vale el APROBADO (Adam, 05-12-2026, e): el que espera revisión no justifica la falta.
          estado: 'APROBADO',
          alumnoId: { in: ids },
          desde: { lte: finInclusivo },
          hasta: { gte: inicio },
        },
        select: { id: true, alumnoId: true, desde: true, hasta: true, motivo: true },
      }),
    ]);

    const dias: DiaNoLaborableRef[] = noLaborables.map((d) => ({
      fecha: fechaEnZona(d.fecha, 'UTC'),
      nivel: d.nivel,
    }));

    const entradasPor = new Map<string, Set<string>>();
    const retardosPor = new Map<string, Set<string>>();
    const soloManualPor = new Map<string, Set<string>>();
    const conTorniquetePor = new Map<string, Set<string>>();
    const meter = (mapa: Map<string, Set<string>>, id: string, dia: string) => {
      const previo = mapa.get(id);
      if (previo) previo.add(dia);
      else mapa.set(id, new Set([dia]));
    };

    for (const m of marcajes) {
      const dia = fechaEnZona(m.ocurrioEn, zona);
      meter(entradasPor, m.alumnoId, dia);
      if (m.origen === 'TORNIQUETE') {
        meter(conTorniquetePor, m.alumnoId, dia);
        if (m.clasificacion === 'RETARDO') meter(retardosPor, m.alumnoId, dia);
      } else {
        meter(soloManualPor, m.alumnoId, dia);
      }
    }

    const justificantesPor = new Map<string, Array<{ desde: string; hasta: string }>>();
    for (const j of justificantes) {
      const lista = justificantesPor.get(j.alumnoId) ?? [];
      lista.push({ desde: fechaEnZona(j.desde, 'UTC'), hasta: fechaEnZona(j.hasta, 'UTC') });
      justificantesPor.set(j.alumnoId, lista);
    }

    // Los días hábiles se calculan una vez por nivel: el salón entero comparte
    // calendario, y con un solo grupo eso es una sola vez.
    const habilesPorNivel = new Map<string, string[]>();
    const habilesDe = (nivel: string): string[] => {
      const previo = habilesPorNivel.get(nivel);
      if (previo) return previo;
      const calculado = diasHabilesDe(periodo.desde, periodo.hasta, nivel as NivelEscolar, dias);
      habilesPorNivel.set(nivel, calculado);
      return calculado;
    };

    const paraAcumular = (a: { id: string; nivel: string }): AlumnoParaAcumular => ({
      alumnoId: a.id,
      nivel: a.nivel as NivelEscolar,
      grupoId: alumno.grupoId,
      diasConEntrada: [...(entradasPor.get(a.id) ?? [])],
      // Puntualidad: solo lo que vio una máquina.
      diasConRetardo: [...(retardosPor.get(a.id) ?? [])],
      justificantes: justificantesPor.get(a.id) ?? [],
    });

    const suyo = acumularAlumno(
      paraAcumular({ id: alumno.id, nivel: alumno.nivel }),
      habilesDe(alumno.nivel),
    );

    const faltasDelGrupo = delGrupo.map(
      (c) => acumularAlumno(paraAcumular(c), habilesDe(c.nivel)).faltas,
    );

    const habiles = new Set(habilesDe(alumno.nivel));
    const conTorniquete = conTorniquetePor.get(alumno.id) ?? new Set<string>();
    const soloManual = [...(soloManualPor.get(alumno.id) ?? [])].filter(
      (d) => habiles.has(d) && !conTorniquete.has(d),
    );

    return {
      diasHabiles: suyo.diasHabiles,
      presentes: suyo.presentes,
      faltas: suyo.faltas,
      faltasJustificadas: suyo.faltasJustificadas,
      retardos: suyo.retardos,
      faltasTipicasDelGrupo: alumno.grupoId ? modaDeFaltas(faltasDelGrupo) : null,
      diasSoloConMarcajeManual: soloManual.length,
      justificantes: justificantes
        .filter((j) => j.alumnoId === alumno.id)
        .map((j) => ({
          id: j.id,
          desde: fechaEnZona(j.desde, 'UTC'),
          hasta: fechaEnZona(j.hasta, 'UTC'),
          motivo: veMotivoDeJustificantes ? j.motivo : null,
        }))
        .sort((a, b) => b.desde.localeCompare(a.desde)),
    };
  }

  /* ── Calificaciones ───────────────────────────────────────────────────── */

  private async academico(
    tenantId: string,
    alumnoId: string,
    periodo: { clave: string | null },
    esTutor: boolean,
  ): Promise<ExpedienteDelAlumno['academico']> {
    const [calificaciones, boletas] = await Promise.all([
      this.prisma.calificacion.findMany({
        where: { tenantId, alumnoId },
        select: {
          periodo: true,
          valor: true,
          comentario: true,
          cursoId: true,
          curso: { select: { nombre: true, materia: { select: { nombre: true } } } },
        },
        orderBy: [{ periodo: 'asc' }, { curso: { nombre: 'asc' } }],
      }),
      this.prisma.boleta.findMany({
        // El tutor solo ve boletas publicadas. Es la misma regla de
        // `CalificacionesService.listarBoletas`, no una segunda.
        where: { tenantId, alumnoId, ...(esTutor ? { publicada: true } : {}) },
        select: {
          id: true,
          periodo: true,
          publicada: true,
          publicadaEn: true,
          snapshot: true,
        },
        orderBy: { periodo: 'asc' },
      }),
    ]);

    /* El promedio que se enseña al lado de las faltas se acota al MISMO
       tramo. Sin catálogo de periodos (`clave === null`) no hay con qué
       filtrar `Calificacion.periodo`, y entonces no se enseña promedio del
       periodo: un número sacado de todo el ciclo puesto junto a las faltas de
       un bimestre es una comparación que no existe. */
    const delTramo = periodo.clave ? calificaciones.filter((c) => c.periodo === periodo.clave) : [];

    const porPeriodo = new Map<string, { valor: number }[]>();
    for (const c of calificaciones) {
      const lista = porPeriodo.get(c.periodo) ?? [];
      lista.push({ valor: c.valor });
      porPeriodo.set(c.periodo, lista);
    }

    return {
      promedioDelPeriodo: promedioDePeriodo(delTramo),
      materias: delTramo.map((c) => ({
        cursoId: c.cursoId,
        curso: c.curso.nombre,
        materia: c.curso.materia?.nombre ?? null,
        valor: c.valor,
        aprobatoria: esAprobatoria(c.valor),
        comentario: c.comentario,
      })),
      porPeriodo: [...porPeriodo.entries()]
        .sort((a, b) => a[0].localeCompare(b[0], 'es'))
        .map(([nombre, entradas]) => ({
          periodo: nombre,
          materias: entradas.length,
          promedio: promedioDePeriodo(entradas),
        })),
      boletas: boletas.map((b) => {
        // El promedio de la boleta se deriva del snapshot al leer, igual que
        // en `CalificacionesService.conPromedio`: no hay columna donde viva.
        const entradas = Array.isArray(b.snapshot)
          ? (b.snapshot as Array<{ valor: number }>).filter((e) => Number.isFinite(e?.valor))
          : [];
        return {
          id: b.id,
          periodo: b.periodo,
          publicada: b.publicada,
          publicadaEn: b.publicadaEn,
          promedio: promedioDePeriodo(entradas),
          materias: entradas.length,
        };
      }),
    };
  }

  /* ── Tareas y entregas ────────────────────────────────────────────────── */

  /**
   * Lo que le mandaron y lo que devolvió.
   *
   * Dos consultas y ni una dentro de un bucle: las tareas de los cursos de su
   * grupo, y sus entregas de esas tareas. La unión se hace en memoria con un
   * `Map`, que para cuarenta filas es gratis.
   */
  private async tareas(
    tenantId: string,
    alumnoId: string,
    grupoId: string | null,
  ): Promise<ExpedienteDelAlumno['tareas']> {
    if (!grupoId) {
      return {
        total: 0,
        entregadas: 0,
        sinEntregar: 0,
        vencidasSinEntregar: 0,
        sinCalificar: 0,
        listadas: 0,
        lista: [],
      };
    }

    const tareas = await this.prisma.tarea.findMany({
      // Bloque 3: las tareas de las clases en las que está inscrito, no las de todo su grupo.
      where: { curso: { tenantId, ...cursosDe(alumnoId) } },
      select: {
        id: true,
        titulo: true,
        venceEn: true,
        curso: { select: { nombre: true, materia: { select: { nombre: true } } } },
      },
    });
    if (tareas.length === 0) {
      return {
        total: 0,
        entregadas: 0,
        sinEntregar: 0,
        vencidasSinEntregar: 0,
        sinCalificar: 0,
        listadas: 0,
        lista: [],
      };
    }

    const entregas = await this.prisma.entrega.findMany({
      where: { alumnoId, tareaId: { in: tareas.map((t) => t.id) } },
      select: {
        tareaId: true,
        enviadaEn: true,
        calificacion: true,
        observacion: true,
        calificadaEn: true,
      },
    });
    const porTarea = new Map(entregas.map((e) => [e.tareaId, e]));
    const ahora = Date.now();

    const filas: TareaDelExpediente[] = tareas.map((t) => {
      const e = porTarea.get(t.id);
      return {
        id: t.id,
        titulo: t.titulo,
        curso: t.curso.nombre,
        materia: t.curso.materia?.nombre ?? null,
        venceEn: t.venceEn,
        entregada: e !== undefined,
        enviadaEn: e?.enviadaEn ?? null,
        calificacion: e?.calificacion ?? null,
        observacion: e?.observacion ?? null,
        calificadaEn: e?.calificadaEn ?? null,
        vencidaSinEntregar: e === undefined && t.venceEn !== null && t.venceEn.getTime() < ahora,
      };
    });

    /* Primero lo que falta y ya venció, después lo que falta, después lo
       entregado. Dentro de cada bloque, lo más próximo arriba: una lista de
       pendientes ordenada por título no es una lista de pendientes. */
    const orden = (f: TareaDelExpediente) => (f.vencidaSinEntregar ? 0 : !f.entregada ? 1 : 2);
    const cuando = (f: TareaDelExpediente) => f.venceEn?.getTime() ?? 0;
    filas.sort((a, b) => orden(a) - orden(b) || cuando(b) - cuando(a));

    return {
      total: filas.length,
      entregadas: filas.filter((f) => f.entregada).length,
      sinEntregar: filas.filter((f) => !f.entregada).length,
      vencidasSinEntregar: filas.filter((f) => f.vencidaSinEntregar).length,
      sinCalificar: filas.filter((f) => f.entregada && f.calificacion === null).length,
      listadas: Math.min(filas.length, TAREAS_EN_EL_EXPEDIENTE),
      lista: filas.slice(0, TAREAS_EN_EL_EXPEDIENTE),
    };
  }

  /* ── Dinero ───────────────────────────────────────────────────────────── */

  private async dinero(tenantId: string, alumnoId: string): Promise<ExpedienteDelAlumno['dinero']> {
    const ahora = new Date();
    const colegiaturas = await this.prisma.cargoFamilia.findMany({
      where: { tenantId, alumnoId, estado: { in: ['PENDIENTE', 'PAGADO', 'CONDONADO'] } },
      select: { id: true, descripcion: true, periodo: true, venceEn: true, estado: true, montoCentavos: true, descuentoCentavos: true, pagadoEn: true },
      orderBy: { venceEn: 'desc' },
      take: COLEGIATURAS_EN_EL_EXPEDIENTE,
    });
    const neto = (c: { montoCentavos: number; descuentoCentavos: number }) => Math.max(0, c.montoCentavos - c.descuentoCentavos);
    const pendientesCol = colegiaturas.filter((c) => c.estado === 'PENDIENTE');
    const vencidasCol = pendientesCol.filter((c) => c.venceEn < ahora);
    const cargos = await this.prisma.cargoPlataforma.findMany({
      where: { tenantId, alumnoId },
      select: {
        id: true,
        estado: true,
        quienPaga: true,
        montoCentavos: true,
        moneda: true,
        pagadoEn: true,
        condonadoEn: true,
        motivoCondonacion: true,
        pagoSimulado: true,
        ciclo: { select: { nombre: true } },
      },
      orderBy: { creadoEn: 'desc' },
    });

    // VENCIDO también se debe: un cargo que pasó de fecha no deja de deberse.
    const debe = cargos.filter((c) => c.estado === 'PENDIENTE' || c.estado === 'VENCIDO');

    return {
      colegiaturas: {
        vencidoCentavos: vencidasCol.reduce((s, c) => s + neto(c), 0),
        porVencerCentavos: pendientesCol.filter((c) => c.venceEn >= ahora).reduce((s, c) => s + neto(c), 0),
        vencidos: vencidasCol.length,
        cargos: colegiaturas.map((c) => ({
          id: c.id,
          descripcion: c.descripcion,
          periodo: c.periodo,
          venceEn: c.venceEn,
          estado: (c.estado === 'PENDIENTE' && c.venceEn < ahora ? 'VENCIDO' : c.estado) as CargoColegiaturaDelExpediente['estado'],
          montoCentavos: neto(c),
          pagadoEn: c.pagadoEn,
        })),
      },
      saldoPendienteCentavos: debe.reduce((s, c) => s + c.montoCentavos, 0),
      moneda: cargos[0]?.moneda ?? 'MXN',
      pendientes: debe.length,
      pagados: cargos.filter((c) => c.estado === 'PAGADO').length,
      cargos: cargos.map((c) => ({
        id: c.id,
        ciclo: c.ciclo.nombre,
        estado: c.estado,
        quienPaga: c.quienPaga,
        montoCentavos: c.montoCentavos,
        moneda: c.moneda,
        pagadoEn: c.pagadoEn,
        condonadoEn: c.condonadoEn,
        motivoCondonacion: c.motivoCondonacion,
        pagoSimulado: c.pagoSimulado,
      })),
    };
  }

  /* ── Consentimientos ──────────────────────────────────────────────────── */

  private async privacidad(
    tenantId: string,
    alumnoId: string,
    quien: UsuarioActual,
  ): Promise<ExpedienteDelAlumno['privacidad']> {
    const soloLosTuyos = quien.rol === 'TUTOR';
    const tutorId = soloLosTuyos ? this.familia.resolverTutorId(quien) : null;

    const [veredictoFacial, alumno, consentimientos] = await Promise.all([
      this.consentimiento.veredictoFacial(tenantId, alumnoId),
      this.prisma.alumno.findFirst({
        where: { id: alumnoId, tenantId },
        select: { persona: { select: { consintioBiometricos: true } } },
      }),
      this.prisma.consentimiento.findMany({
        where: { tenantId, alumnoId, ...(tutorId ? { tutorId } : {}) },
        select: {
          id: true,
          proposito: true,
          estado: true,
          medio: true,
          otorgadoEn: true,
          revocadoEn: true,
          tutor: { select: { id: true, nombre: true } },
          aviso: { select: { version: true } },
        },
        orderBy: { otorgadoEn: 'desc' },
      }),
    ]);

    return {
      autorizacionRegistrada: alumno?.persona.consintioBiometricos ?? false,
      veredictoFacial,
      consentimientos: consentimientos.map((c) => ({
        id: c.id,
        proposito: c.proposito,
        estado: c.estado,
        medio: c.medio,
        otorgadoEn: c.otorgadoEn,
        revocadoEn: c.revocadoEn,
        tutor: c.tutor,
        avisoVersion: c.aviso.version,
      })),
      soloLosTuyos,
    };
  }

  /* ── El tramo ─────────────────────────────────────────────────────────── */

  /**
   * Qué periodo se cuenta: el de evaluación en curso, si lo hay.
   *
   * **Gemelo de `AcumuladoService.tramo`, y tiene que seguir siéndolo.** Es la
   * regla que hace que las faltas y el promedio de esta pantalla hablen del
   * mismo tramo que el portal del papá; si una de las dos cambia sin la otra,
   * el colegio verá dos cifras distintas para la misma pregunta. Aquella es
   * privada y su servicio no es de este turno, así que aquí va la copia con
   * este aviso y una prueba que fija los tres escalones.
   *
   * Escalones: periodo de evaluación vigente → ciclo vigente → últimos 30
   * días. Nunca se cuenta hacia el futuro: los días que faltan del periodo no
   * son faltas.
   */
  private async tramo(
    tenantId: string,
    hoy: string,
    zona: string,
  ): Promise<{ nombre: string; clave: string | null; desde: string; hasta: string }> {
    const ahora = inicioDelDiaEnZona(hoy, zona);

    const periodo = await this.prisma.periodoEvaluacion.findFirst({
      where: { tenantId, inicia: { lte: ahora }, termina: { gte: ahora } },
      orderBy: { inicia: 'desc' },
      select: { nombre: true, inicia: true },
    });
    if (periodo) {
      return {
        nombre: periodo.nombre,
        // La clave con la que se guardan calificaciones y boletas.
        clave: periodo.nombre,
        desde: fechaEnZona(periodo.inicia, zona),
        hasta: hoy,
      };
    }

    const ciclo = await this.prisma.cicloEscolar.findFirst({
      where: dondeCicloVigente(tenantId),
      orderBy: ORDEN_CICLO_VIGENTE,
      select: { nombre: true, inicia: true },
    });
    if (ciclo) {
      return {
        nombre: ciclo.nombre,
        clave: null,
        desde: fechaEnZona(ciclo.inicia, zona),
        hasta: hoy,
      };
    }

    const hace30 = new Date(ahora.getTime() - 30 * 86_400_000);
    return {
      nombre: 'Últimos 30 días',
      clave: null,
      desde: fechaEnZona(hace30, zona),
      hasta: hoy,
    };
  }
}
