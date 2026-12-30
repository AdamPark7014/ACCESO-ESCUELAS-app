import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { NivelEscolar, Prisma, TipoDiaNoLaborable } from '@prisma/client';
import { BitacoraService } from '../auditoria/bitacora.service';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import type { JornadaEscolar } from './dominio/acceso';
import {
  claveDeInasistencia,
  corteDelNivel,
  evaluarInasistencias,
  redactarAviso,
  TOLERANCIA_MIN_POR_OMISION,
  UMBRAL_GRUPO_PCT,
  UMBRAL_PLANTEL_PCT,
  type AlumnoParaEvaluar,
  type PuertaParaCandado,
  type ResultadoInasistencia,
} from './dominio/inasistencia';
import { esFinDeSemana } from './dominio/acumulado';
import { evaluarSaludPuertas } from './dominio/salud-puertas';
import { hoyEnZona, ventanaDelDia, zonaEscolar } from './dominio/zona-escolar';
import { DocentesService } from './docentes.service';
import { alcanceParaListar, dondeAlumno } from './alcance-direccion';
import { calendarioOficial2026_2027, CICLO_SEMBRADO } from './inasistencia.calendario';
import { JornadaService } from './jornada.service';

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Forma de `Tenant.configInasistencia`. Solo campos que el dominio entiende. */
export interface ConfigInasistenciaTenant {
  puertasIgnoradas?: string[];
}

export interface OpcionesDeteccion {
  /** «YYYY-MM-DD» del calendario del plantel. Por omisión, hoy. */
  fecha?: string;
  /** Minutos después del cierre del nivel. Por omisión 90 (ver el dominio). */
  toleranciaMin?: number;
  umbralGrupoPct?: number;
  umbralPlantelPct?: number;
  /** Puertas que dirección declaró fuera de servicio a sabiendas. */
  puertasIgnoradas?: string[];
  /**
   * Instante del corte. Solo para reejecutar el pasado o para simular: en
   * producción es el reloj. Se acepta porque un informe de ayer calculado con
   * el reloj de hoy diría que todos los lectores llevan un día mudos.
   */
  ahora?: Date;
}

export interface ResultadoEjecucion extends ResultadoInasistencia {
  /** Filas de `Notificacion` en PENDIENTE que dejó ESTA ejecución. */
  encolados: number;
  /** Avisables que la restricción de unicidad rechazó (carrera o reintento). */
  duplicadosEvitados: number;
}

/**
 * La detección de inasistencia y su encolado.
 *
 * El reparto de responsabilidades con S1-AVISOS es deliberado y va por la
 * cola, no por una llamada: aquí se ESCRIBEN filas de `Notificacion` en
 * `PENDIENTE` y S1 las recoge, elige canal según la preferencia de la familia
 * y las entrega. Si mañana WhatsApp cambia de API, este archivo no se toca.
 *
 * `canal` se deja al valor por omisión de la columna a propósito: elegirlo
 * aquí sería decidir por la familia, y esa decisión es de S1.
 */
/** Días hacia atrás que cuentan como «por dónde suele entrar». */
const DIAS_DE_COSTUMBRE = 30;

@Injectable()
export class InasistenciaService {
  private readonly logger = new Logger(InasistenciaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jornada: JornadaService,
    private readonly bitacora: BitacoraService,
    private readonly config: ConfigService,
    private readonly docentes: DocentesService,
  ) {}

  /** `where` de alumnos de una dirección con nivel o carrera; `undefined` si quien pide ve todo. */
  async dondeDeDireccion(
    tenantId: string,
    quien: UsuarioActual | undefined,
  ): Promise<Prisma.AlumnoWhereInput | undefined> {
    if (!quien) return undefined;
    const alcance = await alcanceParaListar(this.prisma, tenantId, quien);
    return alcance.tipo === 'TODO' ? undefined : dondeAlumno(alcance);
  }

  // ── Detección (no escribe nada) ───────────────────────────────────────────

  /**
   * Evalúa el día y devuelve el informe completo sin tocar la cola.
   *
   * Es la misma función que usa `ejecutar`: lo que dirección ve en la
   * previsualización es exactamente lo que se mandaría, no una aproximación.
   */
  async detectar(
    tenantId: string,
    opciones: OpcionesDeteccion = {},
    /**
     * Recorte de una dirección con nivel o carrera (decisión de Adam, 05-12-2026):
     * va aparte de `opciones` a propósito, para que nunca pueda venir del cliente.
     */
    donde?: Prisma.AlumnoWhereInput,
  ): Promise<ResultadoInasistencia> {
    await this.exigirPlantel(tenantId);
    const zona = zonaEscolar();
    const fecha = this.fechaValida(opciones.fecha, zona);
    const toleranciaMin = this.toleranciaValida(opciones.toleranciaMin);

    const jornadaPorNivel = await this.jornadaPorNivel(tenantId);
    const ahora = this.momentoDeCorte({ fecha, zona, jornadaPorNivel, toleranciaMin, opciones });
    const puertasIgnoradas = await this.puertasIgnoradasEfectivas(
      tenantId,
      opciones.puertasIgnoradas,
    );

    const [alumnos, presentes, justificantes, feriados, puertas] = await Promise.all([
      this.alumnosDelPlantel(tenantId, donde),
      this.alumnosConMarcaje(tenantId, fecha, zona),
      this.justificantesVigentes(tenantId, fecha),
      this.diasNoLaborables(tenantId, fecha),
      this.saludDePuertas(tenantId, ahora),
    ]);

    // Solo se pregunta por dónde entra cada quien cuando hay un lector mudo que podría retener avisos.
    const ignoradas = new Set(puertasIgnoradas);
    const hayLectorMudo = puertas.some(
      (p) => p.cuentaParaEntrada && p.estado === 'SILENCIOSA' && !ignoradas.has(p.puertaId),
    );
    const habituales = hayLectorMudo
      ? await this.puertasHabituales(tenantId, fecha, zona)
      : new Map<string, string[]>();

    const claves = alumnos.map((a) => claveDeInasistencia(a.id, fecha));
    const yaAvisados = new Set(
      (
        await this.prisma.notificacion.findMany({
          where: { tenantId, claveUnica: { in: claves } },
          select: { claveUnica: true },
        })
      ).map((n) => n.claveUnica!),
    );

    const paraEvaluar: AlumnoParaEvaluar[] = alumnos.map((a) => ({
      alumnoId: a.id,
      nombre: a.persona.nombre,
      nivel: a.nivel,
      activo: a.activo,
      grupoId: a.grupoId,
      grupoNombre: a.grupo?.nombre ?? null,
      tieneEntrada: presentes.has(a.id),
      justificante: justificantes.get(a.id) ?? null,
      tutorId: this.tutorPrincipal(a.tutores),
      yaAvisado: yaAvisados.has(claveDeInasistencia(a.id, fecha)),
      puertasHabituales: habituales.get(a.id) ?? null,
    }));

    return evaluarInasistencias({
      fecha,
      zona,
      ahora,
      alumnos: paraEvaluar,
      jornadaPorNivel,
      diasNoLaborables: feriados,
      puertas,
      toleranciaMin,
      umbralGrupoPct: opciones.umbralGrupoPct,
      umbralPlantelPct: opciones.umbralPlantelPct,
      puertasIgnoradas,
    });
  }

  // ── Candados persistidos ──────────────────────────────────────────────────

  /** Puertas que ops declaró fuera de servicio. El cron las lee sin DTO. */
  async leerCandados(tenantId: string): Promise<{ puertasIgnoradas: string[] }> {
    const t = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { configInasistencia: true },
    });
    if (!t) throw new NotFoundException('Plantel no encontrado');
    return {
      puertasIgnoradas: this.parseConfigInasistencia(t.configInasistencia).puertasIgnoradas ?? [],
    };
  }

  /**
   * Fija la lista persistida. Valida que cada id sea una puerta del plantel.
   * Una puerta rota que nadie repara silencia el aviso para siempre; esta lista
   * es la salida de escape que ops no tiene que reescribir en cada corrida.
   */
  async guardarCandados(
    tenantId: string,
    puertasIgnoradas: string[],
  ): Promise<{ puertasIgnoradas: string[] }> {
    await this.exigirPlantel(tenantId);
    const unicas = [...new Set(puertasIgnoradas.map((id) => id.trim()).filter(Boolean))];
    if (unicas.length > 0) {
      const validas = await this.prisma.puerta.findMany({
        where: { sitio: { tenantId }, id: { in: unicas } },
        select: { id: true },
      });
      const ok = new Set(validas.map((p) => p.id));
      const invalidas = unicas.filter((id) => !ok.has(id));
      if (invalidas.length > 0) {
        throw new BadRequestException({
          error: 'PUERTAS_INVALIDAS',
          message: 'Algunos ids no son puertas de este plantel.',
          puertas: invalidas,
        });
      }
    }

    const config = { puertasIgnoradas: unicas } satisfies ConfigInasistenciaTenant;
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { configInasistencia: config as Prisma.InputJsonValue },
    });
    return { puertasIgnoradas: unicas };
  }

  // ── Ejecución (encola) ────────────────────────────────────────────────────

  /**
   * Detecta y deja en la cola un aviso por cada ausencia avisable.
   *
   * La idempotencia no se confía a la lectura previa: se apoya en el índice
   * único `(tenantId, claveUnica)` con `skipDuplicates`. Dos ejecuciones
   * simultáneas del trabajo programado —o un reintento tras un timeout— no
   * pueden mandar dos veces el mismo aviso ni con la peor de las carreras.
   */
  async ejecutar(
    tenantId: string,
    opciones: OpcionesDeteccion = {},
    quien?: UsuarioActual,
  ): Promise<ResultadoEjecucion> {
    // Encolar le habla a las familias de TODO el plantel: una dirección con nivel o carrera
    // no lo dispara (lo hace el trabajo programado, administración o rectoría).
    if (quien && (await this.dondeDeDireccion(tenantId, quien))) {
      throw new ForbiddenException(
        'Encolar los avisos de inasistencia afecta a todo el plantel: lo hace el trabajo programado, administración o rectoría. Tú puedes revisar las ausencias de tu nivel o carrera.',
      );
    }
    const informe = await this.detectar(tenantId, opciones);

    let encolados = 0;
    if (informe.avisables.length > 0) {
      const { count } = await this.prisma.notificacion.createMany({
        data: informe.avisables.map((a) => {
          const { titulo, cuerpo } = redactarAviso({
            nombre: a.nombre,
            grupoNombre: a.grupoNombre,
            fecha: informe.fecha,
            horaCorte: a.horaCorte,
          });
          return {
            tenantId,
            tutorId: a.tutorId!,
            alumnoId: a.alumnoId,
            tipo: 'INASISTENCIA' as const,
            estado: 'PENDIENTE' as const,
            titulo,
            cuerpo,
            claveUnica: a.claveUnica,
            // `canal` se omite: lo decide S1-AVISOS con la preferencia de la
            // familia. Lo que queda en la columna es su valor de fábrica.
          };
        }),
        skipDuplicates: true,
      });
      encolados = count;
    }

    const resultado: ResultadoEjecucion = {
      ...informe,
      encolados,
      duplicadosEvitados: informe.avisables.length - encolados,
    };

    await this.registrarEnBitacora(tenantId, resultado, quien);
    return resultado;
  }

  /**
   * El trabajo programado. Cada 15 minutos: la idempotencia lo vuelve barato
   * y el corte de cada nivel decide cuándo le toca a quién, así que no hace
   * falta una hora fija por nivel en el cron.
   *
   * Apagado por omisión. Encender un trabajo que escribe avisos a familias no
   * puede ser el comportamiento de fábrica de un despliegue de pruebas: la
   * primera vez que alguien restaure un respaldo de producción en su laptop,
   * doscientas madres reciben un aviso de una falta de hace tres meses.
   * `INASISTENCIA_AUTOMATICA=true` lo enciende.
   */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async trabajoProgramado(): Promise<void> {
    if (String(this.config.get('INASISTENCIA_AUTOMATICA', 'false')) !== 'true') return;

    // Allowlist opcional: con INASISTENCIA_TENANTS=id1,id2 solo esos planteles
    // corren. Vacío = todos (comportamiento previo, aún peligroso en staging).
    const allow = String(this.config.get('INASISTENCIA_TENANTS', '') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const tenants = await this.prisma.tenant.findMany({
      // Una escuela suspendida desde la consola no manda avisos.
      where: allow.length > 0 ? { id: { in: allow }, activo: true } : { activo: true },
      select: { id: true },
    });
    for (const t of tenants) {
      try {
        const r = await this.ejecutar(t.id);
        if (r.encolados > 0 || r.bloqueados.length > 0) {
          this.logger.log(
            `[${t.id}] ${r.fecha}: ${r.ausentes.length} ausentes, ${r.encolados} encolados, ` +
              `${r.bloqueados.length} retenidos.`,
          );
        }
      } catch (e) {
        this.logger.error(`Detección de inasistencia falló en ${t.id}: ${(e as Error).message}`);
      }
    }
  }

  // ── Lo que ve dirección ───────────────────────────────────────────────────

  /**
   * «Hoy se detectaron N ausencias, se avisó a M familias, y estas no se
   * avisaron por este motivo.»
   *
   * Sin esta pantalla nadie puede distinguir un día tranquilo de un sistema
   * caído, que es exactamente el fallo que los candados introducen: cada
   * candado que salta apaga los avisos, y un apagón silencioso se parece
   * demasiado a que todo va bien.
   */
  async resumen(
    tenantId: string,
    opciones: OpcionesDeteccion = {},
    quien?: UsuarioActual,
    // A-21: el panel del docente cuenta solo a los alumnos de los grupos donde da clase hoy.
    { soloMios = false }: { soloMios?: boolean } = {},
  ) {
    // Dirección con nivel o carrera: el informe entero se calcula sobre sus alumnos.
    const donde = await this.dondeDeDireccion(tenantId, quien);
    const informe = await this.detectar(tenantId, opciones, donde);

    const enCola = await this.prisma.notificacion.groupBy({
      by: ['estado'],
      where: {
        tenantId,
        tipo: 'INASISTENCIA',
        claveUnica: { endsWith: `:${informe.fecha}` },
      },
      _count: { _all: true },
    });

    const porMotivo = new Map<
      string,
      { motivo: string; cuantos: number; detalle: string; alumnos: string[] }
    >();
    for (const b of informe.bloqueados) {
      const acc = porMotivo.get(b.motivo) ?? {
        motivo: b.motivo,
        cuantos: 0,
        detalle: b.detalle,
        alumnos: [],
      };
      acc.cuantos++;
      if (acc.alumnos.length < 50) acc.alumnos.push(b.ausente.nombre);
      porMotivo.set(b.motivo, acc);
    }

    // DOCENTE: solo ve ausencias de sus grupos vigentes. Dirección/caseta
    // ven el plantel. Sin esto el maestro leía nombres de otras familias.
    let ausentes = informe.ausentes;
    let avisables = informe.avisables;
    let bloqueados = informe.bloqueados;
    if (quien?.rol === 'DOCENTE') {
      const grupoIds = new Set(
        soloMios
          ? await this.docentes.grupoIdsQueDa(tenantId, quien.id)
          : await this.docentes.grupoIdsVigentes(tenantId, quien.id),
      );
      ausentes = ausentes.filter((a) => a.grupoId && grupoIds.has(a.grupoId));
      const ids = new Set(ausentes.map((a) => a.alumnoId));
      avisables = avisables.filter((a) => ids.has(a.alumnoId));
      bloqueados = bloqueados.filter((b) => ids.has(b.ausente.alumnoId));
    }

    const porMotivoFiltrado = new Map<
      string,
      { motivo: string; cuantos: number; detalle: string; alumnos: string[] }
    >();
    for (const b of bloqueados) {
      const acc = porMotivoFiltrado.get(b.motivo) ?? {
        motivo: b.motivo,
        cuantos: 0,
        detalle: b.detalle,
        alumnos: [],
      };
      acc.cuantos++;
      if (acc.alumnos.length < 50) acc.alumnos.push(b.ausente.nombre);
      porMotivoFiltrado.set(b.motivo, acc);
    }

    // A2-EXPEDIENTE — se pide DESPUÉS del recorte, sobre `ausentes` y nunca
    // sobre `informe.ausentes`. Ver `tutoresParaLlamar`.
    const tutores = await this.tutoresParaLlamar(tenantId, ausentes);

    return {
      fecha: informe.fecha,
      zona: informe.zona,
      toleranciaMin: informe.toleranciaMin,
      cortes: informe.cortes,
      diasNoLaborables: informe.diasNoLaborables,
      alumnos: {
        evaluados: informe.evaluados,
        evaluables: informe.evaluables,
        conMarcaje: informe.conEntrada,
      },
      ausencias: ausentes.length,
      avisadas: avisables.length,
      retenidas: bloqueados.length,
      /** El corazón del informe: por qué NO se avisó. */
      noAvisadas: [...porMotivoFiltrado.values()].sort((a, b) => b.cuantos - a.cuantos),
      descartes: informe.resumenDescartes,
      candados: informe.candados,
      cola: {
        total: enCola.reduce((s, f) => s + f._count._all, 0),
        porEstado: Object.fromEntries(enCola.map((f) => [f.estado, f._count._all])),
      },
      /** Lista corta para que dirección pueda llamar por teléfono. */
      detalle: ausentes.map((a) => ({
        alumnoId: a.alumnoId,
        nombre: a.nombre,
        nivel: a.nivel,
        grupo: a.grupoNombre,
        horaCorte: a.horaCorte,
        avisado: avisables.some((x) => x.alumnoId === a.alumnoId),
        motivoRetencion: bloqueados.find((b) => b.ausente.alumnoId === a.alumnoId)?.motivo ?? null,
        /**
         * A quién se llama y a qué número. `null` cuando el expediente no
         * tiene tutor —el mismo caso que el motivo `SIN_TUTOR`— y `telefono`
         * nulo cuando lo tiene pero nadie capturó el número: son dos averías
         * distintas del expediente y la pantalla las dice distinto.
         */
        tutor: a.tutorId ? (tutores.get(a.tutorId) ?? null) : null,
      })),
    };
  }

  // ── Calendario ────────────────────────────────────────────────────────────

  /**
   * Siembra el calendario del ciclo 2026-2027 en `DiaNoLaborable`.
   *
   * Nunca pisa lo que el colegio ya cargó — si dirección corrigió una fecha
   * estimada, la corrección gana y una resiembra no la deshace.
   *
   * ── Por qué esto NO se apoya en `skipDuplicates`, aunque lo parezca ──
   *
   * Durante un tiempo se apoyaba, y no funcionaba. El índice es
   * `@@unique([tenantId, fecha, nivel])` y el calendario oficial entero se
   * siembra con `nivel: null`, porque un festivo de ley no es de un nivel: es
   * del país. **En Postgres dos NULL no son iguales**, así que dos filas del
   * mismo día con `nivel` nulo no chocan, `ON CONFLICT DO NOTHING` no tiene
   * nada que evitar y la segunda corrida metía los 38 días otra vez.
   * Comprobado en la base, no deducido:
   *
   *     nivel = NULL          → 2 filas para el mismo día
   *     nivel = 'PREESCOLAR'  → 1 fila
   *
   * Y esto no es cosmético: `DiaNoLaborable` es la tabla que decide qué día
   * cuenta como falta. Un calendario duplicado no rompe nada visible el día
   * que se duplica; se nota semanas después, en el informe de un niño.
   *
   * La idempotencia se resuelve en dos sitios, porque hacen falta los dos:
   *
   * 1. **La lectura previa.** Se leen las fechas que ya existen y se siembra
   *    solo lo que falta. Esto cubre el caso normal —resembrar sobre un
   *    calendario ya cargado— y es lo que hace que `yaExistian` sea un dato
   *    y no una resta.
   * 2. **El `id` determinista.** La lectura previa deja una ventana abierta:
   *    dos siembras a la vez leen las dos «no está» y las dos insertan. Ahí
   *    el índice no ayuda, por lo mismo de arriba —las dos filas van con
   *    `nivel` nulo, así que tampoco chocan entre ellas—, y sin `id` propio
   *    cada una traería su `cuid()`, que nunca choca con nada. Dándoles un
   *    `id` derivado de `(tenantId, fecha, nivel)`, el choque va por la llave
   *    primaria, donde no hay NULL que valga, y ahí sí `skipDuplicates` hace
   *    su trabajo. Es la misma razón por la que `prisma/seed-escala.ts` los
   *    crea como `sd-dnl-<fecha>` en vez de dejar el `cuid()`.
   *
   * Comprobado en la base, no deducido — dos inserciones del mismo día sobre
   * un calendario que ya lo tenía:
   *
   *     ids `cuid()` distintos  → 3 filas
   *     id determinista         → 2 filas (la segunda no entra)
   */
  async sembrarCalendario(tenantId: string, opciones: { incluirEstimados?: boolean } = {}) {
    await this.exigirPlantel(tenantId);
    const dias = calendarioOficial2026_2027(opciones);

    // Solo las del plantel, y solo las que no distinguen nivel: son las que
    // este sembrado produce y por tanto las únicas con las que puede chocar.
    // Una suspensión que el colegio cargó solo para preescolar no bloquea el
    // festivo nacional del mismo día, que es lo correcto.
    const yaCargadas = await this.prisma.diaNoLaborable.findMany({
      where: {
        tenantId,
        nivel: null,
        fecha: { in: dias.map((d) => new Date(`${d.fecha}T00:00:00.000Z`)) },
      },
      select: { fecha: true },
    });
    const ocupadas = new Set(yaCargadas.map((f) => f.fecha.toISOString().slice(0, 10)));
    const porSembrar = dias.filter((d) => !ocupadas.has(d.fecha));

    // El calendario oficial es de plantel completo. Se nombra una sola vez
    // para que la columna y el `id` no puedan divergir el día que alguien
    // siembre por nivel: si se separan, el `id` deja de ser único donde dice
    // serlo y la protección de la carrera se cae sin hacer ruido.
    const nivel: NivelEscolar | null = null;

    const { count } = await this.prisma.diaNoLaborable.createMany({
      data: porSembrar.map((d) => ({
        // Determinista a propósito, no `cuid()`. Ver el porqué en el docstring:
        // es lo único que hace chocar dos siembras simultáneas.
        id: `dnl-${tenantId}-${d.fecha}-${nivel ?? 'todos'}`,
        tenantId,
        fecha: new Date(`${d.fecha}T00:00:00.000Z`),
        tipo: d.tipo as TipoDiaNoLaborable,
        motivo: d.motivo,
        nivel,
      })),
      skipDuplicates: true,
    });

    const porOrigen = dias.reduce<Record<string, number>>((acc, d) => {
      acc[d.origen] = (acc[d.origen] ?? 0) + 1;
      return acc;
    }, {});

    return {
      ciclo: CICLO_SEMBRADO,
      propuestos: dias.length,
      insertados: count,
      /**
       * Los que ya estaban, contados por la lectura y no restados del insert.
       *
       * Antes era `dias.length - count`, que da el número correcto solo si
       * todo lo que no se insertó fue porque ya existía. Si dos siembras
       * corren a la vez y `skipDuplicates` descarta alguna, esa resta la
       * apuntaría como «ya existía» y las tres cifras cuadrarían igual: el
       * informe saldría redondo justo en el caso en que algo salió raro.
       *
       * Así, `insertados + yaExistian < propuestos` es visible cuando pasa,
       * que es lo que uno quiere de un informe.
       */
      yaExistian: dias.length - porSembrar.length,
      porOrigen,
      /** Los que dirección TIENE que confirmar. Se dicen, no se esconden. */
      porConfirmar: dias
        .filter((d) => d.origen !== 'LEY')
        .map((d) => ({ fecha: d.fecha, tipo: d.tipo, origen: d.origen, motivo: d.motivo })),
    };
  }

  async listarCalendario(tenantId: string, filtros: { desde?: string; hasta?: string } = {}) {
    const desde = filtros.desde ? this.exigirFecha(filtros.desde, 'desde') : undefined;
    const hasta = filtros.hasta ? this.exigirFecha(filtros.hasta, 'hasta') : undefined;
    const filas = await this.prisma.diaNoLaborable.findMany({
      where: {
        tenantId,
        ...(desde || hasta
          ? {
              fecha: {
                ...(desde ? { gte: new Date(`${desde}T00:00:00.000Z`) } : {}),
                ...(hasta ? { lte: new Date(`${hasta}T00:00:00.000Z`) } : {}),
              },
            }
          : {}),
      },
      orderBy: { fecha: 'asc' },
    });
    return filas.map((f) => ({
      id: f.id,
      fecha: f.fecha.toISOString().slice(0, 10),
      tipo: f.tipo,
      motivo: f.motivo,
      nivel: f.nivel,
    }));
  }

  // ── Interno ───────────────────────────────────────────────────────────────

  private async exigirPlantel(tenantId: string) {
    const existe = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true },
    });
    if (!existe) throw new NotFoundException('Plantel no encontrado');
  }

  private parseConfigInasistencia(raw: unknown): ConfigInasistenciaTenant {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const o = raw as Record<string, unknown>;
    const ids = o.puertasIgnoradas;
    if (!Array.isArray(ids)) return {};
    return {
      puertasIgnoradas: [
        ...new Set(ids.filter((x): x is string => typeof x === 'string' && x.length > 0)),
      ],
    };
  }

  /** Persistidas ∪ las del DTO de esta corrida (sin duplicados). */
  private async puertasIgnoradasEfectivas(tenantId: string, delDto?: string[]): Promise<string[]> {
    const { puertasIgnoradas } = await this.leerCandados(tenantId);
    const extra = delDto ?? [];
    return [...new Set([...puertasIgnoradas, ...extra])];
  }

  private exigirFecha(fecha: string, campo: string): string {
    if (!FECHA_ISO.test(fecha ?? '')) {
      throw new BadRequestException({
        error: 'FECHA_INVALIDA',
        message: `«${campo}» va como YYYY-MM-DD, en el calendario del plantel.`,
      });
    }
    return fecha;
  }

  private fechaValida(fecha: string | undefined, zona: string): string {
    if (!fecha) return hoyEnZona({ zona });
    return this.exigirFecha(fecha, 'fecha');
  }

  private toleranciaValida(min: number | undefined): number {
    if (min === undefined) return TOLERANCIA_MIN_POR_OMISION;
    if (!Number.isInteger(min) || min < 0 || min > 720) {
      throw new BadRequestException({
        error: 'TOLERANCIA_INVALIDA',
        message: 'La tolerancia va en minutos enteros, de 0 a 720.',
      });
    }
    return min;
  }

  private async jornadaPorNivel(tenantId: string): Promise<Record<NivelEscolar, JornadaEscolar>> {
    const { niveles } = await this.jornada.leer(tenantId);
    return Object.fromEntries(
      niveles.map((n) => [n.nivel, { entradaDesde: n.entradaDesde, entradaHasta: n.entradaHasta }]),
    ) as Record<NivelEscolar, JornadaEscolar>;
  }

  /**
   * El instante contra el que se mide todo.
   *
   * Para hoy es el reloj. Para un día pasado NO puede serlo: con el reloj de
   * hoy, la salud de las puertas de hace un mes diría que todos los lectores
   * llevan treinta días mudos y el informe saldría bloqueado siempre. Se usa
   * el corte más tardío de ese día, que es el momento en que el trabajo
   * habría terminado de evaluar a los cuatro niveles.
   */
  private momentoDeCorte(p: {
    fecha: string;
    zona: string;
    jornadaPorNivel: Record<NivelEscolar, JornadaEscolar>;
    toleranciaMin: number;
    opciones: OpcionesDeteccion;
  }): Date {
    if (p.opciones.ahora) return p.opciones.ahora;
    const cortes = Object.values(p.jornadaPorNivel).map(
      (j) =>
        corteDelNivel({
          fecha: p.fecha,
          zona: p.zona,
          entradaHasta: j.entradaHasta,
          toleranciaMin: p.toleranciaMin,
        }).corteEn,
    );
    const ultimo = new Date(Math.max(...cortes.map((c) => c.getTime())));
    const ahora = new Date();
    return ahora < ultimo ? ahora : ultimo;
  }

  private async alumnosDelPlantel(tenantId: string, donde?: Prisma.AlumnoWhereInput) {
    return this.prisma.alumno.findMany({
      where: { tenantId, ...(donde ? { AND: [donde] } : {}) },
      select: {
        id: true,
        nivel: true,
        activo: true,
        grupoId: true,
        persona: { select: { nombre: true } },
        grupo: { select: { nombre: true } },
        tutores: {
          select: { tutorId: true, puedeConsentir: true },
          orderBy: [{ puedeConsentir: 'desc' }, { tutorId: 'asc' }],
        },
      },
    });
  }

  /**
   * Quién dejó rastro ese día. CUALQUIER marcaje cuenta como «estuvo aquí»,
   * incluida la salida: nadie sale del plantel sin haber entrado, y si solo
   * tenemos su salida es que el lector de entrada se comió el paso. Avisar
   * en ese caso sería mentirle a la mamá con la prueba en la mano.
   *
   * Tampoco se exige que el marcaje esté clasificado: un marcaje con
   * `clasificacion` nula es un paso que el motor todavía no evaluó, no un
   * paso que no ocurrió.
   *
   * T1-DOCENTE — y **tampoco se filtra por `origen`, a propósito**. Esta es la
   * pregunta «¿vino?», no «¿a qué hora?», y ahí un marcaje MANUAL vale tanto
   * como uno del torniquete: si el lector murió y el maestro pasó lista a
   * mano, avisar a esas familias de que su hijo no llegó sería mentirles con
   * la lista de clase delante. La puntualidad es la que solo cuenta
   * TORNIQUETE, y esa vive en `jornada.service.ts` y en `acumulado.service.ts`.
   */
  private async alumnosConMarcaje(
    tenantId: string,
    fecha: string,
    zona: string,
  ): Promise<Set<string>> {
    const { inicio, fin } = ventanaDelDia(fecha, zona);
    const filas = await this.prisma.asistenciaMarcaje.groupBy({
      by: ['alumnoId'],
      where: { tenantId, ocurrioEn: { gte: inicio, lt: fin } },
    });
    return new Set(filas.map((f) => f.alumnoId));
  }

  /**
   * Por qué puertas ha leído el torniquete a cada alumno en los días anteriores a `fecha`.
   *
   * Solo pasos de TORNIQUETE: un marcaje a mano no dice por dónde entró. La ventana es de treinta días para
   * que sobreviva a un puente o a unas vacaciones cortas; tras unas largas nadie tiene historial y el candado
   * vuelve a retener a todos, que es el lado seguro. El día evaluado queda fuera: se pregunta por la
   * costumbre, no por hoy.
   */
  private async puertasHabituales(
    tenantId: string,
    fecha: string,
    zona: string,
  ): Promise<Map<string, string[]>> {
    const { inicio } = ventanaDelDia(fecha, zona);
    const desde = new Date(inicio.getTime() - DIAS_DE_COSTUMBRE * 24 * 60 * 60 * 1000);
    const filas = await this.prisma.asistenciaMarcaje.findMany({
      where: {
        tenantId,
        origen: 'TORNIQUETE',
        ocurrioEn: { gte: desde, lt: inicio },
        evento: { puertaId: { not: null } },
      },
      select: { alumnoId: true, evento: { select: { puertaId: true } } },
    });
    const porAlumno = new Map<string, Set<string>>();
    for (const f of filas) {
      const puertaId = f.evento?.puertaId;
      if (!puertaId) continue;
      const suyas = porAlumno.get(f.alumnoId) ?? new Set<string>();
      suyas.add(puertaId);
      porAlumno.set(f.alumnoId, suyas);
    }
    return new Map([...porAlumno].map(([id, suyas]) => [id, [...suyas]]));
  }

  private async justificantesVigentes(
    tenantId: string,
    fecha: string,
  ): Promise<Map<string, string>> {
    const dia = new Date(`${fecha}T00:00:00.000Z`);
    const filas = await this.prisma.justificante.findMany({
      // Solo vale el APROBADO (Adam, 05-12-2026, e): uno por revisar o rechazado no justifica la falta
      // ni apaga el aviso «no llegó».
      where: { tenantId, estado: 'APROBADO', desde: { lte: dia }, hasta: { gte: dia } },
      // Ni la categoría ni la nota del justificante entran aquí (dato de salud de un menor, pedido de la coordinación,
      // 05-12-2026): este texto sale en el informe de la detección, que leen administración, dirección y la plataforma.
      select: { alumnoId: true },
      orderBy: { creadoEn: 'asc' },
    });
    const mapa = new Map<string, string>();
    for (const f of filas) if (!mapa.has(f.alumnoId)) mapa.set(f.alumnoId, 'Justificante aprobado');
    return mapa;
  }

  private async diasNoLaborables(tenantId: string, fecha: string) {
    const dia = new Date(`${fecha}T00:00:00.000Z`);
    const filas = await this.prisma.diaNoLaborable.findMany({
      where: { tenantId, fecha: dia },
    });
    const dias = filas.map((f) => ({
      fecha: f.fecha.toISOString().slice(0, 10),
      tipo: String(f.tipo),
      motivo: f.motivo,
      nivel: f.nivel,
    }));
    /* Sábado y domingo el plantel no abre. Asistencia (`jornada`) y el
       acumulado (`esFinDeSemana`) ya lo daban por cerrado; la detección no, y
       un sábado salía el plantel entero como «ausente» —solo el candado de
       concentración impedía el aviso—. Se cuenta como día no laborable de
       todo el plantel, sin tocar la tabla: no es un renglón que dirección
       tenga que cargar. Si el colegio ya registró algo para ese día, manda lo
       suyo. */
    if (dias.length === 0 && esFinDeSemana(fecha)) {
      dias.push({
        fecha,
        tipo: 'FIN_DE_SEMANA',
        motivo: 'Sábado o domingo: el plantel no abre.',
        nivel: null,
      });
    }
    return dias;
  }

  /**
   * Salud de los lectores tal como se veía en el momento del corte.
   *
   * `ultimoEventoEn` se acota a `<= ahora` a propósito: al reevaluar un día
   * pasado hay que preguntar «¿qué sabíamos entonces?», no «¿qué sabemos
   * ahora?». Con la segunda pregunta un lector que se arregló por la tarde
   * haría pasar por sano un corte que se tomó a ciegas.
   */
  private async saludDePuertas(tenantId: string, ahora: Date): Promise<PuertaParaCandado[]> {
    const puertas = await this.prisma.puerta.findMany({
      where: { sitio: { tenantId } },
      select: {
        id: true,
        nombre: true,
        sitioId: true,
        sentido: true,
        eventos: {
          where: { ocurrioEn: { lte: ahora } },
          select: { ocurrioEn: true },
          orderBy: { ocurrioEn: 'desc' },
          take: 1,
        },
      },
    });

    const salud = evaluarSaludPuertas({
      ahora,
      puertas: puertas.map((p) => ({
        puertaId: p.id,
        nombre: p.nombre,
        sitioId: p.sitioId,
        ultimoEventoEn: p.eventos[0]?.ocurrioEn ?? null,
      })),
    });

    const sentidoPorId = new Map(puertas.map((p) => [p.id, p.sentido]));
    return salud.map((s) => ({
      ...s,
      // Una puerta de SALIDA muda no puede esconder una entrada. Incluirla
      // apagaría el aviso todas las mañanas, porque el lector de salida lleva
      // mudo desde que terminaron las clases de ayer.
      cuentaParaEntrada: sentidoPorId.get(s.puertaId) !== 'SALIDA',
    }));
  }

  private tutorPrincipal(tutores: { tutorId: string; puedeConsentir: boolean }[]): string | null {
    return tutores[0]?.tutorId ?? null;
  }

  /**
   * A quién hay que llamar por cada ausente, indexado por `tutorId`.
   *
   * ── Por qué el teléfono se pide AQUÍ y no en `detectar()` ──
   *
   * `detectar()` alimenta al cron y a `ejecutar()`, y ninguno de los dos
   * necesita un número: el aviso se deja en la cola y S1 elige el canal según
   * la preferencia de la familia. Cargarlo allí sería pasear el teléfono del
   * plantel entero por un camino que no lo usa —y por el cron, cada diez
   * minutos—. `resumen()` es la única salida que existe para llamar a mano,
   * así que el dato personal se lee solo cuando alguien abre esa pantalla.
   *
   * ── Por qué se llama DESPUÉS del recorte del docente ──
   *
   * Recibe `ausentes` **ya filtrado** por `grupoIdsVigentes()`. Esa es toda la
   * protección y por eso el orden no es cosmético: un docente no puede
   * recibir el teléfono de una familia que no le toca porque ese alumno no
   * llega hasta esta consulta. Si algún día alguien mueve esta línea encima
   * del `if (quien?.rol === 'DOCENTE')`, el recorte se afloja en silencio —el
   * informe seguiría enseñando los nombres correctos y mandaría de más los
   * teléfonos—. Hay una prueba que lo sujeta.
   *
   * ── Por qué el DOCENTE sí recibe el teléfono ──
   *
   * No es información nueva para él: el expediente del alumno ya le entrega
   * `familia.tutores` **con `telefono`** para los alumnos de sus grupos
   * vigentes (`expediente.service.ts`; al docente se le omiten el dinero y las
   * firmas, no los contactos). El recorte de esta lista es el mismo
   * `grupoIdsVigentes()` que el del expediente, así que darlo aquí no ensancha
   * nada: ahorra que el maestro abra un expediente por niño para conseguir un
   * número que ya puede ver. Y es lo que la pantalla existe para hacer —cuando
   * el aviso queda retenido, quien llama es quien tiene al grupo delante—.
   */
  private async tutoresParaLlamar(
    tenantId: string,
    ausentes: readonly { tutorId: string | null }[],
  ): Promise<Map<string, { id: string; nombre: string; telefono: string | null }>> {
    const ids = [...new Set(ausentes.map((a) => a.tutorId).filter((id): id is string => !!id))];
    if (ids.length === 0) return new Map();

    // `tenantId` en el `where` aunque el id ya sea único: un tutor de otro
    // plantel jamás debe resolverse por un id que llegue de donde sea.
    const filas = await this.prisma.tutor.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, nombre: true, telefono: true },
    });
    return new Map(filas.map((t) => [t.id, t]));
  }

  /**
   * El rastro. Un candado silencioso es indistinguible de un sistema roto, y
   * seis meses después nadie va a poder reconstruir por qué el 14 de octubre
   * no salió ni un aviso. Se registra siempre, se haya mandado algo o no.
   *
   * La clave es `inasistencia.resultado` y no `inasistencia.ejecutar` a
   * propósito: esa otra ya la escribe el interceptor global con la petición
   * (quién, desde dónde, con qué código). Esta guarda el VEREDICTO. Dos
   * renglones con la misma clave y contenidos distintos serían imposibles de
   * consultar.
   */
  private async registrarEnBitacora(
    tenantId: string,
    r: ResultadoEjecucion,
    quien?: UsuarioActual,
  ) {
    await this.bitacora.registrar({
      usuario: quien,
      tenantId,
      accion: 'inasistencia.resultado',
      metodo: quien ? 'POST' : 'CRON',
      ruta: quien ? `/tenants/${tenantId}/inasistencia/ejecutar` : '(programado)',
      exito: true,
      codigo: 200,
      duracionMs: 0,
      detalle: {
        fecha: r.fecha,
        toleranciaMin: r.toleranciaMin,
        evaluables: r.evaluables,
        ausencias: r.ausentes.length,
        encolados: r.encolados,
        duplicadosEvitados: r.duplicadosEvitados,
        retenidas: r.bloqueados.length,
        porMotivo: r.bloqueados.reduce<Record<string, number>>((acc, b) => {
          acc[b.motivo] = (acc[b.motivo] ?? 0) + 1;
          return acc;
        }, {}),
        candadoPuertas: {
          verde: r.candados.puertas.verde,
          detalle: r.candados.puertas.detalle,
          enRiesgo: r.candados.puertas.enRiesgo.map((p) => p.nombre),
          advertencias: r.candados.puertas.advertencias.map((p) => p.nombre),
        },
        candadoConcentracion: {
          plantelPct: r.candados.concentracion.plantelPct,
          disparado: r.candados.concentracion.plantelDisparado,
          umbralPlantelPct: UMBRAL_PLANTEL_PCT,
          umbralGrupoPct: UMBRAL_GRUPO_PCT,
          gruposDisparados: r.candados.concentracion.grupos
            .filter((g) => g.disparado)
            .map((g) => `${g.grupoNombre} (${g.pct} %)`),
          detalle: r.candados.concentracion.detalle,
        },
      },
    });
  }
}
