import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { RetiroHctService } from './retiro-hct.service';
import { PrismaService } from '../prisma/prisma.service';
import { patronDeBusqueda } from './dominio/busqueda';
import { NIVELES_SIN_TUTOR } from './dominio/cuenta-alumno';
import { hayAlerta } from './dominio/ficha-medica';
import { grupoAdmiteAlNivel, mensajeGrupoDeOtroNivel } from './dominio/grupo-nivel';
import { Prisma, TipoPersona, type NivelEscolar } from '@prisma/client';
import type { ActualizarAlumnoDto } from './dto/alumnos.dto';
import type { ListarAlumnosDto } from './dto/padron.dto';
import { type Pagina, pidioPaginar, tramo } from './dto/paginacion.dto';
import type { UsuarioActual } from '../auth/tipos';
import {
  alcanceDeLaDireccion,
  alcanceParaListar,
  dondeAlumno,
  exigirAlumnoEnAlcance,
  exigirAlumnoIdEnAlcance,
  exigirFamiliaIdEnAlcance,
} from './alcance-direccion';
import { cancelarCargosPorBaja, generarCargosDeInscripcion, reabrirCargosPorReingreso } from './plan-cobro.service';
import { aplicarGrupoFijo } from './inscripcion-seccion';

const INCLUDE_ALUMNO = {
  persona: true,
  grupo: true,
  familia: true,
  tutores: { include: { tutor: true } },
} as const;

type AlumnoDelPadron = Prisma.AlumnoGetPayload<{ include: typeof INCLUDE_ALUMNO }>;

/**
 * Orden estable para poder paginar.
 *
 * `creadoEn` empata muchísimo —en el plantel sembrado 202 alumnos comparten 3
 * marcas de tiempo, porque los sembró el mismo script— y con empates Postgres
 * no garantiza el mismo orden entre dos consultas. Sin desempate, `skip`/`take`
 * repetiría filas en una página y se saltaría otras. El `id` desempata.
 */
const ORDEN_ALUMNO: Prisma.AlumnoOrderByWithRelationInput[] = [
  { creadoEn: 'desc' },
  { id: 'desc' },
];

/**
 * El recorte del padrón. `grupoIds` es el del DOCENTE (sus grupos); `donde` es el de
 * una dirección con nivel o carrera (decisión de Adam, 05-12-2026): se suman con AND.
 */
export interface AlcancePadron {
  grupoIds?: string[];
  donde?: Prisma.AlumnoWhereInput;
}

/** `?grupoId=sin-grupo` trae a los que todavía no tienen grupo asignado. */
const SIN_GRUPO = 'sin-grupo';

@Injectable()
export class AlumnosService {
  constructor(
    private readonly prisma: PrismaService,
    /** Opcional para que las pruebas que construyen el servicio a mano sigan igual. */
    @Optional() private readonly retiro?: RetiroHctService,
  ) {}

  /**
   * El recorte de una dirección con nivel o carrera: `undefined` si quien pide ve
   * todo (administración, rectoría, los demás papeles), y el `where` de Prisma si no.
   * Sin asignación, el `where` no deja pasar a nadie (falla cerrado).
   */
  async recorteDeDireccion(tenantId: string, quien: UsuarioActual): Promise<AlcancePadron | undefined> {
    const alcance = await alcanceParaListar(this.prisma, tenantId, quien);
    return alcance.tipo === 'TODO' ? undefined : { donde: dondeAlumno(alcance) };
  }

  /** Lanza 403 si el alumno es de otro nivel o carrera que la dirección que pide. */
  exigirEnAlcance(tenantId: string, quien: UsuarioActual, alumnoId: string) {
    return exigirAlumnoIdEnAlcance(this.prisma, tenantId, quien, alumnoId);
  }

  /** El alta también: una dirección con nivel o carrera no da de alta a un alumno de otro nivel u otra carrera. */
  async exigirNuevoEnAlcance(
    tenantId: string,
    quien: UsuarioActual,
    destino: { nivel: string; grupoId?: string; familiaId?: string },
  ): Promise<void> {
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'TODO') return;
    const grupo = destino.grupoId
      ? await this.prisma.grupoEscolar.findFirst({
          where: { id: destino.grupoId, tenantId },
          select: { programaId: true },
        })
      : null;
    exigirAlumnoEnAlcance(alcance, { nivel: destino.nivel, grupo });
    // Meter al alumno en una familia de otro nivel le abriría a esa dirección los adultos y los hermanos de ahí:
    // la familia de destino tiene que estar entera dentro de su alcance (una recién creada, sin hijos, sí).
    if (destino.familiaId) await exigirFamiliaIdEnAlcance(this.prisma, tenantId, quien, destino.familiaId, 'todos');
  }

  /**
   * Corregir un alumno (PATCH): además de que el alumno de hoy sea suyo, el DESTINO tiene que serlo: el nivel y el
   * grupo con que quedará, y la familia a la que pasa. Si no, la dirección sacaría al alumno de su alcance (escribe
   * fuera) o se traería una familia de otro nivel con solo mover a un alumno suyo.
   */
  async exigirCambioEnAlcance(
    tenantId: string,
    quien: UsuarioActual,
    alumnoId: string,
    cambio: { nivel?: string; grupoId?: string | null; familiaId?: string },
  ): Promise<void> {
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'TODO') return;
    if (cambio.nivel !== undefined || cambio.grupoId !== undefined) {
      const actual = await this.prisma.alumno.findFirst({
        where: { id: alumnoId, tenantId },
        select: { nivel: true, grupoId: true },
      });
      if (actual) {
        const grupoId = cambio.grupoId === undefined ? actual.grupoId : cambio.grupoId;
        const grupo = grupoId
          ? await this.prisma.grupoEscolar.findFirst({ where: { id: grupoId, tenantId }, select: { programaId: true } })
          : null;
        exigirAlumnoEnAlcance(alcance, { nivel: cambio.nivel ?? actual.nivel, grupo });
      }
    }
    if (cambio.familiaId !== undefined) {
      await exigirFamiliaIdEnAlcance(this.prisma, tenantId, quien, cambio.familiaId, 'todos');
    }
  }

  /**
   * Padrón de alumnos.
   *
   * Sin parámetros devuelve el arreglo completo, igual que siempre. Con
   * `pagina` o `porPagina` devuelve `{ total, pagina, porPagina, lista }`.
   * Los filtros solos (`q`, `grupoId`, `nivel`, `activo`) NO cambian la forma.
   * Ver `dto/paginacion.dto.ts`.
   */
  async listar(
    tenantId: string,
    consulta: ListarAlumnosDto = {},
    alcance?: AlcancePadron,
  ): Promise<AlumnoDelPadron[] | Pagina<AlumnoDelPadron>> {
    const where = await this.filtro(tenantId, consulta, alcance);

    if (!pidioPaginar(consulta)) {
      return this.prisma.alumno.findMany({
        where,
        include: INCLUDE_ALUMNO,
        orderBy: ORDEN_ALUMNO,
      });
    }

    const { pagina, porPagina, skip, take } = tramo(consulta);
    const [total, lista] = await Promise.all([
      this.prisma.alumno.count({ where }),
      this.prisma.alumno.findMany({
        where,
        include: INCLUDE_ALUMNO,
        orderBy: ORDEN_ALUMNO,
        skip,
        take,
      }),
    ]);
    return { total, pagina, porPagina, lista };
  }

  /**
   * Los alumnos cuyo nombre, familia o grupo casan con lo tecleado, **sin que
   * los acentos estorben**.
   *
   * Va en consulta cruda y no en `contains` porque Prisma no sabe plegar
   * acentos: `mode: 'insensitive'` ignora mayúsculas y nada más. Buscar
   * «martinez» devolvía cero en un padrón con veinte Martínez. Ver
   * `dominio/busqueda.ts` para el porqué del método.
   *
   * Devuelve identificadores y no filas: el resto del filtro —nivel, grupo,
   * situación— lo sigue armando Prisma, y así esta consulta no tiene que saber
   * nada de los demás criterios ni repetirlos.
   */
  private async idsQueCasan(tenantId: string, q: string): Promise<string[]> {
    const patron = patronDeBusqueda(q);
    const filas = await this.prisma.$queryRaw<Array<{ id: string }>>`
      select a."id"
        from "Alumno" a
        join "Persona" p on p."id" = a."personaId"
        left join "Familia" f on f."id" = a."familiaId"
        left join "GrupoEscolar" g on g."id" = a."grupoId"
       where a."tenantId" = ${tenantId}
         and (
              translate(lower(p."nombre"), 'áéíóúüñ', 'aeiouun') like ${patron} escape ''
           or translate(lower(f."nombre"), 'áéíóúüñ', 'aeiouun') like ${patron} escape ''
           or translate(lower(g."nombre"), 'áéíóúüñ', 'aeiouun') like ${patron} escape ''
           or exists (
                select 1
                  from "RelacionTutorAlumno" r
                  join "Tutor" t on t."id" = r."tutorId"
                 where r."alumnoId" = a."id"
                   and translate(lower(t."nombre"), 'áéíóúüñ', 'aeiouun') like ${patron} escape ''
              )
         )
    `;
    return filas.map((f) => f.id);
  }

  private async filtro(
    tenantId: string,
    consulta: ListarAlumnosDto,
    alcance?: AlcancePadron,
  ): Promise<Prisma.AlumnoWhereInput> {
    const q = consulta.q?.trim();
    // Alcance de docente: intersecta con sus grupos. Si además pidió un
    // grupoId concreto, ese gana solo si está en el alcance.
    let grupoFiltro: Prisma.AlumnoWhereInput['grupoId'];
    if (consulta.grupoId === SIN_GRUPO || consulta.pendiente === 'sin-grupo') {
      grupoFiltro = null;
    } else if (consulta.grupoId) {
      grupoFiltro = consulta.grupoId;
    } else if (alcance?.grupoIds) {
      grupoFiltro = { in: alcance.grupoIds };
    }

    const pendienteWhere: Prisma.AlumnoWhereInput =
      consulta.pendiente === 'sin-tutor'
        ? // Sin adulto con facultad: incluye cero tutores y tutores sin poder consentir.
          // Universidad no cuenta: son mayores de edad y deciden ellos.
          { tutores: { none: { puedeConsentir: true } }, nivel: { notIn: [...NIVELES_SIN_TUTOR] as NivelEscolar[] } }
        : consulta.pendiente === 'sin-autorizacion'
          ? { persona: { consintioBiometricos: false } }
          : {};

    return {
      tenantId,
      ...(consulta.activo !== undefined ? { activo: consulta.activo } : {}),
      ...(consulta.nivel ? { nivel: consulta.nivel as NivelEscolar } : {}),
      ...(grupoFiltro !== undefined ? { grupoId: grupoFiltro } : {}),
      ...pendienteWhere,
      // Dirección con nivel o carrera: se intersecta con lo pedido, no se reemplaza.
      ...(alcance?.donde ? { AND: [alcance.donde] } : {}),
      // La CURP queda fuera del buscador a propósito: es dato personal del
      // menor y cada tecleo acabaría escrito en la bitácora.
      ...(q ? { id: { in: await this.idsQueCasan(tenantId, q) } } : {}),
    };
  }

  /**
   * Indicadores del padrón sin mandar las 200+ fichas al navegador.
   * Mismos recortes de DOCENTE que `listar` (alcance por grupos).
   */
  async resumen(tenantId: string, alcance?: AlcancePadron) {
    const base: Prisma.AlumnoWhereInput = {
      tenantId,
      ...(alcance?.grupoIds ? { grupoId: { in: alcance.grupoIds } } : {}),
      ...(alcance?.donde ? { AND: [alcance.donde] } : {}),
    };
    const activos: Prisma.AlumnoWhereInput = { ...base, activo: true };
    // Los mayores de edad (universidad) no necesitan tutor: no cuentan como pendiente.
    const menores: Prisma.AlumnoWhereInput = { ...activos, nivel: { notIn: [...NIVELES_SIN_TUTOR] as NivelEscolar[] } };

    const [
      total,
      activosN,
      sinGrupo,
      sinTutor,
      sinQuienAutorice,
      sinAutorizacion,
      porGrupo,
      porNivel,
    ] = await Promise.all([
      this.prisma.alumno.count({ where: base }),
      this.prisma.alumno.count({ where: activos }),
      this.prisma.alumno.count({ where: { ...activos, grupoId: null } }),
      this.prisma.alumno.count({ where: { ...menores, tutores: { none: {} } } }),
      this.prisma.alumno.count({
        where: {
          ...menores,
          tutores: { some: {} },
          // Se suma al recorte de la dirección (`base.AND`), no lo reemplaza.
          AND: [...(alcance?.donde ? [alcance.donde] : []), { tutores: { none: { puedeConsentir: true } } }],
        },
      }),
      this.prisma.alumno.count({
        where: { ...activos, persona: { consintioBiometricos: false } },
      }),
      this.prisma.alumno.groupBy({
        by: ['grupoId'],
        where: { ...activos, grupoId: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.alumno.groupBy({
        by: ['nivel'],
        where: base,
        _count: { _all: true },
      }),
    ]);

    const idsGrupo = porGrupo
      .map((g) => g.grupoId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    const nombres =
      idsGrupo.length === 0
        ? []
        : await this.prisma.grupoEscolar.findMany({
            where: { tenantId, id: { in: idsGrupo } },
            select: { id: true, nombre: true, nivel: true },
          });
    const nombreDe = new Map(nombres.map((g) => [g.id, g]));

    return {
      total,
      activos: activosN,
      bajas: total - activosN,
      grupos: idsGrupo.length,
      sinGrupo,
      sinTutor,
      sinQuienAutorice,
      sinAutorizacion,
      gruposConAlumnos: idsGrupo
        .map((id) => ({
          id,
          nombre: nombreDe.get(id)?.nombre ?? id,
          nivel: nombreDe.get(id)?.nivel ?? null,
          alumnos: porGrupo.find((g) => g.grupoId === id)?._count._all ?? 0,
        }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
      niveles: porNivel.map((n) => n.nivel).sort(),
    };
  }

  /**
   * Matrícula mínima para el pase de lista: sin familia ni tutores.
   * La pantalla de asistencia solo necesita id/nombre/activo/nivel/grupo.
   */
  async rosterAsistencia(
    tenantId: string,
    alcance?: { grupoIds?: string[]; grupoId?: string; donde?: Prisma.AlumnoWhereInput },
  ) {
    const grupoFiltro =
      alcance?.grupoId !== undefined
        ? alcance.grupoId
        : alcance?.grupoIds
          ? { in: alcance.grupoIds }
          : undefined;
    return this.prisma.alumno.findMany({
      where: {
        tenantId,
        ...(grupoFiltro !== undefined ? { grupoId: grupoFiltro } : {}),
        ...(alcance?.donde ? { AND: [alcance.donde] } : {}),
      },
      select: {
        id: true,
        activo: true,
        nivel: true,
        grupoId: true,
        persona: { select: { id: true, nombre: true } },
        grupo: { select: { id: true, nombre: true } },
        fichaMedica: { select: { alergias: true, padecimientos: true } },
      },
      orderBy: ORDEN_ALUMNO,
    }).then((filas) =>
      // Solo la bandera: el maestro ve en el pase de lista QUIÉN tiene una alerta
      // (alergia grave o padecimiento) y abre la ficha si la necesita. La ficha
      // misma no viaja en la lista.
      filas.map(({ fichaMedica, ...a }) => ({
        ...a,
        alertaMedica: hayAlerta(
          fichaMedica
            ? {
                alergias: Array.isArray(fichaMedica.alergias) ? (fichaMedica.alergias as Array<{ gravedad?: string }>) : [],
                padecimientos: fichaMedica.padecimientos ?? '',
              } as never
            : null,
        ),
      })),
    );
  }

  async crear(params: {
    tenantId: string;
    nombre: string;
    hctPersonId: string;
    familiaId: string;
    grupoId?: string;
    nivel: NivelEscolar;
    credencialAlterna?: boolean;
  }) {
    if (params.grupoId) {
      const grupo = await this.prisma.grupoEscolar.findFirst({
        where: { id: params.grupoId, tenantId: params.tenantId },
      });
      if (!grupo) throw new NotFoundException('Grupo no encontrado en este plantel');
      // B-17 — el alta tampoco puede meter a un alumno en un grupo de otro nivel.
      this.exigirGrupoDelNivel(grupo, params.nivel);
      await this.exigirLugarEnElGrupo(grupo);
    }
    // Inscribir en un grupo genera sus cargos del ciclo según el plan de su nivel (bloque 4), en la misma transacción.
    return this.prisma.$transaction(async (tx) => {
      const alumno = await tx.alumno.create({
      data: {
        tenant: { connect: { id: params.tenantId } },
        familia: { connect: { id: params.familiaId } },
        ...(params.grupoId ? { grupo: { connect: { id: params.grupoId } } } : {}),
        nivel: params.nivel,
        credencialAlterna: params.credencialAlterna ?? params.nivel === 'PREESCOLAR',
        persona: {
          create: {
            tenantId: params.tenantId,
            hctPersonId: params.hctPersonId,
            nombre: params.nombre,
            tipo: TipoPersona.ALUMNO,
          },
        },
      },
      include: { persona: true },
      });
      if (params.grupoId) {
        // Bloque 3: estar en el grupo es estar inscrito en todas sus clases.
        await aplicarGrupoFijo(tx, params.tenantId, [alumno.id]);
        await generarCargosDeInscripcion(tx, params.tenantId, [alumno.id]);
      }
      return alumno;
    });
  }

  /**
   * Corrección de un alta. Hasta hoy la única forma de rectificar era una
   * solicitud ARCO, que es el procedimiento legal para que un padre EXIJA la
   * rectificación — no el botón de deshacer de una secretaria.
   *
   * El nombre vive en `Persona`, no en `Alumno`; aquí se escribe donde va, en
   * la misma transacción.
   */
  async actualizar(tenantId: string, alumnoId: string, dto: ActualizarAlumnoDto) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
      include: { tutores: { include: { tutor: { select: { id: true, familiaId: true } } } } },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado en este plantel');

    if (Object.keys(dto).length === 0) {
      throw new BadRequestException('No hay nada que cambiar');
    }

    if (dto.familiaId !== undefined && dto.familiaId !== alumno.familiaId) {
      await this.exigirMudanzaLimpia(tenantId, alumno, dto.familiaId);
    }

    if (dto.grupoId) {
      const grupo = await this.prisma.grupoEscolar.findFirst({
        where: { id: dto.grupoId, tenantId },
      });
      if (!grupo) throw new NotFoundException('Grupo no encontrado en este plantel');
      // B-17 — un alumno de primaria aceptado en un grupo de universidad (200). Se compara con el nivel que va
      // a quedar: el de este mismo PATCH si también lo cambia, y si no el que ya tiene.
      this.exigirGrupoDelNivel(grupo, dto.nivel ?? alumno.nivel);
      // Quedarse en su grupo no ocupa un lugar nuevo: el cupo solo se mira al llegar a uno distinto.
      if (dto.grupoId !== alumno.grupoId) await this.exigirLugarEnElGrupo(grupo);
    }

    // Reactivar a un alumno dado de baja le vuelve a ocupar un lugar: el cupo y el archivo se miran igual que al
    // inscribirlo. Si en este mismo PATCH cambia de grupo, el bloque de arriba ya revisó el nuevo.
    if (dto.activo === true && !alumno.activo && alumno.grupoId && (dto.grupoId === undefined || dto.grupoId === alumno.grupoId)) {
      const suyo = await this.prisma.grupoEscolar.findFirst({ where: { id: alumno.grupoId, tenantId } });
      if (suyo) await this.exigirLugarEnElGrupo(suyo);
    }

    const datos: Prisma.AlumnoUpdateInput = {
      ...(dto.nivel !== undefined ? { nivel: dto.nivel as NivelEscolar } : {}),
      ...(dto.curp !== undefined ? { curp: dto.curp || null } : {}),
      ...(dto.credencialAlterna !== undefined
        ? { credencialAlterna: dto.credencialAlterna }
        : {}),
      ...(dto.activo !== undefined ? { activo: dto.activo } : {}),
      ...(dto.grupoId !== undefined
        ? dto.grupoId
          ? { grupo: { connect: { id: dto.grupoId } } }
          : { grupo: { disconnect: true } }
        : {}),
      ...(dto.familiaId !== undefined ? { familia: { connect: { id: dto.familiaId } } } : {}),
      ...(dto.nombre !== undefined ? { persona: { update: { nombre: dto.nombre } } } : {}),
    };

    // El cobro sigue a la inscripción (bloque 4): la baja cancela lo futuro, el reingreso lo reabre y entrar a un
    // grupo (o cambiar de nivel) genera lo que falta. Cambiar de grupo dentro del mismo nivel no cambia nada.
    const actualizado = await this.prisma.$transaction(async (tx) => {
      const a = await tx.alumno.update({
        where: { id: alumnoId },
        data: datos,
        include: INCLUDE_ALUMNO,
      });
      // Bloque 3: cambiar de grupo da de baja las clases del grupo anterior y da de alta las del nuevo (la historia se
      // queda); la baja del alumno cierra todas sus inscripciones y el reingreso las vuelve a abrir.
      if (dto.activo !== undefined || dto.grupoId !== undefined) await aplicarGrupoFijo(tx, tenantId, [alumnoId]);
      if (dto.activo === false && alumno.activo) {
        await cancelarCargosPorBaja(tx, tenantId, alumnoId);
      } else if (a.activo && a.grupoId) {
        if (dto.activo === true && !alumno.activo) await reabrirCargosPorReingreso(tx, tenantId, alumnoId);
        if (dto.activo === true || dto.grupoId !== undefined || dto.nivel !== undefined) {
          await generarCargosDeInscripcion(tx, tenantId, [alumnoId]);
        }
      }
      return a;
    });
    // Apagar por PATCH es una baja igual que el DELETE: también sale de Hik-Connect.
    if (dto.activo === false && alumno.activo) await this.retiro?.retirarPorBaja(tenantId, alumnoId);
    return actualizado;
  }

  /** El grupo tiene que ser del nivel del alumno; si no, 400 con lo que hay que hacer. */
  /**
   * Un grupo archivado no recibe a nadie, y uno con cupo lleno tampoco: el cupo cuenta los alumnos ACTIVOS (las
   * bajas ya no ocupan lugar). Sin cupo no hay tope.
   */
  private async exigirLugarEnElGrupo(grupo: { id: string; nombre: string; cupo?: number | null; archivadoEn?: Date | null }) {
    if (grupo.archivadoEn) {
      throw new BadRequestException(`El grupo «${grupo.nombre}» está archivado: elige otro.`);
    }
    if (grupo.cupo === null || grupo.cupo === undefined) return;
    const ocupados = await this.prisma.alumno.count({ where: { grupoId: grupo.id, activo: true } });
    if (ocupados >= grupo.cupo) {
      throw new ConflictException(
        `El grupo «${grupo.nombre}» ya tiene ${ocupados} de ${grupo.cupo} alumnos: súbele el cupo o elige otro grupo.`,
      );
    }
  }

  private exigirGrupoDelNivel(grupo: { nombre: string; nivel: string }, nivelDelAlumno: string) {
    if (grupoAdmiteAlNivel(nivelDelAlumno, grupo.nivel)) return;
    throw new BadRequestException(
      mensajeGrupoDeOtroNivel({
        grupo: grupo.nombre,
        nivelDelGrupo: grupo.nivel,
        nivelDelAlumno,
      }),
    );
  }

  /**
   * Baja lógica. Es lo que hace el resto del sistema (`Usuario.activo`,
   * `Alumno.activo`) y por la misma razón: un alumno borrado se lleva por
   * delante su asistencia, sus calificaciones y sus cargos, que son
   * exactamente los papeles que el colegio tiene que poder enseñar después.
   *
   * Se reactiva con `PATCH /alumnos/:id { "activo": true }`.
   */
  async darDeBaja(tenantId: string, alumnoId: string) {
    const alumno = await this.prisma.alumno.findFirst({ where: { id: alumnoId, tenantId } });
    if (!alumno) throw new NotFoundException('Alumno no encontrado en este plantel');
    if (!alumno.activo) return { estado: 'YA_DE_BAJA' as const, alumnoId };

    await this.prisma.$transaction(async (tx) => {
      await tx.alumno.update({ where: { id: alumnoId }, data: { activo: false } });
      // Sale de todas sus clases (bloque 3); la fila se queda como historia.
      await aplicarGrupoFijo(tx, tenantId, [alumnoId]);
      // Se cancelan los cargos futuros y se quedan los vencidos (bloque 4).
      await cancelarCargosPorBaja(tx, tenantId, alumnoId);
    });
    // La baja también saca a la persona de Hik-Connect (crítica 7); si no se puede, queda en la cola.
    const hikConnect = (await this.retiro?.retirarPorBaja(tenantId, alumnoId)) ?? 'PENDIENTE';
    return { estado: 'DE_BAJA' as const, alumnoId, hikConnect };
  }

  /**
   * Mover a un menor de familia sin cortar sus vínculos deja a los adultos de
   * la familia vieja viendo sus entradas y salidas: `RelacionTutorAlumno`
   * apunta al alumno, no a la familia, y `PortalFamiliaService` la consulta
   * tal cual. Así que primero se desvincula y después se mueve.
   */
  private async exigirMudanzaLimpia(
    tenantId: string,
    alumno: { id: string; tutores: Array<{ tutor: { id: string; familiaId: string } }> },
    familiaDestinoId: string,
  ) {
    const destino = await this.prisma.familia.findFirst({
      where: { id: familiaDestinoId, tenantId },
    });
    if (!destino) throw new NotFoundException('Familia destino no encontrada en este plantel');

    const ajenos = alumno.tutores.filter((r) => r.tutor.familiaId !== familiaDestinoId);
    if (ajenos.length > 0) {
      throw new ConflictException(
        `El alumno sigue vinculado a ${ajenos.length} adulto(s) de su familia actual. ` +
          'Desvincúlalos antes de moverlo, o seguirán viendo sus entradas y salidas.',
      );
    }
  }
}
