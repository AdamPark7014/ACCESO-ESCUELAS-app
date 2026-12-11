import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  calendarioDeNivel,
  calendariosDeNiveles,
  ciclosSeTraslapan,
  grupoEnAlcance,
  NOMBRE_CALENDARIO,
  validarCiclo,
  validarGrupo,
  type Calendario,
  type NivelEscolar,
} from '@escuela/dominio';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { alcanceDeLaDireccion, exigirGrupoEnAlcance, negarFueraDeAlcance } from './alcance-direccion';
import { calendarioDeEntrada, llaveCandadoCiclos } from './ciclo-vigente';
import { hoyEnZona } from './dominio/zona-escolar';
import type { CrearCicloDto, CrearGrupoDto, EditarCicloDto, EditarGrupoDto } from './dto/estructura.dto';

/**
 * Ciclos escolares y grupos: lo primero que un colegio nuevo tiene que poder hacer solo.
 *
 * ── Quién puede qué ──
 *
 * Administración, rectoría y control escolar, sobre todo el plantel. Una DIRECTOR con nivel o carrera crea y edita
 * grupos SOLO dentro de lo suyo (el mismo `alcance-direccion` de todo lo demás), y no toca los ciclos: abrir o
 * cerrar un ciclo cambia el colegio entero. Una dirección sin alcance asignado no ve ni cambia nada (falla cerrado).
 *
 * ── Un ciclo vigente por calendario ──
 *
 * Cada calendario (básica y media superior, universidad; `docs/SPEC-CALENDARIOS.md`) lleva su propio ciclo. Crear
 * un ciclo no lo hace vigente salvo que su calendario no tenga otro. Activar uno cierra el vigente anterior de su
 * mismo calendario (`cerradoEn`): un ciclo cerrado no vuelve a abrirse, porque con él se cerraron boletas y cargos.
 * Los ciclos de un calendario no se encíman entre sí; los de calendarios distintos sí conviven en las mismas fechas.
 * Un grupo vive en el ciclo del calendario de su nivel.
 *
 * ── Grupos ──
 *
 * El nombre sale de nivel, grado, letra y carrera (`@escuela/dominio`). Archivar saca al grupo de las listas sin
 * borrar nada, y solo se puede si no tiene alumnos activos ni cursos. El cupo nunca queda por debajo de los
 * alumnos que ya hay.
 */

const dia = (d: Date | string): string => (typeof d === 'string' ? d : d.toISOString()).slice(0, 10);
const aFecha = (d: string): Date => new Date(`${d}T00:00:00.000Z`);
const letras = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

@Injectable()
export class EstructuraService {
  constructor(private readonly prisma: PrismaService) {}

  /* ── Lectura ───────────────────────────────────────────────────────────── */

  /** Todo lo que la pantalla necesita en una sola respuesta: ciclos con conteos, grupos y carreras. */
  async resumen(tenantId: string, quien: UsuarioActual) {
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);

    const [ciclos, grupos, programas, niveles] = await Promise.all([
      this.prisma.cicloEscolar.findMany({
        where: { tenantId },
        orderBy: [{ calendario: 'asc' }, { inicia: 'desc' }],
        select: {
          id: true,
          calendario: true,
          nombre: true,
          inicia: true,
          termina: true,
          vigente: true,
          cerradoEn: true,
        },
      }),
      this.prisma.grupoEscolar.findMany({
        where: { tenantId },
        orderBy: [{ nivel: 'asc' }, { grado: 'asc' }, { letra: 'asc' }, { nombre: 'asc' }],
        select: {
          id: true,
          cicloId: true,
          nombre: true,
          nivel: true,
          grado: true,
          letra: true,
          cupo: true,
          programaId: true,
          archivadoEn: true,
          programa: { select: { nombre: true } },
          _count: { select: { cursos: true, alumnos: { where: { activo: true } } } },
        },
      }),
      this.prisma.programaAcademico.findMany({
        where: { tenantId, activo: true },
        orderBy: { nombre: 'asc' },
        select: { id: true, nombre: true, clave: true },
      }),
      this.prisma.nivelDeEscuela.findMany({ where: { tenantId }, select: { nivel: true } }),
    ]);

    // Las pestañas de la pantalla: los calendarios de los niveles del colegio y los que ya tienen ciclos.
    const usados = new Set<Calendario>([
      ...calendariosDeNiveles([...niveles.map((n) => n.nivel), ...grupos.map((g) => g.nivel)]),
      ...ciclos.map((c) => c.calendario),
    ]);
    const calendarios = (['ESCOLAR_SEP', 'SUPERIOR', 'GUARDERIA'] as const)
      .filter((c) => usados.has(c) || (c === 'ESCOLAR_SEP' && !usados.size))
      .map((c) => ({ calendario: c, nombre: NOMBRE_CALENDARIO[c] }));

    const visibles =
      alcance.tipo === 'TODO'
        ? grupos
        : grupos.filter((g) => grupoEnAlcance(alcance, { nivel: g.nivel, programaId: g.programaId }));

    // Una dirección acotada solo puede elegir sus carreras al crear un grupo: la pantalla no ofrece las ajenas.
    const programasVisibles =
      alcance.tipo === 'TODO' || alcance.niveles.includes('UNIVERSIDAD')
        ? programas
        : programas.filter((p) => alcance.programaIds.includes(p.id));

    return {
      /** `true` cuando quien mira puede abrir y cerrar ciclos (el plantel entero). */
      puedeGestionarCiclos: alcance.tipo === 'TODO' && !this.esDireccionAcademica(quien),
      /** `null` = sin recorte. Con recorte, los niveles y carreras donde quien mira puede crear grupos. */
      alcance:
        alcance.tipo === 'TODO' ? null : { niveles: [...alcance.niveles], programaIds: [...alcance.programaIds] },
      calendarios,
      ciclos: ciclos.map((c) => ({
        ...c,
        grupos: visibles.filter((g) => g.cicloId === c.id && !g.archivadoEn).length,
      })),
      grupos: visibles.map(({ _count, programa, ...g }) => ({
        ...g,
        programa: programa?.nombre ?? null,
        alumnos: _count.alumnos,
        cursos: _count.cursos,
      })),
      programas: programasVisibles,
    };
  }

  /* ── Ciclos ────────────────────────────────────────────────────────────── */

  /**
   * La dirección académica entra como dirección en control escolar, con el plantel entero a la vista, pero abrir
   * o cerrar ciclos es de administración, rectoría o control escolar (el encargo lo nombra así).
   */
  private esDireccionAcademica(quien: UsuarioActual) {
    return quien.rolReal === 'DIRECTOR_ACADEMICO';
  }

  /** Abrir o cerrar un ciclo afecta a todo el colegio: no es de una dirección acotada a su nivel. */
  private async exigirPlantelEntero(tenantId: string, quien: UsuarioActual) {
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    if (alcance.tipo === 'TODO' && !this.esDireccionAcademica(quien)) return;
    throw new ForbiddenException(
      'Abrir, editar o cerrar un ciclo cambia todo el colegio: lo hace administración, rectoría o control escolar.',
    );
  }

  /**
   * Los cambios de ciclos de un calendario se hacen de uno en uno: dos «Hacer vigente» o dos altas a la vez leerían
   * el mismo estado y dejarían dos ciclos vigentes o dos encimados. El candado vive lo que dura la transacción.
   */
  private async conCandadoDelPlantel<T>(
    tenantId: string,
    calendario: Calendario,
    trabajo: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${llaveCandadoCiclos(tenantId, calendario)}))`;
          return trabajo(tx);
        },
        // Quien espera el candado ocupa una conexión: con los 2 s y 5 s de Prisma por omisión, una ráfaga sobre el
        // mismo plantel se caería con un error de transacción en vez de turnarse.
        { maxWait: 10_000, timeout: 15_000 },
      );
    } catch (e) {
      if ((e as { code?: string } | null)?.code === 'P2028') {
        throw new ServiceUnavailableException('El sistema está ocupado con otro cambio de ciclos de este colegio: intenta de nuevo en un momento.');
      }
      throw e;
    }
  }

  private async cicloDe(tenantId: string, cicloId: string) {
    const c = await this.prisma.cicloEscolar.findFirst({ where: { id: cicloId, tenantId } });
    if (!c) throw new NotFoundException('Ciclo no encontrado en este plantel.');
    return c;
  }

  async crearCiclo(tenantId: string, dto: CrearCicloDto, quien: UsuarioActual) {
    await this.exigirPlantelEntero(tenantId, quien);
    const v = validarCiclo(dto);
    if (!v.ok) throw new BadRequestException(v.mensaje);
    const calendario = calendarioDeEntrada(dto.calendario) ?? 'ESCOLAR_SEP';
    return this.conCandadoDelPlantel(tenantId, calendario, async (tx) => {
      const todos = await tx.cicloEscolar.findMany({
        where: { tenantId },
        select: { id: true, nombre: true, inicia: true, termina: true, vigente: true, calendario: true },
      });
      // El nombre es único en el plantel; las fechas y el vigente, dentro del calendario.
      const otros = todos.filter((c) => c.calendario === calendario);
      this.exigirNombreDeCicloLibre(todos, v.valor.nombre, null);
      this.exigirFechasLibres(otros, v.valor, null);
      return tx.cicloEscolar.create({
        data: {
          tenantId,
          calendario,
          nombre: v.valor.nombre,
          inicia: aFecha(v.valor.inicia),
          termina: aFecha(v.valor.termina),
          // El primero del calendario es el vigente; los siguientes esperan a que alguien los active
          // (uno que ya terminó no nace vigente: tampoco se activaría después)
          vigente: !otros.some((c) => c.vigente) && v.valor.termina >= hoyEnZona(),
        },
      });
    });
  }

  async editarCiclo(tenantId: string, cicloId: string, dto: EditarCicloDto, quien: UsuarioActual) {
    await this.exigirPlantelEntero(tenantId, quien);
    const { calendario } = await this.cicloDe(tenantId, cicloId);
    return this.conCandadoDelPlantel(tenantId, calendario, async (tx) => {
      const actual = await tx.cicloEscolar.findFirst({ where: { id: cicloId, tenantId } });
      if (!actual) throw new NotFoundException('Ciclo no encontrado en este plantel.');
      if (actual.cerradoEn) {
        throw new ConflictException('Un ciclo cerrado ya no se edita: con él se cerraron boletas y cargos.');
      }
      const v = validarCiclo({
        nombre: dto.nombre ?? actual.nombre,
        inicia: dto.inicia ?? dia(actual.inicia),
        termina: dto.termina ?? dia(actual.termina),
      });
      if (!v.ok) throw new BadRequestException(v.mensaje);
      // Mover el fin al pasado dejaba un ciclo que ya no se podría activar (o un vigente ya terminado): para dar uno por
      // terminado está «Cerrar». Solo cuenta si se tocó la fecha: renombrar un ciclo viejo sigue siendo posible.
      if (v.valor.termina !== dia(actual.termina) && v.valor.termina < hoyEnZona()) {
        throw new BadRequestException('Un ciclo no puede terminar antes de hoy. Para darlo por terminado, ciérralo.');
      }
      const otros = await tx.cicloEscolar.findMany({
        where: { tenantId, id: { not: cicloId } },
        select: { id: true, nombre: true, inicia: true, termina: true, vigente: true, calendario: true },
      });
      // Solo se revisa lo que cambió: un colegio con ciclos viejos encimados puede renombrar uno sin mover fechas.
      if (v.valor.nombre.toLowerCase() !== actual.nombre.trim().toLowerCase()) {
        this.exigirNombreDeCicloLibre(otros, v.valor.nombre, cicloId);
      }
      if (v.valor.inicia !== dia(actual.inicia) || v.valor.termina !== dia(actual.termina)) {
        this.exigirFechasLibres(
          otros.filter((c) => c.calendario === actual.calendario),
          v.valor,
          cicloId,
        );
      }
      return tx.cicloEscolar.update({
        where: { id: cicloId },
        data: { nombre: v.valor.nombre, inicia: aFecha(v.valor.inicia), termina: aFecha(v.valor.termina) },
      });
    });
  }

  private exigirNombreDeCicloLibre(otros: Array<{ id: string; nombre: string }>, nombre: string, yo: string | null) {
    if (otros.some((c) => c.id !== yo && c.nombre.trim().toLowerCase() === nombre.toLowerCase())) {
      throw new ConflictException(`Ya existe un ciclo llamado «${nombre}».`);
    }
  }

  private exigirFechasLibres(
    otros: Array<{ id: string; nombre: string; inicia: Date; termina: Date }>,
    nuevo: { inicia: string; termina: string },
    yo: string | null,
  ) {
    const choque = otros
      .filter((c) => c.id !== yo)
      .find((c) => ciclosSeTraslapan({ inicia: dia(c.inicia), termina: dia(c.termina) }, nuevo));
    if (choque) {
      throw new ConflictException(
        `Las fechas se encíman con el ciclo «${choque.nombre}» (${dia(choque.inicia)} a ${dia(choque.termina)}). ` +
          'Cambia las fechas o ajusta ese ciclo primero.',
      );
    }
  }

  /** Hace vigente a este ciclo y cierra el que lo era en su calendario (el de los otros calendarios no se toca). */
  async activarCiclo(tenantId: string, cicloId: string, quien: UsuarioActual) {
    await this.exigirPlantelEntero(tenantId, quien);
    const { calendario } = await this.cicloDe(tenantId, cicloId);
    return this.conCandadoDelPlantel(tenantId, calendario, async (tx) => {
      const c = await tx.cicloEscolar.findFirst({ where: { id: cicloId, tenantId } });
      if (!c) throw new NotFoundException('Ciclo no encontrado en este plantel.');
      if (c.cerradoEn) {
        throw new ConflictException('Ese ciclo ya se cerró y no vuelve a abrirse. Crea un ciclo nuevo.');
      }
      if (c.vigente) return { ciclo: c, cerrados: [] as string[] };
      // Un ciclo que ya terminó sin haber sido vigente es historia: activarlo cerraría el actual para siempre.
      // «Hoy» es el día del colegio (México), no el de Greenwich: a las 7 de la noche local ya es mañana en UTC.
      if (dia(c.termina) < hoyEnZona()) {
        throw new ConflictException(
          `El ciclo «${c.nombre}» terminó el ${dia(c.termina)}: ya no se hace vigente. Crea el ciclo que sigue.`,
        );
      }
      const previos = await tx.cicloEscolar.findMany({
        where: { tenantId, calendario: c.calendario, vigente: true, id: { not: cicloId } },
        select: { id: true, nombre: true },
      });
      await tx.cicloEscolar.updateMany({
        where: { tenantId, calendario: c.calendario, vigente: true, id: { not: cicloId } },
        data: { vigente: false, cerradoEn: new Date() },
      });
      const ciclo = await tx.cicloEscolar.update({ where: { id: cicloId }, data: { vigente: true } });
      return { ciclo, cerrados: previos.map((p) => p.nombre) };
    });
  }

  /** Cierra el ciclo sin abrir otro: su calendario queda sin ciclo vigente hasta que se active uno. */
  async cerrarCiclo(tenantId: string, cicloId: string, quien: UsuarioActual) {
    await this.exigirPlantelEntero(tenantId, quien);
    // Con el mismo candado que activar: un «Cerrar» y un «Hacer vigente» sobre el mismo ciclo no pueden dejarlo
    // vigente y cerrado a la vez.
    const { calendario } = await this.cicloDe(tenantId, cicloId);
    return this.conCandadoDelPlantel(tenantId, calendario, async (tx) => {
      const c = await tx.cicloEscolar.findFirst({ where: { id: cicloId, tenantId } });
      if (!c) throw new NotFoundException('Ciclo no encontrado en este plantel.');
      if (c.cerradoEn) return c;
      return tx.cicloEscolar.update({
        where: { id: cicloId },
        data: { vigente: false, cerradoEn: new Date() },
      });
    });
  }

  /* ── Grupos ────────────────────────────────────────────────────────────── */

  /** El grupo con sus alumnos activos y cursos, o 404. */
  private async grupoDe(tenantId: string, grupoId: string) {
    const g = await this.prisma.grupoEscolar.findFirst({
      where: { id: grupoId, tenantId },
      include: {
        ciclo: { select: { nombre: true, cerradoEn: true, calendario: true } },
        programa: { select: { nombre: true } },
        _count: { select: { cursos: true, alumnos: { where: { activo: true } } } },
      },
    });
    if (!g) throw new NotFoundException('Grupo no encontrado en este plantel.');
    return g;
  }

  private async programaDe(tenantId: string, nivel: NivelEscolar, programaId: string | null | undefined) {
    if (nivel !== 'UNIVERSIDAD') {
      if (programaId) throw new BadRequestException('Solo los grupos de universidad pertenecen a una carrera.');
      return null;
    }
    if (!programaId) throw new BadRequestException('Un grupo de universidad pertenece a una carrera: elige cuál.');
    const p = await this.prisma.programaAcademico.findFirst({
      where: { id: programaId, tenantId, activo: true },
      select: { id: true, nombre: true },
    });
    if (!p) throw new NotFoundException('Carrera no encontrada.');
    return p;
  }

  async crearGrupo(tenantId: string, dto: CrearGrupoDto, quien: UsuarioActual) {
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    const ciclo = await this.cicloDe(tenantId, dto.cicloId);
    if (ciclo.cerradoEn) {
      throw new ConflictException(`El ciclo «${ciclo.nombre}» está cerrado: no se le agregan grupos.`);
    }
    this.exigirNivelDelCalendario(dto.nivel, ciclo);
    const programa = await this.programaDe(tenantId, dto.nivel, dto.programaId);
    const v = validarGrupo({
      nivel: dto.nivel,
      grado: dto.grado,
      letra: dto.letra,
      cupo: dto.cupo,
      programa: programa?.nombre ?? null,
    });
    if (!v.ok) throw new BadRequestException(v.mensaje);
    exigirGrupoEnAlcance(alcance, { nivel: v.valor.nivel, programaId: programa?.id ?? null });
    await this.exigirNombreLibre(ciclo.id, ciclo.nombre, v.valor.nombre, null);
    return this.guardandoGrupo(v.valor.nombre, ciclo.nombre, () =>
      this.prisma.grupoEscolar.create({
        data: {
          tenantId,
          cicloId: ciclo.id,
          nombre: v.valor.nombre,
          nivel: v.valor.nivel,
          grado: v.valor.grado,
          letra: v.valor.letra,
          cupo: v.valor.cupo,
          programaId: programa?.id ?? null,
        },
      }),
    );
  }

  /** Un grupo vive en el ciclo del calendario de su nivel: universidad en el suyo, de preescolar a prepa en el SEP. */
  private exigirNivelDelCalendario(nivel: string, ciclo: { nombre: string; calendario: Calendario }) {
    const suyo = calendarioDeNivel(nivel);
    if (suyo !== ciclo.calendario) {
      throw new BadRequestException(
        `El ciclo «${ciclo.nombre}» es de ${NOMBRE_CALENDARIO[ciclo.calendario].toLowerCase()}: ` +
          `los grupos de ${nivel.toLowerCase()} van en un ciclo de ${NOMBRE_CALENDARIO[suyo].toLowerCase()}.`,
      );
    }
  }

  /** Un ciclo cerrado conserva sus grupos tal como quedaron: con ellos se cerraron boletas y cargos. */
  private exigirCicloAbierto(ciclo: { nombre: string; cerradoEn: Date | null }) {
    if (ciclo.cerradoEn) {
      throw new ConflictException(`El ciclo «${ciclo.nombre}» está cerrado: sus grupos ya no se cambian.`);
    }
  }

  /** Dos altas a la vez del mismo grupo: la restricción única de la base decide y quien perdió recibe un 409. */
  private async guardandoGrupo<T>(nombre: string, ciclo: string, operacion: () => Promise<T>): Promise<T> {
    try {
      return await operacion();
    } catch (e) {
      if ((e as { code?: string } | null)?.code === 'P2002') {
        throw new ConflictException(`Ya existe «${nombre}» en ${ciclo}.`);
      }
      throw e;
    }
  }

  private async exigirNombreLibre(cicloId: string, cicloNombre: string, nombre: string, yo: string | null) {
    const igual = await this.prisma.grupoEscolar.findFirst({
      where: { cicloId, nombre, ...(yo ? { id: { not: yo } } : {}) },
      select: { archivadoEn: true },
    });
    if (igual) {
      throw new ConflictException(
        `Ya existe «${nombre}» en ${cicloNombre}${igual.archivadoEn ? ' (está archivado: restáuralo en vez de crearlo otra vez)' : ''}.`,
      );
    }
  }

  async editarGrupo(tenantId: string, grupoId: string, dto: EditarGrupoDto, quien: UsuarioActual) {
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    const g = await this.grupoDe(tenantId, grupoId);
    exigirGrupoEnAlcance(alcance, { nivel: g.nivel, programaId: g.programaId });
    if (g.archivadoEn) throw new ConflictException('Restaura el grupo para poder editarlo.');
    this.exigirCicloAbierto(g.ciclo);

    const nivel = (dto.nivel ?? g.nivel) as NivelEscolar;
    if (nivel !== g.nivel && (g._count.alumnos > 0 || g._count.cursos > 0)) {
      throw new BadRequestException('No se cambia el nivel de un grupo que ya tiene alumnos o cursos.');
    }
    if (nivel !== g.nivel) this.exigirNivelDelCalendario(nivel, g.ciclo);
    const cambiaForma =
      dto.nivel !== undefined || dto.grado !== undefined || dto.letra !== undefined || dto.programaId !== undefined;
    const programaId = dto.programaId !== undefined ? dto.programaId : nivel === g.nivel ? g.programaId : null;
    // Si solo cambia el cupo, la carrera no se vuelve a exigir: un grupo viejo de universidad sin carrera puede
    // recibir cupo sin que primero haya que asignarle una.
    const programa = cambiaForma
      ? await this.programaDe(tenantId, nivel, programaId)
      : g.programaId
        ? { id: g.programaId, nombre: g.programa?.nombre ?? 'Carrera' }
        : null;

    let nombre = g.nombre;
    let grado = g.grado;
    let letra = g.letra;
    let cupo = dto.cupo !== undefined ? dto.cupo : g.cupo;

    if (cambiaForma) {
      if ((dto.grado ?? g.grado) === null || (dto.grado ?? g.grado) === undefined) {
        throw new BadRequestException('Este grupo es anterior a la estructura del colegio: pon su grado.');
      }
      const v = validarGrupo({
        nivel,
        grado: (dto.grado ?? g.grado) as number,
        letra: dto.letra !== undefined ? dto.letra : g.letra,
        cupo,
        programa: programa?.nombre ?? null,
      });
      if (!v.ok) throw new BadRequestException(v.mensaje);
      nombre = v.valor.nombre;
      grado = v.valor.grado;
      letra = v.valor.letra;
      cupo = v.valor.cupo;
      await this.exigirNombreLibre(g.cicloId, g.ciclo.nombre, nombre, g.id);
    } else if (dto.cupo !== undefined) {
      const v = validarGrupo({
        nivel,
        grado: g.grado ?? 1,
        letra: g.letra ?? 'A',
        cupo: dto.cupo,
        programa: programa?.nombre ?? 'Carrera',
      });
      if (!v.ok) throw new BadRequestException(v.mensaje);
      cupo = v.valor.cupo;
    }
    exigirGrupoEnAlcance(alcance, { nivel, programaId: programa?.id ?? null });
    if (cupo !== null && cupo < g._count.alumnos) {
      throw new ConflictException(
        `Hay ${letras(g._count.alumnos, 'alumno activo', 'alumnos activos')} en el grupo: el cupo no puede ser menor.`,
      );
    }
    return this.guardandoGrupo(nombre, g.ciclo.nombre, () =>
      this.prisma.grupoEscolar.update({
        where: { id: g.id },
        data: { nombre, nivel, grado, letra, cupo, programaId: programa?.id ?? null },
      }),
    );
  }

  async archivarGrupo(tenantId: string, grupoId: string, quien: UsuarioActual) {
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    const g = await this.grupoDe(tenantId, grupoId);
    exigirGrupoEnAlcance(alcance, { nivel: g.nivel, programaId: g.programaId });
    if (g.archivadoEn) return g;
    this.exigirCicloAbierto(g.ciclo);
    if (g._count.alumnos > 0) {
      throw new ConflictException(
        `«${g.nombre}» tiene ${letras(g._count.alumnos, 'alumno activo', 'alumnos activos')}: pásalos a otro grupo antes de archivarlo.`,
      );
    }
    if (g._count.cursos > 0) {
      throw new ConflictException(
        `«${g.nombre}» tiene ${letras(g._count.cursos, 'curso', 'cursos')}: ciérralos o muévelos antes de archivar el grupo.`,
      );
    }
    return this.prisma.grupoEscolar.update({ where: { id: g.id }, data: { archivadoEn: new Date() } });
  }

  async restaurarGrupo(tenantId: string, grupoId: string, quien: UsuarioActual) {
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    const g = await this.grupoDe(tenantId, grupoId);
    exigirGrupoEnAlcance(alcance, { nivel: g.nivel, programaId: g.programaId });
    if (!g.archivadoEn) return g;
    if (g.ciclo.cerradoEn) {
      throw new ConflictException(`El ciclo «${g.ciclo.nombre}» está cerrado: no se restauran grupos en él.`);
    }
    return this.prisma.grupoEscolar.update({ where: { id: g.id }, data: { archivadoEn: null } });
  }
}
