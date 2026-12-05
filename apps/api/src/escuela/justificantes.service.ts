import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import { claveDeInasistencia } from './dominio/inasistencia';
import { patronDeBusqueda } from './dominio/busqueda';
import { hoyEnZona, zonaEscolar } from './dominio/zona-escolar';
import {
  alcanceDeLaDireccion,
  alcanceParaListar,
  dondeAlumno,
  exigirAlumnoEnAlcance,
} from './alcance-direccion';

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const MS_DIA = 86_400_000;

/**
 * Cuántos días naturales puede cubrir un justificante según quién lo registre.
 *
 * La ventanilla puede cubrir un semestre: hay operaciones, mudanzas y
 * incapacidades largas, y detrás hay un papel firmado que alguien archivó.
 *
 * El tutor desde el portal no. Un justificante es la llave que apaga el aviso
 * de «su hijo no llegó», y un adolescente con la contraseña de su mamá puede
 * apagarse el curso entero. Cinco días cubren la gripa, que es el 95 % de los
 * casos reales, y obligan a pasar por el colegio para cualquier cosa mayor
 * — que es exactamente lo que un colegio quiere que pase.
 */
export const MAX_DIAS_VENTANILLA = 180;
export const MAX_DIAS_TUTOR = 5;

/**
 * Cuántos días hacia atrás puede justificar el tutor.
 *
 * Uno. La mamá que avisa a las siete de la mañana siguiente porque el niño
 * amaneció con fiebre y ella no abrió el portal a tiempo es un caso real y
 * frecuente. Justificar la semana pasada, en cambio, es borrar faltas ya
 * consumadas del expediente, y eso es una decisión del colegio, no de la
 * familia.
 */
export const RETROACTIVO_MAX_DIAS_TUTOR = 1;

const MOTIVO_MAX = 300;

export interface NuevoJustificante {
  alumnoId: string;
  /** «YYYY-MM-DD» en el calendario del plantel. */
  desde: string;
  /** Inclusive. Un justificante de un día trae `hasta` = `desde`. */
  hasta: string;
  motivo: string;
  /** Solo la ventanilla puede atribuirlo a otro tutor. */
  tutorId?: string;
}

export interface FiltroJustificantes {
  alumnoId?: string;
  desde?: string;
  hasta?: string;
  /** Solo los que cubren hoy. */
  vigentes?: boolean;
}

/**
 * Justificantes: la ausencia que la familia ya avisó.
 *
 * Sin esto, la madre que llamó el lunes para decir que su hijo tiene varicela
 * recibe «su hijo no llegó al colegio» el martes, el miércoles y el jueves.
 * Un sistema que no aprende de lo que ya le dijeron es un sistema que la
 * escuela acaba apagando, y entonces tampoco avisa el día que sí importa.
 *
 * Quién puede registrar, y por qué el tutor también:
 *
 *  - **La ventanilla** (RECEPCIÓN, DIRECCIÓN, ADMIN) siempre. Es quien recibe
 *    la llamada y el papel del médico.
 *  - **El tutor desde el portal**, acotado. Es la decisión discutible y la
 *    tomo a favor: el 95 % de las ausencias avisadas son «hoy no va, está
 *    malito», y hacer que eso pase por una llamada telefónica a las 7 de la
 *    mañana significa que la mitad no se avisan y la escuela manda avisos que
 *    la familia ya sabía. La acotación —cinco días, un solo día hacia atrás,
 *    solo sus hijos, todo a bitácora— es lo que evita que la llave sirva para
 *    borrar el absentismo de un curso.
 *
 * Todo lo que se registra o se borra queda en bitácora con quién y cuándo.
 */
@Injectable()
export class JustificantesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Buscador de alumnos para registrar un justificante sin abrir el padrón
   * (decisión de Adam, 04-12-2026). Recepción no ve el padrón; aquí recibe
   * solo nombre, grupo y los tutores por nombre para anotar quién avisó.
   * Nada de CURP, rostro, familia, contactos ni dinero. Mínimo 2 letras y
   * 15 resultados: es para encontrar a un niño, no para recorrer la lista.
   */
  async buscarAlumnos(tenantId: string, q: string | undefined, quien?: UsuarioActual) {
    const texto = (q ?? '').trim();
    if (texto.length < 2) return [];
    // Dirección con nivel o carrera: solo encuentra a sus alumnos (sin asignar: a nadie).
    const alcance = quien
      ? await alcanceParaListar(this.prisma, tenantId, quien)
      : ({ tipo: 'TODO' } as const);
    // El nombre en cualquier parte; el grupo solo por el principio («4o», «3° B»):
    // con «mari» no deben salir todos los de PriMARIa.
    const patron = patronDeBusqueda(texto);
    const prefijo = patron.slice(1);
    const filas = await this.prisma.$queryRaw<Array<{ id: string }>>`
      select a."id"
        from "Alumno" a
        join "Persona" p on p."id" = a."personaId"
        left join "GrupoEscolar" g on g."id" = a."grupoId"
       where a."tenantId" = ${tenantId}
         and a."activo" = true
         and (
              translate(lower(p."nombre"), 'áéíóúüñ', 'aeiouun') like ${patron} escape ''
           or translate(lower(g."nombre"), 'áéíóúüñ', 'aeiouun') like ${prefijo} escape ''
         )
       order by (translate(lower(p."nombre"), 'áéíóúüñ', 'aeiouun') like ${patron} escape '') desc, p."nombre"
       limit 15
    `;
    if (filas.length === 0) return [];
    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, id: { in: filas.map((f) => f.id) }, ...dondeAlumno(alcance) },
      select: {
        id: true,
        persona: { select: { nombre: true } },
        grupo: { select: { nombre: true } },
        tutores: { select: { tutorId: true, parentesco: true, tutor: { select: { id: true, nombre: true } } } },
      },
    });
    const orden = new Map(filas.map((f, i) => [f.id, i]));
    return alumnos
      .sort((x, y) => (orden.get(x.id) ?? 0) - (orden.get(y.id) ?? 0))
      .map((a) => ({ ...a, activo: true }));
  }

  async registrar(tenantId: string, usuario: UsuarioActual, datos: NuevoJustificante) {
    const desde = this.exigirFecha(datos.desde, 'desde');
    const hasta = this.exigirFecha(datos.hasta, 'hasta');
    if (hasta < desde) {
      throw new BadRequestException({
        error: 'RANGO_INVERTIDO',
        message: '«hasta» no puede ser anterior a «desde».',
      });
    }

    const motivo = (datos.motivo ?? '').trim();
    if (motivo.length === 0) {
      throw new BadRequestException({
        error: 'MOTIVO_REQUERIDO',
        message: 'Un justificante sin motivo no sirve de nada dentro de seis meses.',
      });
    }
    if (motivo.length > MOTIVO_MAX) {
      throw new BadRequestException({
        error: 'MOTIVO_MUY_LARGO',
        message: `El motivo no puede pasar de ${MOTIVO_MAX} caracteres.`,
      });
    }

    const esTutor = usuario.rol === 'TUTOR';
    const dias = this.diasInclusive(desde, hasta);
    const tope = esTutor ? MAX_DIAS_TUTOR : MAX_DIAS_VENTANILLA;
    if (dias > tope) {
      throw new BadRequestException({
        error: 'RANGO_MUY_LARGO',
        message: esTutor
          ? `Desde el portal se pueden justificar hasta ${MAX_DIAS_TUTOR} días. Para una ausencia más larga, habla con el colegio.`
          : `Un justificante no puede cubrir más de ${MAX_DIAS_VENTANILLA} días.`,
      });
    }

    const hoy = hoyEnZona({ zona: zonaEscolar() });
    if (esTutor) {
      const limite = this.sumarDias(hoy, -RETROACTIVO_MAX_DIAS_TUTOR);
      if (desde < limite) {
        throw new BadRequestException({
          error: 'RETROACTIVO_NO_PERMITIDO',
          message:
            'Desde el portal solo se puede justificar desde ayer en adelante. ' +
            'Para una falta anterior, el colegio tiene que registrarla.',
        });
      }
    }

    const alumno = await this.exigirAlumno(tenantId, datos.alumnoId);
    if (!esTutor) {
      exigirAlumnoEnAlcance(await alcanceDeLaDireccion(this.prisma, tenantId, usuario), alumno);
    }
    const tutorId = await this.resolverTutor(tenantId, usuario, datos, alumno.id);

    const creado = await this.prisma.justificante.create({
      data: {
        tenantId,
        alumnoId: alumno.id,
        desde: this.aFecha(desde),
        hasta: this.aFecha(hasta),
        motivo,
        registradoPorId: usuario.id,
        tutorId,
      },
      include: { alumno: { select: { persona: { select: { nombre: true } } } } },
    });

    // Apaga avisos ya encolados del rango. Sin esto, la mamá justifica a las
    // 7:05 y a las 7:12 le llega «su hijo no llegó» porque el cron ya había
    // dejado la fila en PENDIENTE. Los ENVIADO no se tocan: eso ya salió.
    await this.descartarAvisosPendientes(tenantId, alumno.id, desde, hasta);

    return this.aSalida(creado);
  }

  /**
   * Marca DESCARTADO cada `INASISTENCIA` PENDIENTE cuya clave cubre un día
   * del justificante. La clave es el contrato con S1 (`inasistencia:alumno:fecha`).
   */
  private async descartarAvisosPendientes(
    tenantId: string,
    alumnoId: string,
    desde: string,
    hasta: string,
  ) {
    const claves: string[] = [];
    for (let d = desde; d <= hasta; d = this.sumarDias(d, 1)) {
      claves.push(claveDeInasistencia(alumnoId, d));
    }
    if (claves.length === 0) return;
    await this.prisma.notificacion.updateMany({
      where: {
        tenantId,
        tipo: 'INASISTENCIA',
        estado: 'PENDIENTE',
        claveUnica: { in: claves },
      },
      data: {
        estado: 'DESCARTADO',
        error: 'Justificado: la familia o el colegio avisó la ausencia',
      },
    });
  }

  async listar(tenantId: string, usuario: UsuarioActual, filtros: FiltroJustificantes = {}) {
    const alumnosPermitidos = await this.alcanceDeAlumnos(tenantId, usuario, filtros.alumnoId);

    const where: Record<string, unknown> = { tenantId };
    if (alumnosPermitidos) where.alumnoId = { in: alumnosPermitidos };
    else if (filtros.alumnoId) where.alumnoId = filtros.alumnoId;
    // Dirección con nivel o carrera: solo los justificantes de sus alumnos.
    const alcance = await alcanceParaListar(this.prisma, tenantId, usuario);
    if (alcance.tipo !== 'TODO') where.alumno = dondeAlumno(alcance);

    if (filtros.vigentes) {
      const hoy = this.aFecha(hoyEnZona({ zona: zonaEscolar() }));
      where.desde = { lte: hoy };
      where.hasta = { gte: hoy };
    } else {
      // Se pide por rango de COBERTURA, no de creación: «qué justificantes
      // tapan esta semana» es la pregunta que hace la escuela.
      if (filtros.hasta) where.desde = { lte: this.aFecha(this.exigirFecha(filtros.hasta, 'hasta')) };
      if (filtros.desde) where.hasta = { gte: this.aFecha(this.exigirFecha(filtros.desde, 'desde')) };
    }

    const filas = await this.prisma.justificante.findMany({
      where,
      include: {
        alumno: { select: { persona: { select: { nombre: true } } } },
        tutor: { select: { nombre: true } },
      },
      orderBy: [{ desde: 'desc' }, { creadoEn: 'desc' }],
      take: 500,
    });

    return filas.map((f) => this.aSalida(f));
  }

  /**
   * Quitar un justificante. Es una operación con consecuencias: el alumno
   * vuelve a ser avisable ese día, y la falta reaparece en el expediente.
   *
   * El tutor solo puede quitar los que él mismo registró. Un justificante que
   * puso la ventanilla —con el papel del médico en la mano— no lo borra la
   * familia desde el teléfono.
   */
  async quitar(tenantId: string, usuario: UsuarioActual, id: string) {
    const existente = await this.prisma.justificante.findFirst({
      where: { id, tenantId },
      include: {
        alumno: {
          select: {
            persona: { select: { nombre: true } },
            nivel: true,
            grupo: { select: { programaId: true } },
          },
        },
      },
    });
    if (!existente) throw new NotFoundException('Justificante no encontrado');
    if (usuario.rol !== 'TUTOR') {
      exigirAlumnoEnAlcance(
        await alcanceDeLaDireccion(this.prisma, tenantId, usuario),
        existente.alumno as { nivel: string; grupo?: { programaId: string | null } | null },
      );
    }

    if (usuario.rol === 'TUTOR') {
      const mios = await this.alumnosDelTutor(tenantId, usuario);
      if (!mios.includes(existente.alumnoId)) {
        throw new ForbiddenException('Ese justificante no es de un hijo tuyo');
      }
      if (existente.registradoPorId !== usuario.id) {
        throw new ForbiddenException(
          'Solo el colegio puede quitar un justificante que registró el colegio',
        );
      }
    }

    await this.prisma.justificante.delete({ where: { id } });
    return { quitado: true, ...this.aSalida(existente) };
  }

  // ── Interno ───────────────────────────────────────────────────────────────

  private exigirFecha(fecha: string, campo: string): string {
    if (!FECHA_ISO.test(fecha ?? '')) {
      throw new BadRequestException({
        error: 'FECHA_INVALIDA',
        message: `«${campo}» va como YYYY-MM-DD, en el calendario del plantel.`,
      });
    }
    return fecha;
  }

  /** `@db.Date` guarda la fecha del calendario: se ancla a medianoche UTC. */
  private aFecha(iso: string): Date {
    return new Date(`${iso}T00:00:00.000Z`);
  }

  private diasInclusive(desde: string, hasta: string): number {
    return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / MS_DIA) + 1;
  }

  private sumarDias(iso: string, dias: number): string {
    return new Date(Date.parse(`${iso}T00:00:00Z`) + dias * MS_DIA).toISOString().slice(0, 10);
  }

  private async exigirAlumno(tenantId: string, alumnoId: string) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
      select: { id: true, tenantId: true, nivel: true, grupo: { select: { programaId: true } } },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado en este plantel');
    return alumno;
  }

  private async alumnosDelTutor(tenantId: string, usuario: UsuarioActual): Promise<string[]> {
    if (!usuario.tutorId) {
      throw new ForbiddenException('Tu cuenta de tutor no está vinculada a una familia');
    }
    const filas = await this.prisma.relacionTutorAlumno.findMany({
      where: { tutorId: usuario.tutorId, alumno: { tenantId } },
      select: { alumnoId: true },
    });
    return filas.map((f) => f.alumnoId);
  }

  /**
   * Qué alumnos puede ver quien pregunta. `null` = sin restricción (personal
   * del colegio); una lista = solo esos (tutor).
   */
  private async alcanceDeAlumnos(
    tenantId: string,
    usuario: UsuarioActual,
    alumnoIdPedido?: string,
  ): Promise<string[] | null> {
    if (usuario.rol !== 'TUTOR') return null;
    const mios = await this.alumnosDelTutor(tenantId, usuario);
    if (alumnoIdPedido) {
      if (!mios.includes(alumnoIdPedido)) {
        throw new ForbiddenException('Ese alumno no es hijo tuyo');
      }
      return [alumnoIdPedido];
    }
    return mios;
  }

  private async resolverTutor(
    tenantId: string,
    usuario: UsuarioActual,
    datos: NuevoJustificante,
    alumnoId: string,
  ): Promise<string | null> {
    if (usuario.rol === 'TUTOR') {
      const mios = await this.alumnosDelTutor(tenantId, usuario);
      if (!mios.includes(alumnoId)) {
        throw new ForbiddenException('Solo puedes justificar la falta de un hijo tuyo');
      }
      if (datos.tutorId && datos.tutorId !== usuario.tutorId) {
        throw new ForbiddenException('No puedes registrar un justificante a nombre de otro tutor');
      }
      return usuario.tutorId!;
    }

    if (!datos.tutorId) return null;
    const tutor = await this.prisma.tutor.findFirst({
      where: { id: datos.tutorId, tenantId },
      select: { id: true },
    });
    if (!tutor) throw new NotFoundException('Tutor no encontrado en este plantel');
    return tutor.id;
  }

  private aSalida(f: {
    id: string;
    alumnoId: string;
    desde: Date;
    hasta: Date;
    motivo: string;
    registradoPorId: string | null;
    tutorId: string | null;
    creadoEn: Date;
    alumno?: { persona: { nombre: string } };
    tutor?: { nombre: string } | null;
  }) {
    return {
      id: f.id,
      alumnoId: f.alumnoId,
      alumno: f.alumno?.persona.nombre ?? null,
      desde: f.desde.toISOString().slice(0, 10),
      hasta: f.hasta.toISOString().slice(0, 10),
      dias: this.diasInclusive(
        f.desde.toISOString().slice(0, 10),
        f.hasta.toISOString().slice(0, 10),
      ),
      motivo: f.motivo,
      registradoPorId: f.registradoPorId,
      tutorId: f.tutorId,
      tutor: f.tutor?.nombre ?? null,
      creadoEn: f.creadoEn.toISOString(),
    };
  }
}
