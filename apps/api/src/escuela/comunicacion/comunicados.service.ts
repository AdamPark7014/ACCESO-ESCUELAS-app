import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import {
  ESTADOS_ACUSE,
  ETIQUETA_NIVEL,
  ETIQUETA_ROL,
  LIMITES_COMUNICADO,
  MENSAJE_NO_MANDA_COMUNICADOS,
  NIVELES_ESCOLARES,
  TIPOS_DESTINO_COMUNICADO,
  conteoDeTotales,
  esAdjuntoDeComunicado,
  etiquetaDeDestino,
  extractoDe,
  mandaComunicados,
  puedeMandarComunicadoA,
  rolDeQuienManda,
  tiposDeDestinoQuePuede,
  type DestinoDeComunicado,
  type NivelEscolar,
  type PermisosDeEnvio,
  type TipoDestinoComunicado,
} from '@escuela/dominio';
import type { UsuarioActual } from '../../auth/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { alcanceDeLaDireccion, alumnoDentro, dondeGrupo } from '../alcance-direccion';
import type { AlcanceDireccion } from '@escuela/dominio';
import { AlmacenArchivosService } from '../archivos/almacen';
import { tipoAceptado } from '../dominio/intento';
import type { ArchivoSubido } from '../entregas.service';
import { EntregasService } from '../entregas.service';
import { sanearCuerpoNotificacion } from '../mensajeria/sanear-cuerpo';
import type { CrearComunicadoDto } from './dto';
import { VinculosMensajeriaService, entrozos } from './vinculos.service';
import { inscritosEnAlguno } from '../inscripcion-seccion';

const POR_PAGINA = 30;
const POR_PAGINA_ACUSES = 50;
/** Tope de filas de un selector de destinos; si se alcanza, la respuesta lo dice (`recortado`). */
const TOPE_SELECTOR = 1000;

interface DestinoResuelto {
  tipo: TipoDestinoComunicado;
  nivel: NivelEscolar | null;
  programaId: string | null;
  grupoId: string | null;
  cursoId: string | null;
  etiqueta: string;
  /** Los grupos cuyos alumnos alcanza (para el filtro de destinatarios). */
  grupoIds: string[];
  /** Bloque 3: los cursos cuyos inscritos alcanza (un destino CURSO ya no es todo su grupo). */
  cursoIds: string[];
}

/**
 * Comunicados de la escuela a las familias y a los alumnos con cuenta (decisión de Adam por tarjeta, 05-12-2026
 * 19:59 UTC). Quién manda a dónde lo decide `@escuela/dominio/comunicados` (`puedeMandarComunicadoA`); aquí se
 * resuelven los ids contra la base, se guardan los destinatarios y se encolan los avisos.
 *
 * Toda consulta lleva `tenantId`. Un comunicado solo lo leen su autor y sus destinatarios.
 */
@Injectable()
export class ComunicadosService {
  private readonly logger = new Logger(ComunicadosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vinculos: VinculosMensajeriaService,
    private readonly entregas: EntregasService,
    private readonly almacen: AlmacenArchivosService,
  ) {}

  /* ───────────────────────── quién manda y a dónde ───────────────────────── */

  private async permisos(tenantId: string, quien: UsuarioActual): Promise<PermisosDeEnvio> {
    if (!mandaComunicados(quien)) throw new ForbiddenException(MENSAJE_NO_MANDA_COMUNICADOS);
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (rolDeQuienManda(quien) !== 'DOCENTE') {
      return { alcance, grupoIdsQueAtiende: [], cursoIdsQueAtiende: [] };
    }
    const [grupoIdsQueAtiende, cursoIdsQueAtiende] = await Promise.all([
      this.vinculos.gruposQueAtiende(tenantId, quien.id),
      this.vinculos.cursosQueDa(tenantId, quien.id),
    ]);
    return { alcance, grupoIdsQueAtiende, cursoIdsQueAtiende };
  }

  /** Lo que el selector de destinos le ofrece a este cargo: solo lo que puede elegir. */
  async destinosDisponibles(tenantId: string, quien: UsuarioActual) {
    const permisos = await this.permisos(tenantId, quien);
    const tipos = tiposDeDestinoQuePuede(quien, permisos);
    const real = rolDeQuienManda(quien);
    const alcance = permisos.alcance;

    const dondeGrupos: Record<string, unknown> =
      real === 'DOCENTE'
        ? { id: { in: permisos.grupoIdsQueAtiende.length ? [...permisos.grupoIdsQueAtiende] : ['-'] } }
        : alcance.tipo === 'SIN_ASIGNAR'
          ? { id: { in: ['-'] } }
          : dondeGrupo(alcance);
    const filas = await this.prisma.grupoEscolar.findMany({
      where: { tenantId, archivadoEn: null, ...(real === 'DOCENTE' ? {} : { ciclo: { is: { vigente: true } } }), ...dondeGrupos },
      select: { id: true, nombre: true, nivel: true, programaId: true },
      orderBy: [{ nivel: 'asc' }, { nombre: 'asc' }],
      take: TOPE_SELECTOR + 1,
    });
    let recortado = filas.length > TOPE_SELECTOR;
    const grupos = filas.slice(0, TOPE_SELECTOR);

    const cursosFilas = grupos.length
      ? await this.prisma.curso.findMany({
          where: {
            tenantId,
            grupoId: { in: grupos.map((g) => g.id) },
            ...(real === 'DOCENTE'
              ? { id: { in: permisos.cursoIdsQueAtiende.length ? [...permisos.cursoIdsQueAtiende] : ['-'] } }
              : {}),
          },
          select: { id: true, nombre: true, grupoId: true },
          orderBy: { nombre: 'asc' },
          take: TOPE_SELECTOR + 1,
        })
      : [];
    if (cursosFilas.length > TOPE_SELECTOR) recortado = true;
    const nombreGrupo = new Map(grupos.map((g) => [g.id, g.nombre]));

    let niveles: NivelEscolar[] = [];
    let programas: Array<{ id: string; nombre: string }> = [];
    if (tipos.includes('NIVEL')) {
      niveles =
        alcance.tipo === 'RECORTADO'
          ? NIVELES_ESCOLARES.filter((n) => alcance.niveles.includes(n))
          : NIVELES_ESCOLARES.filter((n) => grupos.some((g) => g.nivel === n));
    }
    if (tipos.includes('PROGRAMA')) {
      const ids = alcance.tipo === 'RECORTADO' ? alcance.programaIds : null;
      programas = await this.prisma.programaAcademico.findMany({
        where: { tenantId, activo: true, ...(ids ? { id: { in: ids.length ? ids : ['-'] } } : {}) },
        select: { id: true, nombre: true },
        orderBy: { nombre: 'asc' },
        take: TOPE_SELECTOR,
      });
    }

    return {
      puedePlantel: tipos.includes('PLANTEL'),
      tipos,
      niveles: niveles.map((nivel) => ({ nivel, etiqueta: ETIQUETA_NIVEL[nivel] })),
      programas,
      grupos: tipos.includes('GRUPO') ? grupos.map((g) => ({ id: g.id, nombre: g.nombre, nivel: g.nivel })) : [],
      cursos: tipos.includes('CURSO')
        ? cursosFilas.slice(0, TOPE_SELECTOR).map((c) => ({
            id: c.id,
            nombre: c.nombre,
            grupoId: c.grupoId,
            grupoNombre: (c.grupoId && nombreGrupo.get(c.grupoId)) || '',
          }))
        : [],
      recortado,
    };
  }

  /** Lee y valida el JSON de destinos que manda la pantalla. */
  private leerDestinos(texto: string): Array<{
    tipo: TipoDestinoComunicado;
    nivel?: string;
    programaId?: string;
    grupoId?: string;
    cursoId?: string;
  }> {
    let crudo: unknown;
    try {
      crudo = JSON.parse(texto);
    } catch {
      throw new BadRequestException('Los destinos no llegaron bien. Elígelos de nuevo.');
    }
    if (!Array.isArray(crudo) || crudo.length === 0) {
      throw new UnprocessableEntityException('Elige a quién va el comunicado.');
    }
    if (crudo.length > LIMITES_COMUNICADO.destinos) {
      throw new UnprocessableEntityException(`Un comunicado admite hasta ${LIMITES_COMUNICADO.destinos} destinos.`);
    }
    const id = (v: unknown) => (typeof v === 'string' && v.trim() && v.length <= 64 ? v.trim() : undefined);
    const vistos = new Set<string>();
    const salida: ReturnType<ComunicadosService['leerDestinos']> = [];
    for (const d of crudo as Array<Record<string, unknown>>) {
      const tipo = d?.tipo;
      if (typeof tipo !== 'string' || !(TIPOS_DESTINO_COMUNICADO as readonly string[]).includes(tipo)) {
        throw new UnprocessableEntityException('Uno de los destinos no es válido.');
      }
      const limpio = {
        tipo: tipo as TipoDestinoComunicado,
        nivel: typeof d.nivel === 'string' ? d.nivel : undefined,
        programaId: id(d.programaId),
        grupoId: id(d.grupoId),
        cursoId: id(d.cursoId),
      };
      const falta =
        (limpio.tipo === 'NIVEL' && !(NIVELES_ESCOLARES as readonly string[]).includes(limpio.nivel ?? '')) ||
        (limpio.tipo === 'PROGRAMA' && !limpio.programaId) ||
        (limpio.tipo === 'GRUPO' && !limpio.grupoId) ||
        (limpio.tipo === 'CURSO' && !limpio.cursoId);
      if (falta) throw new UnprocessableEntityException('Uno de los destinos está incompleto.');
      const llave = `${limpio.tipo}|${limpio.nivel ?? ''}|${limpio.programaId ?? ''}|${limpio.grupoId ?? ''}|${limpio.cursoId ?? ''}`;
      if (vistos.has(llave)) continue;
      vistos.add(llave);
      salida.push(limpio);
    }
    return salida;
  }

  /** Trae de la base lo que cada destino nombra (siempre dentro del colegio) y pregunta si este cargo lo puede alcanzar. */
  private async resolverDestinos(
    tenantId: string,
    quien: UsuarioActual,
    permisos: PermisosDeEnvio,
    pedidos: ReturnType<ComunicadosService['leerDestinos']>,
  ): Promise<DestinoResuelto[]> {
    const salida: DestinoResuelto[] = [];
    for (const p of pedidos) {
      let nivel: NivelEscolar | null = null;
      let programaId: string | null = null;
      let grupoId: string | null = null;
      let cursoId: string | null = null;
      let programaNombre: string | null = null;
      let grupoNombre: string | null = null;
      let cursoNombre: string | null = null;
      const grupoIds: string[] = [];
      const cursoIds: string[] = [];

      if (p.tipo === 'NIVEL') {
        nivel = p.nivel as NivelEscolar;
      } else if (p.tipo === 'PROGRAMA') {
        const prog = await this.prisma.programaAcademico.findFirst({
          where: { id: p.programaId, tenantId },
          select: { id: true, nombre: true },
        });
        if (!prog) throw new UnprocessableEntityException('Esa carrera no existe en este colegio.');
        programaId = prog.id;
        programaNombre = prog.nombre;
      } else if (p.tipo === 'GRUPO' || p.tipo === 'CURSO') {
        let idGrupo = p.grupoId;
        if (p.tipo === 'CURSO') {
          const curso = await this.prisma.curso.findFirst({
            where: { id: p.cursoId, tenantId },
            select: { id: true, nombre: true, grupoId: true },
          });
          if (!curso) throw new UnprocessableEntityException('Ese curso no existe en este colegio.');
          cursoId = curso.id;
          cursoNombre = curso.nombre;
          // Bloque 3: una sección abierta (sin grupo) todavía no recibe comunicados (TODO bloque 5: por programa).
          if (!curso.grupoId) throw new UnprocessableEntityException('Esa sección no tiene grupo: todavía no recibe comunicados.');
          idGrupo = curso.grupoId;
        }
        // Un grupo archivado no recibe comunicados (el selector ya no lo ofrece; aquí lo cierra la API).
        const grupo = await this.prisma.grupoEscolar.findFirst({
          where: { id: idGrupo, tenantId, archivadoEn: null },
          select: { id: true, nombre: true, nivel: true, programaId: true },
        });
        if (!grupo) throw new UnprocessableEntityException('Ese grupo no existe en este colegio.');
        grupoId = grupo.id;
        grupoNombre = grupo.nombre;
        nivel = grupo.nivel as NivelEscolar;
        programaId = grupo.programaId;
        // Bloque 3: a un CURSO le llegan sus inscritos; a un GRUPO, todo el grupo.
        if (p.tipo === 'CURSO') cursoIds.push(cursoId!);
        else grupoIds.push(grupo.id);
      }

      const destino: DestinoDeComunicado = { tipo: p.tipo, nivel, programaId, grupoId, cursoId };
      const veredicto = puedeMandarComunicadoA(quien, permisos, destino);
      if (!veredicto.permitido) throw new ForbiddenException(veredicto.motivo);

      salida.push({
        tipo: p.tipo,
        nivel: p.tipo === 'NIVEL' ? nivel : null,
        programaId: p.tipo === 'PROGRAMA' ? programaId : null,
        grupoId,
        cursoId,
        etiqueta: etiquetaDeDestino({ tipo: p.tipo, nivel, programaNombre, grupoNombre, cursoNombre }),
        grupoIds,
        cursoIds,
      });
    }
    return salida;
  }

  /** Los alumnos activos que alcanzan estos destinos. */
  private async alumnosDe(tenantId: string, destinos: DestinoResuelto[]): Promise<string[]> {
    if (destinos.some((d) => d.tipo === 'PLANTEL')) {
      const todos = await this.prisma.alumno.findMany({ where: { tenantId, activo: true }, select: { id: true } });
      return todos.map((a) => a.id);
    }
    const niveles = destinos.filter((d) => d.tipo === 'NIVEL').map((d) => d.nivel as NivelEscolar);
    const programaIds = destinos.filter((d) => d.tipo === 'PROGRAMA').map((d) => d.programaId as string);
    const grupoIds = new Set(destinos.flatMap((d) => d.grupoIds));
    if (programaIds.length) {
      const deCarreras = await this.prisma.grupoEscolar.findMany({
        where: { tenantId, programaId: { in: programaIds }, archivadoEn: null },
        select: { id: true },
      });
      for (const g of deCarreras) grupoIds.add(g.id);
    }
    const o: Array<Record<string, unknown>> = [];
    if (niveles.length) o.push({ nivel: { in: niveles } });
    if (grupoIds.size) o.push({ grupoId: { in: [...grupoIds] } });
    const cursoIds = [...new Set(destinos.flatMap((d) => d.cursoIds))];
    if (cursoIds.length) o.push(inscritosEnAlguno(cursoIds));
    if (o.length === 0) return [];
    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, activo: true, OR: o },
      select: { id: true },
    });
    return alumnos.map((a) => a.id);
  }

  /* ───────────────────────────── mandar ───────────────────────────── */

  async crear(tenantId: string, quien: UsuarioActual, dto: CrearComunicadoDto, archivos: ArchivoSubido[]) {
    const titulo = (dto.titulo ?? '').trim();
    const cuerpo = (dto.cuerpo ?? '').trim();
    if (!titulo) throw new UnprocessableEntityException('Escribe el título del comunicado.');
    if (!cuerpo) throw new UnprocessableEntityException('Escribe el comunicado.');
    if (archivos.length > LIMITES_COMUNICADO.adjuntos) {
      throw new BadRequestException(`Un comunicado admite hasta ${LIMITES_COMUNICADO.adjuntos} adjuntos.`);
    }

    const permisos = await this.permisos(tenantId, quien);
    const destinos = await this.resolverDestinos(tenantId, quien, permisos, this.leerDestinos(dto.destinos ?? ''));

    // Antes del antivirus: solo PDF o imagen, y por la firma de los bytes, no por la extensión.
    for (const a of archivos) {
      const tipo = tipoAceptado(a.buffer, a.originalname);
      if (!tipo || !esAdjuntoDeComunicado(tipo)) {
        throw new UnprocessableEntityException(`«${a.originalname}» no es un PDF ni una imagen.`);
      }
    }
    // El mismo filtro que las entregas: tamaño, tipo real y antivirus.
    const listos = await this.entregas.verificarArchivos(archivos);
    for (const a of listos) {
      if (!esAdjuntoDeComunicado(a.tipo)) {
        throw new UnprocessableEntityException(`«${a.nombre}» no es un PDF ni una imagen.`);
      }
    }

    const alumnoIds = await this.alumnosDe(tenantId, destinos);
    const { tutorIds, alumnoCuentaIds } = await this.destinatariosDe(tenantId, alumnoIds);
    if (tutorIds.length + alumnoCuentaIds.length === 0) {
      throw new UnprocessableEntityException(
        'Ese destino no tiene familias: no hay alumnos activos con tutor registrado. No se mandó nada.',
      );
    }

    const llaves = listos.map(() => `comunicados/${tenantId}/${randomBytes(16).toString('hex')}`);
    const ahora = new Date();
    const autorNombre = quien.nombre?.trim() || quien.email.split('@')[0] || 'Colegio';
    try {
      for (let i = 0; i < listos.length; i++) await this.almacen.guardarCifrado(llaves[i], listos[i].datos);

      const comunicado = await this.prisma.$transaction(
        async (tx) => {
          const c = await tx.comunicado.create({
            data: {
              tenantId,
              autorId: quien.id,
              autorNombre,
              autorRol: rolDeQuienManda(quien),
              titulo,
              cuerpo,
              pideConfirmacion: dto.pideConfirmacion === true,
              creadoEn: ahora,
              destinos: {
                create: destinos.map((d) => ({
                  tenantId,
                  tipo: d.tipo,
                  nivel: d.nivel,
                  programaId: d.programaId,
                  grupoId: d.grupoId,
                  cursoId: d.cursoId,
                  etiqueta: d.etiqueta,
                })),
              },
              adjuntos: {
                create: listos.map((a, i) => ({
                  tenantId,
                  llave: llaves[i],
                  nombre: a.nombre,
                  tipo: a.tipo,
                  bytes: a.datos.length,
                  sha256: createHash('sha256').update(a.datos).digest('hex'),
                  revision: a.revision,
                })),
              },
            },
          });
          for (const trozo of entrozos(tutorIds, 1000)) {
            await tx.destinatarioComunicado.createMany({
              data: trozo.map((tutorId) => ({ tenantId, comunicadoId: c.id, tutorId, creadoEn: ahora })),
            });
          }
          for (const trozo of entrozos(alumnoCuentaIds, 1000)) {
            await tx.destinatarioComunicado.createMany({
              data: trozo.map((alumnoId) => ({ tenantId, comunicadoId: c.id, alumnoId, creadoEn: ahora })),
            });
          }
          return c;
        },
        { timeout: 60_000, maxWait: 10_000 },
      );

      const avisos = await this.encolarAvisos(tenantId, comunicado, tutorIds, alumnoCuentaIds, ahora);
      return {
        id: comunicado.id,
        titulo: comunicado.titulo,
        creadoEn: comunicado.creadoEn,
        pideConfirmacion: comunicado.pideConfirmacion,
        destinatarios: {
          familias: tutorIds.length,
          alumnos: alumnoCuentaIds.length,
          total: tutorIds.length + alumnoCuentaIds.length,
        },
        adjuntos: listos.length,
        avisos,
      };
    } catch (e) {
      // Si la base no aceptó el comunicado, los archivos ya subidos no se quedan huérfanos en el almacén.
      // La limpieza es lo de menos: si falla se anota (queda un archivo cifrado huérfano) y se lanza el error real.
      await Promise.all(
        llaves.map((l) =>
          this.almacen.borrar(l).catch((err: unknown) => {
            this.logger.warn(`No se pudo borrar el adjunto huérfano ${l}: ${err instanceof Error ? err.message : String(err)}`);
          }),
        ),
      );
      throw e;
    }
  }

  /** Los tutores de esos alumnos y, de ellos, los que tienen cuenta activa propia. Todo dentro del colegio. */
  private async destinatariosDe(tenantId: string, alumnoIds: string[]) {
    const tutorIds = new Set<string>();
    const alumnoCuentaIds: string[] = [];
    for (const trozo of entrozos(alumnoIds)) {
      const relaciones = await this.prisma.relacionTutorAlumno.findMany({
        where: { alumnoId: { in: trozo } },
        select: { tutorId: true },
      });
      const candidatos = [...new Set(relaciones.map((r) => r.tutorId))];
      for (const t of entrozos(candidatos)) {
        const delColegio = await this.prisma.tutor.findMany({
          where: { tenantId, id: { in: t } },
          select: { id: true },
        });
        for (const x of delColegio) tutorIds.add(x.id);
      }
      const cuentas = await this.prisma.usuario.findMany({
        where: { tenantId, rol: 'ALUMNO', activo: true, alumnoId: { in: trozo } },
        select: { alumnoId: true },
      });
      for (const c of cuentas) if (c.alumnoId) alumnoCuentaIds.push(c.alumnoId);
    }
    return { tutorIds: [...tutorIds], alumnoCuentaIds: [...new Set(alumnoCuentaIds)] };
  }

  /**
   * Un aviso por tutor y por alumno con cuenta, una sola vez por comunicado (`claveUnica`). Va por `createMany` con
   * `skipDuplicates`: la cola es el contrato (`NotificacionesService`) y un comunicado a todo el plantel son miles de
   * filas. Un fallo aquí no tumba el comunicado, que ya quedó guardado y se ve en la bandeja.
   */
  private async encolarAvisos(
    tenantId: string,
    c: { id: string; titulo: string; cuerpo: string; pideConfirmacion: boolean },
    tutorIds: string[],
    alumnoIds: string[],
    ahora: Date,
  ): Promise<{ encolados: number; fallo: boolean }> {
    const titulo = sanearCuerpoNotificacion(c.titulo);
    const resumen = extractoDe(sanearCuerpoNotificacion(c.cuerpo), 180);
    const cuerpo = c.pideConfirmacion ? `${resumen} Te pedimos tu «Enterado».` : resumen;
    const base = {
      tenantId,
      canal: 'INAPP' as const,
      tipo: 'COMUNICADO' as const,
      titulo,
      cuerpo,
      comunicadoId: c.id,
      estado: 'PENDIENTE' as const,
      intentos: 0,
      proximoIntentoEn: ahora,
    };
    let encolados = 0;
    try {
      for (const trozo of entrozos(tutorIds, 1000)) {
        const r = await this.prisma.notificacion.createMany({
          data: trozo.map((tutorId) => ({ ...base, tutorId, claveUnica: `comunicado:${c.id}:t:${tutorId}` })),
          skipDuplicates: true,
        });
        encolados += r.count;
      }
      for (const trozo of entrozos(alumnoIds, 1000)) {
        const r = await this.prisma.notificacion.createMany({
          data: trozo.map((alumnoDestinoId) => ({
            ...base,
            alumnoDestinoId,
            claveUnica: `comunicado:${c.id}:a:${alumnoDestinoId}`,
          })),
          skipDuplicates: true,
        });
        encolados += r.count;
      }
      return { encolados, fallo: false };
    } catch (err) {
      this.logger.warn(`No se pudieron encolar los avisos del comunicado ${c.id}: ${String(err)}`);
      return { encolados, fallo: true };
    }
  }

  /* ─────────────────── lo que ve quien manda: enviados y acuses ─────────────────── */

  async enviados(tenantId: string, quien: UsuarioActual, pagina = 1) {
    const where = { tenantId, autorId: quien.id };
    const [total, filas] = await Promise.all([
      this.prisma.comunicado.count({ where }),
      this.prisma.comunicado.findMany({
        where,
        orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
        skip: (pagina - 1) * POR_PAGINA,
        take: POR_PAGINA,
        select: { id: true, titulo: true, creadoEn: true, pideConfirmacion: true },
      }),
    ]);
    const ids = filas.map((f) => f.id);
    const [destinos, totales, leidos, enterados] = ids.length
      ? await Promise.all([
          this.prisma.destinoComunicado.findMany({
            where: { tenantId, comunicadoId: { in: ids } },
            select: { comunicadoId: true, etiqueta: true },
          }),
          this.prisma.destinatarioComunicado.groupBy({
            by: ['comunicadoId'],
            where: { tenantId, comunicadoId: { in: ids } },
            _count: { _all: true },
          }),
          this.prisma.destinatarioComunicado.groupBy({
            by: ['comunicadoId'],
            where: { tenantId, comunicadoId: { in: ids }, leidoEn: { not: null } },
            _count: { _all: true },
          }),
          this.prisma.destinatarioComunicado.groupBy({
            by: ['comunicadoId'],
            where: { tenantId, comunicadoId: { in: ids }, enteradoEn: { not: null } },
            _count: { _all: true },
          }),
        ])
      : [[], [], [], []];
    const cuenta = (g: Array<{ comunicadoId: string; _count: { _all: number } }>, id: string) =>
      g.find((x) => x.comunicadoId === id)?._count._all ?? 0;
    return {
      total,
      pagina,
      porPagina: POR_PAGINA,
      items: filas.map((f) => ({
        id: f.id,
        titulo: f.titulo,
        creadoEn: f.creadoEn,
        pideConfirmacion: f.pideConfirmacion,
        destinos: destinos.filter((d) => d.comunicadoId === f.id).map((d) => d.etiqueta),
        conteos: conteoDeTotales(
          { total: cuenta(totales, f.id), leidos: cuenta(leidos, f.id), enterados: cuenta(enterados, f.id) },
          f.pideConfirmacion,
        ),
      })),
    };
  }

  /** El detalle de uno de MIS comunicados con quién lo leyó y quién confirmó. Uno ajeno es un 404. */
  async acuses(
    tenantId: string,
    quien: UsuarioActual,
    id: string,
    filtro: { estado?: (typeof ESTADOS_ACUSE)[number]; pagina?: number } = {},
  ) {
    const c = await this.prisma.comunicado.findFirst({
      where: { id, tenantId, autorId: quien.id },
      select: { id: true, titulo: true, cuerpo: true, creadoEn: true, pideConfirmacion: true },
    });
    if (!c) throw new NotFoundException('Comunicado no encontrado');
    const pagina = filtro.pagina ?? 1;
    const base = { tenantId, comunicadoId: c.id };
    const donde =
      filtro.estado === 'SIN_LEER'
        ? { ...base, leidoEn: null, enteradoEn: null }
        : filtro.estado === 'LEIDO'
          ? { ...base, leidoEn: { not: null }, enteradoEn: null }
          : filtro.estado === 'ENTERADO'
            ? { ...base, enteradoEn: { not: null } }
            : base;

    const [total, leidos, enterados, filtrados, filas, destinos, adjuntos] = await Promise.all([
      this.prisma.destinatarioComunicado.count({ where: base }),
      this.prisma.destinatarioComunicado.count({ where: { ...base, leidoEn: { not: null } } }),
      this.prisma.destinatarioComunicado.count({ where: { ...base, enteradoEn: { not: null } } }),
      this.prisma.destinatarioComunicado.count({ where: donde }),
      this.prisma.destinatarioComunicado.findMany({
        where: donde,
        orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
        skip: (pagina - 1) * POR_PAGINA_ACUSES,
        take: POR_PAGINA_ACUSES,
        select: { id: true, tutorId: true, alumnoId: true, leidoEn: true, enteradoEn: true },
      }),
      this.prisma.destinoComunicado.findMany({
        where: { tenantId, comunicadoId: c.id },
        select: { etiqueta: true },
      }),
      this.prisma.adjuntoComunicado.findMany({
        where: { tenantId, comunicadoId: c.id },
        select: { id: true, nombre: true, tipo: true, bytes: true },
      }),
    ]);

    // Una dirección con recorte puede avisar a todo el plantel (decisión de Adam, 06-12-2026), pero el recorte sigue
    // mandando en lo que LEE: fuera de su nivel o carrera ve los conteos y el estado de cada fila, no quién es quién.
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    const nombres = await this.nombresDeDestinatarios(tenantId, filas, alcance);
    return {
      comunicado: {
        id: c.id,
        titulo: c.titulo,
        cuerpo: c.cuerpo,
        creadoEn: c.creadoEn,
        pideConfirmacion: c.pideConfirmacion,
        destinos: destinos.map((d) => d.etiqueta),
        adjuntos,
      },
      conteos: conteoDeTotales({ total, leidos, enterados }, c.pideConfirmacion),
      destinatarios: {
        total: filtrados,
        pagina,
        porPagina: POR_PAGINA_ACUSES,
        items: filas.map((f) => {
          const n = nombres.get(f.id) ?? { nombre: 'Sin nombre', detalle: '' };
          return {
            id: f.id,
            nombre: n.nombre,
            tipo: f.tutorId ? ('FAMILIA' as const) : ('ALUMNO' as const),
            detalle: n.detalle,
            estado: f.enteradoEn ? 'ENTERADO' : f.leidoEn ? 'LEIDO' : 'SIN_LEER',
            leidoEn: f.leidoEn,
            enteradoEn: f.enteradoEn,
          };
        }),
      },
    };
  }

  /**
   * Nombre y una línea de contexto (de quién es mamá o papá, o el grupo) para cada fila de acuses. Con una dirección
   * recortada, un alumno fuera de su nivel o carrera sale como «Alumno de otro nivel», y una familia sin ningún hijo
   * dentro del recorte como «Familia de otro nivel»; de una familia con hijos dentro solo se nombran esos hijos.
   */
  private async nombresDeDestinatarios(
    tenantId: string,
    filas: Array<{ id: string; tutorId: string | null; alumnoId: string | null }>,
    alcance: AlcanceDireccion = { tipo: 'TODO' },
  ) {
    const salida = new Map<string, { nombre: string; detalle: string }>();
    const tutorIds = filas.map((f) => f.tutorId).filter((x): x is string => !!x);
    const alumnoIds = filas.map((f) => f.alumnoId).filter((x): x is string => !!x);

    if (tutorIds.length) {
      const [tutores, relaciones] = await Promise.all([
        this.prisma.tutor.findMany({ where: { tenantId, id: { in: tutorIds } }, select: { id: true, nombre: true } }),
        this.prisma.relacionTutorAlumno.findMany({
          where: { tutorId: { in: tutorIds } },
          select: { tutorId: true, parentesco: true, alumnoId: true },
        }),
      ]);
      const hijos = relaciones.length
        ? await this.prisma.alumno.findMany({
            where: { tenantId, activo: true, id: { in: [...new Set(relaciones.map((r) => r.alumnoId))] } },
            select: { id: true, nivel: true, grupo: { select: { programaId: true } }, persona: { select: { nombre: true } } },
          })
        : [];
      const nombreHijo = new Map(hijos.filter((h) => alumnoDentro(alcance, h)).map((h) => [h.id, h.persona.nombre]));
      const nombreTutor = new Map(tutores.map((t) => [t.id, t.nombre]));
      for (const f of filas) {
        if (!f.tutorId) continue;
        const suyos = relaciones.filter((r) => r.tutorId === f.tutorId && nombreHijo.has(r.alumnoId));
        const detalle = suyos.length
          ? `${suyos[0]!.parentesco} de ${suyos
              .slice(0, 3)
              .map((r) => nombreHijo.get(r.alumnoId))
              .join(', ')}${suyos.length > 3 ? ` y ${suyos.length - 3} más` : ''}`
          : 'Familia';
        if (alcance.tipo !== 'TODO' && !suyos.length) {
          salida.set(f.id, { nombre: 'Familia de otro nivel', detalle: '' });
          continue;
        }
        salida.set(f.id, { nombre: nombreTutor.get(f.tutorId) ?? 'Familia', detalle });
      }
    }
    if (alumnoIds.length) {
      const alumnos = await this.prisma.alumno.findMany({
        where: { tenantId, id: { in: alumnoIds } },
        select: { id: true, nivel: true, grupoId: true, grupo: { select: { programaId: true } }, persona: { select: { nombre: true } } },
      });
      const grupoIds = [...new Set(alumnos.map((a) => a.grupoId).filter((g): g is string => !!g))];
      const grupos = grupoIds.length
        ? await this.prisma.grupoEscolar.findMany({
            where: { tenantId, id: { in: grupoIds } },
            select: { id: true, nombre: true },
          })
        : [];
      const nombreGrupo = new Map(grupos.map((g) => [g.id, g.nombre]));
      const porId = new Map(alumnos.map((a) => [a.id, a]));
      for (const f of filas) {
        if (!f.alumnoId) continue;
        const a = porId.get(f.alumnoId);
        if (a && !alumnoDentro(alcance, a)) {
          salida.set(f.id, { nombre: 'Alumno de otro nivel', detalle: '' });
          continue;
        }
        salida.set(f.id, {
          nombre: a?.persona.nombre ?? 'Alumno',
          detalle: a?.grupoId ? `Alumno · ${nombreGrupo.get(a.grupoId) ?? 'sin grupo'}` : 'Alumno',
        });
      }
    }
    return salida;
  }

  /* ───────────────────────── lo que ve la familia ───────────────────────── */

  private comoDestinatario(quien: UsuarioActual): { campo: 'tutorId' | 'alumnoId'; id: string } {
    if (quien.rol === 'TUTOR' && quien.tutorId) return { campo: 'tutorId', id: quien.tutorId };
    if (quien.rol === 'ALUMNO' && quien.alumnoId) return { campo: 'alumnoId', id: quien.alumnoId };
    throw new ForbiddenException('Tu cuenta no está ligada a una familia ni a un alumno.');
  }

  async bandeja(tenantId: string, quien: UsuarioActual, pagina = 1) {
    const yo = this.comoDestinatario(quien);
    const where = { tenantId, [yo.campo]: yo.id };
    const [total, sinLeer, porConfirmar, filas] = await Promise.all([
      this.prisma.destinatarioComunicado.count({ where }),
      this.prisma.destinatarioComunicado.count({ where: { ...where, leidoEn: null } }),
      // Los que piden «Enterado» y aún no lo tienen: el pendiente que «Hoy» de la familia pone arriba.
      this.prisma.destinatarioComunicado.count({
        where: { ...where, enteradoEn: null, comunicado: { pideConfirmacion: true } },
      }),
      this.prisma.destinatarioComunicado.findMany({
        where,
        orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
        skip: (pagina - 1) * POR_PAGINA,
        take: POR_PAGINA,
        select: { comunicadoId: true, leidoEn: true, enteradoEn: true },
      }),
    ]);
    const ids = filas.map((f) => f.comunicadoId);
    const [comunicados, adjuntos] = ids.length
      ? await Promise.all([
          this.prisma.comunicado.findMany({
            where: { tenantId, id: { in: ids } },
            select: {
              id: true,
              titulo: true,
              cuerpo: true,
              autorNombre: true,
              autorRol: true,
              creadoEn: true,
              pideConfirmacion: true,
            },
          }),
          this.prisma.adjuntoComunicado.groupBy({
            by: ['comunicadoId'],
            where: { tenantId, comunicadoId: { in: ids } },
            _count: { _all: true },
          }),
        ])
      : [[], []];
    const porId = new Map(comunicados.map((c) => [c.id, c]));
    return {
      total,
      sinLeer,
      porConfirmar,
      pagina,
      porPagina: POR_PAGINA,
      items: filas.flatMap((f) => {
        const c = porId.get(f.comunicadoId);
        if (!c) return [];
        return [
          {
            id: c.id,
            titulo: c.titulo,
            extracto: extractoDe(c.cuerpo),
            autor: { nombre: c.autorNombre, etiquetaRol: ETIQUETA_ROL[c.autorRol] ?? c.autorRol },
            creadoEn: c.creadoEn,
            pideConfirmacion: c.pideConfirmacion,
            leidoEn: f.leidoEn,
            enteradoEn: f.enteradoEn,
            adjuntos: adjuntos.find((a) => a.comunicadoId === c.id)?._count._all ?? 0,
          },
        ];
      }),
    };
  }

  /**
   * Un comunicado completo. Lo abre su autor o uno de sus destinatarios; para cualquier otra cuenta no existe (404,
   * no 403: no se confirma que el id sea de un comunicado).
   */
  async ver(tenantId: string, quien: UsuarioActual, id: string) {
    const c = await this.prisma.comunicado.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        titulo: true,
        cuerpo: true,
        autorId: true,
        autorNombre: true,
        autorRol: true,
        creadoEn: true,
        pideConfirmacion: true,
      },
    });
    if (!c) throw new NotFoundException('Comunicado no encontrado');
    let acuse: { leidoEn: Date | null; enteradoEn: Date | null } | null = null;
    if (quien.rol === 'TUTOR' || quien.rol === 'ALUMNO') {
      const yo = this.comoDestinatario(quien);
      acuse = await this.prisma.destinatarioComunicado.findFirst({
        where: { tenantId, comunicadoId: id, [yo.campo]: yo.id },
        select: { leidoEn: true, enteradoEn: true },
      });
      if (!acuse) throw new NotFoundException('Comunicado no encontrado');
    } else if (c.autorId !== quien.id) {
      throw new NotFoundException('Comunicado no encontrado');
    }
    const [destinos, adjuntos] = await Promise.all([
      this.prisma.destinoComunicado.findMany({ where: { tenantId, comunicadoId: id }, select: { etiqueta: true } }),
      this.prisma.adjuntoComunicado.findMany({
        where: { tenantId, comunicadoId: id },
        select: { id: true, nombre: true, tipo: true, bytes: true },
      }),
    ]);
    return {
      id: c.id,
      titulo: c.titulo,
      cuerpo: c.cuerpo,
      autor: { nombre: c.autorNombre, etiquetaRol: ETIQUETA_ROL[c.autorRol] ?? c.autorRol },
      creadoEn: c.creadoEn,
      pideConfirmacion: c.pideConfirmacion,
      destinos: destinos.map((d) => d.etiqueta),
      adjuntos,
      leidoEn: acuse?.leidoEn ?? null,
      enteradoEn: acuse?.enteradoEn ?? null,
    };
  }

  /** «Leído»: la primera vez que se abre. Idempotente: abrirlo otra vez no mueve la hora. */
  async marcarLeido(tenantId: string, quien: UsuarioActual, id: string, ahora = new Date()) {
    const yo = this.comoDestinatario(quien);
    const fila = await this.prisma.destinatarioComunicado.findFirst({
      where: { tenantId, comunicadoId: id, [yo.campo]: yo.id },
      select: { id: true, leidoEn: true },
    });
    if (!fila) throw new NotFoundException('Comunicado no encontrado');
    const leidoEn = fila.leidoEn ?? ahora;
    if (!fila.leidoEn) {
      await this.prisma.destinatarioComunicado.updateMany({
        where: { id: fila.id, tenantId, leidoEn: null },
        data: { leidoEn },
      });
    }
    await this.apagarAviso(tenantId, id, yo, ahora);
    return { leidoEn };
  }

  /** «Enterado»: confirmar es leer. Solo si el comunicado lo pidió. */
  async enterado(tenantId: string, quien: UsuarioActual, id: string, ahora = new Date()) {
    const yo = this.comoDestinatario(quien);
    const fila = await this.prisma.destinatarioComunicado.findFirst({
      where: { tenantId, comunicadoId: id, [yo.campo]: yo.id },
      select: { id: true, leidoEn: true, enteradoEn: true, comunicado: { select: { pideConfirmacion: true } } },
    });
    if (!fila) throw new NotFoundException('Comunicado no encontrado');
    if (!fila.comunicado.pideConfirmacion) {
      throw new UnprocessableEntityException('Este comunicado no pide confirmación.');
    }
    const leidoEn = fila.leidoEn ?? ahora;
    const enteradoEn = fila.enteradoEn ?? ahora;
    if (!fila.enteradoEn || !fila.leidoEn) {
      await this.prisma.destinatarioComunicado.updateMany({
        where: { id: fila.id, tenantId },
        data: { leidoEn, enteradoEn },
      });
    }
    await this.apagarAviso(tenantId, id, yo, ahora);
    return { leidoEn, enteradoEn };
  }

  /** Abrir un comunicado apaga su aviso en la campana. De mejor esfuerzo. */
  private async apagarAviso(
    tenantId: string,
    comunicadoId: string,
    yo: { campo: 'tutorId' | 'alumnoId'; id: string },
    ahora: Date,
  ) {
    try {
      await this.prisma.notificacion.updateMany({
        where: {
          tenantId,
          comunicadoId,
          leidaEn: null,
          ...(yo.campo === 'tutorId' ? { tutorId: yo.id } : { alumnoDestinoId: yo.id }),
        },
        data: { leidaEn: ahora },
      });
    } catch (err) {
      this.logger.warn(`No se pudo apagar el aviso del comunicado ${comunicadoId}: ${String(err)}`);
    }
  }

  /** El archivo adjunto, descifrado al vuelo, para su autor o un destinatario. */
  async descargarAdjunto(tenantId: string, quien: UsuarioActual, id: string, adjuntoId: string) {
    await this.ver(tenantId, quien, id); // mismo permiso que leerlo; un ajeno recibe 404
    const adjunto = await this.prisma.adjuntoComunicado.findFirst({
      where: { id: adjuntoId, comunicadoId: id, tenantId },
    });
    if (!adjunto) throw new NotFoundException('Archivo no encontrado');
    const datos = await this.almacen.leerDescifrado(adjunto.llave);
    if (createHash('sha256').update(datos).digest('hex') !== adjunto.sha256) {
      throw new UnprocessableEntityException('El archivo no coincide con el que se mandó.');
    }
    return { nombre: adjunto.nombre, tipo: adjunto.tipo, datos };
  }
}
