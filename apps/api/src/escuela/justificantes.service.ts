import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import {
  etiquetaDeCategoriaDeJustificante,
  motivoDeJustificante,
  puedeVerMotivoDeJustificante,
} from '@escuela/dominio';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import { AlmacenArchivosService } from './archivos/almacen';
import { VerificadorArchivosService, type ArchivoSubido } from './archivos/verificar';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';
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

/**
 * Quién aprueba o rechaza un justificante (decisión de Adam, 05-12-2026, e): prefectura o control
 * escolar. Administración y dirección NO: la regla es que valga solo cuando uno de los dos lo
 * aprueba. SUPER_ADMIN pasa por el comodín del guard (soporte).
 */
export const ROLES_QUE_REVISAN = ['PREFECTO', 'CONTROL_ESCOLAR', 'SUPER_ADMIN'] as const;

export type EstadoRevision = 'PENDIENTE' | 'APROBADO' | 'RECHAZADO';
type CategoriaDeJustificante = 'ENFERMEDAD' | 'CITA_MEDICA' | 'OTRO';
const ESTADOS_REVISION: readonly EstadoRevision[] = ['PENDIENTE', 'APROBADO', 'RECHAZADO'];

export interface NuevoJustificante {
  alumnoId: string;
  /** «YYYY-MM-DD» en el calendario del plantel. */
  desde: string;
  /** Inclusive. Un justificante de un día trae `hasta` = `desde`. */
  hasta: string;
  /** Por qué faltó, en lista cerrada (`ENFERMEDAD`, `CITA_MEDICA`, `OTRO`). */
  categoria?: string;
  /** Texto libre opcional (obligatorio con `OTRO`); no entra en la bitácora ni en los avisos. */
  notaReservada?: string;
  /**
   * El campo de antes (texto libre). Solo se mira si no llega `categoria`: un cliente que no se ha actualizado
   * sigue funcionando y su texto pasa a la nota reservada con la categoría `OTRO`.
   */
  motivo?: string;
  /** Solo la ventanilla puede atribuirlo a otro tutor. */
  tutorId?: string;
}

export interface FiltroJustificantes {
  alumnoId?: string;
  desde?: string;
  hasta?: string;
  /** Solo los que cubren hoy **y están aprobados**: uno pendiente o rechazado no justifica nada. */
  vigentes?: boolean;
  /** Solo los que están en ese punto de la revisión. */
  estado?: string;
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
  constructor(
    private readonly prisma: PrismaService,
    /** Opcionales para que las pruebas que construyen el servicio a mano sigan igual. */
    @Optional() private readonly almacen?: AlmacenArchivosService,
    @Optional() private readonly entregas?: VerificadorArchivosService,
  ) {}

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

    // El motivo es una categoría de lista cerrada; lo que la familia cuenta va aparte, en una nota reservada.
    const motivo = motivoDeJustificante({
      categoria: datos.categoria,
      nota: datos.notaReservada,
      motivo: datos.motivo,
    });
    if (!motivo.ok) {
      throw new BadRequestException({ error: motivo.error, message: motivo.mensaje });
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
        // `motivo` guarda la etiqueta: es lo que leen el expediente y la inasistencia, nunca el texto libre.
        motivo: etiquetaDeCategoriaDeJustificante(motivo.categoria),
        categoria: motivo.categoria,
        notaReservada: motivo.nota,
        registradoPorId: usuario.id,
        tutorId,
        // Nace por revisar (Adam, 05-12-2026, e): vale solo cuando prefectura o control escolar lo aprueba.
        estado: 'PENDIENTE',
      },
      include: { alumno: { select: { persona: { select: { nombre: true } } } } },
    });

    // Un justificante POR REVISAR no justifica la falta ni apaga el aviso «no llegó»: el aviso que ya
    // estaba en la cola sigue ahí. Se descarta al APROBARLO (`aprobar`), no antes. Si la familia
    // recibe el aviso entre tanto, lo que hizo ya está registrado y a la vista de quien revisa.
    // Quien registra puede no ver la categoría ni la nota que acaba de teclear (recepción): se escribe, no se lee.
    return this.aSalida(creado, undefined, this.vistaDelMotivo(usuario));
  }

  /**
   * Aprueba un justificante. Desde aquí —y solo desde aquí— vale: justifica la falta de esos días
   * (inasistencia, acumulado y expediente solo miran los aprobados) y se descartan los avisos
   * «no llegó» de esos días que todavía no salieron.
   *
   * Qué pasa con el aviso INASISTENCIA pendiente (decisión documentada, 05-12-2026):
   *  · PENDIENTE en la cola cuando se aprueba → DESCARTADO, como antes lo hacía el alta.
   *  · ENVIADO → no se recoge (ya salió).
   *  · Al registrarlo, o al rechazarlo, no se toca la cola.
   *  · Aprobar un día pasado no vuelve a encolar nada: la clave única evita avisos dobles.
   */
  async aprobar(tenantId: string, usuario: UsuarioActual, id: string, comprobanteVisto?: string | null) {
    this.exigirRevisor(usuario);
    const j = await this.cargarParaRevisar(tenantId, id);
    const r = await this.prisma.justificante.updateMany({
      where: {
        id,
        tenantId,
        estado: 'PENDIENTE',
        // Se aprueba lo que se vio: si la familia cambió o subió el comprobante mientras se revisaba, no pasa.
        ...(comprobanteVisto === undefined
          ? {}
          : { comprobanteSha256: comprobanteVisto === null ? null : { startsWith: comprobanteVisto } }),
      },
      data: { estado: 'APROBADO', revisadoPorId: usuario.id, revisadoEn: new Date(), motivoRechazo: null },
    });
    if (r.count === 0) {
      const sigue = await this.prisma.justificante.findFirst({ where: { id, tenantId }, select: { estado: true } });
      if (sigue?.estado === 'PENDIENTE') {
        throw new ConflictException({
          error: 'COMPROBANTE_CAMBIO',
          message: 'El comprobante cambió mientras lo revisabas: ábrelo de nuevo antes de aprobar.',
        });
      }
      throw this.yaRevisado();
    }
    await this.descartarAvisosPendientes(
      tenantId,
      j.alumnoId,
      j.desde.toISOString().slice(0, 10),
      j.hasta.toISOString().slice(0, 10),
      'Justificado: prefectura o control escolar aprobó el justificante',
    );
    return this.detalle(tenantId, id, usuario);
  }

  /** Rechaza un justificante. El motivo es obligatorio: la familia lo lee. No toca la cola de avisos. */
  async rechazar(tenantId: string, usuario: UsuarioActual, id: string, motivo: unknown) {
    this.exigirRevisor(usuario);
    const texto = typeof motivo === 'string' ? sanearCuerpoNotificacion(motivo).trim() : '';
    if (!texto) {
      throw new BadRequestException({
        error: 'MOTIVO_DE_RECHAZO_REQUERIDO',
        message: 'Escribe por qué se rechaza: la familia lo lee.',
      });
    }
    if (texto.length > MOTIVO_MAX) {
      throw new BadRequestException({
        error: 'MOTIVO_MUY_LARGO',
        message: `El motivo no puede pasar de ${MOTIVO_MAX} caracteres.`,
      });
    }
    await this.cargarParaRevisar(tenantId, id);
    const r = await this.prisma.justificante.updateMany({
      where: { id, tenantId, estado: 'PENDIENTE' },
      data: { estado: 'RECHAZADO', revisadoPorId: usuario.id, revisadoEn: new Date(), motivoRechazo: texto },
    });
    if (r.count === 0) throw this.yaRevisado();
    return this.detalle(tenantId, id, usuario);
  }

  private exigirRevisor(usuario: UsuarioActual) {
    if (!(ROLES_QUE_REVISAN as readonly string[]).includes(usuario.rol)) {
      throw new ForbiddenException(
        'Un justificante lo aprueba o lo rechaza prefectura o control escolar.',
      );
    }
  }

  private yaRevisado() {
    return new ConflictException({
      error: 'JUSTIFICANTE_YA_REVISADO',
      message: 'Ese justificante ya fue revisado. Recarga la lista para ver cómo quedó.',
    });
  }

  private async cargarParaRevisar(tenantId: string, id: string) {
    const j = await this.prisma.justificante.findFirst({
      where: { id, tenantId },
      select: { id: true, alumnoId: true, desde: true, hasta: true, estado: true },
    });
    if (!j) throw new NotFoundException('Justificante no encontrado');
    if (j.estado !== 'PENDIENTE') throw this.yaRevisado();
    return j;
  }

  /** Un justificante ya con su salida completa (nombres, comprobante, revisión). */
  private async detalle(tenantId: string, id: string, usuario: UsuarioActual) {
    const f = await this.prisma.justificante.findFirst({
      where: { id, tenantId },
      include: {
        alumno: { select: { persona: { select: { nombre: true } } } },
        tutor: { select: { nombre: true } },
      },
    });
    if (!f) throw new NotFoundException('Justificante no encontrado');
    return this.aSalida(f, await this.nombresDeRevisores([f]), this.vistaDelMotivo(usuario));
  }

  private async nombresDeRevisores(filas: Array<{ revisadoPorId?: string | null }>) {
    const ids = [...new Set(filas.map((f) => f.revisadoPorId).filter((x): x is string => !!x))];
    if (ids.length === 0) return new Map<string, string>();
    const us = await this.prisma.usuario.findMany({
      where: { id: { in: ids } },
      select: { id: true, nombre: true },
    });
    return new Map(us.map((u) => [u.id, u.nombre]));
  }

  /* ── Comprobante (opcional) ─────────────────────────────────────────── */

  /**
   * Adjunta el comprobante (nota del médico, receta): opcional, uno por justificante, y solo mientras
   * está por revisar. Mismo filtro y cifrado que las entregas (tamaño, tipo real, antivirus). Lo sube
   * quien lo registró —la familia— o la ventanilla.
   */
  async subirComprobante(
    tenantId: string,
    usuario: UsuarioActual,
    id: string,
    archivo: ArchivoSubido | undefined,
  ) {
    if (!archivo) throw new BadRequestException('Elige el archivo.');
    if (!this.almacen || !this.entregas) {
      throw new UnprocessableEntityException('El almacén de archivos no está disponible.');
    }
    const j = await this.prisma.justificante.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        estado: true,
        alumnoId: true,
        registradoPorId: true,
        comprobanteLlave: true,
        alumno: { select: { nivel: true, grupo: { select: { programaId: true } } } },
      },
    });
    if (!j) throw new NotFoundException('Justificante no encontrado');
    await this.exigirManejarComprobante(tenantId, usuario, j);
    if (j.estado !== 'PENDIENTE') {
      throw new ConflictException({
        error: 'JUSTIFICANTE_YA_REVISADO',
        message: 'El comprobante se adjunta mientras el justificante está por revisar.',
      });
    }
    const [listo] = await this.entregas.verificarArchivos([archivo]);
    const llave = `justificantes/${tenantId}/${id}/${randomBytes(16).toString('hex')}`;
    await this.almacen.guardarCifrado(llave, listo.datos);
    try {
      // Con condición: si prefectura lo aprobó o rechazó entre la lectura y esta escritura, el comprobante de un
      // justificante ya revisado no cambia (lo revisado es lo que se aprobó).
      const { count } = await this.prisma.justificante.updateMany({
        where: { id, tenantId, estado: 'PENDIENTE' },
        data: {
          comprobanteLlave: llave,
          comprobanteNombre: listo.nombre,
          comprobanteTipo: listo.tipo,
          comprobanteBytes: listo.datos.length,
          comprobanteSha256: createHash('sha256').update(listo.datos).digest('hex'),
        },
      });
      if (count === 0) {
        throw new ConflictException({
          error: 'JUSTIFICANTE_YA_REVISADO',
          message: 'El comprobante se adjunta mientras el justificante está por revisar.',
        });
      }
    } catch (e) {
      await this.almacen.borrar(llave).catch(() => undefined);
      throw e;
    }
    // El comprobante anterior, si lo había, ya no se necesita.
    if (j.comprobanteLlave) await this.almacen.borrar(j.comprobanteLlave).catch(() => undefined);
    return this.detalle(tenantId, id, usuario);
  }

  /**
   * Para bajar el comprobante (nota del médico, receta: dato de salud de un menor). Solo lo descargan los mismos que
   * leen la categoría y la nota (`puedeVerMotivoDeJustificante`, que mira el rol REAL de la cuenta): prefectura, control
   * escolar, administración, la familia del alumno y el propio alumno. La dirección (y los papeles que entran «como»
   * dirección), el superadministrador, recepción —que lo sube pero no lo lee— y los demás reciben 403 (pedido de la
   * coordinación, 05-12-2026).
   *
   * El 403 va ANTES de buscar el justificante: quien no puede leerlo no averigua por la respuesta si un justificante
   * existe ni si lleva comprobante. Cada descarga que sí se sirve la deja en la bitácora el controlador
   * (`justificante.comprobante.leer`: quién, qué justificante, cuándo; la nota no viaja en la petición).
   */
  async comprobanteParaDescarga(tenantId: string, usuario: UsuarioActual, id: string) {
    if (!puedeVerMotivoDeJustificante(usuario, usuario.alumnoId)) {
      throw new ForbiddenException(
        'El comprobante puede ser un dato de salud: lo leen la familia del alumno, prefectura, control escolar y administración.',
      );
    }
    if (!this.almacen) throw new UnprocessableEntityException('El almacén de archivos no está disponible.');
    const j = await this.prisma.justificante.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        alumnoId: true,
        registradoPorId: true,
        comprobanteLlave: true,
        comprobanteNombre: true,
        comprobanteTipo: true,
        comprobanteSha256: true,
        alumno: { select: { nivel: true, grupo: { select: { programaId: true } } } },
      },
    });
    if (!j || !j.comprobanteLlave) throw new NotFoundException('Ese justificante no tiene comprobante');
    // El alumno con cuenta solo el suyo (la familia ya se acota con `alumnosDelTutor`, y el personal con su alcance).
    if (!puedeVerMotivoDeJustificante(usuario, j.alumnoId)) {
      throw new ForbiddenException('Ese justificante no es tuyo.');
    }
    await this.exigirManejarComprobante(tenantId, usuario, j);
    const datos = await this.almacen.leerDescifrado(j.comprobanteLlave);
    if (j.comprobanteSha256 && createHash('sha256').update(datos).digest('hex') !== j.comprobanteSha256) {
      throw new UnprocessableEntityException('El archivo no coincide con el que se subió.');
    }
    return {
      nombre: j.comprobanteNombre ?? 'comprobante',
      tipo: j.comprobanteTipo ?? 'application/octet-stream',
      datos,
    };
  }

  /** Quién puede tocar el comprobante de ESTE justificante: su familia, o el personal dentro de su alcance. */
  private async exigirManejarComprobante(
    tenantId: string,
    usuario: UsuarioActual,
    j: {
      alumnoId: string;
      registradoPorId: string | null;
      alumno: { nivel: string; grupo?: { programaId: string | null } | null };
    },
  ) {
    if (usuario.rol === 'TUTOR') {
      const mios = await this.alumnosDelTutor(tenantId, usuario);
      if (!mios.includes(j.alumnoId)) throw new ForbiddenException('Ese justificante no es de un hijo tuyo');
      return;
    }
    exigirAlumnoEnAlcance(await alcanceDeLaDireccion(this.prisma, tenantId, usuario), j.alumno);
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
    motivo = 'Justificado: la familia o el colegio avisó la ausencia',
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
        // PENDIENTE (aún no sale) y FALLIDO (la dirección podría «reintentarlo» con la falta ya justificada).
        // ENVIADO no se retira.
        estado: { in: ['PENDIENTE', 'FALLIDO'] },
        claveUnica: { in: claves },
      },
      data: {
        estado: 'DESCARTADO',
        error: motivo,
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

    if (filtros.estado) {
      if (!(ESTADOS_REVISION as readonly string[]).includes(filtros.estado)) {
        throw new BadRequestException({
          error: 'ESTADO_DESCONOCIDO',
          message: 'El estado es PENDIENTE, APROBADO o RECHAZADO.',
        });
      }
      where.estado = filtros.estado;
    }
    if (filtros.vigentes) {
      const hoy = this.aFecha(hoyEnZona({ zona: zonaEscolar() }));
      where.desde = { lte: hoy };
      where.hasta = { gte: hoy };
      // Uno por revisar o rechazado no justifica nada: «vigente» es aprobado y de hoy.
      where.estado = 'APROBADO';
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

    const nombres = await this.nombresDeRevisores(filas);
    const veMotivo = this.vistaDelMotivo(usuario);
    return filas.map((f) => this.aSalida(f, nombres, veMotivo));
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
      // Ya aprobado vale en el expediente: lo quita el colegio, no la familia desde el teléfono.
      if (existente.estado === 'APROBADO') {
        throw new ForbiddenException('Ese justificante ya lo aprobó el colegio: solo el colegio puede quitarlo');
      }
    }

    if (usuario.rol === 'TUTOR') {
      // Con condición: si prefectura lo aprobó entre la lectura y este borrado, la familia ya no lo quita.
      const { count } = await this.prisma.justificante.deleteMany({
        where: { id, tenantId, estado: { not: 'APROBADO' } },
      });
      if (count === 0) {
        throw new ForbiddenException('Ese justificante ya lo aprobó el colegio: solo el colegio puede quitarlo');
      }
    } else {
      await this.prisma.justificante.delete({ where: { id } });
    }
    // El comprobante cifrado se va con el justificante.
    if (existente.comprobanteLlave && this.almacen) {
      await this.almacen.borrar(existente.comprobanteLlave).catch(() => undefined);
    }
    return { quitado: true, ...this.aSalida(existente, undefined, this.vistaDelMotivo(usuario)) };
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

  /** Quién lee la categoría y la nota (`puedeVerMotivoDeJustificante`): decide por el rol REAL de la cuenta. */
  private vistaDelMotivo(usuario: UsuarioActual): (alumnoId: string) => boolean {
    return (alumnoId) => puedeVerMotivoDeJustificante(usuario, alumnoId);
  }

  private aSalida(
    f: {
      id: string;
      alumnoId: string;
      desde: Date;
      hasta: Date;
      motivo: string;
      categoria?: string | null;
      notaReservada?: string | null;
      registradoPorId: string | null;
      tutorId: string | null;
      creadoEn: Date;
      alumno?: { persona: { nombre: string } };
      tutor?: { nombre: string } | null;
      estado?: string | null;
      revisadoPorId?: string | null;
      revisadoEn?: Date | null;
      motivoRechazo?: string | null;
      comprobanteNombre?: string | null;
      comprobanteTipo?: string | null;
      comprobanteBytes?: number | null;
      comprobanteLlave?: string | null;
      comprobanteSha256?: string | null;
    },
    nombresDeRevisores: Map<string, string> = new Map(),
    /**
     * ¿Ve quien pregunta la categoría y la nota de este justificante? Sin valor por omisión a propósito: una llamada
     * nueva que olvide decidirlo no compila, en vez de filtrar un dato de salud de un menor.
     */
    veMotivo: (alumnoId: string) => boolean,
  ) {
    const ve = veMotivo(f.alumnoId);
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
      // La etiqueta de la categoría (los clientes que solo conocen `motivo` siguen leyendo algo con sentido), la categoría
      // y la nota reservada son un dato de salud de un menor: solo prefectura, control escolar, administración, la
      // familia del alumno y el propio alumno los reciben. Los demás roles reciben fechas y estado, con estos tres en
      // `null` (pedido de la coordinación, 05-12-2026).
      motivo: ve ? f.motivo : null,
      categoria: ve ? ((f.categoria ?? 'OTRO') as CategoriaDeJustificante) : null,
      notaReservada: ve ? (f.notaReservada ?? null) : null,
      registradoPorId: f.registradoPorId,
      tutorId: f.tutorId,
      tutor: f.tutor?.nombre ?? null,
      creadoEn: f.creadoEn.toISOString(),
      // Revisión (05-12-2026, e). Nunca viaja la llave del almacén ni la huella completa del archivo.
      estado: (f.estado ?? 'PENDIENTE') as EstadoRevision,
      revisadoEn: f.revisadoEn?.toISOString() ?? null,
      revisadoPor: f.revisadoPorId ? (nombresDeRevisores.get(f.revisadoPorId) ?? null) : null,
      motivoRechazo: f.motivoRechazo ?? null,
      // Quien no puede descargar el comprobante (la misma regla que el motivo) no recibe ni su nombre —«nota-quimio.pdf»
      // ya cuenta lo que dice el archivo— ni su tipo, tamaño o huella: solo que lo hay. La web no le pinta un botón.
      comprobante: f.comprobanteLlave
        ? ve
          ? {
              nombre: f.comprobanteNombre ?? 'comprobante',
              tipo: f.comprobanteTipo ?? '',
              bytes: f.comprobanteBytes ?? 0,
              // Solo el arranque de la huella: sirve para que «aprobar» ligue lo que se vio, no para reconocer el archivo.
              version: (f.comprobanteSha256 ?? '').slice(0, 16),
            }
          : { nombre: 'Con comprobante', tipo: '', bytes: 0, version: '' }
        : null,
    };
  }
}
