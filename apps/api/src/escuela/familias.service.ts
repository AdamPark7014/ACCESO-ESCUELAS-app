import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { revocarEnlaces } from '../auth/enlaces';
import { PrismaService } from '../prisma/prisma.service';
import { ConsentimientoService } from './consentimiento.service';
import type { UsuarioActual } from '../auth/tipos';
import {
  alcanceParaListar,
  dondeAlumno,
  exigirAlumnoIdEnAlcance,
  exigirFamiliaIdEnAlcance,
} from './alcance-direccion';
import { patronDeBusqueda } from './dominio/busqueda';
import type {
  AbrirAccesoPortalDto,
  ActualizarFamiliaDto,
  ActualizarRelacionDto,
  ActualizarTutorDto,
  CrearTutorDto,
  VincularAlumnoDto,
} from './dto/familias.dto';
import type { ListarFamiliasDto, ListarTutoresDto } from './dto/padron.dto';
import { type Pagina, pidioPaginar, tramo } from './dto/paginacion.dto';

const USUARIO_PUBLICO = {
  id: true,
  email: true,
  nombre: true,
  rol: true,
  activo: true,
  tenantId: true,
  tutorId: true,
  ultimoAcceso: true,
} as const;

/**
 * Orden estable para poder paginar.
 *
 * `nombre` NO es único —en el plantel sembrado 138 familias usan 133 nombres—
 * y sin un desempate Postgres puede devolver los empatados en distinto orden
 * en cada consulta. Con `skip`/`take` eso no es un detalle estético: una fila
 * puede salir dos veces en la página 2 y no salir nunca en la 3.
 */
const ORDEN_FAMILIA: Prisma.FamiliaOrderByWithRelationInput[] = [
  { nombre: 'asc' },
  { id: 'asc' },
];

const INCLUDE_FAMILIA = {
  tutores: {
    include: { usuario: { select: USUARIO_PUBLICO } },
  },
  // Grupo + vínculos tutor–alumno viajan con la página: la web no necesita
  // pedirse el padrón entero de `/alumnos` solo para pintar 25 familias.
  alumnos: {
    include: {
      persona: true,
      grupo: { select: { id: true, nombre: true } },
      tutores: {
        include: { tutor: { select: { id: true, nombre: true } } },
      },
    },
  },
} as const;

type FamiliaConGente = Prisma.FamiliaGetPayload<{ include: typeof INCLUDE_FAMILIA }>;

@Injectable()
export class FamiliasService {
  constructor(
    private readonly prisma: PrismaService,
    /**
     * Para mantener honesto `Persona.consintioBiometricos` cuando cambia
     * quién puede consentir. Desvincular a un tutor o quitarle la facultad
     * altera quién respalda el trato del rostro de un menor, y ese espejo es
     * lo que decide si el torniquete acepta la cara.
     */
    private readonly consentimientos: ConsentimientoService,
  ) {}

  /**
   * El recorte de una dirección con nivel o carrera (decisión de Adam, 05-12-2026):
   * `undefined` si quien pide ve todo. Una familia entra solo si tiene un hijo dentro.
   */
  async dondeDeDireccion(
    tenantId: string,
    quien: UsuarioActual,
  ): Promise<Prisma.AlumnoWhereInput | undefined> {
    const alcance = await alcanceParaListar(this.prisma, tenantId, quien);
    return alcance.tipo === 'TODO' ? undefined : dondeAlumno(alcance);
  }

  /**
   * Las ESCRITURAS sobre una familia o sus adultos también se recortan (revisión fría, 05-12-2026): sin esto
   * una dirección de primaria le ponía contraseña al tutor de una familia de secundaria y entraba como él.
   * `todos` para las que toman una cuenta (correo, abrir portal, contraseña); `alMenosUno` para el resto.
   */
  exigirFamiliaEnAlcance(
    tenantId: string,
    quien: UsuarioActual,
    familiaId: string,
    modo: 'alMenosUno' | 'todos' = 'alMenosUno',
  ): Promise<void> {
    return exigirFamiliaIdEnAlcance(this.prisma, tenantId, quien, familiaId, modo);
  }

  /** El menor de un vínculo (alta, parentesco, baja) tiene que caer en el alcance de quien lo toca. */
  exigirAlumnoEnAlcance(tenantId: string, quien: UsuarioActual, alumnoId: string): Promise<void> {
    return exigirAlumnoIdEnAlcance(this.prisma, tenantId, quien, alumnoId);
  }

  /**
   * Padrón de familias.
   *
   * Sin parámetros devuelve el arreglo completo, exactamente como antes: la
   * web lo consume así en cuatro pantallas. Con `pagina` o `porPagina` pasa a
   * `{ total, pagina, porPagina, lista }`. Ver `dto/paginacion.dto.ts`.
   */
  async listar(
    tenantId: string,
    consulta: ListarFamiliasDto = {},
    /** Recorte de una dirección con nivel o carrera (`dondeDeDireccion`). */
    donde?: Prisma.AlumnoWhereInput,
  ): Promise<FamiliaConGente[] | Pagina<FamiliaConGente>> {
    const where = await this.filtroFamilias(tenantId, consulta, donde);
    // Con recorte, los hijos de otro nivel ni siquiera viajan en la ficha de la familia.
    const include = donde
      ? ({ ...INCLUDE_FAMILIA, alumnos: { ...INCLUDE_FAMILIA.alumnos, where: donde } } as typeof INCLUDE_FAMILIA)
      : INCLUDE_FAMILIA;

    if (!pidioPaginar(consulta)) {
      return this.prisma.familia.findMany({
        where,
        include,
        orderBy: ORDEN_FAMILIA,
      });
    }

    const { pagina, porPagina, skip, take } = tramo(consulta);
    const [total, lista] = await Promise.all([
      this.prisma.familia.count({ where }),
      this.prisma.familia.findMany({
        where,
        include,
        orderBy: ORDEN_FAMILIA,
        skip,
        take,
      }),
    ]);
    return { total, pagina, porPagina, lista };
  }

  /**
   * Las familias que casan con lo tecleado, **sin que los acentos estorben**.
   *
   * `contains` + `mode: 'insensitive'` ignora mayúsculas y NO acentos. Medido
   * en el sembrado: `?q=martinez` devolvía 0 y `?q=Martínez` devolvía 20, con
   * 165 de 202 alumnos llevando acento o eñe. En un padrón mexicano eso es un
   * buscador roto para la mayoría, y nadie teclea tildes al buscar.
   *
   * Busca por nombre de la familia, por el de cualquiera de sus adultos, por
   * su correo y por el de cualquiera de sus hijos — que es como se busca de
   * verdad en una ventanilla: «los Gómez», «la mamá de Sofía».
   */
  private async familiasQueCasan(tenantId: string, q: string): Promise<string[]> {
    const patron = patronDeBusqueda(q);
    const filas = await this.prisma.$queryRaw<Array<{ id: string }>>`
      select distinct f."id"
        from "Familia" f
        left join "Tutor" t on t."familiaId" = f."id"
        left join "Alumno" a on a."familiaId" = f."id"
        left join "Persona" p on p."id" = a."personaId"
       where f."tenantId" = ${tenantId}
         and (
              translate(lower(f."nombre"), 'áéíóúüñ', 'aeiouun') like ${patron} escape '\'
           or translate(lower(t."nombre"), 'áéíóúüñ', 'aeiouun') like ${patron} escape '\'
           or translate(lower(t."email"),  'áéíóúüñ', 'aeiouun') like ${patron} escape '\'
           or translate(lower(p."nombre"), 'áéíóúüñ', 'aeiouun') like ${patron} escape '\'
         )
    `;
    return filas.map((f) => f.id);
  }

  /** Los adultos que casan, con el mismo plegado. Ver `familiasQueCasan`. */
  private async tutoresQueCasan(tenantId: string, q: string): Promise<string[]> {
    const patron = patronDeBusqueda(q);
    const filas = await this.prisma.$queryRaw<Array<{ id: string }>>`
      select distinct t."id"
        from "Tutor" t
        left join "Familia" f on f."id" = t."familiaId"
       where t."tenantId" = ${tenantId}
         and (
              translate(lower(t."nombre"),   'áéíóúüñ', 'aeiouun') like ${patron} escape '\'
           or translate(lower(t."email"),    'áéíóúüñ', 'aeiouun') like ${patron} escape '\'
           or translate(lower(t."telefono"), 'áéíóúüñ', 'aeiouun') like ${patron} escape '\'
           or translate(lower(f."nombre"),   'áéíóúüñ', 'aeiouun') like ${patron} escape '\'
         )
    `;
    return filas.map((r) => r.id);
  }

  private async filtroFamilias(
    tenantId: string,
    consulta: ListarFamiliasDto,
    donde?: Prisma.AlumnoWhereInput,
  ): Promise<Prisma.FamiliaWhereInput> {
    const q = consulta.q?.trim();
    const falta = consulta.falta;
    const sinPortal = consulta.sinPortal || falta === 'sin-portal';

    const faltaWhere: Prisma.FamiliaWhereInput =
      falta === 'sin-tutores'
        ? { tutores: { none: {} } }
        : falta === 'sin-hijos'
          ? { alumnos: { none: {} } }
          : falta === 'hijos-sin-tutor'
            ? { alumnos: { some: { tutores: { none: {} } } } }
            : {};

    return {
      tenantId,
      // «Quién no puede entrar al portal»: sin cuenta, o con la cuenta apagada.
      // Es la pregunta con la que arranca este módulo — 231 de 232 adultos.
      ...(sinPortal
        ? {
            tutores: {
              some: {
                OR: [{ usuario: { is: null } }, { usuario: { is: { activo: false } } }],
              },
            },
          }
        : {}),
      ...faltaWhere,
      ...(donde ? { AND: [{ alumnos: { some: donde } }] } : {}),
      ...(q ? { id: { in: await this.familiasQueCasan(tenantId, q) } } : {}),
    };
  }

  /**
   * Indicadores del censo sin mandar las 138 familias + 200 alumnos al browser.
   */
  async resumen(tenantId: string, donde?: Prisma.AlumnoWhereInput) {
    // Con recorte de dirección, solo cuentan las familias con algún hijo dentro y esos hijos.
    const deFamilia: Prisma.FamiliaWhereInput = donde ? { alumnos: { some: donde } } : {};
    const deTutor: Prisma.TutorWhereInput = donde ? { familia: deFamilia } : {};
    const deAlumno: Prisma.AlumnoWhereInput = donde ?? {};
    const [
      familias,
      tutores,
      conPortal,
      portalDesactivado,
      sinTutores,
      sinHijos,
      hijos,
      hijosSinTutor,
    ] = await Promise.all([
      this.prisma.familia.count({ where: { tenantId, ...deFamilia } }),
      this.prisma.tutor.count({ where: { tenantId, ...deTutor } }),
      this.prisma.tutor.count({
        where: { tenantId, ...deTutor, usuario: { is: { activo: true } } },
      }),
      this.prisma.tutor.count({
        where: { tenantId, ...deTutor, usuario: { is: { activo: false } } },
      }),
      this.prisma.familia.count({ where: { tenantId, ...deFamilia, tutores: { none: {} } } }),
      // Con recorte no hay «familias sin hijos»: sin un hijo dentro ya no son de esta dirección.
      donde
        ? Promise.resolve(0)
        : this.prisma.familia.count({ where: { tenantId, alumnos: { none: {} } } }),
      this.prisma.alumno.count({ where: { tenantId, ...deAlumno } }),
      this.prisma.alumno.count({
        where: { tenantId, ...deAlumno, activo: true, tutores: { none: {} } },
      }),
    ]);

    return {
      familias,
      tutores,
      conPortal,
      sinPortal: Math.max(0, tutores - conPortal - portalDesactivado),
      portalDesactivado,
      sinTutores,
      sinHijos,
      hijos,
      hijosSinTutor,
    };
  }

  /**
   * Adultos del plantel, página a página. Sustituye aplanar el censo entero
   * en la vista «Adultos» de Familias.
   */
  async listarTutores(
    tenantId: string,
    consulta: ListarTutoresDto = {},
    /** Recorte de una dirección con nivel o carrera (`dondeDeDireccion`). */
    donde?: Prisma.AlumnoWhereInput,
  ) {
    const q = consulta.q?.trim();
    // `sinPortal` y `q` usan cada uno su propio OR; si se aplanan juntos,
    // el segundo pisa al primero y «sin portal + María» deja de exigir portal.
    const and: Prisma.TutorWhereInput[] = [];
    // Un adulto entra solo si su familia tiene un hijo dentro del alcance de la dirección.
    if (donde) and.push({ familia: { alumnos: { some: donde } } });
    if (consulta.sinPortal) {
      and.push({
        OR: [{ usuario: { is: null } }, { usuario: { is: { activo: false } } }],
      });
    }
    if (q) {
      // Dentro del mismo `AND` que `sinPortal`, no aparte: los dos filtros se
      // suman. Ver el comentario de arriba, que Cursor dejó bien puesto.
      and.push({ id: { in: await this.tutoresQueCasan(tenantId, q) } });
    }
    const where: Prisma.TutorWhereInput = {
      tenantId,
      ...(and.length ? { AND: and } : {}),
    };

    const include = {
      usuario: { select: USUARIO_PUBLICO },
      familia: { select: { id: true, nombre: true } },
      relaciones: {
        // Con recorte, los hijos de otro nivel no se nombran en la ficha del adulto.
        ...(donde ? { where: { alumno: donde } } : {}),
        include: {
          // Solo lo que pinta la ficha del adulto: sin la CURP ni la credencial del menor (caja y recepción también
          // llegan aquí, y no las ven).
          alumno: {
            select: {
              id: true,
              activo: true,
              nivel: true,
              grupoId: true,
              persona: { select: { nombre: true } },
              grupo: { select: { id: true, nombre: true } },
            },
          },
        },
      },
    } as const;

    const orden: Prisma.TutorOrderByWithRelationInput[] = [
      { familia: { nombre: 'asc' } },
      { nombre: 'asc' },
      { id: 'asc' },
    ];

    if (!pidioPaginar(consulta)) {
      return this.prisma.tutor.findMany({ where, include, orderBy: orden });
    }

    const { pagina, porPagina, skip, take } = tramo(consulta);
    const [total, lista] = await Promise.all([
      this.prisma.tutor.count({ where }),
      this.prisma.tutor.findMany({ where, include, orderBy: orden, skip, take }),
    ]);
    return { total, pagina, porPagina, lista };
  }

  crear(tenantId: string, nombre: string) {
    const limpio = nombre?.trim();
    if (!limpio) throw new BadRequestException('El nombre de la familia es obligatorio');
    return this.prisma.familia.create({
      data: { tenantId, nombre: limpio },
    });
  }

  /**
   * Corrección del nombre de la familia.
   *
   * No hay baja de familia y es deliberado: `Familia` no tiene columna
   * `activo` y sus relaciones son `onDelete: Cascade`, así que «borrar la
   * familia» borraría de verdad a sus alumnos y a sus tutores, con su historia
   * de asistencia y de cobros. Una familia que se fue del colegio se resuelve
   * dando de baja a sus alumnos (`DELETE /alumnos/:id`) y revocándoles el
   * portal a los adultos.
   */
  async actualizar(tenantId: string, familiaId: string, dto: ActualizarFamiliaDto) {
    await this.exigirFamilia(tenantId, familiaId);
    if (dto.nombre === undefined) {
      throw new BadRequestException('No hay nada que cambiar');
    }
    return this.prisma.familia.update({
      where: { id: familiaId },
      data: { nombre: dto.nombre },
    });
  }

  /**
   * Alta de tutor + Usuario rol TUTOR en el mismo tenant que la familia.
   * La contraseña es temporal; no se persiste en claro ni se devuelve el hash.
   */
  async crearTutor(tenantId: string, familiaId: string, dto: CrearTutorDto) {
    await this.exigirFamilia(tenantId, familiaId);

    const email = dto.email.toLowerCase().trim();
    const nombre = dto.nombre?.trim();
    if (!nombre) throw new BadRequestException('El nombre del tutor es obligatorio');
    if (!email) throw new BadRequestException('El correo del tutor es obligatorio');
    if (!dto.password) throw new BadRequestException('La contraseña temporal es obligatoria');

    await this.exigirCorreoLibre(tenantId, email);

    const passwordHash = await bcrypt.hash(dto.password, 10);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const tutor = await tx.tutor.create({
          data: {
            tenantId,
            familiaId,
            nombre,
            email,
            telefono: dto.telefono?.trim() || null,
          },
        });
        const usuario = await tx.usuario.create({
          data: {
            email,
            nombre,
            passwordHash,
            rol: 'TUTOR',
            tenantId,
            tutorId: tutor.id,
          },
          select: USUARIO_PUBLICO,
        });
        return { tutor, usuario };
      });
    } catch (e) {
      throw this.traducirChoque(e);
    }
  }

  /**
   * Corrección del expediente del adulto.
   *
   * El correo es lo delicado: si el tutor ya tiene cuenta, **cambia también
   * con qué correo entra al portal**, en la misma transacción. Se decidió así
   * porque la alternativa —dejar la cuenta con el correo viejo— produce un
   * expediente que dice una cosa y un inicio de sesión que exige otra, y en
   * ventanilla nadie sabría cuál de los dos vale. La contraseña no se toca:
   * corregir un correo mal tecleado no debe echar a nadie del portal.
   */
  async actualizarTutor(
    tenantId: string,
    familiaId: string,
    tutorId: string,
    dto: ActualizarTutorDto,
  ) {
    await this.exigirFamilia(tenantId, familiaId);
    const tutor = await this.exigirTutor(tenantId, familiaId, tutorId);

    const emailNuevo = dto.email?.toLowerCase().trim();
    const cambiaCorreo = Boolean(emailNuevo) && emailNuevo !== tutor.email;
    if (cambiaCorreo) {
      await this.exigirCorreoLibre(tenantId, emailNuevo!, {
        tutorId: tutor.id,
        usuarioId: tutor.usuario?.id,
      });
    }

    const datosTutor: Prisma.TutorUpdateInput = {
      ...(dto.nombre !== undefined ? { nombre: dto.nombre } : {}),
      ...(cambiaCorreo ? { email: emailNuevo! } : {}),
      ...(dto.telefono !== undefined ? { telefono: dto.telefono || null } : {}),
    };
    if (Object.keys(datosTutor).length === 0) {
      throw new BadRequestException('No hay nada que cambiar');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const actualizado = await tx.tutor.update({
          where: { id: tutor.id },
          data: datosTutor,
        });

        let usuario = null;
        if (tutor.usuario) {
          usuario = await tx.usuario.update({
            where: { id: tutor.usuario.id },
            data: {
              ...(cambiaCorreo ? { email: emailNuevo! } : {}),
              ...(dto.nombre !== undefined ? { nombre: dto.nombre } : {}),
            },
            select: USUARIO_PUBLICO,
          });
        }

        return {
          tutor: actualizado,
          usuario,
          // Para que la pantalla pueda avisar: «dile que ahora entra con…».
          correoDeAccesoCambio: cambiaCorreo && Boolean(tutor.usuario),
          correoAnterior: cambiaCorreo ? tutor.email : null,
        };
      });
    } catch (e) {
      throw this.traducirChoque(e);
    }
  }

  /**
   * Deshacer un alta equivocada de tutor. No es «dar de baja a un adulto».
   *
   * `Tutor` no tiene columna `activo` y no la voy a inventar: el esquema es de
   * otro agente. Así que la única forma de deshacer es borrar la fila, y
   * borrar solo es aceptable cuando no hay nada que perder. Por eso se exige
   * que el expediente esté virgen: sin hijos vinculados, sin consentimientos,
   * sin solicitudes ARCO, sin avisos y sin comentarios. Con cualquiera de esas
   * cosas hay historia, y la historia no se destruye — se revoca el acceso.
   *
   * Si tiene cuenta, se borra con él, pero solo si **nunca entró**. En cuanto
   * alguien entró una vez existe rastro en la bitácora, y una bitácora que
   * apunta a un usuario inexistente es justo lo que no queremos.
   */
  async eliminarTutor(tenantId: string, familiaId: string, tutorId: string) {
    await this.exigirFamilia(tenantId, familiaId);
    const tutor = await this.exigirTutor(tenantId, familiaId, tutorId);

    const [relaciones, consentimientos, arco, notificaciones, comentarios, conversaciones] = await Promise.all([
      this.prisma.relacionTutorAlumno.count({ where: { tutorId } }),
      this.prisma.consentimiento.count({ where: { tutorId } }),
      this.prisma.solicitudArco.count({ where: { tutorId } }),
      this.prisma.notificacion.count({ where: { tutorId } }),
      this.prisma.comentarioTarea.count({ where: { autorTutorId: tutorId } }),
      // Los mensajes directos no se borran (decisión de Adam, 05-12): la conversación cuelga del tutor en cascada.
      this.prisma.conversacion.count({ where: { tenantId, tutorId } }),
    ]);

    const estorba: string[] = [];
    if (relaciones) estorba.push(`${relaciones} alumno(s) vinculado(s)`);
    if (consentimientos) estorba.push(`${consentimientos} consentimiento(s)`);
    if (arco) estorba.push(`${arco} solicitud(es) de privacidad`);
    if (notificaciones) estorba.push(`${notificaciones} aviso(s) enviado(s)`);
    if (comentarios) estorba.push(`${comentarios} comentario(s) en el aula`);
    if (conversaciones) estorba.push(`${conversaciones} conversación(es) con maestros`);
    if (tutor.usuario?.ultimoAcceso) estorba.push('ya entró al portal alguna vez');

    if (estorba.length > 0) {
      throw new ConflictException(
        `Este adulto ya tiene historia (${estorba.join(', ')}). No se borra: ` +
          'desvincula a sus hijos y revócale el acceso al portal.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      if (tutor.usuario) {
        await tx.usuario.delete({ where: { id: tutor.usuario.id } });
      }
      await tx.tutor.delete({ where: { id: tutor.id } });
    });

    return { eliminado: true, tutorId, cuentaEliminada: Boolean(tutor.usuario) };
  }

  /* ── Acceso al portal ──────────────────────────────────────────────────── */

  /**
   * Le abre el portal a un tutor que YA está en el padrón.
   *
   * Este es el agujero que tapa el módulo: `POST /familias/:id/tutores` crea
   * expediente y cuenta a la vez, así que para los 231 adultos que ya estaban
   * dados de alta sin cuenta no había camino — crear un usuario suelto es
   * `POST /tenants/:id/usuarios`, solo de ADMIN, en otra pantalla que no sabe
   * de familias. Un director no lo podía resolver.
   *
   * **La contraseña la pone quien da el alta, no el servidor.** Es el mismo
   * trato que `UsuariosService.restablecerPassword` y que `crearTutor`: llega
   * en el cuerpo, se guarda con bcrypt y **nunca vuelve en la respuesta**.
   * Generarla aquí obligaría a devolverla en claro en un JSON —que viaja al
   * navegador y queda en su historial— o a mandarla por correo o WhatsApp, un
   * canal que este sistema no controla y que además acabaría en el cuerpo de
   * una notificación. El campo se llama `password` a propósito: así el
   * saneador de la bitácora (`auditoria/redact.ts`) lo tapa por nombre.
   *
   * **Un tutor sin hijos vinculados sí puede entrar**, y se avisa. Bloquearlo
   * rompería el orden natural del alta —primero los adultos, después los
   * niños— y dejaría fuera a los 231 casos reales; además el portal no es solo
   * el listado de hijos: por ahí llegan los avisos del plantel y ahí se paga.
   * Lo que no se hace es dejar que el director se entere en la queja del padre:
   * la respuesta lo dice con `advertencia`.
   */
  async abrirAccesoPortal(
    tenantId: string,
    familiaId: string,
    tutorId: string,
    dto: AbrirAccesoPortalDto,
  ) {
    await this.exigirFamilia(tenantId, familiaId);
    const tutor = await this.exigirTutor(tenantId, familiaId, tutorId);

    const email = tutor.email?.toLowerCase().trim();
    if (!email) {
      throw new BadRequestException(
        'Este adulto no tiene correo en el expediente. Corrígelo antes de darle acceso.',
      );
    }

    const alumnosVinculados = await this.prisma.relacionTutorAlumno.count({
      where: { tutorId },
    });
    const advertencia =
      alumnosVinculados === 0
        ? 'Este adulto no tiene hijos vinculados: entrará al portal y no verá alumnos. ' +
          'Vincúlalo a sus hijos desde la ficha de la familia.'
        : null;

    const passwordHash = await bcrypt.hash(dto.password, 10);

    // Ya tenía cuenta y está apagada: esto es reabrirle la puerta, misma
    // intención. Se reactiva y se le pone contraseña nueva, porque quien la
    // sabía cuando se apagó puede no ser quien la pide ahora.
    if (tutor.usuario) {
      if (tutor.usuario.activo) {
        throw new ConflictException(
          'Este adulto ya tiene acceso al portal. Si olvidó su contraseña, usa ' +
            'POST .../acceso-portal/password para reponérsela.',
        );
      }
      const ahora = new Date();
      const usuario = await this.prisma.usuario.update({
        where: { id: tutor.usuario.id },
        data: { activo: true, passwordHash, sesionesValidasDesde: ahora },
        select: USUARIO_PUBLICO,
      });
      // Los enlaces que quedaron de antes de apagarla no pueden volver a cambiar esta contraseña.
      await revocarEnlaces(this.prisma, tutor.usuario.id, ahora);
      return { estado: 'REACTIVADA' as const, usuario, alumnosVinculados, advertencia };
    }

    // El correo del expediente puede estar ocupado por otra cuenta —personal
    // del colegio que además es papá, o un tutor de otro plantel—. `email` es
    // único en toda la tabla `Usuario`, no por tenant.
    await this.exigirCorreoLibre(tenantId, email, { tutorId: tutor.id });

    try {
      const usuario = await this.prisma.usuario.create({
        data: {
          email,
          nombre: tutor.nombre,
          passwordHash,
          rol: 'TUTOR',
          tenantId,
          tutorId: tutor.id,
        },
        select: USUARIO_PUBLICO,
      });
      return { estado: 'CREADA' as const, usuario, alumnosVinculados, advertencia };
    } catch (e) {
      throw this.traducirChoque(e);
    }
  }

  /**
   * Repone la contraseña de un tutor que ya tiene portal.
   *
   * Va aparte de `abrirAccesoPortal` para que la bitácora distinga «se le
   * abrió el portal» de «se le repuso la contraseña»: son dos preguntas
   * distintas cuando alguien audita el plantel. Mismo trato que el reset de
   * `UsuariosService`: la contraseña llega, no se inventa ni se devuelve.
   */
  async reponerPasswordPortal(
    tenantId: string,
    familiaId: string,
    tutorId: string,
    dto: AbrirAccesoPortalDto,
  ) {
    await this.exigirFamilia(tenantId, familiaId);
    const tutor = await this.exigirTutor(tenantId, familiaId, tutorId);
    if (!tutor.usuario) {
      throw new NotFoundException(
        'Este adulto no tiene cuenta de portal. Ábresela con POST .../acceso-portal.',
      );
    }

    const ahora = new Date();
    await this.prisma.usuario.update({
      where: { id: tutor.usuario.id },
      // Igual que el reset de administración: cierra las sesiones abiertas y los enlaces pendientes.
      data: { passwordHash: await bcrypt.hash(dto.password, 10), sesionesValidasDesde: ahora },
    });
    await revocarEnlaces(this.prisma, tutor.usuario.id, ahora);
    return { ok: true, usuarioId: tutor.usuario.id };
  }

  /**
   * Le quita el portal a un tutor sin borrar nada.
   *
   * Apagar la cuenta —no destruirla— es lo que hace `UsuariosService` y por la
   * misma razón: la bitácora apunta a ella. Surte efecto de inmediato aunque
   * el tutor tenga un token vivo, porque `AuthService.validarToken` relee al
   * usuario en cada petición y rechaza a los inactivos.
   */
  async revocarAccesoPortal(tenantId: string, familiaId: string, tutorId: string) {
    await this.exigirFamilia(tenantId, familiaId);
    const tutor = await this.exigirTutor(tenantId, familiaId, tutorId);
    if (!tutor.usuario) {
      throw new NotFoundException('Este adulto no tiene cuenta de portal');
    }
    if (!tutor.usuario.activo) {
      return { estado: 'YA_REVOCADA' as const, usuario: tutor.usuario };
    }

    const usuario = await this.prisma.usuario.update({
      where: { id: tutor.usuario.id },
      data: { activo: false },
      select: USUARIO_PUBLICO,
    });
    return { estado: 'REVOCADA' as const, usuario };
  }

  /* ── Vínculo tutor ↔ alumno ────────────────────────────────────────────── */

  async vincularAlumno(tenantId: string, familiaId: string, dto: VincularAlumnoDto) {
    await this.exigirFamilia(tenantId, familiaId);

    const tutor = await this.prisma.tutor.findFirst({
      where: { id: dto.tutorId, tenantId, familiaId },
    });
    if (!tutor) {
      throw new NotFoundException('Tutor no encontrado en esta familia');
    }

    const alumno = await this.prisma.alumno.findFirst({
      where: { id: dto.alumnoId, tenantId },
    });
    if (!alumno) {
      throw new NotFoundException('Alumno no encontrado en este plantel');
    }
    if (alumno.familiaId !== familiaId) {
      throw new BadRequestException('El alumno no pertenece a esta familia');
    }
    // CUENTAS-F1 — decisión de Adam (01-12-2026): en universidad no hay cuenta
    // de familia. El alumno es mayor de edad y decide él quién más ve sus datos.
    if (alumno.nivel === 'UNIVERSIDAD') {
      throw new BadRequestException(
        'En universidad no se vincula a la familia: el alumno es mayor de edad y decide quién ve sus datos.',
      );
    }

    const parentesco = dto.parentesco?.trim();
    if (!parentesco) throw new BadRequestException('El parentesco es obligatorio');

    try {
      return await this.prisma.relacionTutorAlumno.create({
        data: {
          tutorId: tutor.id,
          alumnoId: alumno.id,
          parentesco,
          puedeConsentir: dto.puedeConsentir ?? true,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ese tutor ya está vinculado a este alumno');
      }
      throw e;
    }
  }

  /** Corrige el parentesco o quita/da la facultad de consentir por el menor. */
  async actualizarRelacion(
    tenantId: string,
    familiaId: string,
    tutorId: string,
    alumnoId: string,
    dto: ActualizarRelacionDto,
  ) {
    const relacion = await this.exigirRelacion(tenantId, familiaId, tutorId, alumnoId);
    if (dto.parentesco === undefined && dto.puedeConsentir === undefined) {
      throw new BadRequestException('No hay nada que cambiar');
    }
    const actualizada = await this.prisma.relacionTutorAlumno.update({
      where: { id: relacion.id },
      data: {
        ...(dto.parentesco !== undefined ? { parentesco: dto.parentesco } : {}),
        ...(dto.puedeConsentir !== undefined ? { puedeConsentir: dto.puedeConsentir } : {}),
      },
    });

    // Quitarle la facultad a un tutor invalida lo que firmó, igual que
    // desvincularlo. Si era el único, el rostro deja de estar autorizado.
    if (dto.puedeConsentir !== undefined) {
      await this.consentimientos.sincronizarEspejoBiometrico(alumnoId);
      await this.consentimientos.sincronizarCuentaAlumno(alumnoId);
    }
    return actualizada;
  }

  /**
   * Desvincula a un adulto de un menor. **No borra al adulto.**
   *
   * Aquí sí se borra la fila, y es a propósito. `RelacionTutorAlumno` no es un
   * expediente: es la autorización viva que decide qué menor puede ver ese
   * adulto (`PortalFamiliaService.exigirAlumnoDelTutor` la consulta en cada
   * petición). Una autorización «apagada» que sigue en la tabla es una fuga
   * esperando a la primera consulta que olvide el filtro. La huella la deja la
   * bitácora, y por eso la ruta lleva `tutorId` y `alumnoId` en la URL: así el
   * detalle registrado dice a quién se desvinculó de quién, y no un `id` de
   * relación que después no se puede resolver contra una fila que ya no está.
   *
   * Efecto secundario que conviene saber: los consentimientos que ese tutor
   * haya otorgado por ese alumno **quedan sin efecto solos**, porque
   * `ConsentimientoService.vistasDeAlumno` deriva `tutorPuedeConsentir` de
   * esta misma relación. Se devuelve la cuenta para que la pantalla lo diga.
   */
  async desvincularAlumno(
    tenantId: string,
    familiaId: string,
    tutorId: string,
    alumnoId: string,
  ) {
    const relacion = await this.exigirRelacion(tenantId, familiaId, tutorId, alumnoId);

    const consentimientosSinEfecto = await this.prisma.consentimiento.count({
      where: { tutorId, alumnoId, estado: 'OTORGADO' },
    });

    await this.prisma.relacionTutorAlumno.delete({ where: { id: relacion.id } });

    // Sin este recálculo el niño seguía entrando con la cara después de que se
    // fuera el único adulto que lo había autorizado: la fila de consentimiento
    // sigue ahí, pero ya no la respalda nadie con facultad.
    const siguePudiendoUsarRostro =
      await this.consentimientos.sincronizarEspejoBiometrico(alumnoId);
    // Lo mismo con la cuenta propia del alumno: sin quien la autorice, se apaga.
    await this.consentimientos.sincronizarCuentaAlumno(alumnoId);

    return {
      desvinculado: true,
      siguePudiendoUsarRostro,
      tutorId,
      alumnoId,
      parentesco: relacion.parentesco,
      consentimientosSinEfecto,
    };
  }

  /* ── Guardas compartidas ───────────────────────────────────────────────── */

  private async exigirFamilia(tenantId: string, familiaId: string) {
    const familia = await this.prisma.familia.findFirst({
      where: { id: familiaId, tenantId },
    });
    if (!familia) {
      throw new NotFoundException('Familia no encontrada en este plantel');
    }
    return familia;
  }

  private async exigirTutor(tenantId: string, familiaId: string, tutorId: string) {
    const tutor = await this.prisma.tutor.findFirst({
      where: { id: tutorId, tenantId, familiaId },
      include: { usuario: { select: USUARIO_PUBLICO } },
    });
    if (!tutor) {
      throw new NotFoundException('Tutor no encontrado en esta familia');
    }
    return tutor;
  }

  private async exigirRelacion(
    tenantId: string,
    familiaId: string,
    tutorId: string,
    alumnoId: string,
  ) {
    await this.exigirFamilia(tenantId, familiaId);
    await this.exigirTutor(tenantId, familiaId, tutorId);

    const relacion = await this.prisma.relacionTutorAlumno.findUnique({
      where: { tutorId_alumnoId: { tutorId, alumnoId } },
      include: { alumno: { select: { tenantId: true } } },
    });
    if (!relacion || relacion.alumno.tenantId !== tenantId) {
      throw new NotFoundException('Ese adulto no está vinculado a ese alumno');
    }
    return relacion;
  }

  /**
   * `Usuario.email` es único en TODA la tabla y `Tutor.email` lo es por
   * plantel: hay que mirar los dos, y decir cuál chocó sin revelar de quién es
   * la otra cuenta.
   */
  private async exigirCorreoLibre(
    tenantId: string,
    email: string,
    excepto: { tutorId?: string; usuarioId?: string } = {},
  ) {
    const usuario = await this.prisma.usuario.findUnique({ where: { email } });
    if (usuario && usuario.id !== excepto.usuarioId) {
      throw new ConflictException('Ese correo ya está registrado');
    }
    const tutor = await this.prisma.tutor.findUnique({
      where: { tenantId_email: { tenantId, email } },
    });
    if (tutor && tutor.id !== excepto.tutorId) {
      throw new ConflictException('Ese correo ya está registrado');
    }
  }

  /** Carrera perdida contra un índice único: 409, no 500. */
  private traducirChoque(e: unknown): unknown {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return new ConflictException('Ese correo ya está registrado');
    }
    return e;
  }
}
