import { createHash } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { UsuarioActual } from '../auth/tipos';
import { alcanceParaListar, dondeAlumno, exigirAlumnoIdEnAlcance } from './alcance-direccion';
import { HctService } from '../hikvision/services/hct.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AVISO_NO_CUMPLIMIENTO_LFPDPPP,
  relojArco,
  soloFecha,
  sumarDiasHabiles,
  DIAS_RESPUESTA_ARCO,
} from './dominio/arco';

const TIPOS = ['ACCESO', 'RECTIFICACION', 'CANCELACION', 'OPOSICION'] as const;
type TipoArco = (typeof TIPOS)[number];

const STAFF_RESUELVE = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

@Injectable()
export class PrivacidadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hct: HctService,
  ) {}

  avisosLegales() {
    return { aviso: AVISO_NO_CUMPLIMIENTO_LFPDPPP };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     EL AVISO DE PRIVACIDAD DEL COLEGIO

     No confundir con `avisosLegales()`, que devuelve nuestro descargo interno
     («esta plataforma no afirma cumplimiento»). Eso es un texto para el
     colegio. Esto es el documento que el papá lee ANTES de autorizar que se
     trate el rostro de su hijo.

     El agujero que esto cierra: `AvisoPrivacidad` existía en el esquema, la
     semilla lo creaba, `ConsentimientoService` le sellaba el hash a cada firma
     — y **no había forma de leerlo**. Un tutor firmaba un documento que no
     podía abrir. El art. 15 de la LFPDPPP pide justo lo contrario, y el
     ADR-0005 apoya toda su historia de consentimiento en un aviso versionado.
     ══════════════════════════════════════════════════════════════════════════ */

  /** El aviso que está en vigor, con su cuerpo. Lo puede leer cualquier rol. */
  async avisoVigente(tenantId: string) {
    const aviso = await this.prisma.avisoPrivacidad.findFirst({
      where: { tenantId, vigente: true },
      orderBy: { publicadoEn: 'desc' },
      select: { version: true, hash: true, cuerpo: true, publicadoEn: true },
    });
    if (!aviso) {
      throw new NotFoundException(
        'Este plantel no tiene aviso de privacidad publicado. Sin él no se puede recabar ninguna autorización.',
      );
    }
    return aviso;
  }

  /**
   * Qué pasaría si se publicara una versión nueva, y qué pasa ya.
   *
   * Publicar no es gratis: `puedeEnrolarRostro` compara el hash del aviso
   * vigente contra el que quedó sellado en cada firma, y devuelve
   * `AVISO_DESACTUALIZADO` cuando no coinciden. Es decir, **publicar deja sin
   * efecto todas las autorizaciones para enrolar**.
   *
   * Lo que NO hace, y conviene decirlo porque asusta: **no deja a ningún niño
   * fuera del torniquete**. El acceso se decide con
   * `Persona.consintioBiometricos`, que esto no toca. Lo que se bloquea es
   * enrolar rostros nuevos hasta que la familia vuelva a firmar.
   */
  async impactoDeReconsentimiento(tenantId: string) {
    const vigente = await this.prisma.avisoPrivacidad.findFirst({
      where: { tenantId, vigente: true },
      orderBy: { publicadoEn: 'desc' },
      select: { version: true, hash: true, publicadoEn: true },
    });

    const otorgados = await this.prisma.consentimiento.findMany({
      where: { tenantId, estado: 'OTORGADO' },
      select: { avisoHash: true, alumnoId: true },
    });

    const alDia = otorgados.filter((c) => c.avisoHash === vigente?.hash);
    const desactualizados = otorgados.filter((c) => c.avisoHash !== vigente?.hash);

    return {
      vigente,
      autorizaciones: {
        total: otorgados.length,
        alDia: alDia.length,
        desactualizadas: desactualizados.length,
      },
      /** A cuántos menores afecta, que es la cifra que entiende una dirección. */
      alumnosPorReconsentir: new Set(desactualizados.map((c) => c.alumnoId)).size,
      /** Cuántos menores tendrían que volver a firmar si se publica hoy. */
      alumnosSiSePublicaHoy: new Set(otorgados.map((c) => c.alumnoId)).size,
      nota: 'Publicar una versión nueva no bloquea el paso por el torniquete: solo impide enrolar rostros nuevos hasta que la familia vuelva a autorizar.',
    };
  }

  /**
   * Publica una versión nueva del aviso.
   *
   * Pide `confirmoReconsentimiento` a propósito. Sin esa confirmación devuelve
   * 409 **con las cifras**, para que quien publica vea antes a cuántas familias
   * obliga a volver a firmar. Un botón que dispara eso en silencio es una mina.
   */
  async publicarAviso(
    tenantId: string,
    usuario: UsuarioActual,
    body: { version?: string; cuerpo?: string; confirmoReconsentimiento?: boolean },
  ) {
    const version = (body?.version ?? '').trim();
    const cuerpo = (body?.cuerpo ?? '').trim();
    if (!version) throw new BadRequestException('Falta la versión del aviso');
    if (cuerpo.length < 200) {
      // No es un número mágico: un aviso de privacidad real no cabe en dos
      // líneas, y publicar un texto de relleno con hash válido es peor que no
      // tener aviso — parece cumplimiento y no lo es.
      throw new BadRequestException(
        'El cuerpo del aviso es demasiado corto para ser un aviso de privacidad',
      );
    }

    const yaExiste = await this.prisma.avisoPrivacidad.findUnique({
      where: { tenantId_version: { tenantId, version } },
    });
    if (yaExiste) {
      throw new BadRequestException(
        `Ya existe la versión «${version}» de este plantel. Las versiones no se reescriben: publica una nueva.`,
      );
    }

    const impacto = await this.impactoDeReconsentimiento(tenantId);
    if (body?.confirmoReconsentimiento !== true) {
      throw new ConflictException({
        error: 'reconsentimiento_requerido',
        message: `Publicar esta versión obliga a volver a autorizar a ${impacto.alumnosSiSePublicaHoy} menores (${impacto.autorizaciones.total} firmas). Confirma para continuar.`,
        impacto,
      });
    }

    const hash = createHash('sha256').update(cuerpo).digest('hex');

    const [, publicado] = await this.prisma.$transaction([
      this.prisma.avisoPrivacidad.updateMany({
        where: { tenantId, vigente: true },
        data: { vigente: false },
      }),
      this.prisma.avisoPrivacidad.create({
        data: { tenantId, version, hash, cuerpo, vigente: true },
        select: { version: true, hash: true, publicadoEn: true },
      }),
    ]);

    return {
      ...publicado,
      // Lo que acaba de dejar de valer, para que la respuesta ya diga el trabajo
      // que viene: no hay que ir a otra pantalla a averiguarlo.
      autorizacionesQueQuedaronDesactualizadas: impacto.autorizaciones.total,
      alumnosPorReconsentir: impacto.alumnosSiSePublicaHoy,
      publicadoPor: usuario.email,
    };
  }

  async listar(tenantId: string, usuario: UsuarioActual) {
    const alcance = await alcanceParaListar(this.prisma, tenantId, usuario);
    const where: Prisma.SolicitudArcoWhereInput =
      usuario.rol === 'TUTOR'
        ? { tenantId, tutorId: this.exigirTutorId(usuario) }
        : // Dirección con nivel o carrera: solo las solicitudes de sus alumnos.
          { tenantId, ...(alcance.tipo !== 'TODO' ? { alumno: dondeAlumno(alcance) } : {}) };

    const filas = await this.prisma.solicitudArco.findMany({
      where,
      include: {
        constancia: true,
        alumno: { include: { persona: { select: { nombre: true } } } },
        tutor: { select: { id: true, nombre: true, email: true } },
      },
      orderBy: { recibidaEn: 'desc' },
    });

    const ahora = new Date();
    return filas.map((s) => ({
      ...s,
      reloj: relojArco({
        recibidaEn: s.recibidaEn,
        ahora,
        respondidaEn: s.respondidaEn,
        prorrogaUsada: s.prorrogaUsada,
        concedida: s.estado === 'CONCEDIDA' || s.estado === 'EJECUTADA',
        ejecutadaEn: s.ejecutadaEn,
      }),
      aviso: AVISO_NO_CUMPLIMIENTO_LFPDPPP,
    }));
  }

  /**
   * Recibir ≠ conceder. TUTOR presenta por sus hijos; ADMIN/DIRECTOR también
   * pueden registrar (ventanilla).
   */
  async presentar(
    tenantId: string,
    usuario: UsuarioActual,
    body: { alumnoId: string; tipo: TipoArco; tutorId?: string },
  ) {
    if (!TIPOS.includes(body.tipo)) {
      throw new BadRequestException(`tipo ARCO inválido: ${body.tipo}`);
    }

    const tutorId = await this.resolverTutorParaPresentar(
      tenantId,
      usuario,
      body.alumnoId,
      body.tutorId,
    );

    const creada = await this.prisma.solicitudArco.create({
      data: {
        tenantId,
        alumnoId: body.alumnoId,
        tutorId,
        tipo: body.tipo,
        estado: 'RECIBIDA',
      },
    });

    return {
      ...creada,
      reloj: relojArco({ recibidaEn: creada.recibidaEn, ahora: new Date() }),
      aviso: AVISO_NO_CUMPLIMIENTO_LFPDPPP,
    };
  }

  async marcarEnTramite(tenantId: string, usuario: UsuarioActual, id: string) {
    this.exigirResuelve(usuario);
    const s = await this.cargar(tenantId, id, usuario);
    if (s.estado !== 'RECIBIDA') {
      throw new BadRequestException('Solo se tramita una solicitud RECIBIDA');
    }
    return this.prisma.solicitudArco.update({
      where: { id },
      data: { estado: 'EN_TRAMITE' },
    });
  }

  async prorrogar(tenantId: string, usuario: UsuarioActual, id: string) {
    this.exigirResuelve(usuario);
    const s = await this.cargar(tenantId, id, usuario);
    if (s.respondidaEn) {
      throw new BadRequestException('La solicitud ya fue respondida');
    }
    if (s.prorrogaUsada) {
      throw new BadRequestException('La prórroga ya se usó (art. 31: una sola vez)');
    }
    const original = sumarDiasHabiles(s.recibidaEn, DIAS_RESPUESTA_ARCO);
    if (soloFecha(new Date()) > original) {
      throw new BadRequestException(
        'La prórroga debe avisarse dentro del plazo original de 20 días hábiles',
      );
    }
    return this.prisma.solicitudArco.update({
      where: { id },
      data: { prorrogaUsada: true, estado: s.estado === 'RECIBIDA' ? 'EN_TRAMITE' : s.estado },
    });
  }

  async resolver(
    tenantId: string,
    usuario: UsuarioActual,
    id: string,
    body: { concedida: boolean; motivo?: string },
  ) {
    this.exigirResuelve(usuario);
    const s = await this.cargar(tenantId, id, usuario);
    if (
      s.respondidaEn ||
      s.estado === 'CONCEDIDA' ||
      s.estado === 'NEGADA' ||
      s.estado === 'EJECUTADA'
    ) {
      throw new BadRequestException('La solicitud ya fue respondida');
    }
    return this.prisma.solicitudArco.update({
      where: { id },
      data: {
        estado: body.concedida ? 'CONCEDIDA' : 'NEGADA',
        respondidaEn: new Date(),
        motivoResolucion: body.motivo ?? null,
      },
    });
  }

  /**
   * Cancelación: borra Alumno+Persona locales y consentimientos; intenta borrar
   * en HCT; conserva Bitácora y ConstanciaCancelacion (conteos + huella).
   * Nunca hay photoData que exportar.
   */
  async ejecutarCancelacion(tenantId: string, usuario: UsuarioActual, id: string) {
    this.exigirResuelve(usuario);
    const s = await this.cargar(tenantId, id, usuario);
    if (s.tipo !== 'CANCELACION') {
      throw new BadRequestException('Solo aplica a solicitudes de CANCELACION');
    }
    if (s.estado !== 'CONCEDIDA') {
      throw new BadRequestException('Solo se ejecuta una solicitud CONCEDIDA');
    }
    if (s.ejecutadaEn) {
      throw new BadRequestException('Ya fue ejecutada');
    }
    if (!s.alumnoId) {
      throw new BadRequestException('La solicitud ya no tiene alumno vinculado');
    }

    const alumno = await this.prisma.alumno.findFirst({
      where: { id: s.alumnoId, tenantId },
      include: { persona: true },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');

    // Pagos de colegiatura: la ley fiscal obliga a conservarlos (CFF art. 30,
    // cinco años) y la LFPDPPP lo admite como excepción a la cancelación. Se
    // revisa ANTES de borrar nada (ni en Hikvision): o se cancela todo o nada.
    const conPagos = await this.prisma.cargoFamilia.count({
      where: { alumnoId: alumno.id, lineas: { some: {} } },
    });
    if (conPagos > 0) {
      throw new ConflictException(
        `El alumno tiene ${conPagos} cargo(s) con pagos registrados que la ley obliga a conservar cinco años. ` +
          'Resuelve la solicitud como bloqueo (se conservan solo los datos del pago) en vez de cancelación.',
      );
    }

    const consentimientos = await this.prisma.consentimiento.count({
      where: { alumnoId: alumno.id },
    });
    const asistencias = await this.prisma.asistenciaMarcaje.count({
      where: { alumnoId: alumno.id },
    });
    const cargos = await this.prisma.cargoPlataforma.count({
      where: { alumnoId: alumno.id },
    });
    const niveles = await this.prisma.nivelAccesoAsignacion.count({
      where: { alumnoId: alumno.id },
    });

    const hctPersonId = alumno.persona.hctPersonId;
    let hctBorrado = false;
    let hctError: string | null = null;
    if (hctPersonId) {
      try {
        await this.hct.api.borrarPersona(hctPersonId);
        hctBorrado = true;
      } catch (e) {
        hctError = (e as Error).message;
      }
    }

    const inventario = {
      alumno: 1,
      persona: 1,
      consentimientos,
      asistencias,
      cargos,
      nivelesAcceso: niveles,
      hctPersona: hctBorrado ? 1 : 0,
      /** Siempre 0: este producto no persiste plantillas ni photoData. */
      photoData: 0,
      plantillasFaciales: 0,
    };

    const idsHuella = [
      alumno.id,
      alumno.personaId,
      hctPersonId ?? '',
      `consentimientos:${consentimientos}`,
      `asistencias:${asistencias}`,
      `cargos:${cargos}`,
    ].filter(Boolean);
    const huellaSha256 = createHash('sha256')
      .update(['ACCESO-ESCUELAS-ARCO-BORRADO-V1', ...idsHuella.sort()].join('|'))
      .digest('hex');

    await this.prisma.$transaction(async (tx) => {
      await tx.constanciaCancelacion.create({
        data: {
          solicitudId: s.id,
          huellaSha256,
          inventario,
        },
      });
      // CUENTAS-F1 — la cuenta propia del alumno no se borra con la ficha (la
      // FK es SET NULL para no perder la bitácora): se apaga y se anonimiza
      // antes, para que no quede una sesión viva con su nombre y su correo.
      await tx.tokenAcceso.deleteMany({ where: { usuario: { alumnoId: alumno.id } } });
      await tx.usuario.updateMany({
        where: { alumnoId: alumno.id },
        data: {
          activo: false,
          nombre: 'Cuenta cancelada (ARCO)',
          email: `arco-${s.id}@cancelado.invalid`,
          passwordHash: '!',
        },
      });
      // Cargos de colegiatura sin ningún pago (pendientes, condonados): se van.
      const pagados = await tx.cargoFamilia.count({
        where: { alumnoId: alumno.id, lineas: { some: {} } },
      });
      if (pagados > 0)
        throw new ConflictException('Entró un pago mientras tanto; vuelve a revisar.');
      await tx.cargoFamilia.deleteMany({ where: { alumnoId: alumno.id } });
      // Cascadas Prisma borran consentimientos, relaciones, etc. Bitácora no toca alumno.
      await tx.alumno.delete({ where: { id: alumno.id } });
      await tx.persona.delete({ where: { id: alumno.personaId } });
      await tx.solicitudArco.update({
        where: { id: s.id },
        data: {
          estado: 'EJECUTADA',
          ejecutadaEn: new Date(),
          alumnoId: null,
        },
      });
    });

    return {
      solicitudId: s.id,
      estado: 'EJECUTADA',
      inventario,
      huellaSha256,
      hctBorrado,
      hctError,
      conservado: {
        bitacora: 'intacta (no se borra por cancelación ARCO)',
        constanciaCancelacion: 'creada (conteos + huella, sin contenido)',
      },
      aviso: AVISO_NO_CUMPLIMIENTO_LFPDPPP,
    };
  }

  /** Ejecuta según tipo: cancelación borra; resto solo marca EJECUTADA. */
  async ejecutar(tenantId: string, usuario: UsuarioActual, id: string) {
    const s = await this.cargar(tenantId, id, usuario);
    if (s.tipo === 'CANCELACION') {
      return this.ejecutarCancelacion(tenantId, usuario, id);
    }
    this.exigirResuelve(usuario);
    if (s.estado !== 'CONCEDIDA') {
      throw new BadRequestException('Solo se ejecuta una solicitud CONCEDIDA');
    }
    if (s.ejecutadaEn) {
      throw new BadRequestException('Ya fue ejecutada');
    }
    return this.prisma.solicitudArco.update({
      where: { id },
      data: { estado: 'EJECUTADA', ejecutadaEn: new Date() },
    });
  }

  private async cargar(tenantId: string, id: string, usuario: UsuarioActual) {
    const s = await this.prisma.solicitudArco.findFirst({ where: { id, tenantId } });
    if (!s) throw new NotFoundException('Solicitud ARCO no encontrada');
    // Dirección con nivel o carrera: no resuelve ni ejecuta la solicitud de otro nivel.
    if (s.alumnoId) await exigirAlumnoIdEnAlcance(this.prisma, tenantId, usuario, s.alumnoId);
    return s;
  }

  private exigirTutorId(usuario: UsuarioActual): string {
    if (!usuario.tutorId) {
      throw new ForbiddenException('Tu cuenta de tutor no está vinculada a una familia');
    }
    return usuario.tutorId;
  }

  private async resolverTutorParaPresentar(
    tenantId: string,
    usuario: UsuarioActual,
    alumnoId: string,
    tutorIdBody?: string,
  ): Promise<string> {
    if (usuario.rol === 'TUTOR') {
      const tid = this.exigirTutorId(usuario);
      if (tutorIdBody && tutorIdBody !== tid) {
        throw new ForbiddenException('No puedes presentar ARCO por otra familia');
      }
      await this.exigirAlumnoDelTutor(tenantId, tid, alumnoId);
      return tid;
    }
    if (STAFF_RESUELVE.has(usuario.rol)) {
      if (tutorIdBody) {
        await this.exigirAlumnoDelTutor(tenantId, tutorIdBody, alumnoId);
        return tutorIdBody;
      }
      const rel = await this.prisma.relacionTutorAlumno.findFirst({
        where: { alumnoId, alumno: { tenantId } },
        orderBy: { puedeConsentir: 'desc' },
      });
      if (!rel) {
        throw new BadRequestException('El alumno no tiene tutor vinculado');
      }
      return rel.tutorId;
    }
    throw new ForbiddenException('No puedes presentar solicitudes ARCO');
  }

  private exigirResuelve(usuario: UsuarioActual) {
    if (!STAFF_RESUELVE.has(usuario.rol)) {
      throw new ForbiddenException('Solo ADMIN/DIRECTOR resuelven o ejecutan ARCO');
    }
  }

  private async exigirAlumnoDelTutor(tenantId: string, tutorId: string, alumnoId: string) {
    const rel = await this.prisma.relacionTutorAlumno.findFirst({
      where: { tutorId, alumnoId, alumno: { tenantId } },
    });
    if (!rel) {
      throw new ForbiddenException('Ese alumno no pertenece al tutor indicado');
    }
  }
}
